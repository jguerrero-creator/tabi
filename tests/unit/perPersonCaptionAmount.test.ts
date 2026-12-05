import { test } from 'node:test'
import assert from 'node:assert'
import { perPersonCaptionAmount } from '../../src/features/budget/perPersonCaptionAmount.ts'

// TABI-273 ("show '/person' on every category card where it applies"). Shared gating
// logic behind every "· ¥X/person" caption on Budget — Stay/Transport/Activity/Meal
// (via computeBudgetSummary's own perPersonTotal field) and "Other" (computed in
// BudgetMenuScreen directly, since BudgetOtherTotal has no perPersonTotal field) all
// route through this one function. Souvenirs and manual categories never call it at
// all (excluded at the call site, not here) — see BudgetMenuScreen.tsx.

test('a non-null per-person figure shows when the category total is positive', () => {
  assert.equal(perPersonCaptionAmount(100, 50), 50)
})

test('a zero total hides the caption even if a (stale or coincidental) per-person figure is passed in', () => {
  assert.equal(perPersonCaptionAmount(0, 0), null)
  assert.equal(perPersonCaptionAmount(0, 25), null)
})

test('a negative total hides the caption (defensive — totals are never expected negative, but never show garbage)', () => {
  assert.equal(perPersonCaptionAmount(-10, -5), null)
})

test('passing through a null per-person figure (single traveler) stays null regardless of total', () => {
  assert.equal(perPersonCaptionAmount(100, null), null)
  assert.equal(perPersonCaptionAmount(0, null), null)
})
