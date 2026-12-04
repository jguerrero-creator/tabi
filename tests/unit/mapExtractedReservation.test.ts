import { test } from 'node:test'
import assert from 'node:assert'
import { mapExtractedReservation } from '../../src/features/reservations/mapExtractedReservation.ts'
import type { ExtractedReservation } from '../../src/types/extractedReservation.ts'

// TABI-265/268 + the Meal ticket's step 7, refined by TABI-271 (three fixes found verifying
// extraction on real production text: default status, priceQuantity tied to a price, and
// transportMode nulled for at_disposal).

function makeExtracted(overrides: Partial<ExtractedReservation> = {}): ExtractedReservation {
  return {
    type: null,
    staySubtype: null,
    transportSubtype: null,
    transportMode: null,
    name: null,
    startAddress: null,
    endAddress: null,
    startDateTime: null,
    endDateTime: null,
    confirmationNumber: null,
    price: null,
    priceBasis: null,
    priceQuantity: null,
    paymentStatus: 'unknown',
    ...overrides,
  }
}

const AMOUNT = { amount: 90, currency: 'EUR' }

test('type "meal" maps straight through as the default type, same as any other known type', () => {
  const prefill = mapExtractedReservation(makeExtracted({ type: 'meal', name: 'Le Petit Bistro' }), 'EUR')
  assert.equal(prefill.defaultType, 'meal')
  assert.equal(prefill.requireTypeChoice, false)
})

test('priceBasis "group" alongside a real price is passed straight through and highlighted', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: AMOUNT, priceBasis: 'group' }), 'EUR')
  assert.equal(prefill.initialPriceBasis, 'group')
  assert.equal(prefill.highlightPriceBasis, true)
})

test('priceBasis "per_person" alongside a real price is passed straight through and highlighted', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: AMOUNT, priceBasis: 'per_person' }), 'EUR')
  assert.equal(prefill.initialPriceBasis, 'per_person')
  assert.equal(prefill.highlightPriceBasis, true)
})

test('priceBasis null with no quantity: no prefill, no highlight (the type default applies, unchanged)', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: AMOUNT, priceBasis: null, priceQuantity: null }), 'EUR')
  assert.equal(prefill.initialPriceBasis, null)
  assert.equal(prefill.highlightPriceBasis, false)
})

test('priceBasis null but priceQuantity > 1 alongside a real price still highlights (document hints at several people even without a stated basis) — never divides or invents a basis', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: AMOUNT, priceBasis: null, priceQuantity: 2 }), 'EUR')
  assert.equal(prefill.initialPriceBasis, null) // never invented
  assert.equal(prefill.initialPriceQuantity, 2)
  assert.equal(prefill.highlightPriceBasis, true)
})

test('priceQuantity of exactly 1 (with a price) does not trigger the highlight on its own (not "several people")', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: AMOUNT, priceBasis: null, priceQuantity: 1 }), 'EUR')
  assert.equal(prefill.highlightPriceBasis, false)
})

// TABI-271 fix #2: "payment received... table for 4" and a plain "4 covers" with no amount both
// returned priceQuantity 4 from the model — a party size, not a quantity tied to any price. The
// highlight (and, downstream, anything that would act on it) must not fire with no price to apply.
test('priceQuantity > 1 with NO price does not highlight — a party size is not a price hint ("table for 4", no amount)', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: null, priceBasis: null, priceQuantity: 4 }), 'EUR')
  assert.equal(prefill.highlightPriceBasis, false)
})

test('priceQuantity > 1 with NO price does not highlight, second phrasing ("4 covers", no amount)', () => {
  const prefill = mapExtractedReservation(makeExtracted({ price: null, priceBasis: 'group', priceQuantity: 4 }), 'EUR')
  // Even if the model also (incorrectly) set a basis with no price, still no highlight — there's
  // nothing to apply "Price applies to" to.
  assert.equal(prefill.highlightPriceBasis, false)
})

test('paymentStatus "paid" pre-checks Paid and highlights it', () => {
  const prefill = mapExtractedReservation(makeExtracted({ paymentStatus: 'paid' }), 'EUR')
  assert.equal(prefill.initialPaid, true)
  assert.equal(prefill.highlightPaid, true)
})

test('paymentStatus "to_pay" leaves Paid unchecked with no highlight', () => {
  const prefill = mapExtractedReservation(makeExtracted({ paymentStatus: 'to_pay' }), 'EUR')
  assert.equal(prefill.initialPaid, false)
  assert.equal(prefill.highlightPaid, false)
})

test('paymentStatus "unknown" leaves Paid unchecked with no highlight', () => {
  const prefill = mapExtractedReservation(makeExtracted({ paymentStatus: 'unknown' }), 'EUR')
  assert.equal(prefill.initialPaid, false)
  assert.equal(prefill.highlightPaid, false)
})

// TABI-271 fix #3: a flat ("at_disposal") rental must never carry a transportMode, even when
// the model fills one in anyway (confirmed: it did, on a real production text).
test('transportMode is nulled in code when transportSubtype is at_disposal, even if the model returned one', () => {
  const prefill = mapExtractedReservation(
    makeExtracted({ type: 'transport', transportSubtype: 'at_disposal', transportMode: 'car' }),
    'EUR',
  )
  assert.equal(prefill.defaultTransportMode, null)
})

test('transportMode passes through unchanged for point-to-point Transport', () => {
  const prefill = mapExtractedReservation(
    makeExtracted({ type: 'transport', transportSubtype: 'point_to_point', transportMode: 'flight' }),
    'EUR',
  )
  assert.equal(prefill.defaultTransportMode, 'flight')
})

// TABI-271 fix #1: a confirmation number or a received payment pre-selects Booked, with the
// "From the document" highlight on the status control; otherwise to_book is unchanged.
test('a confirmation number alone pre-selects Booked and highlights the status', () => {
  const prefill = mapExtractedReservation(makeExtracted({ confirmationNumber: 'ABC123' }), 'EUR')
  assert.equal(prefill.initialStatus, 'booked')
  assert.equal(prefill.highlightStatus, true)
})

test('paymentStatus "paid" alone (no confirmation number) also pre-selects Booked', () => {
  const prefill = mapExtractedReservation(makeExtracted({ paymentStatus: 'paid' }), 'EUR')
  assert.equal(prefill.initialStatus, 'booked')
  assert.equal(prefill.highlightStatus, true)
})

test('neither a confirmation number nor a paid payment: status stays to_book, unchanged, no highlight', () => {
  const prefill = mapExtractedReservation(makeExtracted({ confirmationNumber: null, paymentStatus: 'to_pay' }), 'EUR')
  assert.equal(prefill.initialStatus, 'to_book')
  assert.equal(prefill.highlightStatus, false)
})

test('a bulk plan item (inferBookedStatus: false) never pre-selects Booked, even with a confirmation number and a paid payment', () => {
  const prefill = mapExtractedReservation(
    makeExtracted({ confirmationNumber: 'ABC123', paymentStatus: 'paid' }),
    'EUR',
    { inferBookedStatus: false },
  )
  assert.equal(prefill.initialStatus, 'to_book')
  assert.equal(prefill.highlightStatus, false)
})

test('a single-document review (default inferBookedStatus) does pre-select Booked under the same conditions', () => {
  const prefill = mapExtractedReservation(makeExtracted({ confirmationNumber: 'ABC123', paymentStatus: 'paid' }), 'EUR')
  assert.equal(prefill.initialStatus, 'booked')
  assert.equal(prefill.highlightStatus, true)
})

test('a stored extraction from before these fields existed (genuinely undefined at runtime, not null) is treated as "no signal", never as a false highlight', () => {
  // PendingImportsSection casts a stored pending_reservation_imports.extracted jsonb value
  // straight to ExtractedReservation without re-validating through the zod schema — an old row
  // predating priceBasis/priceQuantity/paymentStatus has them genuinely `undefined`, not `null`.
  const legacyShapedExtraction = {
    type: 'activity',
    staySubtype: null,
    transportSubtype: null,
    transportMode: null,
    name: 'Old import',
    startAddress: null,
    endAddress: null,
    startDateTime: null,
    endDateTime: null,
    confirmationNumber: null,
    price: null,
  } as unknown as ExtractedReservation
  const prefill = mapExtractedReservation(legacyShapedExtraction, 'EUR')
  assert.equal(prefill.initialPriceBasis, null)
  assert.equal(prefill.initialPriceQuantity, null)
  assert.equal(prefill.initialPaid, false)
  assert.equal(prefill.highlightPriceBasis, false)
  assert.equal(prefill.highlightPaid, false)
  assert.equal(prefill.initialStatus, 'to_book')
  assert.equal(prefill.highlightStatus, false)
})
