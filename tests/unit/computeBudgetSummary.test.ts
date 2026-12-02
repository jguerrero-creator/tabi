import { test } from 'node:test'
import assert from 'node:assert'
import { computeBudgetSummary, isReservationPaid, resolvePriceBasis } from '../../src/features/budget/computeBudgetSummary.ts'
import { computeTravelerBudgetSummary } from '../../src/features/budget/computeTravelerBudgetSummary.ts'

// Step 6 (Meal plan — the Budget). Meal joins categoryOrder (Stay/Transport/Activity/Meal),
// never divided by traveler count (isDividedByTravelerCount stays Stay-only). Also covers the
// "Other" bucket: total/pricedCount/the per-traveler base must be computed over ALL
// reservations, so a reservation type Budget hasn't caught up to yet is never silently
// dropped — it was, before this ticket (a lone priced Meal showed "Total entered so far:
// $0.00" and "0 of 1 reservations have a price entered", because `total`/`pricedCount` only
// summed `categoryOrder`-derived categories while `count` was already reservations.length).

let reservationSeq = 0
function makeReservation(
  type: string,
  priceAmount: number | null,
  currency = 'USD',
  opts: { status?: 'booked' | 'to_book' | 'decide_later'; priceBasis?: 'per_person' | 'group' | null; paidAt?: string | null } = {},
) {
  reservationSeq += 1
  return {
    id: `r${reservationSeq}`,
    trip_id: 't1',
    type,
    status: opts.status ?? 'booked',
    name: `Reservation ${reservationSeq}`,
    price_amount: priceAmount,
    price_currency: priceAmount != null ? currency : null,
    price_basis: opts.priceBasis ?? null,
    paid_at: opts.paidAt ?? null,
  } as unknown as Parameters<typeof computeBudgetSummary>[0][number]
}

function paid(reservation: ReturnType<typeof makeReservation>): ReturnType<typeof makeReservation> {
  return { ...reservation, paid_at: '2026-01-01T00:00:00.000Z' }
}

function makeSouvenir(amount: number | null, isChecked: boolean) {
  return {
    id: `sv${Math.random()}`,
    trip_id: 't1',
    label: 'Souvenir',
    amount,
    is_checked: isChecked,
    recipient: null,
    traveler_id: null,
  } as unknown as Parameters<typeof computeBudgetSummary>[4][number]
}

function makeManualCategory(amount: number) {
  return { id: 'm1', trip_id: 't1', label: 'Manual', amount, created_at: '', updated_at: '' } as unknown as Parameters<
    typeof computeBudgetSummary
  >[1][number]
}

function makeTraveler(id: string, name: string, position: number) {
  return {
    id,
    trip_id: 't1',
    name,
    position,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  } as unknown as Parameters<typeof computeTravelerBudgetSummary>[2][number]
}

test('a priced Meal lands in the Meals category, counts toward the total, and toward the priced counter', () => {
  const reservations = [makeReservation('stay', 100), makeReservation('meal', 40)]
  const summary = computeBudgetSummary(reservations, [], 1, 'USD', [])

  const meals = summary.categories.find((c) => c.type === 'meal')!
  assert.equal(meals.total, 40)
  assert.equal(meals.count, 1)
  assert.equal(meals.pricedCount, 1)
  assert.equal(meals.perPersonTotal, null) // never divided, unlike Stay

  assert.equal(summary.total, 140)
  assert.equal(summary.count, 2)
  assert.equal(summary.pricedCount, 2) // both priced — not "0 of 1" / "1 of 2" undercounted
})

test('a checklist Meal with no price counts toward count but not pricedCount, same as a checklist Activity', () => {
  const reservations = [makeReservation('meal', null)]
  const summary = computeBudgetSummary(reservations, [], 1, 'USD', [])

  const meals = summary.categories.find((c) => c.type === 'meal')!
  assert.equal(meals.count, 1)
  assert.equal(meals.pricedCount, 0)
  assert.equal(summary.count, 1)
  assert.equal(summary.pricedCount, 0)
})

test('the Meal total flows into every named traveler\'s flat (non-divided) base, like Transport/Activity', () => {
  const reservations = [makeReservation('stay', 200), makeReservation('meal', 60)]
  const alice = makeTraveler('a', 'Alice', 0)
  const bob = makeTraveler('b', 'Bob', 1)

  const result = computeTravelerBudgetSummary(reservations, 0, [], [alice, bob], 2, 'USD')!

  const stayShare = 200 / 2 // 100, divided
  // Meal (60) is flat, entered per person already — each traveler gets the full 60,
  // not half of it, exactly like Transport/Activity.
  assert.equal(result.find((t) => t.travelerId === 'a')!.total, stayShare + 60)
  assert.equal(result.find((t) => t.travelerId === 'b')!.total, stayShare + 60)
})

test('a trip with no Meal reservations: summary is unchanged from before this ticket (the "no Meals there" guarantee)', () => {
  const reservations = [makeReservation('stay', 100), makeReservation('transport', 50), makeReservation('activity', 20)]
  const summary = computeBudgetSummary(reservations, [], 1, 'USD', [])

  const meals = summary.categories.find((c) => c.type === 'meal')!
  assert.equal(meals.count, 0)
  assert.equal(meals.total, 0)
  assert.equal(summary.other.count, 0)
  assert.equal(summary.other.total, 0)
  assert.equal(summary.total, 170)
  assert.equal(summary.count, 3)
  assert.equal(summary.pricedCount, 3)
})

test('a hypothetical type Budget has never heard of lands in "Other", never silently dropped from the total or the priced counter', () => {
  // Simulates a future ReservationType added to the DB enum before computeBudgetSummary's
  // categoryOrder is updated for it — exactly the gap that produced the original "0 of 1
  // reservations have a price entered" bug for an un-catalogued priced reservation.
  const mysteryReservation = makeReservation('excursion', 75)
  const reservations = [makeReservation('stay', 100), mysteryReservation]
  const summary = computeBudgetSummary(reservations, [], 1, 'USD', [])

  assert.equal(summary.categories.some((c) => (c.type as string) === 'excursion'), false)
  assert.equal(summary.other.count, 1)
  assert.equal(summary.other.total, 75)
  assert.equal(summary.other.pricedCount, 1)

  // The whole point: total and pricedCount cover ALL reservations, this unknown one included.
  assert.equal(summary.total, 175)
  assert.equal(summary.count, 2)
  assert.equal(summary.pricedCount, 2)
})

test('the "Other" total also flows into the per-traveler flat base — an unknown type never vanishes from a named traveler\'s share either', () => {
  const alice = makeTraveler('a', 'Alice', 0)
  const bob = makeTraveler('b', 'Bob', 1)
  const reservations = [makeReservation('stay', 200), makeReservation('excursion', 30)]

  const result = computeTravelerBudgetSummary(reservations, 0, [], [alice, bob], 2, 'USD')!

  const stayShare = 200 / 2
  assert.equal(result.find((t) => t.travelerId === 'a')!.total, stayShare + 30)
  assert.equal(result.find((t) => t.travelerId === 'b')!.total, stayShare + 30)
})

// TABI-265 ("Prix par personne ou pour tous") + TABI-268 ("marquer une dépense comme
// payée"). resolvePriceBasis/isReservationPaid are the two rule functions everything
// else reads. The worked example from TABI-268's "CADRAGE RENDU": 2 travelers; Stay 100
// (group, paid); train 80 (per_person, unpaid); activity 30 (paid); souvenir 20 (checked)
// and 10 (unchecked); manual 50 (never payable). Total 290; paid 150; remaining 140.

test('resolvePriceBasis: NULL falls back to the type default (stay -> group, everything else -> per_person); an explicit value overrides it', () => {
  assert.equal(resolvePriceBasis({ type: 'stay', price_basis: null }), 'group')
  assert.equal(resolvePriceBasis({ type: 'transport', price_basis: null }), 'per_person')
  assert.equal(resolvePriceBasis({ type: 'activity', price_basis: null }), 'per_person')
  assert.equal(resolvePriceBasis({ type: 'meal', price_basis: null }), 'per_person')
  assert.equal(resolvePriceBasis({ type: 'stay', price_basis: 'per_person' }), 'per_person')
  assert.equal(resolvePriceBasis({ type: 'transport', price_basis: 'group' }), 'group')
})

test('isReservationPaid: requires paid_at AND a status other than to_book — paid_at is read, never assumed cleared', () => {
  assert.equal(isReservationPaid({ status: 'booked', paid_at: '2026-01-01T00:00:00.000Z' }), true)
  assert.equal(isReservationPaid({ status: 'decide_later', paid_at: '2026-01-01T00:00:00.000Z' }), true)
  assert.equal(isReservationPaid({ status: 'booked', paid_at: null }), false)
  // paid_at set but status flipped back to to_book: the value is kept (not cleared), but
  // doesn't count as paid while the status says to_book.
  assert.equal(isReservationPaid({ status: 'to_book', paid_at: '2026-01-01T00:00:00.000Z' }), false)
})

test('worked example: Stay 100 paid (group), train 80 unpaid (per_person), activity 30 paid, souvenirs 20 checked + 10 unchecked, manual 50 -> total 290, paid 150, remaining 140', () => {
  const reservations = [
    paid(makeReservation('stay', 100, 'USD', { priceBasis: 'group' })),
    makeReservation('transport', 80, 'USD', { priceBasis: 'per_person' }),
    paid(makeReservation('activity', 30)),
  ]
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const manual = [makeManualCategory(50)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'USD', souvenirs)

  assert.equal(summary.total, 290)
  assert.equal(summary.paidSoFar, 150)
  assert.equal(summary.remainingToPay, 140)
  assert.equal(summary.total, summary.paidSoFar + summary.remainingToPay) // the invariant
  assert.equal(summary.remainingPerPerson, 140) // Stay already fully paid -> nothing left to divide
})

test('same example with the Stay UNPAID: remaining jumps to 240, and remaining per person is 190 (50+80+10+50) — NOT 240/2=120', () => {
  const reservations = [
    makeReservation('stay', 100, 'USD', { priceBasis: 'group' }), // unpaid this time
    makeReservation('transport', 80, 'USD', { priceBasis: 'per_person' }),
    paid(makeReservation('activity', 30)),
  ]
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const manual = [makeManualCategory(50)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'USD', souvenirs)

  assert.equal(summary.total, 290)
  assert.equal(summary.paidSoFar, 50) // only the activity + checked souvenir
  assert.equal(summary.remainingToPay, 240)
  assert.equal(summary.total, summary.paidSoFar + summary.remainingToPay)
  assert.equal(summary.remainingPerPerson, 190) // Stay's 100 remaining IS divided: 50 + 80 + 10 + 50
})

test('same example with the train as "group" instead of per_person, unpaid: totals 290/150/140 unchanged, remaining per person drops from 140 to 100 — price_basis changes who owes what, never a group total', () => {
  const reservations = [
    paid(makeReservation('stay', 100, 'USD', { priceBasis: 'group' })),
    makeReservation('transport', 80, 'USD', { priceBasis: 'group' }), // was per_person, now group, still unpaid
    paid(makeReservation('activity', 30)),
  ]
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const manual = [makeManualCategory(50)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'USD', souvenirs)

  assert.equal(summary.total, 290)
  assert.equal(summary.paidSoFar, 150)
  assert.equal(summary.remainingToPay, 140)
  // Only the per-person split changes: the unpaid 80 train now divides (40) instead of
  // counting in full (80) -> 0 (stay, paid) + 40 (train/2) + 0 (activity, paid) + 10 + 50 = 100.
  assert.equal(summary.remainingPerPerson, 100)
})

test('a checked souvenir counts as paid with no new column; an unchecked one does not', () => {
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const summary = computeBudgetSummary([], [], 1, 'USD', souvenirs)

  assert.equal(summary.total, 30)
  assert.equal(summary.paidSoFar, 20)
  assert.equal(summary.remainingToPay, 10)
})

test('a manual category is never payable: it never contributes to paidSoFar and always lands fully in remainingToPay', () => {
  const summary = computeBudgetSummary([], [makeManualCategory(50)], 1, 'USD', [])

  assert.equal(summary.total, 50)
  assert.equal(summary.paidSoFar, 0)
  assert.equal(summary.remainingToPay, 50)
})

test('Paid hidden-for-to_book in practice: a reservation with paid_at set but status to_book is excluded from paidSoFar and stays fully in remainingToPay', () => {
  const reservations = [makeReservation('activity', 40, 'USD', { status: 'to_book', paidAt: '2026-01-01T00:00:00.000Z' })]
  const summary = computeBudgetSummary(reservations, [], 1, 'USD', [])

  assert.equal(summary.total, 40)
  assert.equal(summary.paidSoFar, 0)
  assert.equal(summary.remainingToPay, 40)
})

test('STRICT NO-CHANGE: with price_basis and paid_at NULL everywhere, every existing figure (totals, per person, per category, per traveler, souvenir share) equals the pre-TABI-265/268 computation', () => {
  const reservations = [
    makeReservation('stay', 399_697, 'JPY'),
    makeReservation('transport', 208_108.82, 'JPY'),
    makeReservation('activity', 50_000, 'JPY'),
  ]
  const alice = makeTraveler('a', 'Alice', 0)
  const bob = makeTraveler('b', 'Bob', 1)
  const souvenirs = [makeSouvenir(4250, false), makeSouvenir(1000, false)]
  const manual = [makeManualCategory(100_000)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'JPY', souvenirs)
  const travelerTotals = computeTravelerBudgetSummary(reservations, summary.manualTotal, souvenirs, [alice, bob], 2, 'JPY')!

  // Pre-existing fields, same formula as before TABI-265/268 touched anything.
  assert.equal(summary.categories.find((c) => c.type === 'stay')!.perPersonTotal, 399_697 / 2)
  assert.equal(summary.categories.find((c) => c.type === 'transport')!.perPersonTotal, null)
  assert.equal(summary.categories.find((c) => c.type === 'activity')!.perPersonTotal, null)
  const expectedTotal = 399_697 + 208_108.82 + 50_000 + 100_000 + 4250 + 1000
  assert.equal(summary.total, expectedTotal)
  const expectedPerPerson = 399_697 / 2 + 208_108.82 + 50_000 + 100_000 + 4250 + 1000
  assert.equal(summary.totalPerPerson, expectedPerPerson)
  // JPY has no minor unit to split further — largest-remainder gives Alice (first in the
  // list) the odd yen, 199_849 rather than a plain 399_697/2 — same convention proven in
  // computeTravelerBudgetSummary.test.ts's own rounding test.
  const aliceShare = 199_849 + 208_108.82 + 50_000 + 100_000 + (4250 + 1000) / 2
  assert.equal(travelerTotals.find((t) => t.travelerId === 'a')!.total, aliceShare)

  // New fields: with nothing ever marked paid, paidSoFar is 0 and remaining equals total.
  assert.equal(summary.paidSoFar, 0)
  assert.equal(summary.remainingToPay, summary.total)
  assert.equal(summary.remainingPerPerson, summary.totalPerPerson)
})
