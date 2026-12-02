import { logClientError } from '../../lib/logError'
import type { BudgetCategory } from '../../types/budgetCategory'
import type { PriceBasis, Reservation, ReservationType } from '../../types/reservation'
import type { SouvenirItem } from '../../types/souvenirItem'

export interface BudgetCategoryTotal {
  type: ReservationType
  total: number
  count: number
  pricedCount: number
  /** The group-basis slice of this category's total ÷ traveler count — null unless there's more than 1 traveler and at least one reservation here resolves to 'group' (see resolvePriceBasis). */
  perPersonTotal: number | null
}

export interface BudgetSouvenirsTotal {
  total: number
  count: number
  checkedCount: number
}

export interface BudgetOtherTotal {
  total: number
  count: number
  pricedCount: number
}

export interface BudgetSummary {
  categories: BudgetCategoryTotal[]
  /**
   * Reservations whose type isn't in categoryOrder — a future ReservationType the
   * Budget UI hasn't been updated for yet. Always empty today (every real type has a
   * category), but `total`/`pricedCount`/the per-traveler base all fold this in so a
   * forgotten category can never silently vanish from the numbers the way a priced
   * Meal once did before 'meal' was added to categoryOrder.
   */
  other: BudgetOtherTotal
  manualTotal: number
  /** Souvenirs checklist folded into the budget as its own category (TABI merge) — every item counts toward `total`, checked or not, and is never divided by traveler count. */
  souvenirs: BudgetSouvenirsTotal
  total: number
  /** Grand total with every group-basis reservation divided by traveler count (see resolvePriceBasis) — stay defaults to group, everything else to per_person. Null unless there's more than 1 traveler. */
  totalPerPerson: number | null
  count: number
  pricedCount: number
  /** TABI-268: sum of every payable reservation counted as paid (see isReservationPaid) plus every checked souvenir. Manual categories are estimates, never payable — never counted here. */
  paidSoFar: number
  /** total − paidSoFar, by construction — the three Budget headline numbers always add up. */
  remainingToPay: number
  /**
   * NOT remainingToPay ÷ travelerCount: division by traveler count applies only to what's
   * still owed, category by category/basis by basis — a Stay already paid in full
   * contributes 0 here even though it's a group-basis category. Null unless there's more
   * than 1 traveler.
   */
  remainingPerPerson: number | null
}

const categoryOrder: ReservationType[] = ['stay', 'transport', 'activity', 'meal']

/** A reservation type's own default basis when price_basis is NULL — stay: group (a shared room), everything else: per_person (assumed already entered per person). Exported so the Add/Detail forms can show this default before price_basis is set, without needing a full reservation object. */
export function defaultPriceBasisForType(type: ReservationType): PriceBasis {
  return type === 'stay' ? 'group' : 'per_person'
}

/**
 * TABI-265: the ONE place that resolves whether a reservation's price is shared
 * (divided by traveler count) or already entered per person. A NULL price_basis
 * falls back to the reservation's own type default (see defaultPriceBasisForType)
 * — exactly the rule isDividedByTravelerCount used to hardcode by type alone.
 * Every other function in this file reads this instead of checking `type` directly.
 */
export function resolvePriceBasis(reservation: Pick<Reservation, 'type' | 'price_basis'>): PriceBasis {
  return reservation.price_basis ?? defaultPriceBasisForType(reservation.type)
}

/**
 * TABI-268: a reservation counts as paid only when explicitly marked AND its status
 * isn't (back to) to_book — a reservation not yet actually booked can't be "paid"
 * even if paid_at was set earlier and never explicitly cleared (it's kept, per the
 * "never erase silently" rule — this is a read-time check, not a write-time guarantee).
 */
export function isReservationPaid(reservation: Pick<Reservation, 'status' | 'paid_at'>): boolean {
  return reservation.paid_at != null && reservation.status !== 'to_book'
}

// Summary math assumes single-currency reservations (price_currency is force-set to
// trip.currency at save time). Guard it anyway so a future save-path change can't
// silently mis-sum mixed currencies.
function summarizePriced(
  items: Reservation[],
  tripCurrency: string | undefined,
  logContext: string,
): { total: number; pricedCount: number; summable: Reservation[] } {
  const priced = items.filter((reservation) => reservation.price_amount != null)
  const summable = priced.filter((reservation) => {
    const mismatched = tripCurrency != null && reservation.price_currency !== tripCurrency
    if (mismatched) {
      logClientError(
        logContext,
        new Error(
          `Reservation ${reservation.id} has price_currency "${reservation.price_currency}", expected trip currency "${tripCurrency}" — excluded from budget total`,
        ),
      )
    }
    return !mismatched
  })
  return {
    total: summable.reduce((sum, reservation) => sum + reservation.price_amount!, 0),
    pricedCount: priced.length,
    summable,
  }
}

/**
 * A category's "per person" sub-caption. When no reservation in it has an explicit
 * price_basis, this is BYTE-FOR-BYTE the pre-TABI-265 formula (only `stay` ever
 * divided, unconditionally — including the total=0 case, which divides to exactly
 * 0, not null) so the strict no-change guarantee holds. Once any reservation here
 * has an explicit basis, it switches to summing only the group-basis slice.
 */
function categoryPerPersonTotal(
  type: ReservationType,
  summable: Reservation[],
  total: number,
  travelerCount: number,
): number | null {
  if (travelerCount <= 1) return null
  const hasExplicitBasis = summable.some((reservation) => reservation.price_basis != null)
  if (!hasExplicitBasis) {
    return type === 'stay' ? total / travelerCount : null
  }
  const groupTotal = summable.reduce(
    (sum, reservation) => sum + (resolvePriceBasis(reservation) === 'group' ? reservation.price_amount! : 0),
    0,
  )
  return groupTotal > 0 ? groupTotal / travelerCount : null
}

export function computeBudgetSummary(
  reservations: Reservation[],
  budgetCategories: BudgetCategory[] = [],
  travelerCount = 1,
  tripCurrency?: string,
  souvenirItems: SouvenirItem[] = [],
): BudgetSummary {
  const categoryBreakdowns = categoryOrder.map((type) => {
    const items = reservations.filter((reservation) => reservation.type === type)
    const { total, pricedCount, summable } = summarizePriced(items, tripCurrency, 'computeBudgetSummary')
    const category: BudgetCategoryTotal = {
      type,
      total,
      count: items.length,
      pricedCount,
      perPersonTotal: categoryPerPersonTotal(type, summable, total, travelerCount),
    }
    return { category, summable }
  })
  const categories = categoryBreakdowns.map(({ category }) => category)

  // Anything not in categoryOrder (a future type the Budget UI hasn't caught up to
  // yet) still has to be counted, never dropped — tracked separately since it has no
  // real ReservationType to label/icon it as a `categories` entry.
  const categorizedTypes = new Set(categoryOrder)
  const otherItems = reservations.filter((reservation) => !categorizedTypes.has(reservation.type))
  const { total: otherTotal, pricedCount: otherPricedCount, summable: otherSummable } = summarizePriced(
    otherItems,
    tripCurrency,
    'computeBudgetSummary (other)',
  )
  const other: BudgetOtherTotal = { total: otherTotal, count: otherItems.length, pricedCount: otherPricedCount }

  const manualTotal = budgetCategories.reduce((sum, category) => sum + category.amount, 0)
  const reservationsTotal = categories.reduce((sum, category) => sum + category.total, 0) + other.total
  const reservationsTotalPerPerson =
    categories.reduce((sum, category) => sum + (category.perPersonTotal ?? category.total), 0) + other.total

  // Every souvenir counts toward the budget regardless of checked state — it's a
  // planned budget, not a spent-so-far ledger — and an empty amount counts as
  // nothing rather than being coerced to 0 by a default (decisions #4/#6).
  const souvenirsTotal = souvenirItems.reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const souvenirs: BudgetSouvenirsTotal = {
    total: souvenirsTotal,
    count: souvenirItems.length,
    checkedCount: souvenirItems.filter((item) => item.is_checked).length,
  }

  const total = reservationsTotal + manualTotal + souvenirsTotal

  // TABI-268: a checked souvenir counts as paid in full (souvenirs are never divided,
  // paid or not) — manual categories are estimates, never payable, so they never
  // contribute to paidSoFar and always land fully in remainingToPay/remainingPerPerson.
  const allSummable = [...categoryBreakdowns.flatMap(({ summable }) => summable), ...otherSummable]
  const paidReservationsTotal = allSummable
    .filter((reservation) => isReservationPaid(reservation))
    .reduce((sum, reservation) => sum + reservation.price_amount!, 0)
  const paidSouvenirsTotal = souvenirItems
    .filter((item) => item.is_checked)
    .reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const paidSoFar = paidReservationsTotal + paidSouvenirsTotal
  const remainingToPay = total - paidSoFar

  // Remaining per person: division by traveler count applies only to what's still
  // owed — a paid reservation contributes 0 here regardless of its basis. NOT
  // remainingToPay ÷ travelerCount (see the worked examples in the unit tests).
  const unpaid = allSummable.filter((reservation) => !isReservationPaid(reservation))
  const remainingGroupTotal = unpaid
    .filter((reservation) => resolvePriceBasis(reservation) === 'group')
    .reduce((sum, reservation) => sum + reservation.price_amount!, 0)
  const remainingFlatTotal = unpaid
    .filter((reservation) => resolvePriceBasis(reservation) !== 'group')
    .reduce((sum, reservation) => sum + reservation.price_amount!, 0)
  const remainingSouvenirsTotal = souvenirItems
    .filter((item) => !item.is_checked)
    .reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const remainingPerPerson =
    travelerCount > 1 ? remainingGroupTotal / travelerCount + remainingFlatTotal + remainingSouvenirsTotal + manualTotal : null

  return {
    categories,
    other,
    manualTotal,
    souvenirs,
    total,
    // Souvenirs are never split by traveler count (decision #5), unlike group-basis reservations.
    totalPerPerson: travelerCount > 1 ? reservationsTotalPerPerson + manualTotal + souvenirsTotal : null,
    count: reservations.length,
    pricedCount: categories.reduce((sum, category) => sum + category.pricedCount, 0) + other.pricedCount,
    paidSoFar,
    remainingToPay,
    remainingPerPerson,
  }
}
