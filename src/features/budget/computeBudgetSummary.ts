import { logClientError } from '../../lib/logError'
import type { BudgetCategory } from '../../types/budgetCategory'
import type { PriceBasis, Reservation, ReservationType } from '../../types/reservation'
import type { SouvenirItem } from '../../types/souvenirItem'

export interface BudgetCategoryTotal {
  type: ReservationType
  /**
   * TABI-270: this category's GROUP cost — a 'group'-basis reservation (Stay by
   * default) contributes its raw price, a 'per_person'-basis one contributes
   * price × travelerCount (see resolvePriceBasis / groupCost). At travelerCount=1
   * this is always the raw sum of entered prices, byte-for-byte the pre-TABI-270
   * figure.
   */
  total: number
  count: number
  pricedCount: number
  /** This category's group cost ÷ traveler count (the per-person average) — null unless there's more than 1 traveler. */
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
  /**
   * TABI-270: the RAW (per-person, un-multiplied) sum of manual category amounts —
   * kept this way deliberately because computeTravelerBudgetSummary needs exactly
   * this figure for its flat per-traveler base (a manual category is "entered per
   * person", so each traveler's share is the full raw amount, never divided). The
   * manual categories' own contribution to the GROUP total (amount × travelerCount)
   * is folded into `total` below but has no separate field of its own.
   */
  manualTotal: number
  /** Souvenirs checklist folded into the budget as its own category (TABI merge) — every item counts toward `total`, checked or not, and is never divided or multiplied by traveler count (a souvenir is a personal purchase, its group cost is the amount once). */
  souvenirs: BudgetSouvenirsTotal
  /**
   * TABI-270: the GROUP TOTAL G — the real cost for the whole group, not a ledger.
   * Sum of every reservation's group cost (see groupCost: 'group' basis = raw
   * price, 'per_person' basis = price × travelerCount) + every manual category's
   * group cost (amount × travelerCount) + every souvenir's amount once (assigned
   * or not). At travelerCount=1 this is always the old raw-registry sum.
   */
  total: number
  /** The per-person AVERAGE — total ÷ travelerCount. Null unless there's more than 1 traveler. */
  totalPerPerson: number | null
  count: number
  pricedCount: number
  /** TABI-270: sum of the GROUP cost of every paid reservation (see isReservationPaid) plus every checked souvenir's amount once. Manual categories are estimates, never payable — never counted here. Checking "Paid" on a per-person amount settles it for every traveler (its full group cost, price × travelerCount). */
  paidSoFar: number
  /** total − paidSoFar, by construction — the three Budget headline numbers always add up. */
  remainingToPay: number
  /** remainingToPay ÷ travelerCount — a plain average, same division as totalPerPerson. Null unless there's more than 1 traveler. */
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
 * TABI-270: the GROUP cost of one priced reservation — the single place that
 * applies decision #04/12. 'group' basis (Stay by default) costs the group
 * exactly its entered price; 'per_person' basis costs the group price ×
 * travelerCount (every traveler owes that amount). At travelerCount=1 both
 * branches collapse to the raw price, so this is always a no-op there.
 */
function groupCost(reservation: Pick<Reservation, 'type' | 'price_basis' | 'price_amount'>, travelerCount: number): number {
  return resolvePriceBasis(reservation) === 'group' ? reservation.price_amount! : reservation.price_amount! * travelerCount
}

/** A category's (or the "other" bucket's) GROUP cost ÷ travelerCount — a plain average, null below 2 travelers. */
function categoryPerPersonTotal(groupCostTotal: number, travelerCount: number): number | null {
  return travelerCount > 1 ? groupCostTotal / travelerCount : null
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
    const { pricedCount, summable } = summarizePriced(items, tripCurrency, 'computeBudgetSummary')
    const groupCostTotal = summable.reduce((sum, reservation) => sum + groupCost(reservation, travelerCount), 0)
    const category: BudgetCategoryTotal = {
      type,
      total: groupCostTotal,
      count: items.length,
      pricedCount,
      perPersonTotal: categoryPerPersonTotal(groupCostTotal, travelerCount),
    }
    return { category, summable }
  })
  const categories = categoryBreakdowns.map(({ category }) => category)

  // Anything not in categoryOrder (a future type the Budget UI hasn't caught up to
  // yet) still has to be counted, never dropped — tracked separately since it has no
  // real ReservationType to label/icon it as a `categories` entry.
  const categorizedTypes = new Set(categoryOrder)
  const otherItems = reservations.filter((reservation) => !categorizedTypes.has(reservation.type))
  const { pricedCount: otherPricedCount, summable: otherSummable } = summarizePriced(
    otherItems,
    tripCurrency,
    'computeBudgetSummary (other)',
  )
  const otherGroupCostTotal = otherSummable.reduce((sum, reservation) => sum + groupCost(reservation, travelerCount), 0)
  const other: BudgetOtherTotal = { total: otherGroupCostTotal, count: otherItems.length, pricedCount: otherPricedCount }

  // Raw (per-person) sum — deliberately NOT multiplied by travelerCount here; see
  // the manualTotal field doc. Its group-cost contribution is manualTotal × travelerCount.
  const manualTotal = budgetCategories.reduce((sum, category) => sum + category.amount, 0)
  const manualGroupCost = manualTotal * travelerCount
  const reservationsGroupCostTotal = categories.reduce((sum, category) => sum + category.total, 0) + other.total

  // Every souvenir counts toward the budget regardless of checked state — it's a
  // planned budget, not a spent-so-far ledger — and an empty amount counts as
  // nothing rather than being coerced to 0 by a default (decisions #4/#6). A
  // souvenir's group cost is its amount once, assigned or not (decision #04/12).
  const souvenirsTotal = souvenirItems.reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const souvenirs: BudgetSouvenirsTotal = {
    total: souvenirsTotal,
    count: souvenirItems.length,
    checkedCount: souvenirItems.filter((item) => item.is_checked).length,
  }

  const total = reservationsGroupCostTotal + manualGroupCost + souvenirsTotal

  // TABI-268/270: a checked souvenir counts as paid in full (souvenirs are never
  // divided or multiplied, paid or not) — manual categories are estimates, never
  // payable, so they never contribute to paidSoFar and always land fully in
  // remainingToPay/remainingPerPerson. A paid reservation counts its full GROUP
  // cost (see groupCost) — checking "Paid" on a per-person amount settles it for
  // every traveler at once (decision #04/12).
  const allSummable = [...categoryBreakdowns.flatMap(({ summable }) => summable), ...otherSummable]
  const paidReservationsGroupCost = allSummable
    .filter((reservation) => isReservationPaid(reservation))
    .reduce((sum, reservation) => sum + groupCost(reservation, travelerCount), 0)
  const paidSouvenirsTotal = souvenirItems
    .filter((item) => item.is_checked)
    .reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const paidSoFar = paidReservationsGroupCost + paidSouvenirsTotal
  const remainingToPay = total - paidSoFar

  return {
    categories,
    other,
    manualTotal,
    souvenirs,
    total,
    totalPerPerson: travelerCount > 1 ? total / travelerCount : null,
    count: reservations.length,
    pricedCount: categories.reduce((sum, category) => sum + category.pricedCount, 0) + other.pricedCount,
    paidSoFar,
    remainingToPay,
    // Plain average, same division as totalPerPerson (TABI-270 collapses the old
    // basis-by-basis remaining split into this single division).
    remainingPerPerson: travelerCount > 1 ? remainingToPay / travelerCount : null,
  }
}
