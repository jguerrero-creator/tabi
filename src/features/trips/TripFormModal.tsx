import { useState, type FormEvent } from 'react'
import { CountryMultiSelect } from '../../components/ui/CountryMultiSelect'
import { FormSheet } from '../../components/ui/FormSheet'
import { CURRENCIES, getDefaultCurrency } from '../../lib/currencies'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { showSavedToast } from '../../lib/toast'
import type { Trip } from '../../types/trip'
import type { Enums } from '../../types/database.types'
import { ShareSection } from './ShareSection'
import { TripTravelersSection } from './TripTravelersSection'

const DEFAULT_DAY_START_TIME = '08:00'
const DEFAULT_DAY_END_TIME = '22:00'

type TripType = Enums<'trip_type'>

const TRIP_TYPE_OPTIONS: { value: TripType; label: keyof typeof strings.createTrip }[] = [
  { value: 'city_trip', label: 'tripTypeCityTrip' },
  { value: 'road_trip', label: 'tripTypeRoadTrip' },
  { value: 'multi_destination', label: 'tripTypeMultiDestination' },
  { value: 'other', label: 'tripTypeOther' },
]

export interface TripFormValues {
  name: string
  start_date: string | null
  end_date: string | null
  destinations: string[]
  trip_type: TripType | null
  currency: string
  traveler_count: number
  day_start_time: string
  day_end_time: string
  note: string | null
}

interface TripFormModalProps {
  trip?: Trip
  onClose: () => void
  onSubmit: (input: TripFormValues) => Promise<Trip>
}

export function TripFormModal({ trip, onClose, onSubmit }: TripFormModalProps) {
  const isEditing = trip !== undefined
  const [name, setName] = useState(trip?.name ?? '')
  const [startDate, setStartDate] = useState(trip?.start_date ?? '')
  const [endDate, setEndDate] = useState(trip?.end_date ?? '')
  const [destinations, setDestinations] = useState<string[]>(trip?.destinations ?? [])
  const [tripType, setTripType] = useState<TripType | ''>(trip?.trip_type ?? '')
  const [currency, setCurrency] = useState(() => trip?.currency ?? getDefaultCurrency())
  const [travelerCount, setTravelerCount] = useState(String(trip?.traveler_count ?? 1))
  const [dayStartTime, setDayStartTime] = useState(trip?.day_start_time.slice(0, 5) ?? DEFAULT_DAY_START_TIME)
  const [dayEndTime, setDayEndTime] = useState(trip?.day_end_time.slice(0, 5) ?? DEFAULT_DAY_END_TIME)
  const [note, setNote] = useState(trip?.note ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()

    if (startDate && endDate && endDate < startDate) {
      setError(strings.createTrip.errorDateRange)
      return
    }

    if (dayEndTime <= dayStartTime) {
      setError(strings.createTrip.errorDayRange)
      return
    }

    const parsedTravelerCount = Number(travelerCount)
    if (!Number.isInteger(parsedTravelerCount) || parsedTravelerCount < 1) {
      setError(strings.createTrip.errorTravelerCount)
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await onSubmit({
        name: name.trim(),
        start_date: startDate || null,
        end_date: endDate || null,
        destinations,
        trip_type: tripType || null,
        currency,
        traveler_count: parsedTravelerCount,
        day_start_time: dayStartTime,
        day_end_time: dayEndTime,
        note: note.trim() || null,
      })
      onClose()
      showSavedToast(strings.common.saved)
    } catch (err) {
      logClientError('TripFormModal.handleSubmit', err)
      setError(strings.createTrip.errorGeneric)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <FormSheet
      title={isEditing ? strings.editTrip.title : strings.createTrip.title}
      onSubmit={handleSubmit}
      onClose={onClose}
      cancelLabel={strings.createTrip.cancel}
      submitLabel={isEditing ? strings.editTrip.submit : strings.createTrip.submit}
      submitting={submitting}
      submitDisabled={!name.trim()}
    >
      <div>
        <label htmlFor="trip-name" className="mb-1 block text-sm font-medium text-slate-700">
          {strings.createTrip.nameLabel}
        </label>
        <input
          id="trip-name"
          type="text"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={strings.createTrip.namePlaceholder}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
      </div>
      <CountryMultiSelect
        id="trip-destinations"
        label={strings.createTrip.destinationsLabel}
        value={destinations}
        onChange={setDestinations}
        placeholder={strings.createTrip.destinationsPlaceholder}
      />
      <div>
        <label htmlFor="trip-type" className="mb-1 block text-sm font-medium text-slate-700">
          {strings.createTrip.tripTypeLabel}
        </label>
        <select
          id="trip-type"
          value={tripType}
          onChange={(event) => setTripType(event.target.value as TripType | '')}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        >
          <option value="">{strings.createTrip.tripTypeUnset}</option>
          {TRIP_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {strings.createTrip[option.label]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="trip-currency" className="mb-1 block text-sm font-medium text-slate-700">
          {strings.createTrip.currencyLabel}
        </label>
        <select
          id="trip-currency"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        >
          {CURRENCIES.map((option) => (
            <option key={option.code} value={option.code}>
              {option.code} — {option.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="trip-traveler-count" className="mb-1 block text-sm font-medium text-slate-700">
          {strings.createTrip.travelerCountLabel}
        </label>
        <input
          id="trip-traveler-count"
          type="number"
          min="1"
          step="1"
          required
          value={travelerCount}
          onChange={(event) => setTravelerCount(event.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <p className="mt-1 text-xs text-slate-500">{strings.createTrip.travelerCountHint}</p>
      </div>
      {isEditing && (
        <TripTravelersSection
          tripId={trip.id}
          travelerCount={Number(travelerCount) || 1}
          onTravelerCountBumped={(newCount) => setTravelerCount(String(newCount))}
        />
      )}
      <div className="flex gap-3">
        <div className="flex-1">
          <label htmlFor="trip-start" className="mb-1 block text-sm font-medium text-slate-700">
            {strings.createTrip.startLabel}
          </label>
          <input
            id="trip-start"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="flex-1">
          <label htmlFor="trip-end" className="mb-1 block text-sm font-medium text-slate-700">
            {strings.createTrip.endLabel}
          </label>
          <input
            id="trip-end"
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => setEndDate(event.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
      </div>

      <div>
        <div className="flex gap-3">
          <div className="flex-1">
            <label htmlFor="trip-day-start" className="mb-1 block text-sm font-medium text-slate-700">
              {strings.createTrip.dayStartLabel}
            </label>
            <input
              id="trip-day-start"
              type="time"
              required
              value={dayStartTime}
              onChange={(event) => setDayStartTime(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="trip-day-end" className="mb-1 block text-sm font-medium text-slate-700">
              {strings.createTrip.dayEndLabel}
            </label>
            <input
              id="trip-day-end"
              type="time"
              required
              value={dayEndTime}
              onChange={(event) => setDayEndTime(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500">{strings.createTrip.dayRangeHint}</p>
      </div>

      <div>
        <label htmlFor="trip-note" className="mb-1 block text-sm font-medium text-slate-700">
          {strings.createTrip.notesLabel}
        </label>
        <textarea
          id="trip-note"
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={strings.createTrip.notesPlaceholder}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {isEditing && <ShareSection tripId={trip.id} />}
    </FormSheet>
  )
}
