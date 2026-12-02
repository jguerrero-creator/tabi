import { useMemo } from 'react'
import { MenuListRow } from '../../components/menu/MenuListRow'
import { MenuSection } from '../../components/menu/MenuSection'
import { groupByDate } from '../../components/menu/groupByDate'
import { formatCurrency } from '../../lib/currency'
import { strings } from '../../lib/strings'
import type { Reservation, ReservationType } from '../../types/reservation'
import { isReservationPaid, resolvePriceBasis } from './computeBudgetSummary'

interface BudgetCategoryItemListProps {
  /** 'other' (Step 6: a future type not in categoryOrder) is never divided by traveler count — there's no known division rule for a type Budget hasn't been updated for. */
  type: ReservationType | 'other'
  reservations: Reservation[]
  currency: string
  travelerCount: number
}

/**
 * Shared item list (name/date/cost) for a budget category — rendered inline
 * under an expanded category row on Budget (TABI accordion refinement).
 */
export function BudgetCategoryItemList({ type, reservations, currency, travelerCount }: BudgetCategoryItemListProps) {
  const groups = useMemo(
    () =>
      groupByDate(
        reservations,
        (reservation) => ({ at: reservation.start_at, timezone: reservation.start_timezone }),
        { unscheduledLabel: strings.budgetCategoryDetail.unscheduledLabel },
      ),
    [reservations],
  )

  function costLabel(reservation: Reservation): React.ReactNode {
    if (reservation.price_amount == null) {
      return <span className="text-xs text-slate-400">{strings.budgetMenu.noPriceEntered}</span>
    }
    const amount = formatCurrency(reservation.price_amount, reservation.price_currency ?? currency)
    // 'other' (Step 6: a future type Budget hasn't caught up to) has no known basis to resolve.
    const basis = type === 'other' ? 'per_person' : resolvePriceBasis(reservation)
    // TABI-268: a small "Paid" mark next to the amount — hidden for to_book, same rule as the
    // Add/Detail forms' own Paid toggle (isReservationPaid already excludes to_book).
    const paidMark = isReservationPaid(reservation) ? (
      <span className="ml-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
        {strings.budgetMenu.paidMark}
      </span>
    ) : null
    if (basis !== 'group' || travelerCount <= 1) {
      return (
        <span className="text-sm font-semibold text-slate-900">
          {amount}
          {paidMark}
        </span>
      )
    }
    const perPerson = formatCurrency(reservation.price_amount / travelerCount, reservation.price_currency ?? currency)
    return (
      <span className="text-sm font-semibold text-slate-900">
        {amount}
        <span className="ml-1 font-normal text-slate-500">· {strings.budgetMenu.perPersonAmount(perPerson)}</span>
        {paidMark}
      </span>
    )
  }

  if (reservations.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1 bg-slate-50 px-4 py-6 text-center">
        <p className="text-sm font-medium text-slate-900">{strings.budgetCategoryDetail.emptyTitle}</p>
        <p className="text-xs text-slate-500">{strings.budgetCategoryDetail.emptyBody}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3 bg-slate-50 px-2 py-3">
      {groups.map((group) => (
        <MenuSection key={group.dateKey} label={group.label}>
          {group.items.map((reservation) => (
            <MenuListRow
              key={reservation.id}
              to={`/reservations/${reservation.id}`}
              type={reservation.type}
              title={reservation.name}
              status={reservation.status}
              staySubtype={reservation.stay_subtype}
              transportSubtype={reservation.transport_subtype}
              transportMode={reservation.transport_mode}
              trailing={costLabel(reservation)}
            />
          ))}
        </MenuSection>
      ))}
    </div>
  )
}
