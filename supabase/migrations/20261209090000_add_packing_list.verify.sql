-- Verification script for 20261209090000_add_packing_list.sql.
--
-- Proves every new constraint and RLS policy via DO blocks, each catching its own
-- expected failure in a nested subtransaction (so one expected violation doesn't
-- abort the run) and RAISE NOTICE-ing a pass/fail line. Ends in ROLLBACK, so
-- nothing it does is ever persisted -- safe to run as-is, any number of times,
-- against the real database, without touching any real trip's data. All setup
-- (trip, travelers, items, checks) is created fresh inside this same transaction.
--
-- The only pre-existing row this touches is impersonating auth.uid() as the
-- project owner (Julian's own account, b764fcd9-5623-4b40-a995-e30a88fc0146) --
-- purely so the throwaway trip's organizer_id/trip_members FK to auth.users has a
-- real row to point at. No read or write ever targets that user's real trips or
-- reservations.

begin;

do $$
declare
  v_owner uuid := 'b764fcd9-5623-4b40-a995-e30a88fc0146';
  v_stranger uuid := gen_random_uuid();
  v_trip uuid;
  v_item uuid;
  v_alice uuid;
  v_bob uuid;
  v_count int;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  insert into public.trips (organizer_id, name, currency, traveler_count)
  values (v_owner, '__packing_verify_throwaway__', 'USD', 1)
  returning id into v_trip;

  select count(*) into v_count from public.trip_members where trip_id = v_trip and user_id = v_owner and role = 'owner';
  if v_count <> 1 then
    raise exception 'setup: expected an owner trip_members row to be auto-created, got %', v_count;
  end if;
  raise notice 'PASS: owning trip_members row auto-created for the throwaway trip';

  -- Happy path: valid label, no note.
  insert into public.packing_items (trip_id, label) values (v_trip, 'Passport') returning id into v_item;
  raise notice 'PASS: happy-path insert (valid label, no note) succeeded';

  -- label: blank / whitespace-only rejected.
  begin
    insert into public.packing_items (trip_id, label) values (v_trip, '   ');
    raise exception 'FAIL: whitespace-only label was accepted';
  exception when check_violation then
    raise notice 'PASS: whitespace-only label rejected (packing_items_label_not_blank)';
  end;

  -- label: exactly 120 chars accepted, 121 rejected.
  insert into public.packing_items (trip_id, label) values (v_trip, repeat('x', 120));
  raise notice 'PASS: 120-char label accepted at the boundary';
  begin
    insert into public.packing_items (trip_id, label) values (v_trip, repeat('x', 121));
    raise exception 'FAIL: 121-char label was accepted';
  exception when check_violation then
    raise notice 'PASS: 121-char label rejected (packing_items_label_length)';
  end;

  -- note: exactly 300 chars accepted, 301 rejected, null always fine.
  update public.packing_items set note = repeat('n', 300) where id = v_item;
  raise notice 'PASS: 300-char note accepted at the boundary';
  begin
    update public.packing_items set note = repeat('n', 301) where id = v_item;
    raise exception 'FAIL: 301-char note was accepted';
  exception when check_violation then
    raise notice 'PASS: 301-char note rejected (packing_items_note_length)';
  end;
  update public.packing_items set note = null where id = v_item;
  raise notice 'PASS: note can be cleared back to null';

  -- Two named travelers + the is_system escape hatch for the 0-named-traveler case.
  insert into public.trip_travelers (trip_id, name) values (v_trip, 'Alice') returning id into v_alice;
  insert into public.trip_travelers (trip_id, name) values (v_trip, 'Bob') returning id into v_bob;
  insert into public.trip_travelers (trip_id, name, is_system) values (v_trip, '__packing_only__', true);
  select count(*) into v_count from public.trip_travelers where trip_id = v_trip and is_system = false;
  if v_count <> 2 then
    raise exception 'FAIL: expected exactly 2 non-system travelers, got %', v_count;
  end if;
  raise notice 'PASS: is_system row exists alongside 2 named travelers, and is excluded by an is_system = false filter (what useTripTravelers.ts now queries)';

  -- Checking an item for a traveler = inserting a row; re-checking the same pair is
  -- rejected by the PK (the app toggles via delete-then-nothing, never a duplicate insert).
  insert into public.packing_item_checks (item_id, trip_id, traveler_id) values (v_item, v_trip, v_alice);
  raise notice 'PASS: checking Passport for Alice succeeded';
  begin
    insert into public.packing_item_checks (item_id, trip_id, traveler_id) values (v_item, v_trip, v_alice);
    raise exception 'FAIL: duplicate (item, traveler) check was accepted';
  exception when unique_violation then
    raise notice 'PASS: duplicate check rejected (packing_item_checks_pkey)';
  end;
  insert into public.packing_item_checks (item_id, trip_id, traveler_id) values (v_item, v_trip, v_bob);

  -- Deleting a traveler cascades away only their own check, never the other's.
  delete from public.trip_travelers where id = v_alice;
  select count(*) into v_count from public.packing_item_checks where item_id = v_item and traveler_id = v_alice;
  if v_count <> 0 then
    raise exception 'FAIL: Alice''s check row survived deleting Alice';
  end if;
  select count(*) into v_count from public.packing_item_checks where item_id = v_item and traveler_id = v_bob;
  if v_count <> 1 then
    raise exception 'FAIL: Bob''s check row was wrongly removed by deleting Alice';
  end if;
  raise notice 'PASS: deleting a traveler cascades away exactly their own check row, no orphan, no collateral damage';

  -- Deleting the item cascades away every remaining check for it.
  delete from public.packing_items where id = v_item;
  select count(*) into v_count from public.packing_item_checks where item_id = v_item;
  if v_count <> 0 then
    raise exception 'FAIL: a check row survived deleting its packing_item';
  end if;
  raise notice 'PASS: deleting an item cascades away every check for it, no orphan';

  -- RLS: a user with no trip_members row for this trip sees nothing and can insert nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', v_stranger, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.packing_items where trip_id = v_trip;
  if v_count <> 0 then
    raise exception 'FAIL: a non-member could see packing_items for this trip';
  end if;
  raise notice 'PASS: a non-member''s SELECT on packing_items returns 0 rows for this trip';
  begin
    insert into public.packing_items (trip_id, label) values (v_trip, 'Should be rejected');
    raise exception 'FAIL: a non-member could insert into packing_items';
  exception when insufficient_privilege then
    raise notice 'PASS: a non-member''s INSERT into packing_items is rejected by RLS';
  end;

  raise notice 'ALL PACKING LIST PROOFS PASSED';
end $$;

rollback; -- nothing above this line is ever persisted.
