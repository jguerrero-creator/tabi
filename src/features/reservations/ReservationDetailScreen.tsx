import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AddressCandidatePicker } from '../../components/ui/AddressCandidatePicker'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Field } from '../../components/ui/Field'
import type { MapPoint } from '../../components/ui/MiniMap'
import { MiniMap } from '../../components/ui/MiniMap'
import type { PlaceAutocompleteSelection } from '../../components/ui/PlaceAutocompleteField'
import { PlaceAutocompleteField } from '../../components/ui/PlaceAutocompleteField'
import { ReservationIcon, reservationTypeBadgeClasses } from '../../components/ui/ReservationTypeIcon'
import { Spinner } from '../../components/ui/Spinner'
import { StatusPicker } from '../../components/ui/StatusPicker'
import {
  addDurationToTime,
  durationHoursMinutes,
  formatInZone,
  localDateKey,
  localTimeKey,
  localTimeZone,
  zonedTimeToUtc,
} from '../../lib/datetime'
import {
  AddressNotFoundError,
  AddressSelectionCancelledError,
  fetchGeocodeByPlaceId,
  resolveAddress,
  type GeocodeCandidate,
  type GeocodeResult,
} from '../../lib/geocode'
import { logClientError } from '../../lib/logError'
import type { RegularOpeningHours } from '../../lib/placeOpeningHours'
import { placePhotoUrl } from '../../lib/placesSearch'
import { strings } from '../../lib/strings'
import { showSavedToast } from '../../lib/toast'
import type {
  ActivitySubtype,
  MealSubtype,
  PriceBasis,
  Reservation,
  ReservationStatus,
  ReservationType,
  TransportMode,
} from '../../types/reservation'
import type { ChecklistItem } from '../../types/checklistItem'
import { addDays, nightsBetween } from '../stay/computeAccommodationGaps'
import { defaultPriceBasisForType } from '../budget/computeBudgetSummary'
import { useTrip } from '../trips/useTrip'
import { checkClosedAtPlannedTime, WEEKDAY_NAMES } from './closedOnDay'
import { transportRouteName } from './transportRouteName'
import { extendedTripRange, outOfPeriodField, type OutOfPeriodField } from './tripPeriod'
import { useAddressPicker } from './useAddressPicker'
import { useChecklistItems } from './useChecklistItems'
import {
  getPlaceOrChecklistSubtype,
  isChecklistReservation,
  isPlaceOrChecklistType,
  type PlaceOrChecklistSubtype,
} from './placeOrChecklistSubtype'
import { useReservation } from './useReservation'
import { ChecklistItemsSection } from './ChecklistItemsSection'
import { VehicleRentalLegsSection } from './VehicleRentalLegsSection'

// Mirrors AddReservationModal's own fallback (TABI-76 dependency) — only used if `trip` hasn't loaded yet.
const DAY_START_TIME_FALLBACK = '08:00'

const STAY_CHECKIN_DATE_FIELD_ID = 'reservation-checkin-date'
const STAY_CHECKOUT_DATE_FIELD_ID = 'reservation-checkout-date'
const TRANSPORT_START_DATE_FIELD_ID = 'reservation-transport-start-date'
const TRANSPORT_END_DATE_FIELD_ID = 'reservation-transport-end-date'
const ACTIVITY_START_DATE_FIELD_ID = 'reservation-activity-start-date'

type ResolvedPlace = GeocodeResult & { placeName: string | null }

// Collapsing to 'auto' first keeps the scrollHeight read below accurate when text shrinks
// (e.g. a paste gets undone) — the textarea's CSS min-height floor still clamps the
// rendered box throughout, so this never flashes down to a tiny box in between.
function autosizeNoteTextarea(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

type DatedCandidate = {
  start_at: string | null
  end_at: string | null
  start_timezone: string | null
  end_timezone: string | null
}

export function ReservationDetailScreen() {
  const { reservationId } = useParams<{ reservationId: string }>()
  const navigate = useNavigate()
  const { reservation, loading, error, updateReservation, deleteReservation } = useReservation(
    reservationId ?? '',
  )

  if (loading) {
    return (
      <ScreenShell onBack={() => navigate(-1)}>
        <div className="flex flex-col items-center gap-2 py-16 text-slate-500">
          <Spinner />
          <p className="text-sm">{strings.reservationDetail.loading}</p>
        </div>
      </ScreenShell>
    )
  }

  if (error) {
    return (
      <ScreenShell onBack={() => navigate(-1)}>
        <p className="py-16 text-center text-sm text-red-600">{strings.reservationDetail.errorLoading}</p>
      </ScreenShell>
    )
  }

  if (!reservation) {
    return (
      <ScreenShell onBack={() => navigate(-1)}>
        <p className="py-16 text-center text-sm text-slate-500">{strings.reservationDetail.notFound}</p>
      </ScreenShell>
    )
  }

  return (
    <ReservationDetailBody
      reservation={reservation}
      onBack={() => navigate(-1)}
      onUpdate={updateReservation}
      onDelete={async () => {
        await deleteReservation()
        navigate(-1)
      }}
    />
  )
}

// Sticky (not FormSheet's bounded-height/overflow-auto modal trick) since this is a full
// page with document-level scroll — same "Save always reachable" intent as FormSheet's
// floating header (TABI-145), just the full-page equivalent of it.
function ScreenShell({
  onBack,
  headerActions,
  children,
}: {
  onBack: () => void
  headerActions?: ReactNode
  children: ReactNode
}) {
  return (
    // lg:max-w-[1600px] (not a stepped lg/xl/2xl max-w-*) so the page genuinely grows
    // with the window between the lg breakpoint and the cap, instead of jumping between
    // flat plateaus — 1600px keeps the widest grid columns (Notes, the properties
    // column) comfortably readable rather than stretching into absurdly long lines.
    <div className="mx-auto min-h-screen max-w-lg bg-slate-50 lg:max-w-[1600px]">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={strings.common.back}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
        >
          ←
        </button>
        {headerActions && <div className="flex shrink-0 items-center gap-2">{headerActions}</div>}
      </header>
      <main className="px-4 py-4 lg:px-8">{children}</main>
    </div>
  )
}

interface ReservationDetailBodyProps {
  reservation: Reservation
  onBack: () => void
  onUpdate: (patch: Partial<Reservation>) => Promise<Reservation>
  onDelete: () => Promise<void>
}

function ReservationDetailBody({ reservation, onBack, onUpdate, onDelete }: ReservationDetailBodyProps) {
  // TABI-16: currency is inherited from the trip, never picked per reservation — this screen
  // needs the trip to fill in a reservation saved without a price (price_currency still null).
  const { trip, updateDates: updateTripDates } = useTrip(reservation.trip_id)
  // Save moves to the sticky header (outside this screen's <form>) but must stay the same
  // submit — the form attribute wires a header button back to this id.
  const formId = useId()
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [saving, setSaving] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const { candidates, requestPick, selectCandidate, cancelPick } = useAddressPicker()
  // Bug: "ReservationDetailScreen.tsx n'a aucun contrôle 'Outside trip dates'" — parity with
  // AddReservationModal's TABI-113 check, which the create flow already enforces. Editing a
  // Stay/Transport date on an existing reservation to fall outside the trip's dates was
  // silently accepted; this gates the save behind the same explicit confirm.
  const [outOfPeriodConfirm, setOutOfPeriodConfirm] = useState<{
    patch: Partial<Reservation>
    field: OutOfPeriodField
    candidate: DatedCandidate
  } | null>(null)

  const [name, setName] = useState(reservation.name)
  const [note, setNote] = useState(reservation.note ?? '')
  const [priceAmount, setPriceAmount] = useState(reservation.price_amount?.toString() ?? '')
  // TABI-265: starts at whatever's actually stored (often null — the type's own default, see
  // resolvePriceBasis below) and only becomes explicit once the selector is touched.
  const [priceBasis, setPriceBasis] = useState<PriceBasis | null>(reservation.price_basis)
  // TABI-268: hidden for to_book (see the render below, gated on the live reservation.status --
  // status changes autosave immediately via handleStatusChange, so there's no separate local
  // status state to read here). Initialized straight from paid_at, not isReservationPaid: this
  // control only ever renders when status isn't to_book, so the status half of that check is
  // already guaranteed true whenever it matters.
  const [paid, setPaid] = useState(reservation.paid_at != null)
  const [confirmationNumber, setConfirmationNumber] = useState(reservation.confirmation_number ?? '')
  const [parkingIncluded, setParkingIncluded] = useState<boolean | null>(reservation.stay_parking_included)
  const [transportMode, setTransportMode] = useState<TransportMode | null>(reservation.transport_mode)
  const [checkInDeadline, setCheckInDeadline] = useState(reservation.stay_check_in_deadline?.slice(0, 5) ?? '')
  const [bookByDate, setBookByDate] = useState(reservation.book_by_date ?? '')
  // TABI-144: check-in/check-out time may be a standard default (see AddReservationModal) —
  // editable here, with the original snapshot kept to detect an actual edit before clearing
  // the "default" flag (mirrors the address dirty-check in geocodeIfChanged below).
  const [checkInTime, setCheckInTime] = useState(() =>
    reservation.type === 'stay' && reservation.start_at
      ? localTimeKey(reservation.start_at, reservation.start_timezone)
      : '',
  )
  const [checkOutTime, setCheckOutTime] = useState(() =>
    reservation.type === 'stay' && reservation.end_at
      ? localTimeKey(reservation.end_at, reservation.end_timezone)
      : '',
  )
  const initialCheckInTimeRef = useRef(checkInTime)
  const initialCheckOutTimeRef = useRef(checkOutTime)
  // TABI-160: dates were previously not editable here at all — reuses the same "number of
  // nights" derivation as AddReservationModal (TABI-112) rather than asking for a checkout
  // date directly, with the same initial-snapshot dirty-check pattern as the times above.
  const [checkInDate, setCheckInDate] = useState(() =>
    reservation.type === 'stay' && reservation.start_at
      ? localDateKey(reservation.start_at, reservation.start_timezone)
      : '',
  )
  const [checkOutDate, setCheckOutDate] = useState(() =>
    reservation.type === 'stay' && reservation.end_at
      ? localDateKey(reservation.end_at, reservation.end_timezone)
      : '',
  )
  const [nights, setNights] = useState(() =>
    reservation.type === 'stay' && reservation.start_at && reservation.end_at
      ? String(
          nightsBetween(
            localDateKey(reservation.start_at, reservation.start_timezone),
            localDateKey(reservation.end_at, reservation.end_timezone),
          ),
        )
      : '',
  )
  const [manualEndDate, setManualEndDate] = useState(false)
  const initialCheckInDateRef = useRef(checkInDate)
  const initialCheckOutDateRef = useRef(checkOutDate)
  // TABI-182: symmetric to the TABI-160 Stay block above, but for Activity — previously there
  // was no UI at all to edit an Activity's start date/time or add a missing end/duration.
  // Step 4c (Meal plan): a Meal shares this exact date model (start + duration, no end-date
  // field) — gated by isPlaceOrChecklistType rather than renaming every "activity"-prefixed
  // identifier below, same precedent as activityDatePatch/datePatchByType further down.
  const [activityStartDate, setActivityStartDate] = useState(() =>
    isPlaceOrChecklistType(reservation.type) && reservation.start_at
      ? localDateKey(reservation.start_at, reservation.start_timezone)
      : '',
  )
  const [activityStartTime, setActivityStartTime] = useState(() =>
    isPlaceOrChecklistType(reservation.type) && reservation.start_at
      ? localTimeKey(reservation.start_at, reservation.start_timezone)
      : '',
  )
  const initialActivityStartTimeRef = useRef(activityStartTime)
  const [durationHours, setDurationHours] = useState(() => {
    if (!isPlaceOrChecklistType(reservation.type) || !reservation.start_at || !reservation.end_at) return ''
    return String(durationHoursMinutes(reservation.start_at, reservation.end_at).hours)
  })
  const [durationMinutes, setDurationMinutes] = useState(() => {
    if (!isPlaceOrChecklistType(reservation.type) || !reservation.start_at || !reservation.end_at) return ''
    return String(durationHoursMinutes(reservation.start_at, reservation.end_at).minutes)
  })
  // TABI-211: Transport had no date/time editing at all — same "editable dates in the detail
  // screen" gap TABI-160 already closed for Stay, mirrored here: separate date/time state per
  // leg, with the same initial-snapshot dirty-check as Stay's checkInTime/checkOutTime so editing
  // something else (price, note…) without touching a defaulted time doesn't clear its "Default"
  // badge. A vehicle rental (at_disposal) only ever collects dates, same as at creation (TABI-123).
  // TABI checklist: this subtype's own status doesn't apply (spec: inherently "decide on
  // location", fixed at creation, never surfaced as an editable picker) and it has no single
  // fixed place of its own — its candidate places live in ChecklistItemsSection instead.
  // Step 4a (Meal plan): isChecklistReservation also recognizes a checklist-subtype Meal —
  // identical to this line's old `reservation.type === 'activity' && activity_subtype ===
  // 'checklist'` for every existing type, since Meal can't exist here yet either way.
  const isChecklist = isChecklistReservation(reservation)
  // TABI-265: tracks the type's own default until priceBasis is explicitly set.
  const effectivePriceBasis = priceBasis ?? defaultPriceBasisForType(reservation.type)
  // Single useChecklistItems instance for this whole screen — called unconditionally (Rules of
  // Hooks; harmless no-op query for non-Activity types) so both the picker below and
  // ChecklistItemsSection share one source of truth instead of drifting out of sync.
  const {
    items: checklistItems,
    loading: checklistItemsLoading,
    error: checklistItemsError,
    addItem: addChecklistItem,
    renameItem: renameChecklistItem,
    deleteItem: deleteChecklistItem,
    clearItems: clearChecklistItems,
  } = useChecklistItems(reservation.id, reservation.trip_id)
  const [switchingSubtype, setSwitchingSubtype] = useState(false)
  const [subtypeSwitchError, setSubtypeSwitchError] = useState<string | null>(null)
  const [convertToPlaceChooserOpen, setConvertToPlaceChooserOpen] = useState(false)
  const isTransportAtDisposal = reservation.type === 'transport' && reservation.transport_subtype === 'at_disposal'
  const transportLegLabels = isTransportAtDisposal
    ? strings.reservationLegLabelsAtDisposal
    : strings.reservationLegLabels.transport
  const [transportStartDate, setTransportStartDate] = useState(() =>
    reservation.type === 'transport' && reservation.start_at
      ? localDateKey(reservation.start_at, reservation.start_timezone)
      : '',
  )
  const [transportStartTime, setTransportStartTime] = useState(() =>
    reservation.type === 'transport' && reservation.start_at
      ? localTimeKey(reservation.start_at, reservation.start_timezone)
      : '',
  )
  const [transportEndDate, setTransportEndDate] = useState(() =>
    reservation.type === 'transport' && reservation.end_at
      ? localDateKey(reservation.end_at, reservation.end_timezone)
      : '',
  )
  const [transportEndTime, setTransportEndTime] = useState(() =>
    reservation.type === 'transport' && reservation.end_at
      ? localTimeKey(reservation.end_at, reservation.end_timezone)
      : '',
  )
  const initialTransportStartDateRef = useRef(transportStartDate)
  const initialTransportStartTimeRef = useRef(transportStartTime)
  const initialTransportEndDateRef = useRef(transportEndDate)
  const initialTransportEndTimeRef = useRef(transportEndTime)
  const [startAddress, setStartAddress] = useState(reservation.start_address ?? '')
  const [endAddress, setEndAddress] = useState(reservation.end_address ?? '')
  const [startPlace, setStartPlace] = useState<ResolvedPlace | null>(null)
  const [endPlace, setEndPlace] = useState<ResolvedPlace | null>(null)

  // TABI-122: point-to-point transport has no free-text name — it's derived from the route.
  const isAutoNamedTransport =
    reservation.type === 'transport' && reservation.transport_subtype === 'point_to_point'

  const points: MapPoint[] = []
  if (reservation.start_lat !== null && reservation.start_lng !== null) {
    points.push({
      lat: reservation.start_lat,
      lng: reservation.start_lng,
      label: reservation.start_place_name ?? strings.reservationDetail.startLabel,
      status: reservation.status,
    })
  }
  if (
    reservation.type === 'transport' &&
    reservation.end_lat !== null &&
    reservation.end_lng !== null
  ) {
    points.push({
      lat: reservation.end_lat,
      lng: reservation.end_lng,
      label: reservation.end_place_name ?? strings.reservationDetail.endLabel,
      status: reservation.status,
    })
  }

  // Mirrors AddReservationModal's TABI-112 effect: while manualEndDate is off, checkout follows
  // check-in + nights. Invalid/blank nights leave the last valid checkOutDate alone rather than
  // clearing it, since — unlike the add flow — there's always an existing date to fall back to.
  useEffect(() => {
    if (reservation.type !== 'stay' || manualEndDate) return
    const n = Number(nights)
    if (!checkInDate || nights.trim() === '' || !Number.isFinite(n) || n < 1) return
    setCheckOutDate(addDays(checkInDate, Math.trunc(n)))
  }, [reservation.type, manualEndDate, checkInDate, nights])

  // Sizes Notes for any pre-existing note on load, same as the onChange call below does
  // while typing.
  useEffect(() => {
    if (noteTextareaRef.current) autosizeNoteTextarea(noteTextareaRef.current)
  }, [])

  async function handleStatusChange(status: ReservationStatus) {
    await onUpdate({ status })
  }

  // New feature, 2026-09-30: autosaves immediately, mirroring handleStatusChange right
  // above — it lives outside the main form for the same reason status does (it's an
  // always-visible control next to it, not part of the Save/Cancel-gated field set).
  // Preserved across a status toggle rather than cleared (decided behavior): this only
  // ever writes book_by_date, never touches status itself.
  async function handleBookByDateChange(value: string) {
    setBookByDate(value)
    await onUpdate({ book_by_date: value || null })
  }

  // Backlog: "Permettre de convertir une Activité existante (place) en checklist... sans
  // perdre les notes" — `note` is a generic field never touched by either branch below, so it
  // survives automatically; only the location-specific fields (place ↔ checklist_items) move.
  // Step 4c (Meal plan): `next` now also carries a MealSubtype for a Meal reservation —
  // identical underlying values ('place' | 'checklist'), compared against whichever column
  // actually applies via getPlaceOrChecklistSubtype rather than reservation.activity_subtype
  // directly (which is always null for a Meal row).
  async function handleSubtypeChange(next: PlaceOrChecklistSubtype) {
    if (next === getPlaceOrChecklistSubtype(reservation)) return
    setSubtypeSwitchError(null)
    if (next === 'checklist') {
      await convertToChecklist()
    } else if (reservation.checklist_item_count > 0) {
      // Bug (reported, repro'd): this used to read `checklistItems.length` — useChecklistItems'
      // own fetch, which can still be empty right after the detail screen mounts/remounts. A
      // subtype click that lands before that fetch resolves saw a false 0 and skipped straight
      // to `convertToPlace(null)`, silently dropping the location without ever asking which item
      // to keep. checklist_item_count arrives WITH the reservation row itself (DB-trigger
      // maintained, no fetch of its own) — this decision no longer has a loading window at all.
      setConvertToPlaceChooserOpen(true)
    } else {
      await convertToPlace(null)
    }
  }

  // place → checklist: the existing linked place (if any) is preserved as the checklist's
  // first item rather than discarded — it's real work the traveler already did finding it.
  async function convertToChecklist() {
    setSwitchingSubtype(true)
    try {
      const hasExistingPlace = reservation.start_lat !== null || reservation.start_address !== null
      if (hasExistingPlace) {
        await addChecklistItem({
          name: reservation.start_place_name ?? reservation.name,
          place: {
            address: reservation.start_address,
            lat: reservation.start_lat,
            lng: reservation.start_lng,
            googlePlaceId: reservation.place_google_id,
            category: reservation.place_category,
            rating: reservation.place_rating,
            userRatingsTotal: reservation.place_user_ratings_total,
            photoRef: reservation.place_photo_ref,
          },
        })
      }
      await onUpdate({
        // Step 4c (Meal plan): writes whichever subtype column actually applies — Activity's
        // activity_subtype or Meal's meal_subtype, never both, mirroring buildTypeSpecificColumns.
        ...(reservation.type === 'meal' ? { meal_subtype: 'checklist' } : { activity_subtype: 'checklist' }),
        // A checklist's status is fixed/hidden (see isChecklist gates below) — must actually
        // be decide_later once the picker disappears, not just visually ignored.
        status: 'decide_later',
        start_address: null,
        start_lat: null,
        start_lng: null,
        start_place_name: null,
        start_city: null,
        place_google_id: null,
        place_rating: null,
        place_user_ratings_total: null,
        place_photo_ref: null,
        place_category: null,
        place_opening_hours: null,
      })
      // The "Start address" field below has its own local edit-buffer (startAddress/startPlace)
      // independent of `reservation` — onUpdate alone won't refresh it, so it'd otherwise keep
      // showing the just-cleared address until the user touches the field or reloads the page.
      setStartAddress('')
      setStartPlace(null)
      showSavedToast(strings.common.saved)
    } catch (err) {
      logClientError('ReservationDetailScreen.convertToChecklist', err)
      setSubtypeSwitchError(strings.activitySubtypeSwitch.errorGeneric(strings.reservationType[reservation.type]))
    } finally {
      setSwitchingSubtype(false)
    }
  }

  // checklist → place: only one address fits on a place-subtype Activity/Meal. `chosen` is the
  // item to promote (its address/place metadata copied onto the reservation itself), or null
  // to clear the location entirely — either way the whole checklist_items list is then cleared,
  // since leaving items behind would let them silently reappear on a later switch back.
  async function convertToPlace(chosen: ChecklistItem | null) {
    setSwitchingSubtype(true)
    try {
      // Step 4c (Meal plan): same subtype-column split as convertToChecklist above.
      const subtypeColumn = reservation.type === 'meal' ? ({ meal_subtype: 'place' } as const) : ({ activity_subtype: 'place' } as const)
      await onUpdate(
        chosen
          ? {
              ...subtypeColumn,
              start_address: chosen.address,
              start_lat: chosen.lat,
              start_lng: chosen.lng,
              start_place_name: chosen.name,
              place_google_id: chosen.place_google_id,
              place_rating: chosen.place_rating,
              place_user_ratings_total: chosen.place_user_ratings_total,
              place_photo_ref: chosen.place_photo_ref,
              place_category: chosen.place_category,
            }
          : subtypeColumn,
      )
      // Unconditional (clearItems deletes by reservation_id server-side, harmless if already
      // empty) — same reasoning as the checklist_item_count switch above, this must not depend
      // on the local checklistItems fetch having resolved either.
      await clearChecklistItems()
      // Same local edit-buffer resync as convertToChecklist above — reflect the promoted
      // item's address (or a cleared field, if discarding) immediately, not just in `reservation`.
      setStartAddress(chosen?.address ?? '')
      setStartPlace(null)
      setConvertToPlaceChooserOpen(false)
      showSavedToast(strings.common.saved)
    } catch (err) {
      logClientError('ReservationDetailScreen.convertToPlace', err)
      setSubtypeSwitchError(strings.activitySubtypeSwitch.errorGeneric(strings.reservationType[reservation.type]))
    } finally {
      setSwitchingSubtype(false)
    }
  }

  // Preview-only: the resolved place name is only known once an address has been
  // re-geocoded (startPlace/endPlace); until then, fall back to the reservation's
  // existing place name as long as the address text hasn't been edited.
  function previewLegPlaceName(
    resolved: ResolvedPlace | null,
    currentAddress: string,
    originalAddress: string | null,
    originalPlaceName: string | null,
  ): string | null {
    if (resolved) return resolved.placeName
    return currentAddress.trim() === (originalAddress ?? '').trim() ? originalPlaceName : null
  }

  function handleStartAddressChange(text: string) {
    setStartAddress(text)
    setStartPlace(null)
  }

  function handleEndAddressChange(text: string) {
    setEndAddress(text)
    setEndPlace(null)
  }

  async function handleStartPlaceSelect({ placeId, placeName }: PlaceAutocompleteSelection) {
    setGeocoding(true)
    try {
      const result = await fetchGeocodeByPlaceId(placeId)
      setStartPlace({ ...result, placeName })
    } catch {
      // Fall back silently — handleSave's free-text geocodeIfChanged() covers this.
    } finally {
      setGeocoding(false)
    }
  }

  async function handleEndPlaceSelect({ placeId, placeName }: PlaceAutocompleteSelection) {
    setGeocoding(true)
    try {
      const result = await fetchGeocodeByPlaceId(placeId)
      setEndPlace({ ...result, placeName })
    } catch {
      // Fall back silently — handleSave's free-text geocodeIfChanged() covers this.
    } finally {
      setGeocoding(false)
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault()
    setFormError(null)

    // TABI-160: dates/nights validated and folded into the patch alongside the TABI-144 times —
    // only include start_at/end_at when something actually changed, same dirty-check shape as
    // the rest of this form.
    let stayDatePatch: Partial<Reservation> = {}
    if (reservation.type === 'stay' && reservation.start_at && reservation.end_at) {
      if (!manualEndDate && (nights.trim() === '' || Number(nights) < 1)) {
        setFormError(strings.reservationDetail.errorNightsRequired)
        return
      }

      const effectiveCheckInTime = checkInTime.trim() || initialCheckInTimeRef.current
      const effectiveCheckOutTime = checkOutTime.trim() || initialCheckOutTimeRef.current
      const effectiveCheckInDate = checkInDate || initialCheckInDateRef.current
      const effectiveCheckOutDate = checkOutDate || initialCheckOutDateRef.current
      const newStartAt = zonedTimeToUtc(
        effectiveCheckInDate,
        effectiveCheckInTime,
        reservation.start_timezone ?? localTimeZone(),
      )
      const newEndAt = zonedTimeToUtc(
        effectiveCheckOutDate,
        effectiveCheckOutTime,
        reservation.end_timezone ?? localTimeZone(),
      )
      if (newEndAt <= newStartAt) {
        setFormError(strings.reservationDetail.errorEndBeforeStart)
        return
      }

      const startDateChanged = effectiveCheckInDate !== initialCheckInDateRef.current
      const startTimeChanged =
        checkInTime.trim() !== '' && checkInTime !== initialCheckInTimeRef.current
      const endDateChanged = effectiveCheckOutDate !== initialCheckOutDateRef.current
      const endTimeChanged =
        checkOutTime.trim() !== '' && checkOutTime !== initialCheckOutTimeRef.current

      stayDatePatch = {
        ...(startDateChanged || startTimeChanged
          ? { start_at: newStartAt, ...(startTimeChanged ? { start_time_is_default: false } : {}) }
          : {}),
        ...(endDateChanged || endTimeChanged
          ? { end_at: newEndAt, ...(endTimeChanged ? { end_time_is_default: false } : {}) }
          : {}),
      }
    }

    // TABI-182: same idea as stayDatePatch above, but Activity's start/end can legitimately be
    // null both before and after editing (unlike Stay, which always has both from creation) —
    // so this compares directly against the current start_at/end_at rather than an initial-value
    // dirty-check. A date with no time falls back to the trip's day-start time instead of
    // erroring (TABI-76 dependency, Bugs — a date-only Activity used to be rejected here entirely,
    // contradicting the Add form's own TABI-16 spec), flagged via start_time_is_default the same
    // way Stay/Transport already do; an explicit time clears that flag.
    let activityDatePatch: Partial<Reservation> = {}
    if (isPlaceOrChecklistType(reservation.type)) {
      const trimmedStartDate = activityStartDate.trim()
      const trimmedStartTime = activityStartTime.trim()
      const hours = Number(durationHours) || 0
      const minutes = Number(durationMinutes) || 0
      const hasDuration = hours > 0 || minutes > 0

      if (trimmedStartTime && !trimmedStartDate) {
        setFormError(strings.addReservation.errorStartRequired)
        return
      }

      // Only a genuinely typed-in time counts as "confirmed" — a field still showing its
      // untouched initial value (which may itself have been a previous default) must not
      // suddenly read as the user having committed to that exact time.
      const startTimeChanged = trimmedStartTime !== '' && trimmedStartTime !== initialActivityStartTimeRef.current
      const effectiveStartTime =
        trimmedStartTime || (trip?.day_start_time.slice(0, 5) ?? DAY_START_TIME_FALLBACK)

      let newStartAt: string | null = null
      if (trimmedStartDate && effectiveStartTime) {
        newStartAt = zonedTimeToUtc(trimmedStartDate, effectiveStartTime, reservation.start_timezone ?? localTimeZone())
      }

      let newEndAt: string | null = null
      if (newStartAt && hasDuration) {
        const endTimeStr = addDurationToTime(effectiveStartTime, hours, minutes)
        newEndAt = zonedTimeToUtc(
          trimmedStartDate,
          endTimeStr,
          reservation.end_timezone ?? reservation.start_timezone ?? localTimeZone(),
        )
        if (newEndAt <= newStartAt) {
          setFormError(strings.reservationDetail.errorDurationCrossesMidnight)
          return
        }
      }

      activityDatePatch = {
        ...(newStartAt !== reservation.start_at
          ? {
              start_at: newStartAt,
              ...(newStartAt
                ? {
                    start_time_is_default:
                      trimmedStartTime === '' ? true : startTimeChanged ? false : reservation.start_time_is_default,
                  }
                : {}),
            }
          : {}),
        ...(newEndAt !== reservation.end_at ? { end_at: newEndAt } : {}),
      }
    }

    // TABI-211: Transport's departure/arrival, previously not editable at all here — same
    // initial-snapshot dirty-check shape as stayDatePatch above (both legs are always real, timed
    // events at creation, unlike Activity). An at_disposal leg has no time field to edit, so its
    // effective time always falls back to whatever was already stored.
    let transportDatePatch: Partial<Reservation> = {}
    if (reservation.type === 'transport' && reservation.start_at && reservation.end_at) {
      const effectiveStartDate = transportStartDate || initialTransportStartDateRef.current
      const effectiveEndDate = transportEndDate || initialTransportEndDateRef.current
      const effectiveStartTime = isTransportAtDisposal
        ? initialTransportStartTimeRef.current
        : transportStartTime.trim() || initialTransportStartTimeRef.current
      const effectiveEndTime = isTransportAtDisposal
        ? initialTransportEndTimeRef.current
        : transportEndTime.trim() || initialTransportEndTimeRef.current

      const newStartAt = zonedTimeToUtc(effectiveStartDate, effectiveStartTime, reservation.start_timezone ?? localTimeZone())
      const newEndAt = zonedTimeToUtc(effectiveEndDate, effectiveEndTime, reservation.end_timezone ?? localTimeZone())
      if (newEndAt <= newStartAt) {
        setFormError(strings.addReservation.errorEndBeforeStart)
        return
      }

      const startDateChanged = effectiveStartDate !== initialTransportStartDateRef.current
      const startTimeChanged =
        !isTransportAtDisposal &&
        transportStartTime.trim() !== '' &&
        transportStartTime !== initialTransportStartTimeRef.current
      const endDateChanged = effectiveEndDate !== initialTransportEndDateRef.current
      const endTimeChanged =
        !isTransportAtDisposal && transportEndTime.trim() !== '' && transportEndTime !== initialTransportEndTimeRef.current

      transportDatePatch = {
        ...(startDateChanged || startTimeChanged
          ? { start_at: newStartAt, ...(startTimeChanged ? { start_time_is_default: false } : {}) }
          : {}),
        ...(endDateChanged || endTimeChanged
          ? { end_at: newEndAt, ...(endTimeChanged ? { end_time_is_default: false } : {}) }
          : {}),
      }
    }

    let patch: Partial<Reservation> = {
      ...(isAutoNamedTransport ? {} : { name: name.trim() }),
      note: note.trim() || null,
      confirmation_number: confirmationNumber.trim() || null,
      price_amount: priceAmount.trim() === '' ? null : Number(priceAmount),
      // A price first entered here (created without one) would otherwise land with a null
      // currency, which the Budget total (TABI-55) can't attribute to the trip's currency.
      price_currency:
        priceAmount.trim() === '' ? null : (reservation.price_currency ?? trip?.currency ?? null),
      // TABI-265: stays whatever it already was (often null, the type's own default) unless
      // the selector was touched.
      price_basis: priceBasis,
      // TABI-268: status changes autosave immediately (handleStatusChange) and aren't part of
      // this patch — reservation.status is always the live value. While it's to_book, the Paid
      // toggle is hidden (see the render below), so paid_at is preserved untouched rather than
      // silently cleared; otherwise it follows the toggle, keeping the original timestamp if it
      // was already paid.
      paid_at:
        reservation.status === 'to_book' ? reservation.paid_at : paid ? (reservation.paid_at ?? new Date().toISOString()) : null,
      ...(reservation.type === 'stay'
        ? {
            stay_parking_included: parkingIncluded,
            stay_check_in_deadline: checkInDeadline || null,
          }
        : {}),
      ...(isAutoNamedTransport ? { transport_mode: transportMode } : {}),
      ...stayDatePatch,
      ...activityDatePatch,
      ...transportDatePatch,
    }

    try {
      setGeocoding(true)
      const startPatch = await geocodeIfChanged('start', startAddress, reservation.start_address, requestPick, startPlace)
      const endPatch =
        reservation.type === 'transport'
          ? await geocodeIfChanged('end', endAddress, reservation.end_address, requestPick, endPlace)
          : {}
      patch = { ...patch, ...startPatch, ...endPatch }

      if (isAutoNamedTransport) {
        patch.name = transportRouteName(
          'start_place_name' in startPatch ? (startPatch.start_place_name ?? null) : reservation.start_place_name,
          'start_address' in startPatch ? (startPatch.start_address ?? null) : reservation.start_address,
          'end_place_name' in endPatch ? (endPatch.end_place_name ?? null) : reservation.end_place_name,
          'end_address' in endPatch ? (endPatch.end_address ?? null) : reservation.end_address,
        )
      }
    } catch (err) {
      if (err instanceof AddressSelectionCancelledError) {
        setFormError(strings.addressPicker.selectionRequiredError)
      } else if (err instanceof AddressNotFoundError) {
        setFormError(strings.reservationDetail.geocodeErrorNotFound)
      } else {
        logClientError('ReservationDetailScreen.geocode', err)
        setFormError(strings.reservationDetail.geocodeErrorGeneric)
      }
      setGeocoding(false)
      return
    }
    setGeocoding(false)

    // Bug fix: parity with AddReservationModal's TABI-113 out-of-period check, which the
    // create flow already enforces for every type. This edit-side gate originally covered
    // only Stay/Transport (e8e48a3) on the mistaken premise that only they have an editable
    // start/end pair — Activity's own start/duration edit (activityDatePatch, TABI-181/182)
    // already existed in this same function a month before that fix landed and was simply
    // missed. Covers both Activity subtypes (place and checklist share these same date/
    // duration fields) — never blocking, just an explicit confirm.
    // Step 3b (Meal-type plan): dropped the former `(reservation.type === 'stay' ||
    // 'transport' || 'activity')` guard — every ReservationType that exists today satisfies
    // it, so it was a tautology, and a `Record<ReservationType, true>` would be pure noise. A
    // future type gets this confirmation by default now, which is the right default (silently
    // skipping the out-of-period check for a new type is exactly the kind of gap TABI-113 was
    // fixing); datePatchByType below is exhaustive, so there's no type this can crash on.
    if (trip?.start_date && trip?.end_date) {
      // Step 4c (Meal plan): 'meal' now shares the real activityDatePatch computation above
      // (gated by isPlaceOrChecklistType, not just 'activity') — same date model, start +
      // duration, no end-date field — rather than reusing Activity's value as a placeholder.
      const datePatchByType: Record<ReservationType, Partial<Reservation>> = {
        stay: stayDatePatch,
        transport: transportDatePatch,
        activity: activityDatePatch,
        meal: activityDatePatch,
      }
      const datePatch = datePatchByType[reservation.type]
      const candidate: DatedCandidate = {
        start_at: 'start_at' in datePatch ? (datePatch.start_at ?? null) : reservation.start_at,
        end_at: 'end_at' in datePatch ? (datePatch.end_at ?? null) : reservation.end_at,
        start_timezone: reservation.start_timezone,
        end_timezone: reservation.end_timezone,
      }
      const field = outOfPeriodField(candidate, trip)
      if (field) {
        setOutOfPeriodConfirm({ patch, field, candidate })
        return
      }
    }

    await commitSave(patch)
  }

  async function commitSave(patch: Partial<Reservation>) {
    setSaving(true)
    try {
      await onUpdate(patch)
      showSavedToast(strings.common.saved)
    } catch (err) {
      logClientError('ReservationDetailScreen.handleSave', err)
      setFormError(strings.reservationDetail.errorGeneric)
    } finally {
      setSaving(false)
    }
  }

  async function handleExtendTrip() {
    if (!outOfPeriodConfirm || !trip?.start_date || !trip?.end_date) return
    const { patch, candidate } = outOfPeriodConfirm
    const range = extendedTripRange(candidate, { start_date: trip.start_date, end_date: trip.end_date })
    setSaving(true)
    setFormError(null)
    try {
      await updateTripDates(range.start_date, range.end_date)
    } catch (err) {
      logClientError('ReservationDetailScreen.handleExtendTrip', err)
      setFormError(strings.reservationDetail.errorGeneric)
      setSaving(false)
      return
    }
    setOutOfPeriodConfirm(null)
    await commitSave(patch)
  }

  // Same "Go back" behavior as AddReservationModal (Bugs DB, 25/08 fix) — pure cancel,
  // discards the edit and refocuses the field the user most likely needs to fix.
  // Step 3b: same category as datePatchByType above — a Record<ReservationType, ...> instead
  // of a 3-way type ternary, so a new type with no entry here is a compile error. Defined
  // inside the function (not module-level) since the Stay case needs `manualEndDate`.
  function handleGoBackFromOutOfPeriod() {
    if (!outOfPeriodConfirm) return
    const { field } = outOfPeriodConfirm
    setOutOfPeriodConfirm(null)
    // Step 4c (Meal plan): 'meal' genuinely shares ACTIVITY_START_DATE_FIELD_ID now — the
    // same rendered input, gated by isPlaceOrChecklistType below, not a separate Meal field.
    const outOfPeriodFocusTargetIdByType: Record<ReservationType, (field: OutOfPeriodField) => string> = {
      stay: (field) => (field === 'end' && manualEndDate ? STAY_CHECKOUT_DATE_FIELD_ID : STAY_CHECKIN_DATE_FIELD_ID),
      transport: (field) => (field === 'end' ? TRANSPORT_END_DATE_FIELD_ID : TRANSPORT_START_DATE_FIELD_ID),
      // Activity has a single date input (duration derives the end) — 'end' here means the
      // duration pushed past the trip's range, and the date field is still the most direct
      // fix (the duration fields sit right below it).
      activity: () => ACTIVITY_START_DATE_FIELD_ID,
      meal: () => ACTIVITY_START_DATE_FIELD_ID,
    }
    const targetId = outOfPeriodFocusTargetIdByType[reservation.type](field)
    // Wait a tick for the dialog to unmount before moving focus.
    requestAnimationFrame(() => {
      document.getElementById(targetId)?.focus()
    })
  }

  async function handleDelete() {
    if (!window.confirm(strings.reservationDetail.deleteConfirm)) return
    setDeleting(true)
    try {
      await onDelete()
    } catch (err) {
      logClientError('ReservationDetailScreen.handleDelete', err)
      setFormError(strings.reservationDetail.errorGeneric)
      setDeleting(false)
    }
  }

  return (
    <ScreenShell
      onBack={onBack}
      headerActions={
        <>
          <Button variant="secondary" onClick={handleDelete} disabled={deleting}>
            {strings.reservationDetail.delete}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={saving || geocoding || (!isAutoNamedTransport && !name.trim())}
          >
            {strings.reservationDetail.save}
          </Button>
        </>
      }
    >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${reservationTypeBadgeClasses[reservation.type]}`}
            >
              <ReservationIcon reservation={reservation} className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-600">
                {strings.reservationType[reservation.type]}
              </p>
              <h1 className="text-lg font-semibold text-slate-900">{reservation.name}</h1>
            </div>
          </div>

          {/* Desktop (lg): map left, type/status/Book-by/recap column right, one row — no
              lg:items-start override, so the grid's default item-stretch makes both
              columns match the row's tallest content (CSS grid "stretch" behaviour).
              Mobile: unchanged stacked order (unprefixed classes only reorder nothing;
              this is one plain block per column, so moving the recap card inside the
              second one doesn't change mobile's reading order at all). */}
          <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-6">
            <div className="lg:col-start-1">
              {/* lg:h-full fills whatever height the grid row ends up being — driven by
                  the status column's content (recap card and all) rather than a fixed
                  h-64, so e.g. Transport's much shorter column (status + Book-by, no
                  recap card at all) doesn't leave a tall map towering over a mostly-empty
                  column. lg:min-h-48 is just a floor so a very short column (Transport,
                  or a checklist Activity with its status picker hidden) never squashes
                  the map down to something unusably small. */}
              <MiniMap points={points} heightClassName="h-40 lg:h-full lg:min-h-48" />
            </div>
            <div className="space-y-4 lg:col-start-2 lg:mt-0">
              {isPlaceOrChecklistType(reservation.type) && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {reservation.type === 'meal'
                      ? strings.addReservation.mealSubtypeLabel
                      : strings.addReservation.activitySubtypeLabel}
                  </p>
                  {reservation.type === 'meal' ? (
                    <MealSubtypePicker
                      value={reservation.meal_subtype ?? 'place'}
                      onChange={handleSubtypeChange}
                      // checklistItemsLoading: belt-and-suspenders alongside the
                      // checklist_item_count fix above — the chooser dialog reads the live
                      // `checklistItems` array (for the actual item names/addresses to choose
                      // from), so switching subtype before that fetch resolves is blocked
                      // rather than opening the dialog with a still-empty list.
                      disabled={switchingSubtype || checklistItemsLoading}
                    />
                  ) : (
                    <ActivitySubtypePicker
                      value={reservation.activity_subtype ?? 'place'}
                      onChange={handleSubtypeChange}
                      disabled={switchingSubtype || checklistItemsLoading}
                    />
                  )}
                  {subtypeSwitchError && <p className="mt-1 text-sm text-red-600">{subtypeSwitchError}</p>}
                </div>
              )}

              {!isChecklist && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {strings.reservationDetail.statusLabel}
                  </p>
                  <StatusPicker value={reservation.status} onChange={handleStatusChange} />
                </div>
              )}

              {!isChecklist && reservation.status === 'to_book' && (
                <Field label={strings.reservationDetail.bookByDateLabel} className="w-40">
                  <input
                    type="date"
                    value={bookByDate}
                    onChange={(e) => handleBookByDateChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
              )}

              {/* Recap card: read-only leg/time + stay/place summary (TypeSpecificZone
                  renders its own card chrome, and null for Transport — see its own
                  comment). Lives under Status/Book-by in this same column so it fills
                  the space next to the map instead of spanning full width below the
                  whole row (Backlog: "carte Check-in / Check-out placée sous le
                  statut"). */}
              <TypeSpecificZone reservation={reservation} />
            </div>
          </div>

          <form
            id={formId}
            onSubmit={handleSave}
            noValidate
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:grid lg:grid-cols-2 lg:gap-x-6"
          >
            {/* Desktop (lg): this wrapper is the LEFT "properties" column — everything up to
                and including the confirmation number. Notes (below) becomes the RIGHT column
                via lg:col-start-2, while staying in its original DOM position so the mobile
                layout (unprefixed classes) is untouched. */}
            <div className="space-y-3 lg:col-start-1">
            {isAutoNamedTransport ? (
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">{strings.reservationDetail.nameLabel}</p>
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  {transportRouteName(
                    previewLegPlaceName(startPlace, startAddress, reservation.start_address, reservation.start_place_name),
                    startAddress.trim() || null,
                    previewLegPlaceName(endPlace, endAddress, reservation.end_address, reservation.end_place_name),
                    endAddress.trim() || null,
                  )}
                </p>
              </div>
            ) : (
              <Field label={strings.reservationDetail.nameLabel}>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </Field>
            )}
            {isAutoNamedTransport && (
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">
                  {strings.addReservation.transportModeLabel}
                </p>
                <TransportModePicker value={transportMode} onChange={setTransportMode} />
              </div>
            )}
            {reservation.type === 'stay' && (
              <div className="flex gap-3">
                <div className="flex-1">
                  <p className="mb-1 text-sm font-medium text-slate-700">
                    {strings.reservationDetail.parkingLabel}
                  </p>
                  <ParkingPicker value={parkingIncluded} onChange={setParkingIncluded} />
                </div>
                <Field label={strings.reservationDetail.checkInDeadlineLabel} className="w-32">
                  <input
                    type="time"
                    value={checkInDeadline}
                    onChange={(e) => setCheckInDeadline(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
              </div>
            )}
            {reservation.type === 'stay' && (
              <div className="flex gap-3">
                <Field label={strings.reservationDetail.checkInDateLabel} className="flex-1">
                  <input
                    id={STAY_CHECKIN_DATE_FIELD_ID}
                    type="date"
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="w-full scroll-mt-20 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
                <Field label={strings.reservationDetail.checkInTimeLabel} className="flex-1">
                  <input
                    type="time"
                    value={checkInTime}
                    onChange={(e) => setCheckInTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
              </div>
            )}
            {reservation.type === 'stay' &&
              (manualEndDate ? (
                <div className="space-y-2">
                  <div className="flex gap-3">
                    <Field label={strings.reservationDetail.checkOutDateLabel} className="flex-1">
                      <input
                        id={STAY_CHECKOUT_DATE_FIELD_ID}
                        type="date"
                        value={checkOutDate}
                        onChange={(e) => setCheckOutDate(e.target.value)}
                        min={checkInDate || undefined}
                        className="w-full scroll-mt-20 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                      />
                    </Field>
                    <Field label={strings.reservationDetail.checkOutTimeLabel} className="flex-1">
                      <input
                        type="time"
                        value={checkOutTime}
                        onChange={(e) => setCheckOutTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                      />
                    </Field>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualEndDate(false)}
                    className="text-sm text-teal-700 underline"
                  >
                    {strings.addReservation.nightsCheckoutToggle}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-3">
                    <Field label={strings.addReservation.nightsLabel} className="w-20">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={nights}
                        onChange={(e) => setNights(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                      />
                    </Field>
                    <Field label={strings.reservationDetail.checkOutDateLabel} className="flex-1">
                      <input
                        type="date"
                        value={checkOutDate}
                        disabled
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-sm text-slate-500"
                      />
                    </Field>
                    <Field label={strings.reservationDetail.checkOutTimeLabel} className="flex-1">
                      <input
                        type="time"
                        value={checkOutTime}
                        onChange={(e) => setCheckOutTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                      />
                    </Field>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualEndDate(true)}
                    className="text-sm text-teal-700 underline"
                  >
                    {strings.addReservation.manualCheckoutToggle}
                  </button>
                </div>
              ))}
            {isPlaceOrChecklistType(reservation.type) && (
              <div className="flex gap-3">
                <Field label={strings.reservationDetail.startDateLabel} className="flex-1">
                  <input
                    id={ACTIVITY_START_DATE_FIELD_ID}
                    type="date"
                    value={activityStartDate}
                    onChange={(e) => setActivityStartDate(e.target.value)}
                    className="w-full scroll-mt-20 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
                <Field label={strings.reservationDetail.startTimeLabel} className="flex-1">
                  <input
                    type="time"
                    value={activityStartTime}
                    onChange={(e) => setActivityStartTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
              </div>
            )}
            {isPlaceOrChecklistType(reservation.type) && (
              <DurationField
                legend={strings.addReservation.durationLabel}
                hours={durationHours}
                minutes={durationMinutes}
                onHoursChange={setDurationHours}
                onMinutesChange={setDurationMinutes}
              />
            )}
            {reservation.type === 'transport' && (
              <div className="flex gap-3">
                <Field
                  label={strings.reservationDetail.legDateLabel(transportLegLabels.start)}
                  className="flex-1"
                >
                  <input
                    id={TRANSPORT_START_DATE_FIELD_ID}
                    type="date"
                    value={transportStartDate}
                    onChange={(e) => setTransportStartDate(e.target.value)}
                    className="w-full scroll-mt-20 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
                {!isTransportAtDisposal && (
                  <Field
                    label={strings.reservationDetail.legTimeLabel(transportLegLabels.start)}
                    className="flex-1"
                  >
                    <input
                      type="time"
                      value={transportStartTime}
                      onChange={(e) => setTransportStartTime(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </Field>
                )}
              </div>
            )}
            {reservation.type === 'transport' && (
              <div className="flex gap-3">
                <Field
                  label={strings.reservationDetail.legDateLabel(transportLegLabels.end)}
                  className="flex-1"
                >
                  <input
                    id={TRANSPORT_END_DATE_FIELD_ID}
                    type="date"
                    value={transportEndDate}
                    onChange={(e) => setTransportEndDate(e.target.value)}
                    min={transportStartDate || undefined}
                    className="w-full scroll-mt-20 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </Field>
                {!isTransportAtDisposal && (
                  <Field
                    label={strings.reservationDetail.legTimeLabel(transportLegLabels.end)}
                    className="flex-1"
                  >
                    <input
                      type="time"
                      value={transportEndTime}
                      onChange={(e) => setTransportEndTime(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </Field>
                )}
              </div>
            )}
            <div className="flex gap-3">
              <Field label={strings.reservationDetail.priceLabel(effectivePriceBasis)} className="flex-1">
                <input
                  type="number"
                  step="0.01"
                  value={priceAmount}
                  onChange={(e) => setPriceAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                />
              </Field>
              <Field label={strings.reservationDetail.currencyLabel} className="w-24">
                <input
                  value={reservation.price_currency ?? trip?.currency ?? ''}
                  disabled
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm uppercase text-slate-500"
                />
              </Field>
            </div>
            <div className="flex items-end gap-3">
              {/* TABI-265: a plain <select>, not a radiogroup — Field's label-wrapping only
                  handles native form controls, see the label-wrapping gotcha. Bug "Le menu
                  Price applies to coupe son texte" (02/12): the default used to be spelled
                  out inside the option label itself, which clipped at every width — option
                  text stays short and fixed; the default is a separate hint line below.
                  That hint sits OUTSIDE the Field/<label> on purpose (first attempt put it
                  inside Field's children, which made it part of the select's accessible
                  name — "Default for this type" silently made getByLabel('Type') match
                  this select too, wherever both are visible at once). */}
              <div className="flex-1">
                <Field label={strings.reservationDetail.priceBasisSelectorLabel}>
                  <select
                    value={effectivePriceBasis}
                    onChange={(e) => setPriceBasis(e.target.value as PriceBasis)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    <option value="per_person">{strings.reservationDetail.priceBasisPerPersonOption}</option>
                    <option value="group">{strings.reservationDetail.priceBasisGroupOption}</option>
                  </select>
                </Field>
                {priceBasis === null && (
                  <p className="mt-1 text-xs text-slate-500">{strings.reservationDetail.priceBasisDefaultHint}</p>
                )}
              </div>
              {/* TABI-268: hidden for to_book — a reservation not yet booked can't be paid. */}
              {reservation.status !== 'to_book' && (
                <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={paid}
                    onChange={(e) => setPaid(e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  {strings.reservationDetail.paidToggleLabel}
                </label>
              )}
            </div>
            <Field label={strings.reservationDetail.confirmationNumberLabel}>
              <input
                type="text"
                value={confirmationNumber}
                onChange={(e) => setConfirmationNumber(e.target.value)}
                placeholder={strings.reservationDetail.confirmationNumberPlaceholder}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </Field>
            </div>
            <div className="lg:col-start-2 lg:row-start-1 lg:mt-0">
            <Field label={strings.reservationDetail.notesLabel} className="lg:flex lg:flex-col lg:min-h-full">
              <textarea
                ref={noteTextareaRef}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value)
                  autosizeNoteTextarea(e.target)
                }}
                placeholder={strings.reservationDetail.notesPlaceholder}
                className="min-h-56 w-full resize-none overflow-hidden rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none lg:flex-1"
              />
            </Field>
            </div>
            {/* Back to the LEFT column for the address fields — same lg:col-start-1 target as
                the wrapper above; kept as a separate div only because Notes sits between them
                in the DOM (see note above). */}
            <div className="space-y-3 lg:col-start-1">
            {!isChecklist && (
              <PlaceAutocompleteField
                id="reservation-start-address"
                label={
                  reservation.transport_subtype === 'at_disposal'
                    ? strings.reservationDetail.startAddressLabelAtDisposal
                    : strings.reservationDetail.startAddressLabel
                }
                value={startAddress}
                onTextChange={handleStartAddressChange}
                onPlaceSelect={handleStartPlaceSelect}
                citiesOnly={reservation.transport_subtype === 'at_disposal'}
              />
            )}
            {reservation.type === 'transport' && (
              <PlaceAutocompleteField
                id="reservation-end-address"
                label={
                  reservation.transport_subtype === 'at_disposal'
                    ? strings.reservationDetail.endAddressLabelAtDisposal
                    : strings.reservationDetail.endAddressLabel
                }
                value={endAddress}
                onTextChange={handleEndAddressChange}
                onPlaceSelect={handleEndPlaceSelect}
                citiesOnly={reservation.transport_subtype === 'at_disposal'}
              />
            )}
            </div>
            {/* Full-width footer row, spanning both desktop columns. Save now lives in the
                sticky header via form={formId} (ScreenShell's headerActions), not here. */}
            <div className="space-y-3 lg:col-span-2">
            {geocoding && <p className="text-sm text-slate-500">{strings.reservationDetail.geocoding}</p>}
            {formError && <p className="text-sm text-red-600">{formError}</p>}
            </div>
          </form>

          {isTransportAtDisposal && <VehicleRentalLegsSection reservation={reservation} />}
          {isChecklist && (
            <ChecklistItemsSection
              reservation={reservation}
              items={checklistItems}
              loading={checklistItemsLoading}
              error={checklistItemsError}
              addItem={addChecklistItem}
              renameItem={renameChecklistItem}
              deleteItem={deleteChecklistItem}
            />
          )}
        </div>
        {candidates && (
          <AddressCandidatePicker candidates={candidates} onSelect={selectCandidate} onCancel={cancelPick} />
        )}
        {convertToPlaceChooserOpen && (
          <ConvertToPlaceDialog
            items={checklistItems}
            onConfirm={convertToPlace}
            onCancel={() => setConvertToPlaceChooserOpen(false)}
            confirming={switchingSubtype}
            typeLabel={strings.reservationType[reservation.type]}
          />
        )}
        {outOfPeriodConfirm && (
          <ConfirmDialog
            title={strings.addReservation.outOfPeriodConfirmTitle}
            message={strings.addReservation.outOfPeriodConfirmMessage}
            confirmLabel={strings.addReservation.outOfPeriodExtendCta}
            onConfirm={handleExtendTrip}
            cancelLabel={strings.addReservation.outOfPeriodCancelCta}
            onCancel={handleGoBackFromOutOfPeriod}
            confirming={saving}
          />
        )}
      </ScreenShell>
  )
}

async function geocodeIfChanged(
  leg: 'start' | 'end',
  newAddress: string,
  previousAddress: string | null,
  requestPick: (candidates: GeocodeCandidate[]) => Promise<GeocodeCandidate | null>,
  cached: ResolvedPlace | null,
): Promise<Partial<Reservation>> {
  const trimmed = newAddress.trim()
  if (trimmed === (previousAddress ?? '')) return {}

  if (!trimmed) {
    return leg === 'start'
      ? {
          start_address: null,
          start_lat: null,
          start_lng: null,
          start_timezone: null,
          start_place_name: null,
          start_city: null,
        }
      : { end_address: null, end_lat: null, end_lng: null, end_timezone: null, end_place_name: null, end_city: null }
  }

  const geocoded = cached ?? (await resolveAddress(trimmed, requestPick))
  if (!geocoded) return {}
  return leg === 'start'
    ? {
        start_address: geocoded.formattedAddress,
        start_lat: geocoded.lat,
        start_lng: geocoded.lng,
        start_timezone: geocoded.timezone,
        start_place_name: cached?.placeName ?? null,
        start_city: geocoded.city,
      }
    : {
        end_address: geocoded.formattedAddress,
        end_lat: geocoded.lat,
        end_lng: geocoded.lng,
        end_timezone: geocoded.timezone,
        end_place_name: cached?.placeName ?? null,
        end_city: geocoded.city,
      }
}

function TypeSpecificZone({ reservation }: { reservation: Reservation }) {
  const legLabels =
    reservation.transport_subtype === 'at_disposal'
      ? strings.reservationLegLabelsAtDisposal
      : strings.reservationLegLabels[reservation.type]

  if (reservation.type === 'transport') {
    // TABI-85: no read-only summary here — the date/time and address fields below are
    // directly editable, so a static Departure/Arrival block would just duplicate them.
    return null
  }

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <LegRow
        label={legLabels.start}
        placeName={reservation.start_place_name}
        address={reservation.start_address}
        at={reservation.start_at}
        timezone={reservation.start_timezone}
        isTimeDefault={reservation.start_time_is_default}
      />
      {reservation.end_at && (
        <LegRow
          label={legLabels.end}
          placeName={reservation.end_place_name}
          address={reservation.end_address}
          at={reservation.end_at}
          timezone={reservation.end_timezone}
          isTimeDefault={reservation.end_time_is_default}
        />
      )}
      {reservation.type === 'stay' && (
        <StayFlags
          parkingIncluded={reservation.stay_parking_included}
          checkInDeadline={reservation.stay_check_in_deadline}
        />
      )}
      {/* TABI-14: place_* columns are written unconditionally regardless of reservation
          type (see AddReservationModal's submit payload), so this isn't gated to
          type === 'activity' — ActivityPlaceFlags' own null-guard handles "nothing to show". */}
      <ActivityPlaceFlags
        rating={reservation.place_rating}
        userRatingsTotal={reservation.place_user_ratings_total}
        photoRef={reservation.place_photo_ref}
        category={reservation.place_category}
        closedAlert={checkClosedAtPlannedTime(
          reservation.place_opening_hours as RegularOpeningHours | null,
          reservation.start_at,
          reservation.start_timezone,
        )}
      />
    </div>
  )
}

// TABI-49: read-only — this is a Google snapshot taken at bookmark time via the rich
// Places search (ActivityPlaceSearchModal), never a user-editable field, so unlike the
// rest of this inline-editable screen there's no edit path for these values.
function ActivityPlaceFlags({
  rating,
  userRatingsTotal,
  photoRef,
  category,
  closedAlert,
}: {
  rating: number | null
  userRatingsTotal: number | null
  photoRef: string | null
  category: string | null
  closedAlert: ReturnType<typeof checkClosedAtPlannedTime>
}) {
  if (rating === null && !photoRef && !category && !closedAlert) return null
  return (
    <div className="flex items-center gap-3 pt-1">
      {photoRef && (
        <img src={placePhotoUrl(photoRef, 100)} alt="" className="h-12 w-12 flex-shrink-0 rounded-md object-cover" />
      )}
      <div className="flex flex-wrap gap-2">
        {rating !== null && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
            {strings.activityPlaceSearch.ratingLabel(rating, userRatingsTotal ?? 0)}
          </span>
        )}
        {category && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {category}
          </span>
        )}
        {closedAlert && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
            {strings.activityPlaceSearch.closedOnDayFlag(WEEKDAY_NAMES[closedAlert.weekdayIndex])}
          </span>
        )}
      </div>
    </div>
  )
}

function StayFlags({
  parkingIncluded,
  checkInDeadline,
}: {
  parkingIncluded: boolean | null
  checkInDeadline: string | null
}) {
  if (parkingIncluded === null && !checkInDeadline) return null
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {checkInDeadline && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          {strings.stayMenu.checkInDeadlineFlag(checkInDeadline.slice(0, 5))}
        </span>
      )}
      {parkingIncluded === false && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">
          {strings.stayMenu.noParkingFlag}
        </span>
      )}
      {parkingIncluded === true && (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          {strings.stayMenu.parkingIncludedFlag}
        </span>
      )}
    </div>
  )
}

function LegRow({
  label,
  placeName,
  address,
  at,
  timezone,
  isTimeDefault,
}: {
  label: string
  placeName: string | null
  address: string | null
  at: string | null
  timezone: string | null
  isTimeDefault?: boolean
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="text-sm font-medium text-slate-900">{placeName ?? address ?? '—'}</p>
      {address && placeName && <p className="text-xs text-slate-500">{address}</p>}
      {at && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <span>{formatInZone(at, timezone)}</span>
          {isTimeDefault && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
              {strings.reservationDetail.defaultTimeBadge}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

// TABI-182: mirrors AddReservationModal's DurationField (TABI-181) — duplicated per this
// codebase's existing convention of file-local small form pieces (see Field, DateTimeField).
function DurationField({
  legend,
  hours,
  minutes,
  onHoursChange,
  onMinutesChange,
}: {
  legend: string
  hours: string
  minutes: string
  onHoursChange: (value: string) => void
  onMinutesChange: (value: string) => void
}) {
  const hoursId = useId()
  const minutesId = useId()
  return (
    <fieldset className="flex-1">
      <legend className="mb-1 block text-sm font-medium text-slate-700">{legend}</legend>
      <div className="flex gap-2">
        <input
          id={hoursId}
          name={hoursId}
          type="number"
          min={0}
          max={23}
          step={1}
          aria-label={strings.addReservation.durationHoursLabel}
          placeholder={strings.addReservation.durationHoursLabel}
          value={hours}
          onChange={(event) => onHoursChange(event.target.value)}
          className="w-1/2 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <input
          id={minutesId}
          name={minutesId}
          type="number"
          min={0}
          max={59}
          step={1}
          aria-label={strings.addReservation.durationMinutesLabel}
          placeholder={strings.addReservation.durationMinutesLabel}
          value={minutes}
          onChange={(event) => onMinutesChange(event.target.value)}
          className="w-1/2 rounded-lg border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
      </div>
    </fieldset>
  )
}

function TransportModePicker({
  value,
  onChange,
}: {
  value: TransportMode | null
  onChange: (mode: TransportMode | null) => void
}) {
  const options: TransportMode[] = ['flight', 'train', 'bus', 'ferry', 'car', 'other']
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      <button
        type="button"
        role="radio"
        aria-checked={value === null}
        onClick={() => onChange(null)}
        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
          value === null
            ? 'border-teal-600 bg-teal-50 text-teal-700'
            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        {strings.addReservation.transportModeUnset}
      </button>
      {options.map((mode) => {
        const selected = mode === value
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(mode)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              selected
                ? 'border-teal-600 bg-teal-50 text-teal-700'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {strings.addReservation.transportModes[mode]}
          </button>
        )
      })}
    </div>
  )
}

function ParkingPicker({
  value,
  onChange,
}: {
  value: boolean | null
  onChange: (included: boolean) => void
}) {
  return (
    <div role="radiogroup" className="flex gap-2">
      {(
        [
          [true, strings.reservationDetail.parkingYes],
          [false, strings.reservationDetail.parkingNo],
        ] as const
      ).map(([option, label]) => {
        const selected = value === option
        return (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              selected
                ? 'border-teal-600 bg-teal-50 text-teal-700'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

function ActivitySubtypePicker({
  value,
  onChange,
  disabled,
}: {
  value: ActivitySubtype
  onChange: (subtype: ActivitySubtype) => void
  disabled?: boolean
}) {
  const options: ActivitySubtype[] = ['place', 'checklist']
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {options.map((subtype) => {
        const selected = subtype === value
        return (
          <button
            key={subtype}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(subtype)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              selected
                ? 'border-teal-600 bg-teal-50 text-teal-700'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {strings.addReservation.activitySubtypes[subtype]}
          </button>
        )
      })}
    </div>
  )
}

// Step 4c (Meal plan): mirrors ActivitySubtypePicker exactly, same as AddReservationModal's
// own pair of these two components (Step 4b) — reuses `activitySubtypes` for the labels
// rather than a duplicate `mealSubtypes` key, since the two radio options read identically.
function MealSubtypePicker({
  value,
  onChange,
  disabled,
}: {
  value: MealSubtype
  onChange: (subtype: MealSubtype) => void
  disabled?: boolean
}) {
  const options: MealSubtype[] = ['place', 'checklist']
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {options.map((subtype) => {
        const selected = subtype === value
        return (
          <button
            key={subtype}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(subtype)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              selected
                ? 'border-teal-600 bg-teal-50 text-teal-700'
                : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {strings.addReservation.activitySubtypes[subtype]}
          </button>
        )
      })}
    </div>
  )
}

// Backlog: converting checklist → place needs an explicit choice, not a silent pick — only
// one address fits on a place-subtype Activity or Meal, so the traveler decides which (if
// any) candidate becomes the kept place; the rest of the list is cleared either way.
function ConvertToPlaceDialog({
  items,
  onConfirm,
  onCancel,
  confirming,
  typeLabel,
}: {
  items: ChecklistItem[]
  onConfirm: (chosen: ChecklistItem | null) => void
  onCancel: () => void
  confirming: boolean
  typeLabel: string
}) {
  const [selectedId, setSelectedId] = useState<string | 'none'>(items[0]?.id ?? 'none')

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center">
      <div className="w-full max-w-sm space-y-4 rounded-t-2xl bg-white p-6 sm:rounded-2xl">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{strings.activitySubtypeSwitch.convertToPlaceTitle}</h2>
          <p className="mt-1 text-sm text-slate-600">{strings.activitySubtypeSwitch.convertToPlaceBody(items.length, typeLabel)}</p>
        </div>
        <div role="radiogroup" className="space-y-2">
          {items.map((item) => {
            const selected = selectedId === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setSelectedId(item.id)}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  selected ? 'border-teal-600 bg-teal-50' : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
              >
                <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                {item.address && <p className="truncate text-xs text-slate-500">{item.address}</p>}
              </button>
            )
          })}
          <button
            type="button"
            role="radio"
            aria-checked={selectedId === 'none'}
            onClick={() => setSelectedId('none')}
            className={`w-full rounded-lg border p-3 text-left text-sm font-medium transition-colors ${
              selectedId === 'none' ? 'border-teal-600 bg-teal-50 text-teal-700' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {strings.activitySubtypeSwitch.convertToPlaceDiscardOption}
          </button>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={confirming}>
            {strings.activitySubtypeSwitch.cancelCta}
          </Button>
          <Button
            type="button"
            onClick={() => onConfirm(selectedId === 'none' ? null : (items.find((item) => item.id === selectedId) ?? null))}
            disabled={confirming}
          >
            {strings.activitySubtypeSwitch.confirmCta}
          </Button>
        </div>
      </div>
    </div>
  )
}
