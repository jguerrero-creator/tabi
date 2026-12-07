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
// payée") + TABI-270 ("Budget : total du groupe = coût réel"). resolvePriceBasis/
// isReservationPaid are the two rule functions everything else reads. The worked
// example below is TABI-270's own canonical control example (ticket page
// 42cce1de-9508-8146-979c-e4dcf5f483ab): 2 travelers; Stay 100 (group, paid); train 80
// (per_person, unpaid); activity 30 (per_person, paid); souvenir 20 (checked) and 10
// (unchecked); manual Food 50 (never payable, per-person: group cost = amount × N).
// GROUP TOTAL G = 100 + 80×2 + 30×2 + 50×2 + 20 + 10 = 450; paid 180; remaining 270;
// remaining/person 135 — matching the ticket's own figures exactly.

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

test('TABI-270 worked example: Stay 100 paid (group), train 80 unpaid (per_person), activity 30 paid (per_person), souvenirs 20 checked + 10 unchecked, manual Food 50 -> G 450, paid 180, remaining 270, remaining/person 135', () => {
  const reservations = [
    paid(makeReservation('stay', 100, 'USD', { priceBasis: 'group' })),
    makeReservation('transport', 80, 'USD', { priceBasis: 'per_person' }),
    paid(makeReservation('activity', 30)),
  ]
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const manual = [makeManualCategory(50)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'USD', souvenirs)

  // G = stay 100 (group, as-is) + train 80×2 (per_person, group cost) + activity 30×2
  // + manual 50×2 + souvenirs 20+10 (once each) = 100+160+60+100+30 = 450.
  assert.equal(summary.total, 450)
  // paid = stay 100 (full, group) + activity 60 (its full group cost, paid) + checked souvenir 20 = 180.
  assert.equal(summary.paidSoFar, 180)
  assert.equal(summary.remainingToPay, 270)
  assert.equal(summary.total, summary.paidSoFar + summary.remainingToPay) // the invariant
  assert.equal(summary.totalPerPerson, 225)
  assert.equal(summary.remainingPerPerson, 135) // plain average: 270 / 2
})

test('same example with the Stay UNPAID: G unchanged at 450, paid drops to 80 (activity + checked souvenir only), remaining 370, remaining/person 185', () => {
  const reservations = [
    makeReservation('stay', 100, 'USD', { priceBasis: 'group' }), // unpaid this time
    makeReservation('transport', 80, 'USD', { priceBasis: 'per_person' }),
    paid(makeReservation('activity', 30)),
  ]
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const manual = [makeManualCategory(50)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'USD', souvenirs)

  assert.equal(summary.total, 450) // the group total never depends on what's paid
  assert.equal(summary.paidSoFar, 80) // activity's 60 (group cost) + checked souvenir 20
  assert.equal(summary.remainingToPay, 370)
  assert.equal(summary.total, summary.paidSoFar + summary.remainingToPay)
  assert.equal(summary.remainingPerPerson, 185) // plain average: 370 / 2
})

test('same example with the train as "group" instead of per_person, unpaid: G drops to 370 (train no longer ×N), paid 180 unchanged, remaining 190, remaining/person 95', () => {
  const reservations = [
    paid(makeReservation('stay', 100, 'USD', { priceBasis: 'group' })),
    makeReservation('transport', 80, 'USD', { priceBasis: 'group' }), // was per_person, now group, still unpaid
    paid(makeReservation('activity', 30)),
  ]
  const souvenirs = [makeSouvenir(20, true), makeSouvenir(10, false)]
  const manual = [makeManualCategory(50)]

  const summary = computeBudgetSummary(reservations, manual, 2, 'USD', souvenirs)

  // G = stay 100 + train 80 (now 'group', raw, NOT ×2) + activity 60 + manual 100 + souvenirs 30 = 370.
  assert.equal(summary.total, 370)
  // paid = stay 100 (full) + activity 60 (full group cost) + checked souvenir 20 = 180 (train stays unpaid either way).
  assert.equal(summary.paidSoFar, 180)
  assert.equal(summary.remainingToPay, 190)
  assert.equal(summary.remainingPerPerson, 95) // plain average: 190 / 2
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

// TABI-270 Step A, test 2: "STRICT NO-CHANGE for N = 1: every figure equals the old
// computation on the same data (with 1 traveler, group cost = the amount)." Note this
// guarantee is deliberately NOT extended to N > 1 by this ticket — the whole point of
// TABI-270 is that N > 1 figures DO change (see the worked-example tests above) — so
// this replaces the old (pre-TABI-270) "STRICT NO-CHANGE" test, which asserted N=2
// figures that this ticket intentionally revokes.
test('TABI-270 STRICT NO-CHANGE for N=1: every group-level figure equals the pre-TABI-270 (raw-registry) computation', () => {
  const reservations = [
    paid(makeReservation('stay', 399_697, 'JPY', { priceBasis: 'group' })),
    makeReservation('transport', 208_108.82, 'JPY', { priceBasis: 'per_person' }),
    makeReservation('activity', 50_000, 'JPY'),
  ]
  const souvenirs = [makeSouvenir(4250, true), makeSouvenir(1000, false)]
  const manual = [makeManualCategory(100_000)]

  const summary = computeBudgetSummary(reservations, manual, 1, 'JPY', souvenirs)

  // At N=1, groupCost(r) === price_amount regardless of basis (group or per_person),
  // so every category total is the plain raw price — unaffected by TABI-270.
  assert.equal(summary.categories.find((c) => c.type === 'stay')!.total, 399_697)
  assert.equal(summary.categories.find((c) => c.type === 'transport')!.total, 208_108.82)
  assert.equal(summary.categories.find((c) => c.type === 'activity')!.total, 50_000)
  assert.equal(summary.categories.find((c) => c.type === 'stay')!.perPersonTotal, null)
  assert.equal(summary.categories.find((c) => c.type === 'transport')!.perPersonTotal, null)
  const expectedTotal = 399_697 + 208_108.82 + 50_000 + 100_000 + 4250 + 1000
  assert.equal(summary.total, expectedTotal)
  assert.equal(summary.totalPerPerson, null)
  const expectedPaid = 399_697 + 4250 // paid stay (group cost = raw price) + the checked souvenir
  assert.equal(summary.paidSoFar, expectedPaid)
  assert.equal(summary.remainingToPay, expectedTotal - expectedPaid)
  assert.equal(summary.remainingPerPerson, null)
})

// TABI-270 Step A, test 3: N=3 with only 2 named travelers (an invisible 3rd slot still
// holds a real share); an unassigned souvenir pool of exactly zero (every souvenir
// assigned); a to_book reservation that still has paid_at set from before (kept, per
// CLAUDE.md's "never erase silently" rule, but excluded from paidSoFar because its
// status is to_book); an explicit 'group' Transport leg (never multiplied by N); and
// a manual category (counted ×N in the group total, in full per traveler, never paid).
// Verifies the group/per-traveler invariant holds even with the invisible slot folded
// back in by hand: summing ALL THREE slots' total/paid/remaining reproduces the
// group-level G/paidSoFar/remainingToPay exactly.
test('TABI-270 N=3 scenario: unassigned pool of zero, a kept-but-unpaid to_book reservation, a "group" Transport leg, and manual ×N — group and per-traveler figures reconcile', () => {
  const reservations = [
    paid(makeReservation('stay', 299_997, 'JPY', { priceBasis: 'group' })), // default group, paid
    makeReservation('transport', 100_003, 'JPY', { priceBasis: 'group' }), // explicit group, unpaid
    paid(makeReservation('activity', 50_001, 'JPY')), // default per_person, paid
    // to_book with paid_at kept from an earlier state — never counts as paid while to_book.
    makeReservation('meal', 12_345, 'JPY', { status: 'to_book', paidAt: '2026-01-01T00:00:00.000Z' }),
  ]
  const alice = makeTraveler('a', 'Alice', 0)
  const bob = makeTraveler('b', 'Bob', 1)
  // Every souvenir assigned — unassigned pool is exactly 0. Alice's is checked (paid),
  // Bob's isn't (so his "total" still includes it, but his "paid" doesn't).
  const souvenirs = [
    { ...makeSouvenir(9_000, true), traveler_id: 'a' },
    { ...makeSouvenir(3_000, false), traveler_id: 'b' },
  ]
  const manual = [makeManualCategory(40_000)]

  const summary = computeBudgetSummary(reservations, manual, 3, 'JPY', souvenirs)
  // G = 299,997 (group) + 100,003 (group, NOT ×3) + 50,001×3 + 40,000×3 (manual) + 12,000 (souvenirs, once each).
  assert.equal(summary.total, 719_038)
  // Paid = stay 299,997 (full) + activity 150,003 (its full group cost) + Alice's checked souvenir 9,000.
  // Transport stays unpaid; the to_book meal is excluded despite its paid_at; Bob's
  // unchecked souvenir doesn't count either.
  assert.equal(summary.paidSoFar, 459_000)
  assert.equal(summary.remainingToPay, 260_038)

  const travelerTotals = computeTravelerBudgetSummary(reservations, summary.manualTotal, souvenirs, [alice, bob], 3, 'JPY')!
  const aliceTotal = travelerTotals.find((t) => t.travelerId === 'a')!
  const bobTotal = travelerTotals.find((t) => t.travelerId === 'b')!
  assert.equal(aliceTotal.total, 244_680)
  assert.equal(aliceTotal.paid, 159_000)
  assert.equal(aliceTotal.remaining, 85_680)
  assert.equal(bobTotal.total, 238_679)
  assert.equal(bobTotal.paid, 150_000)
  assert.equal(bobTotal.remaining, 88_679)

  // The invisible 3rd (unnamed) slot still holds a real share — computed by hand the
  // same way, since computeTravelerBudgetSummary never returns a row for it. Folding it
  // back in reproduces the group totals exactly (the reconciliation invariant the
  // ticket asks to prove): visible + invisible = group, for total, paid, AND remaining.
  const invisibleTotal = summary.total - aliceTotal.total - bobTotal.total
  const invisiblePaid = summary.paidSoFar - aliceTotal.paid - bobTotal.paid
  assert.equal(invisibleTotal, 235_679)
  assert.equal(invisiblePaid, 150_000)
  assert.equal(invisibleTotal - invisiblePaid, 85_679) // matches its own remaining share
  assert.equal(aliceTotal.total + bobTotal.total + invisibleTotal, summary.total)
  assert.equal(aliceTotal.paid + bobTotal.paid + invisiblePaid, summary.paidSoFar)
  assert.equal(aliceTotal.remaining + bobTotal.remaining + (invisibleTotal - invisiblePaid), summary.remainingToPay)
})

// TABI-276 ("manual category cards must show the GROUP cost"). The Budget screen's "By
// category" accordion shows one CARD per reservation category (Stay/Transport/
// Activity/Meal), one for "Other" (a future type not in categoryOrder), one per manual
// budget category, and one for Souvenirs. Every card's displayed figure must be a
// GROUP cost (Stay/Transport/Activity/Meal/Other already are, straight from
// computeBudgetSummary; Souvenirs' amount already is one, never multiplied; a manual
// category's card computes amount × travelerCount itself, display-only — see
// BudgetCategoryRow.tsx) so that summing every card reproduces the Group total exactly.
// This is proven here against the raw summary data (no React involved, since the
// manual-category rule is one multiplication) rather than hand-asserting one example,
// so a future card that breaks the invariant fails loudly instead of silently drifting.
test('TABI-276 invariant: with >= 2 travelers, summing every category CARD (Stay+Transport+Activity+Meal+Other+manual categories at their own group cost+Souvenirs) reproduces the Group total exactly', () => {
  const reservations = [
    makeReservation('stay', 100_000, 'JPY', { priceBasis: 'group' }),
    makeReservation('transport', 50_000, 'JPY'),
    makeReservation('activity', 10_000, 'JPY'),
    makeReservation('meal', 5_000, 'JPY'),
    makeReservation('excursion', 7_500, 'JPY'), // a hypothetical future type — lands in "Other"
  ]
  const manual = [makeManualCategory(100_000), makeManualCategory(20_000)]
  const souvenirs = [makeSouvenir(4_000, false), makeSouvenir(1_000, true)]
  const travelerCount = 2

  const summary = computeBudgetSummary(reservations, manual, travelerCount, 'JPY', souvenirs)

  // Each manual category's own CARD shows amount × travelerCount (BudgetCategoryRow's
  // display rule, mirrored here as plain arithmetic — not re-importing React).
  const manualCardTotal = manual.reduce((sum, category) => sum + category.amount * travelerCount, 0)
  const cardSum =
    summary.categories.reduce((sum, category) => sum + category.total, 0) +
    summary.other.total +
    manualCardTotal +
    summary.souvenirs.total

  assert.equal(cardSum, summary.total)
})

test('TABI-276 invariant still holds at a single traveler (manual card = the raw amount, no multiplication)', () => {
  const reservations = [makeReservation('stay', 150, 'USD'), makeReservation('activity', 30, 'USD')]
  const manual = [makeManualCategory(40)]
  const souvenirs = [makeSouvenir(10, false)]
  const travelerCount = 1

  const summary = computeBudgetSummary(reservations, manual, travelerCount, 'USD', souvenirs)
  const manualCardTotal = manual.reduce((sum, category) => sum + category.amount * travelerCount, 0)
  assert.equal(manualCardTotal, 40) // unchanged from the raw entered amount
  const cardSum =
    summary.categories.reduce((sum, category) => sum + category.total, 0) +
    summary.other.total +
    manualCardTotal +
    summary.souvenirs.total

  assert.equal(cardSum, summary.total)
})
