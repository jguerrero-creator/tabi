import { currencyMinorUnitStep } from '../../lib/currency'
import type { Reservation } from '../../types/reservation'
import type { SouvenirItem } from '../../types/souvenirItem'
import type { TripTraveler } from '../../types/tripTraveler'
import { resolvePriceBasis } from './computeBudgetSummary'

export interface TravelerBudgetTotal {
  travelerId: string
  name: string
  total: number
}

/**
 * TABI-263 Steps C+B', restructured for TABI-265 (per-reservation price_basis,
 * not a per-category rule) — only meaningful with 2+ NAMED travelers (fewer than
 * that, this returns null and nothing in Budget changes from today's output, by
 * design: the "no change" guarantee).
 *
 * For every named traveler: total = their share of every group-basis reservation
 * (see resolvePriceBasis — stay defaults to group, everything else to per_person)
 * + every per_person-basis reservation in full + manual budget IN FULL (already
 * entered per person, decision #28/08 confirmed 08/11) + souvenirs assigned to
 * them IN FULL + their equal share of UNASSIGNED souvenirs. Assigning a souvenir
 * therefore moves money between travelers without changing the group total — the
 * sum of every traveler's total (effectiveN of them, including any unnamed
 * "slot") always equals effectiveN × the shared group-basis base plus every
 * souvenir's amount, named or not.
 *
 * Works reservation by reservation (not category totals) because price_basis is
 * set per reservation — two Transport legs can resolve differently, which a
 * single per-category total could never represent. No "remaining to pay" per
 * traveler in this version (TABI-268) — would require knowing WHO paid.
 *
 * effectiveN can exceed the number of NAMED travelers (Step A's reconciliation:
 * the stored traveler_count is a floor, names are optional labels on top of it).
 * When that happens, the unnamed slot's share of the group-basis pool and the
 * unassigned-souvenir pool is still computed (so the math stays correct) but is
 * never displayed — there is no row for a traveler with no name.
 */
export function computeTravelerBudgetSummary(
  reservations: Reservation[],
  manualTotal: number,
  souvenirItems: SouvenirItem[],
  namedTravelers: TripTraveler[],
  storedTravelerCount: number,
  tripCurrency?: string,
): TravelerBudgetTotal[] | null {
  if (namedTravelers.length < 2) return null

  const effectiveN = Math.max(storedTravelerCount, namedTravelers.length)
  const minorUnitStep = currencyMinorUnitStep(tripCurrency ?? '')

  // Currency mismatches are already logged by computeBudgetSummary on the same data in the
  // same render — silently excluding here (not re-logging) avoids double-reporting one bug.
  const priced = reservations.filter(
    (reservation) => reservation.price_amount != null && (tripCurrency == null || reservation.price_currency === tripCurrency),
  )
  const dividedTotal = priced
    .filter((reservation) => resolvePriceBasis(reservation) === 'group')
    .reduce((sum, reservation) => sum + reservation.price_amount!, 0)
  const flatBase =
    priced
      .filter((reservation) => resolvePriceBasis(reservation) !== 'group')
      .reduce((sum, reservation) => sum + reservation.price_amount!, 0) + manualTotal

  const dividedShares = splitEqually(dividedTotal, effectiveN, minorUnitStep)

  const assignedByTraveler = new Map<string, number>()
  let unassignedTotal = 0
  for (const item of souvenirItems) {
    const amount = item.amount ?? 0
    if (item.traveler_id) {
      assignedByTraveler.set(item.traveler_id, (assignedByTraveler.get(item.traveler_id) ?? 0) + amount)
    } else {
      unassignedTotal += amount
    }
  }
  const unassignedShares = splitEqually(unassignedTotal, effectiveN, minorUnitStep)

  // Named travelers occupy the first slots (in their stored position order) of the
  // effectiveN-length share arrays — any extra unnamed slot, when effectiveN exceeds
  // the number of names, is always last and therefore never displayed.
  return namedTravelers.map((traveler, index) => ({
    travelerId: traveler.id,
    name: traveler.name,
    total: dividedShares[index] + flatBase + (assignedByTraveler.get(traveler.id) ?? 0) + unassignedShares[index],
  }))
}

/**
 * Splits `total` into `count` equal shares in the currency's minor unit via the
 * largest-remainder method. Every share is mathematically identical before
 * rounding (an equal split of one pool), so "largest remainder" reduces to:
 * floor each share, then hand the leftover minor units one each to the first
 * `remainder` recipients, in order — stable between renders, matches Step A's
 * own "first in the list" rounding convention (Q7).
 */
function splitEqually(total: number, count: number, minorUnitStep: number): number[] {
  if (count <= 0) return []
  const totalMinorUnits = Math.round(total / minorUnitStep)
  const baseShareMinorUnits = Math.floor(totalMinorUnits / count)
  const remainder = totalMinorUnits - baseShareMinorUnits * count
  return Array.from({ length: count }, (_, index) => (baseShareMinorUnits + (index < remainder ? 1 : 0)) * minorUnitStep)
}
