-- TABI shared-trips step (b) -- DRY RUN (file A).
-- Ends in ROLLBACK. Nothing persists, including the schema_migrations bookkeeping
-- row near the end -- it is rolled back along with everything else.
--
-- Paste this whole file into the Supabase SQL editor and run it once. The final
-- SELECT prints, per table, the real trip's row count (impersonating its real
-- owner) before and after the policy switch, plus a trailing "all_equal: true/false"
-- line. Paste that output back.

begin;

create temporary table real_before (tbl text primary key, cnt int);
create temporary table real_after (tbl text primary key, cnt int);
grant all privileges on real_before, real_after to public;

-- 0. BEFORE snapshot of the real trip, impersonating its real owner.
do $$
declare v_owner uuid := 'b764fcd9-5623-4b40-a995-e30a88fc0146';
        v_trip uuid := '6f22dc6f-40be-4dc0-94c9-3b279d2708ff';
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  insert into real_before
  select 'trips', count(*) from public.trips where id = v_trip
  union all select 'reservations', count(*) from public.reservations where trip_id = v_trip
  union all select 'trip_day_locations', count(*) from public.trip_day_locations where trip_id = v_trip
  union all select 'reminders', count(*) from public.reminders where trip_id = v_trip
  union all select 'trip_day_notes', count(*) from public.trip_day_notes where trip_id = v_trip
  union all select 'budget_categories', count(*) from public.budget_categories where trip_id = v_trip
  union all select 'souvenir_items', count(*) from public.souvenir_items where trip_id = v_trip
  union all select 'trip_leg_travel_modes', count(*) from public.trip_leg_travel_modes where trip_id = v_trip
  union all select 'vehicle_rental_legs', count(*) from public.vehicle_rental_legs where trip_id = v_trip
  union all select 'trip_travelers', count(*) from public.trip_travelers where trip_id = v_trip
  union all select 'checklist_items', count(*) from public.checklist_items where trip_id = v_trip
  union all select 'pending_reservation_imports', count(*) from public.pending_reservation_imports where trip_id = v_trip;
end $$;
reset role;

-- ===== forward migration =====

-- Child tables: EXISTS(...organizer_id = auth.uid()...) -> can_access_trip().
do $$
declare t text;
begin
  foreach t in array array[
    'reservations','trip_day_locations','reminders','trip_day_notes',
    'budget_categories','souvenir_items','trip_leg_travel_modes',
    'vehicle_rental_legs','trip_travelers','checklist_items'
  ]
  loop
    execute format('drop policy %I on public.%I', t || '_select_own', t);
    execute format('drop policy %I on public.%I', t || '_insert_own', t);
    execute format('drop policy %I on public.%I', t || '_update_own', t);
    execute format('drop policy %I on public.%I', t || '_delete_own', t);

    execute format('create policy %I on public.%I for select using (public.can_access_trip(trip_id, ''viewer''))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert with check (public.can_access_trip(trip_id, ''editor''))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update using (public.can_access_trip(trip_id, ''editor'')) with check (public.can_access_trip(trip_id, ''editor''))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete using (public.can_access_trip(trip_id, ''editor''))', t || '_delete_own', t);
  end loop;
end $$;

-- pending_reservation_imports: viewer/editor, no client INSERT/DELETE policy (unchanged).
drop policy pending_reservation_imports_select_own on public.pending_reservation_imports;
drop policy pending_reservation_imports_update_own on public.pending_reservation_imports;

create policy pending_reservation_imports_select_own on public.pending_reservation_imports
  for select using (public.can_access_trip(trip_id, 'viewer'));

create policy pending_reservation_imports_update_own on public.pending_reservation_imports
  for update
  using (public.can_access_trip(trip_id, 'editor'))
  with check (public.can_access_trip(trip_id, 'editor'));

-- trips: keep the organizer_id fast-path (protects the owner even if a membership
-- row were ever missing, and keeps INSERT ... RETURNING safe); DELETE stays owner-only.
drop policy trips_select_own on public.trips;
create policy trips_select_own on public.trips
  for select using (organizer_id = auth.uid() or public.can_access_trip(id, 'viewer'));

drop policy trips_update_own on public.trips;
create policy trips_update_own on public.trips
  for update
  using (organizer_id = auth.uid() or public.can_access_trip(id, 'editor'))
  with check (organizer_id = auth.uid() or public.can_access_trip(id, 'editor'));

drop policy trips_delete_own on public.trips;
create policy trips_delete_own on public.trips
  for delete using (organizer_id = auth.uid() or public.can_access_trip(id, 'owner'));

-- Owner-only columns on trips: organizer_id (nobody, not even the owner -- no
-- ownership-transfer workflow exists yet) and inbound_email_local_part (owner only --
-- it's the routing identity for the inbound-import channel and ties to per-trip
-- quota/entitlement; no current app code ever updates it post-creation, so this is
-- pure forward-looking protection, not a behavior change).
create or replace function public.trips_protect_owner_only_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.organizer_id is distinct from old.organizer_id then
    raise exception 'organizer_id cannot be changed';
  end if;

  if new.inbound_email_local_part is distinct from old.inbound_email_local_part
     and auth.uid() is distinct from old.organizer_id then
    raise exception 'inbound_email_local_part can only be changed by the trip owner';
  end if;

  return new;
end;
$$;

create trigger trips_before_update_protect_owner_only_columns
  before update on public.trips
  for each row
  execute function public.trips_protect_owner_only_columns();

-- increment_trip_api_call_counter: now requires viewer-level access, except for the
-- service-role caller (api/inbound-email.ts's checkTripRateLimit -- its only caller,
-- confirmed by repo-wide grep) which auth.role() identifies regardless of membership.
-- `IS DISTINCT FROM` (not <>) is deliberate: a literal anon-key call with no JWT at
-- all makes auth.role() NULL, and `NULL <> 'service_role'` is NULL, not true -- an
-- `if NULL then` in plpgsql is silently skipped, which would have let an entirely
-- unauthenticated caller through. IS DISTINCT FROM treats NULL as "not service_role",
-- closing that gap.
create or replace function public.increment_trip_api_call_counter(p_trip_id uuid, p_endpoint text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if auth.role() is distinct from 'service_role' and not public.can_access_trip(p_trip_id, 'viewer') then
    raise exception 'access denied';
  end if;

  insert into public.trip_api_call_quotas (trip_id, endpoint, day, count)
  values (p_trip_id, p_endpoint, current_date, 1)
  on conflict (trip_id, endpoint, day)
  do update set count = trip_api_call_quotas.count + 1
  returning count into v_count;

  return v_count;
end;
$$;

-- can_access_trip now backs policies on every table anon already has table-level
-- grants on by default -- without this, a literal unauthenticated (bare anon-key, no
-- session) request would get a hard permission-denied error instead of the clean
-- empty-result RLS used to give it.
grant execute on function public.can_access_trip(uuid, text) to anon;

-- 1. AFTER snapshot, same impersonation.
do $$
declare v_owner uuid := 'b764fcd9-5623-4b40-a995-e30a88fc0146';
        v_trip uuid := '6f22dc6f-40be-4dc0-94c9-3b279d2708ff';
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  insert into real_after
  select 'trips', count(*) from public.trips where id = v_trip
  union all select 'reservations', count(*) from public.reservations where trip_id = v_trip
  union all select 'trip_day_locations', count(*) from public.trip_day_locations where trip_id = v_trip
  union all select 'reminders', count(*) from public.reminders where trip_id = v_trip
  union all select 'trip_day_notes', count(*) from public.trip_day_notes where trip_id = v_trip
  union all select 'budget_categories', count(*) from public.budget_categories where trip_id = v_trip
  union all select 'souvenir_items', count(*) from public.souvenir_items where trip_id = v_trip
  union all select 'trip_leg_travel_modes', count(*) from public.trip_leg_travel_modes where trip_id = v_trip
  union all select 'vehicle_rental_legs', count(*) from public.vehicle_rental_legs where trip_id = v_trip
  union all select 'trip_travelers', count(*) from public.trip_travelers where trip_id = v_trip
  union all select 'checklist_items', count(*) from public.checklist_items where trip_id = v_trip
  union all select 'pending_reservation_imports', count(*) from public.pending_reservation_imports where trip_id = v_trip;
end $$;
reset role;

-- Registers this migration in Supabase's own history table -- the SQL editor does not
-- do this automatically the way the CLI/MCP `apply_migration` path does.
insert into supabase_migrations.schema_migrations (version, name, created_by)
values ('20261208090000', 'switch_trip_policies_to_can_access_trip', 'manual-sql-editor');

select tbl, before_count, after_count
from (
  select coalesce(b.tbl, a.tbl) as tbl, b.cnt::text as before_count, a.cnt::text as after_count, 0 as ord
  from real_before b full join real_after a using (tbl)
  union all
  select 'all_equal: ' || (select bool_and(b.cnt = a.cnt) from real_before b join real_after a using (tbl))::text,
         null, null, 1
) ranked
order by ord, tbl;

rollback;
