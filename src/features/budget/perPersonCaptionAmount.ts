/**
 * TABI-273: whether a category card's "/person" caption should render — a non-null
 * per-person figure AND the category's own total isn't zero (an unpriced category,
 * or one priced entirely at $0, gets no misleading "$0.00/person"). Shared by every
 * card that shows one (BudgetMenuScreen) so the gating logic lives in exactly one
 * place, display-only — the underlying totals/per-person figures themselves are
 * untouched (computeBudgetSummary).
 */
export function perPersonCaptionAmount(total: number, perPersonTotal: number | null): number | null {
  return total > 0 ? perPersonTotal : null
}
