-- TABI shared-trips step (b) -- ROLLBACK SCRIPT (file C), dry-run variant.
-- Restores every policy/trigger/function this migration touched to its exact
-- pre-step-(b) (post-step-(a)) form.
--
-- Ends in ROLLBACK as shipped, so it is safe to test right now (before the real
-- migration is even applied) -- at that point it just drops and recreates the
-- CURRENT (still pre-step-(b)) policies with their own exact predicate, which proves
-- the SQL is syntactically correct and runs clean, though it isn't yet exercising a
-- real "restore" since there is nothing different to restore from. The meaningful
-- test is after file B has been applied: run this dry run again then, and the
-- policies it recreates are the ones that differ from what's currently live.
--
-- To actually roll back for real: change the final `rollback;` to `commit;`.

begin;

-- Restore the organizer_id = auth.uid() / EXISTS(...) predicate on every child table.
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

    execute format(
      'create policy %I on public.%I for select using (exists (select 1 from public.trips t where t.id = %I.trip_id and t.organizer_id = auth.uid()))',
      t || '_select_own', t, t
    );
    execute format(
      'create policy %I on public.%I for insert with check (exists (select 1 from public.trips t where t.id = %I.trip_id and t.organizer_id = auth.uid()))',
      t || '_insert_own', t, t
    );
    execute format(
      'create policy %I on public.%I for update using (exists (select 1 from public.trips t where t.id = %I.trip_id and t.organizer_id = auth.uid())) with check (exists (select 1 from public.trips t where t.id = %I.trip_id and t.organizer_id = auth.uid()))',
      t || '_update_own', t, t, t
    );
    execute format(
      'create policy %I on public.%I for delete using (exists (select 1 from public.trips t where t.id = %I.trip_id and t.organizer_id = auth.uid()))',
      t || '_delete_own', t, t
    );
  end loop;
end $$;

drop policy pending_reservation_imports_select_own on public.pending_reservation_imports;
drop policy pending_reservation_imports_update_own on public.pending_reservation_imports;

create policy pending_reservation_imports_select_own on public.pending_reservation_imports
  for select using (exists (select 1 from public.trips t where t.id = pending_reservation_imports.trip_id and t.organizer_id = auth.uid()));

create policy pending_reservation_imports_update_own on public.pending_reservation_imports
  for update
  using (exists (select 1 from public.trips t where t.id = pending_reservation_imports.trip_id and t.organizer_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = pending_reservation_imports.trip_id and t.organizer_id = auth.uid()));

drop policy trips_select_own on public.trips;
create policy trips_select_own on public.trips for select using (organizer_id = auth.uid());

drop policy trips_update_own on public.trips;
create policy trips_update_own on public.trips
  for update using (organizer_id = auth.uid()) with check (organizer_id = auth.uid());

drop policy trips_delete_own on public.trips;
create policy trips_delete_own on public.trips for delete using (organizer_id = auth.uid());

-- Remove the owner-only-column trigger entirely.
drop trigger if exists trips_before_update_protect_owner_only_columns on public.trips;
drop function if exists public.trips_protect_owner_only_columns();

-- Revert increment_trip_api_call_counter to its step-(a) form -- no access check.
create or replace function public.increment_trip_api_call_counter(p_trip_id uuid, p_endpoint text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.trip_api_call_quotas (trip_id, endpoint, day, count)
  values (p_trip_id, p_endpoint, current_date, 1)
  on conflict (trip_id, endpoint, day)
  do update set count = trip_api_call_quotas.count + 1
  returning count into v_count;

  return v_count;
end;
$$;

-- Revoke the anon grant added for the policy switch (back to step-(a) state).
revoke execute on function public.can_access_trip(uuid, text) from anon;

-- Reflect the rollback in Supabase's own migration history.
delete from supabase_migrations.schema_migrations where version = '20261208090000';

rollback; -- dry-run as shipped -- change to `commit;` to actually roll back for real
