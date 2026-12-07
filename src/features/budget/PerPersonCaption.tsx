import { formatCurrency } from '../../lib/currency'
import { strings } from '../../lib/strings'

/**
 * TABI-273/276: the shared "¥X/person" caption — same format/style everywhere it
 * appears (Stay/Transport/Activity/Meal/Other/manual categories). Stacked on its own
 * line below the total (same treatment as the "By traveler" rows' own Paid/Remaining
 * line), not appended inline — a long amount inline with its own total could crush
 * the row's label column or overflow past the chevron at narrow widths. Pass the
 * amount through perPersonCaptionAmount first (see that file) so a zero/negative
 * total never renders a misleading "$0.00/person".
 */
export function PerPersonCaption({ amount, currency }: { amount: number | null; currency: string }) {
  if (amount == null) return null
  return <p className="text-xs text-slate-500">{strings.budgetMenu.perPersonAmount(formatCurrency(amount, currency))}</p>
}
