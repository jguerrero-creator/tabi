import { useParams } from 'react-router-dom'
import { MenuHeader } from '../../components/menu/MenuHeader'
import { Spinner } from '../../components/ui/Spinner'
import { strings } from '../../lib/strings'
import { useTrip } from '../trips/useTrip'
import { useTripTravelers } from '../trips/useTripTravelers'
import { PackingTable } from './PackingTable'
import { useTripPackingChecks } from './useTripPackingChecks'
import { useTripPackingItems } from './useTripPackingItems'

/**
 * Manual packing list (TABI) — one item per row, a tick-box column per named
 * traveler. No weather, no auto-generation (TABI-73 is a separate, untouched idea).
 */
export function PackingMenuScreen() {
  const { tripId } = useParams<{ tripId: string }>()
  const { trip, loading: tripLoading, error: tripError } = useTrip(tripId ?? '')
  // Read-only here, same as Budget — travelers are added/renamed/removed from the
  // trip's own settings (TripFormModal), and re-fetching on every Packing mount is
  // how this screen stays in sync with that without any live subscription.
  const {
    travelers,
    loading: travelersLoading,
    error: travelersError,
  } = useTripTravelers(tripId ?? '', trip?.traveler_count ?? 1, () => {})
  const {
    items,
    loading: itemsLoading,
    error: itemsError,
    createItem,
    renameItem,
    setNote,
    deleteItem,
  } = useTripPackingItems(tripId ?? '')
  const {
    checks,
    systemTravelerId,
    loading: checksLoading,
    error: checksError,
    isChecked,
    toggleCheck,
    toggleSoloCheck,
  } = useTripPackingChecks(tripId ?? '')

  const loading = tripLoading || travelersLoading || itemsLoading || checksLoading
  const error = tripError || travelersError || itemsError || checksError

  return (
    <>
      <MenuHeader title={strings.menus.packing} subtitle={trip?.name} />

      <main className="px-4 py-4">
        {loading && (
          <div className="flex flex-col items-center gap-2 py-16 text-slate-500">
            <Spinner />
            <p className="text-sm">{strings.packingMenu.loading}</p>
          </div>
        )}

        {!loading && error && (
          <p className="py-16 text-center text-sm text-red-600">{strings.packingMenu.errorLoading}</p>
        )}

        {!loading && !error && (
          <PackingTable
            items={items}
            travelers={travelers}
            checks={checks}
            systemTravelerId={systemTravelerId}
            isChecked={isChecked}
            onToggle={toggleCheck}
            onToggleSolo={toggleSoloCheck}
            onCreateItem={createItem}
            onRenameItem={renameItem}
            onSetNote={setNote}
            onDeleteItem={deleteItem}
          />
        )}
      </main>
    </>
  )
}
