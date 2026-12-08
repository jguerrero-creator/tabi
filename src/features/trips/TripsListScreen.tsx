import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountModal } from '../account/AccountModal'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PlusIcon } from '../../components/ui/PlusIcon'
import { Spinner } from '../../components/ui/Spinner'
import { countryName } from '../../lib/countries'
import { formatDateRangeLabel, formatDayPillLabel } from '../../lib/datetime'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { useProfile } from '../../lib/useProfile'
import type { Trip } from '../../types/trip'
import { TripFormModal } from './TripFormModal'
import { useTripRole } from './useTripRole'
import { useTrips } from './useTrips'

export function TripsListScreen() {
  const { trips, loading, error, createTrip, updateTrip, deleteTrip } = useTrips()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showAccountModal, setShowAccountModal] = useState(false)
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null)
  const [deletingTrip, setDeletingTrip] = useState<Trip | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const { upcoming, past } = useMemo(() => splitByDate(trips), [trips])

  // TABI-101: client-side only — trip creation writes straight from the browser to
  // Supabase with no /api route in front of it (unlike aiAccess), so there's no
  // server-side enforcement of this limit yet. `profile` is null while loading or on a
  // transient fetch error, which fails this check closed (button stays enabled) rather
  // than blocking creation on a fetch hiccup.
  const { profile, can } = useProfile()
  const atTripLimit = profile !== null && !can({ limit: 'maxActiveTrips', currentValue: upcoming.length })

  async function handleConfirmDelete() {
    if (!deletingTrip) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteTrip(deletingTrip.id)
      setDeletingTrip(null)
    } catch (err) {
      logClientError('TripsListScreen.handleConfirmDelete', err)
      setDeleteError(strings.deleteTrip.errorGeneric)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-slate-50 lg:max-w-5xl">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-4">
        <h1 className="text-lg font-semibold text-slate-900">{strings.home.title}</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            aria-label={strings.account.accountCta}
            title={strings.account.accountCta}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            👤
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            disabled={atTripLimit}
            aria-label={strings.home.createCta}
            title={atTripLimit ? strings.home.tripLimitReached : undefined}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-600 text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-teal-300"
          >
            <PlusIcon className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="px-4 py-4 lg:px-8">
        {loading && (
          <div className="flex flex-col items-center gap-2 py-16 text-slate-500">
            <Spinner />
            <p className="text-sm">{strings.home.loading}</p>
          </div>
        )}

        {!loading && error && (
          <p className="py-16 text-center text-sm text-red-600">{strings.home.errorLoading}</p>
        )}

        {!loading && !error && trips.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <h2 className="text-base font-medium text-slate-900">{strings.home.emptyTitle}</h2>
            <p className="text-sm text-slate-500">{strings.home.emptyBody}</p>
            <Button onClick={() => setShowCreateModal(true)} disabled={atTripLimit}>
              {strings.home.createCta}
            </Button>
            {atTripLimit && <p className="text-xs text-red-600">{strings.home.tripLimitReached}</p>}
          </div>
        )}

        {!loading && !error && trips.length > 0 && (
          <div className="space-y-6">
            <TripSection
              title={strings.sections.upcoming}
              trips={upcoming}
              onEdit={setEditingTrip}
              onDelete={setDeletingTrip}
            />
            <TripSection
              title={strings.sections.past}
              trips={past}
              onEdit={setEditingTrip}
              onDelete={setDeletingTrip}
            />
          </div>
        )}

        <footer className="py-8 text-center">
          <Link to="/privacy" className="text-xs text-slate-400 underline hover:text-slate-600">
            {strings.home.privacyLink}
          </Link>
        </footer>
      </main>

      {showAccountModal && <AccountModal onClose={() => setShowAccountModal(false)} />}

      {showCreateModal && (
        <TripFormModal onClose={() => setShowCreateModal(false)} onSubmit={createTrip} />
      )}

      {editingTrip && (
        <TripFormModal
          trip={editingTrip}
          onClose={() => setEditingTrip(null)}
          onSubmit={(input) => updateTrip(editingTrip.id, input)}
        />
      )}

      {deletingTrip && (
        <ConfirmDialog
          title={strings.deleteTrip.confirmTitle}
          message={deleteError ? `${strings.deleteTrip.confirmMessage} ${deleteError}` : strings.deleteTrip.confirmMessage}
          confirmLabel={strings.deleteTrip.confirmCta}
          cancelLabel={strings.deleteTrip.cancelCta}
          onConfirm={handleConfirmDelete}
          onCancel={() => {
            setDeletingTrip(null)
            setDeleteError(null)
          }}
          confirming={deleting}
        />
      )}
    </div>
  )
}

function TripSection({
  title,
  trips,
  onEdit,
  onDelete,
}: {
  title: string
  trips: Trip[]
  onEdit: (trip: Trip) => void
  onDelete: (trip: Trip) => void
}) {
  if (trips.length === 0) return null

  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid lg:grid-cols-3 lg:gap-4 lg:divide-y-0 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent">
        {trips.map((trip) => (
          <TripListItem key={trip.id} trip={trip} onEdit={onEdit} onDelete={onDelete} />
        ))}
      </ul>
    </section>
  )
}

// TABI shared-trips step (c): the delete button used to show on every trip with no
// role check at all (an editor/viewer clicking it just got a silent RLS failure, per
// the step (b) code audit) -- gated here via useTripRole(), the one place this check
// lives now, same as ShareSection. "Shared with you" uses the same hook so the two
// never drift out of sync with each other.
function TripListItem({
  trip,
  onEdit,
  onDelete,
}: {
  trip: Trip
  onEdit: (trip: Trip) => void
  onDelete: (trip: Trip) => void
}) {
  const { role } = useTripRole(trip.id)
  const isOwner = role === 'owner'

  return (
    <li className="flex items-center lg:overflow-hidden lg:rounded-xl lg:border lg:border-slate-200 lg:bg-white">
      <Link to={`/trips/${trip.id}`} className="block flex-1 px-4 py-3 hover:bg-slate-50">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-slate-900">{trip.name}</p>
          {!isOwner && role !== null && (
            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">
              {strings.home.sharedWithYouBadge}
            </span>
          )}
        </div>
        {trip.destinations.length > 0 && (
          <p className="text-xs text-slate-500">
            {trip.destinations.map((code) => countryName(code) ?? code).join(', ')}
          </p>
        )}
        <p className="text-xs text-slate-500">{formatDateRange(trip.start_date, trip.end_date)}</p>
      </Link>
      <button
        type="button"
        onClick={() => onEdit(trip)}
        aria-label={strings.editTrip.editCta}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      >
        ✎
      </button>
      {isOwner && (
        <button
          type="button"
          onClick={() => onDelete(trip)}
          aria-label={strings.deleteTrip.deleteCta}
          className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-red-600"
        >
          🗑
        </button>
      )}
    </li>
  )
}

function splitByDate(trips: Trip[]) {
  const today = new Date().toISOString().slice(0, 10)
  const upcoming: Trip[] = []
  const past: Trip[] = []

  for (const trip of trips) {
    const isPast = trip.end_date !== null && trip.end_date < today
    if (isPast) {
      past.push(trip)
    } else {
      upcoming.push(trip)
    }
  }

  return { upcoming, past }
}

// TABI-119: reuse the shared date formatters everywhere — never raw ISO strings.
function formatDateRange(start: string | null, end: string | null) {
  if (!start && !end) return 'Dates not set'
  if (start && end) return formatDateRangeLabel(start, end)
  return formatDayPillLabel(start ?? end!)
}
