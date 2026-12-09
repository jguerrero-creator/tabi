import { test } from 'node:test'
import assert from 'node:assert'
import { computePackingCounters } from '../../src/features/packing/computePackingCounters.ts'
import type { PackingItemCheck } from '../../src/types/packingItemCheck.ts'

function check(itemId: string, travelerId: string): PackingItemCheck {
  return { item_id: itemId, trip_id: 'trip-1', traveler_id: travelerId, created_at: '2026-01-01T00:00:00Z' }
}

test('every traveler column shares the same total (the trip\'s item count)', () => {
  const counters = computePackingCounters(5, [], ['alice', 'bob'])
  assert.equal(counters.alice.total, 5)
  assert.equal(counters.bob.total, 5)
})

test('packed count only reflects that traveler\'s own checks', () => {
  const checks = [check('item-1', 'alice'), check('item-2', 'alice'), check('item-1', 'bob')]
  const counters = computePackingCounters(3, checks, ['alice', 'bob'])
  assert.equal(counters.alice.packed, 2)
  assert.equal(counters.bob.packed, 1)
})

test('a check for a traveler not in the requested column list is ignored (e.g. a removed traveler, before cascade deletes catch up)', () => {
  const checks = [check('item-1', 'alice'), check('item-1', 'carol')]
  const counters = computePackingCounters(1, checks, ['alice'])
  assert.deepEqual(Object.keys(counters), ['alice'])
  assert.equal(counters.alice.packed, 1)
})

test('no items and no travelers returns an empty counters map', () => {
  assert.deepEqual(computePackingCounters(0, [], []), {})
})
