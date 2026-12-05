import { useId, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { MenuHeader } from '../../components/menu/MenuHeader'
import { MenuSection } from '../../components/menu/MenuSection'
import { Button } from '../../components/ui/Button'
import { ReservationTypeIcon, reservationTypeBadgeClasses } from '../../components/ui/ReservationTypeIcon'
import { Spinner } from '../../components/ui/Spinner'
import { formatCurrency } from '../../lib/currency'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { showSavedToast } from '../../lib/toast'
import { SouvenirsIcon } from '../../components/menu/BottomNav'
import { SouvenirChecklist } from '../souvenirs/SouvenirChecklist'
import { useTripSouvenirItems } from '../souvenirs/useTripSouvenirItems'
import { useTrip } from '../trips/useTrip'
import { useTripReservations } from '../trips/useTripReservations'
import { useTripTravelers } from '../trips/useTripTravelers'
import { BudgetCategoryItemList } from './BudgetCategoryItemList'
import { BudgetCategoryRow } from './BudgetCategoryRow'
import { BudgetConverter } from './BudgetConverter'
import { computeBudgetSummary } from './computeBudgetSummary'
import { computeTravelerBudgetSummary } from './computeTravelerBudgetSummary'
import { perPersonCaptionAmount } from './perPersonCaptionAmount'
import { useTripBudgetCategories } from './useTripBudgetCategories'
import type { ReservationType } from '../../types/reservation'

type ExpandedCategory = ReservationType | 'souvenirs' | 'other'

/**
 * TABI-273: the shared "¥X/person" caption — same format/style everywhere it appears.
 * Stacked on its own line below the total (same treatment as the "By traveler" rows'
 * own Paid/Remaining line), not appended inline — a long amount (large JPY-scale
 * totals, or any currency once cents are involved) inline with its own total could
 * force the row's label column to crush down to nothing, or overflow past the
 * chevron, at narrow widths. Stacking keeps each line short on its own.
 */
function PerPersonCaption({ amount, currency }: { amount: number | null; currency: string }) {
  if (amount == null) return null
  return <p className="text-xs text-slate-500">{strings.budgetMenu.perPersonAmount(formatCurrency(amount, currency))}</p>
}

/** Step 6: generic placeholder for a reservation type Budget hasn't been updated for yet — see BudgetSummary.other. */
function OtherCategoryIcon({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function BudgetMenuScreen() {
  const newLabelFieldId = useId()
  const newAmountFieldId = useId()
  const { tripId } = useParams<{ tripId: string }>()
  const { trip, loading: tripLoading, error: tripError } = useTrip(tripId ?? '')
  const {
    reservations,
    loading: reservationsLoading,
    error: reservationsError,
  } = useTripReservations(tripId ?? '')
  const {
    categories: budgetCategories,
    loading: categoriesLoading,
    error: categoriesError,
    createCategory,
    updateCategory,
    deleteCategory,
  } = useTripBudgetCategories(tripId ?? '')
  const {
    items: souvenirItems,
    loading: souvenirItemsLoading,
    error: souvenirItemsError,
    createItem: createSouvenirItem,
    updateItem: updateSouvenirItem,
    deleteItem: deleteSouvenirItem,
  } = useTripSouvenirItems(tripId ?? '')
  // Read-only here — Budget never adds/renames travelers, that's TripFormModal's job
  // (Step A), so the bump-reconciliation callback is a no-op.
  const { travelers: namedTravelers } = useTripTravelers(tripId ?? '', trip?.traveler_count ?? 1, () => {})

  const [adding, setAdding] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newAmount, setNewAmount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [expandedType, setExpandedType] = useState<ExpandedCategory | null>(null)

  const loading = tripLoading || reservationsLoading || categoriesLoading || souvenirItemsLoading
  const error = tripError || reservationsError || categoriesError || souvenirItemsError
  const summary = useMemo(
    () =>
      computeBudgetSummary(
        reservations,
        budgetCategories,
        trip?.traveler_count ?? 1,
        trip?.currency,
        souvenirItems,
      ),
    [reservations, budgetCategories, trip?.traveler_count, trip?.currency, souvenirItems],
  )
  // TABI-263 Step B' — null (no section, no change) below 2 named travelers.
  const travelerTotals = useMemo(
    () =>
      computeTravelerBudgetSummary(
        reservations,
        summary.manualTotal,
        souvenirItems,
        namedTravelers,
        trip?.traveler_count ?? 1,
        trip?.currency,
      ),
    [reservations, summary.manualTotal, souvenirItems, namedTravelers, trip?.traveler_count, trip?.currency],
  )
  const currency = trip?.currency ?? ''
  const travelerCount = trip?.traveler_count ?? 1
  const isEmpty = summary.count === 0 && budgetCategories.length === 0 && souvenirItems.length === 0
  // Step 6: reservations whose type isn't one of the known categories (summary.other) —
  // derived from summary.categories rather than re-importing categoryOrder, so this stays
  // correct even if that list changes.
  const categorizedTypes = useMemo(() => new Set(summary.categories.map((category) => category.type)), [summary])

  async function handleAddCategory(event: FormEvent) {
    event.preventDefault()
    const trimmedLabel = newLabel.trim()
    const parsedAmount = Number(newAmount)
    if (!trimmedLabel || !Number.isFinite(parsedAmount)) return
    setSubmitting(true)
    setAddError(null)
    try {
      await createCategory({ label: trimmedLabel, amount: parsedAmount })
      setNewLabel('')
      setNewAmount('')
      setAdding(false)
      showSavedToast(strings.common.saved)
    } catch (err) {
      logClientError('BudgetMenuScreen.handleAddCategory', err)
      setAddError(strings.budgetMenu.errorGeneric)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <MenuHeader
        title={strings.menus.budget}
        subtitle={trip?.name}
        addLabel={strings.budgetMenu.addCta}
        onAdd={() => setAdding(true)}
      />

      <main className="px-4 py-4">
        {loading && (
          <div className="flex flex-col items-center gap-2 py-16 text-slate-500">
            <Spinner />
            <p className="text-sm">{strings.budgetMenu.loading}</p>
          </div>
        )}

        {!loading && error && (
          <p className="py-16 text-center text-sm text-red-600">{strings.budgetMenu.errorLoading}</p>
        )}

        {!loading && !error && isEmpty && !adding && (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <h2 className="text-base font-medium text-slate-900">{strings.budgetMenu.emptyTitle}</h2>
            <p className="text-sm text-slate-500">{strings.budgetMenu.emptyBody}</p>
          </div>
        )}

        {!loading && !error && (!isEmpty || adding) && (
          <div className="space-y-5">
            {!isEmpty && (
              <section className="rounded-xl bg-teal-700 px-4 py-5 text-white">
                <p className="text-xs font-medium uppercase tracking-wide text-teal-100">
                  {strings.budgetMenu.groupTotalLabel}
                </p>
                {/* TABI-270: the headline is the GROUP TOTAL (real cost for the whole group) —
                    data-testid still pins this specifically, same as before. The per-person
                    AVERAGE sits right next to it; at travelerCount<=1 the two are the same
                    number by construction (totalPerPerson is null there), so this always
                    shows something rather than only appearing once a 2nd traveler exists. */}
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <p data-testid="budget-total-amount" className="text-3xl font-semibold">
                    {formatCurrency(summary.total, currency)}
                  </p>
                  <p className="text-sm text-teal-100">
                    {strings.budgetMenu.perPersonAmount(formatCurrency(summary.totalPerPerson ?? summary.total, currency))}
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-teal-100">{strings.budgetMenu.groupTotalCaption}</p>
                {summary.pricedCount < summary.count && (
                  <p className="mt-1 text-xs text-teal-100">
                    {strings.budgetMenu.partialHint(summary.pricedCount, summary.count)}
                  </p>
                )}
                {/* TABI-268/270: total = paidSoFar + remainingToPay, always — shown as soon as
                    the total card itself is, same as the per-person average above. */}
                <div className="mt-3 space-y-1 border-t border-teal-600/60 pt-3">
                  <div className="flex items-center justify-between text-sm text-teal-100">
                    <span>{strings.budgetMenu.paidSoFarLabel}</span>
                    <span className="font-medium text-white">{formatCurrency(summary.paidSoFar, currency)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm text-teal-100">
                    <span>{strings.budgetMenu.remainingToPayLabel}</span>
                    <span className="font-medium text-white">{formatCurrency(summary.remainingToPay, currency)}</span>
                  </div>
                  <p className="text-xs text-teal-100">
                    {strings.budgetMenu.remainingPerPersonAmount(
                      formatCurrency(summary.remainingPerPerson ?? summary.remainingToPay, currency),
                    )}
                  </p>
                </div>
              </section>
            )}

            {travelerTotals != null && (
              <div className="space-y-2">
                <MenuSection label={strings.budgetMenu.perTravelerSectionLabel}>
                  {travelerTotals.map((traveler) => (
                    <li key={traveler.travelerId} className="flex items-center justify-between gap-3 px-4 py-3">
                      <p className="min-w-0 truncate text-sm font-medium text-slate-900">{traveler.name}</p>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold text-slate-900">
                          {formatCurrency(traveler.total, currency)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {strings.budgetMenu.travelerPaidRemaining(
                            formatCurrency(traveler.paid, currency),
                            formatCurrency(traveler.remaining, currency),
                          )}
                        </p>
                      </div>
                    </li>
                  ))}
                </MenuSection>
                <p className="text-xs text-slate-500">{strings.budgetMenu.perTravelerExplainer}</p>
              </div>
            )}

            {(summary.count > 0 || summary.souvenirs.count > 0) && (
              <MenuSection label={strings.budgetMenu.byCategoryLabel}>
                {summary.categories
                  .filter((category) => category.count > 0)
                  .map((category) => {
                    const isExpanded = expandedType === category.type
                    return (
                      <li key={category.type}>
                        <button
                          type="button"
                          onClick={() => setExpandedType(isExpanded ? null : category.type)}
                          aria-expanded={isExpanded}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${reservationTypeBadgeClasses[category.type]}`}
                          >
                            <ReservationTypeIcon type={category.type} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {strings.reservationType[category.type]}
                            </p>
                            <p className="text-xs text-slate-500">{strings.budgetMenu.itemCount(category.count)}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-sm font-semibold text-slate-900">
                              {formatCurrency(category.total, currency)}
                            </p>
                            <PerPersonCaption
                              amount={perPersonCaptionAmount(category.total, category.perPersonTotal)}
                              currency={currency}
                            />
                          </div>
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          >
                            <path
                              fillRule="evenodd"
                              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                        {isExpanded && (
                          <BudgetCategoryItemList
                            type={category.type}
                            reservations={reservations.filter((reservation) => reservation.type === category.type)}
                            currency={currency}
                            travelerCount={travelerCount}
                          />
                        )}
                      </li>
                    )
                  })}
                {summary.souvenirs.count > 0 &&
                  (() => {
                    const isExpanded = expandedType === 'souvenirs'
                    return (
                      <li key="souvenirs">
                        <button
                          type="button"
                          onClick={() => setExpandedType(isExpanded ? null : 'souvenirs')}
                          aria-expanded={isExpanded}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700">
                            <SouvenirsIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{strings.menus.souvenirs}</p>
                            <p className="text-xs text-slate-500">
                              {strings.budgetMenu.itemCount(summary.souvenirs.count)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-sm font-semibold text-slate-900">
                              {formatCurrency(summary.souvenirs.total, currency)}
                            </p>
                          </div>
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          >
                            <path
                              fillRule="evenodd"
                              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                        {isExpanded && (
                          <div className="bg-slate-50 px-2 py-3">
                            <SouvenirChecklist
                              items={souvenirItems}
                              currency={currency}
                              loading={souvenirItemsLoading}
                              error={souvenirItemsError}
                              namedTravelers={namedTravelers}
                              onCreate={createSouvenirItem}
                              onUpdate={updateSouvenirItem}
                              onDelete={deleteSouvenirItem}
                            />
                          </div>
                        )}
                      </li>
                    )
                  })()}
                {summary.other.count > 0 &&
                  (() => {
                    const isExpanded = expandedType === 'other'
                    return (
                      <li key="other">
                        <button
                          type="button"
                          onClick={() => setExpandedType(isExpanded ? null : 'other')}
                          aria-expanded={isExpanded}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                            <OtherCategoryIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{strings.budgetMenu.otherLabel}</p>
                            <p className="text-xs text-slate-500">{strings.budgetMenu.itemCount(summary.other.count)}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-sm font-semibold text-slate-900">
                              {formatCurrency(summary.other.total, currency)}
                            </p>
                            <PerPersonCaption
                              amount={perPersonCaptionAmount(
                                summary.other.total,
                                travelerCount > 1 ? summary.other.total / travelerCount : null,
                              )}
                              currency={currency}
                            />
                          </div>
                          <svg
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          >
                            <path
                              fillRule="evenodd"
                              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                        {isExpanded && (
                          <BudgetCategoryItemList
                            type="other"
                            reservations={reservations.filter((reservation) => !categorizedTypes.has(reservation.type))}
                            currency={currency}
                            travelerCount={travelerCount}
                          />
                        )}
                      </li>
                    )
                  })()}
              </MenuSection>
            )}

            <BudgetConverter tripId={tripId ?? ''} />

            {(budgetCategories.length > 0 || adding) && (
              <MenuSection label={strings.budgetMenu.manualCategoriesLabel}>
                {adding && (
                  <li className="px-4 py-3">
                    <form onSubmit={handleAddCategory} className="space-y-2">
                      <input
                        id={newLabelFieldId}
                        name={newLabelFieldId}
                        value={newLabel}
                        onChange={(event) => setNewLabel(event.target.value)}
                        placeholder={strings.budgetMenu.labelPlaceholder}
                        required
                        autoFocus
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                      />
                      {newLabel.trim().toLowerCase() === 'souvenirs' && (
                        <p className="text-xs text-amber-700">{strings.budgetMenu.manualCategorySouvenirsWarning}</p>
                      )}
                      <input
                        id={newAmountFieldId}
                        name={newAmountFieldId}
                        type="number"
                        step="0.01"
                        min="0"
                        value={newAmount}
                        onChange={(event) => setNewAmount(event.target.value)}
                        placeholder={strings.budgetMenu.amountPlaceholder}
                        required
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                      />
                      {addError && <p className="text-xs text-red-600">{addError}</p>}
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setAdding(false)}
                          disabled={submitting}
                        >
                          {strings.budgetMenu.cancel}
                        </Button>
                        <Button type="submit" disabled={submitting}>
                          {strings.budgetMenu.save}
                        </Button>
                      </div>
                    </form>
                  </li>
                )}
                {budgetCategories.map((category) => (
                  <BudgetCategoryRow
                    key={category.id}
                    category={category}
                    currency={currency}
                    onUpdate={updateCategory}
                    onDelete={deleteCategory}
                  />
                ))}
              </MenuSection>
            )}
          </div>
        )}
      </main>
    </>
  )
}
