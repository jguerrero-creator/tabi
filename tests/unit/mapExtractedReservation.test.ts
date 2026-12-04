import { test } from 'node:test'
import assert from 'node:assert'
import { mapExtractedReservation } from '../../src/features/reservations/mapExtractedReservation.ts'
import type { ExtractedReservation } from '../../src/types/extractedReservation.ts'

// TABI-265/268 + the Meal ticket's step 7.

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

test('type "meal" maps straight through as the default type, same as any other known type', () => {
  const prefill = mapExtractedReservation(makeExtracted({ type: 'meal', name: 'Le Petit Bistro' }), 'EUR')
  assert.equal(prefill.defaultType, 'meal')
  assert.equal(prefill.requireTypeChoice, false)
})

test('priceBasis "group" is passed straight through and highlighted', () => {
  const prefill = mapExtractedReservation(makeExtracted({ priceBasis: 'group' }), 'EUR')
  assert.equal(prefill.initialPriceBasis, 'group')
  assert.equal(prefill.highlightPriceBasis, true)
})

test('priceBasis "per_person" is passed straight through and highlighted', () => {
  const prefill = mapExtractedReservation(makeExtracted({ priceBasis: 'per_person' }), 'EUR')
  assert.equal(prefill.initialPriceBasis, 'per_person')
  assert.equal(prefill.highlightPriceBasis, true)
})

test('priceBasis null with no quantity: no prefill, no highlight (the type default applies, unchanged)', () => {
  const prefill = mapExtractedReservation(makeExtracted({ priceBasis: null, priceQuantity: null }), 'EUR')
  assert.equal(prefill.initialPriceBasis, null)
  assert.equal(prefill.highlightPriceBasis, false)
})

test('priceBasis null but priceQuantity > 1 still highlights (document hints at several people even without a stated basis) — never divides or invents a basis', () => {
  const prefill = mapExtractedReservation(makeExtracted({ priceBasis: null, priceQuantity: 2 }), 'EUR')
  assert.equal(prefill.initialPriceBasis, null) // never invented
  assert.equal(prefill.initialPriceQuantity, 2)
  assert.equal(prefill.highlightPriceBasis, true)
})

test('priceQuantity of exactly 1 does not trigger the highlight on its own (not "several people")', () => {
  const prefill = mapExtractedReservation(makeExtracted({ priceBasis: null, priceQuantity: 1 }), 'EUR')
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
})
