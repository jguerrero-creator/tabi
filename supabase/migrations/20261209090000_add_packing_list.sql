-- Packing list (manual items x named travelers, tick box per traveler).
--
-- packing_items: one free-text item per row, plus one shared free-text `note`
-- comment (not per-traveler). packing_item_checks: existence-only — a row means
-- "packed", no row means "not packed" — keyed by (item_id, traveler_id) so deleting
-- either the item or the traveler cascades away any stale check, never leaving an
-- orphan (composite FKs mirror souvenir_items' own (trip_id, traveler_id) pattern).
--
-- trip_travelers.is_system: a trip can have 0 named travelers (traveler_count is
-- just a number; names are optional, see useTripTravelers.ts) but
-- packing_item_checks.traveler_id is NOT NULL (it's part of the primary key, which
-- Postgres never allows NULL in). At 0 named travelers the Packing screen's single
-- "Packed" column lazily creates exactly one trip_travelers row flagged
-- is_system = true to hang that column's checks on — useTripTravelers.ts filters
-- these out so they never appear as a "named traveler" in Budget or the Travelers
-- editor; this migration only adds the column, nothing writes a system row yet.
--
-- RLS on both new tables uses can_access_trip(trip_id, 'viewer'|'editor') — the
-- CURRENT live pattern (see 20261208090000_switch_trip_policies_to_can_access_trip,
-- already applied) that every other trip child table already uses, not the older
-- organizer_id = auth.uid() EXISTS pattern.

alter table public.trip_travelers
  add column is_system boolean not null default false;

create table public.packing_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  label text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint packing_items_trip_id_id_unique unique (trip_id, id),
  constraint packing_items_label_not_blank check (length(btrim(label)) > 0),
  constraint packing_items_label_length check (char_length(label) <= 120),
  constraint packing_items_note_length check (note is null or char_length(note) <= 300)
);

create index packing_items_trip_id_idx on public.packing_items using btree (trip_id);

create trigger packing_items_set_updated_at
  before update on public.packing_items
  for each row execute function public.set_updated_at();

create table public.packing_item_checks (
  item_id uuid not null,
  trip_id uuid not null,
  traveler_id uuid not null,
  created_at timestamptz not null default now(),
  constraint packing_item_checks_pkey primary key (item_id, traveler_id),
  constraint packing_item_checks_item_fkey
    foreign key (trip_id, item_id) references public.packing_items (trip_id, id) on delete cascade,
  constraint packing_item_checks_traveler_fkey
    foreign key (trip_id, traveler_id) references public.trip_travelers (trip_id, id) on delete cascade
);

create index packing_item_checks_trip_id_idx on public.packing_item_checks using btree (trip_id);

alter table public.packing_items enable row level security;
alter table public.packing_item_checks enable row level security;

create policy packing_items_select_own on public.packing_items
  for select using (can_access_trip(trip_id, 'viewer'));
create policy packing_items_insert_own on public.packing_items
  for insert with check (can_access_trip(trip_id, 'editor'));
create policy packing_items_update_own on public.packing_items
  for update using (can_access_trip(trip_id, 'editor')) with check (can_access_trip(trip_id, 'editor'));
create policy packing_items_delete_own on public.packing_items
  for delete using (can_access_trip(trip_id, 'editor'));

create policy packing_item_checks_select_own on public.packing_item_checks
  for select using (can_access_trip(trip_id, 'viewer'));
create policy packing_item_checks_insert_own on public.packing_item_checks
  for insert with check (can_access_trip(trip_id, 'editor'));
create policy packing_item_checks_delete_own on public.packing_item_checks
  for delete using (can_access_trip(trip_id, 'editor'));
