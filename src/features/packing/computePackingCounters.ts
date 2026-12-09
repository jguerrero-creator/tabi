import type { PackingItemCheck } from '../../types/packingItemCheck'

export interface PackingCounter {
  packed: number
  total: number
}

/**
 * "packed/total" counter per traveler column (TABI packing list) — every column
 * shares the same denominator (every item on the trip); only the packed count
 * (how many of those items this traveler has checked) varies per traveler.
 */
export function computePackingCounters(
  itemCount: number,
  checks: PackingItemCheck[],
  travelerIds: string[],
): Record<string, PackingCounter> {
  const counters: Record<string, PackingCounter> = {}
  for (const travelerId of travelerIds) {
    counters[travelerId] = { packed: 0, total: itemCount }
  }
  for (const check of checks) {
    if (counters[check.traveler_id]) {
      counters[check.traveler_id].packed += 1
    }
  }
  return counters
}
