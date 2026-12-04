import type { ExtractedReservation } from '../../types/extractedReservation'
import type {
  PriceBasis,
  ReservationStatus,
  ReservationType,
  StaySubtype,
  TransportMode,
  TransportSubtype,
} from '../../types/reservation'

export interface ExtractedReservationPrefill {
  defaultType: ReservationType
  requireTypeChoice: boolean
  defaultStaySubtype: StaySubtype
  defaultTransportSubtype: TransportSubtype
  defaultTransportMode: TransportMode | null
  initialName: string | null
  initialStartAddressText: string | null
  initialEndAddressText: string | null
  initialStartDate: string | null
  initialStartTime: string | null
  initialEndDate: string | null
  initialEndTime: string | null
  initialPriceAmount: number | null
  initialConfirmationNumber: string | null
  initialNote: string | null
  // TABI-265/268: null means the extraction said nothing (AddReservationModal falls back to
  // the reservation type's own default, same as manual entry) — never a guess of our own.
  initialPriceBasis: PriceBasis | null
  // Only ever used to word the review screen's highlight hint ("mentions N people") — never
  // for arithmetic; the model is told the same (see extraction.ts's prompt).
  initialPriceQuantity: number | null
  initialPaid: boolean
  // TABI-268: true only when the extraction actually filled something in (a non-null
  // priceBasis, or a stated quantity, AND a real price to apply it to — TABI-271: a quantity
  // with no price, e.g. "table for 4" on an unpriced restaurant booking, is a party size, not
  // a price hint). Drives the review screen's "From the document: check it" marker. Cleared
  // the moment the user touches the control, never recomputed afterward — see AddReservationModal.
  highlightPriceBasis: boolean
  highlightPaid: boolean
  // TABI-271: 'booked' only when the document gave a confirmation number or a received payment
  // — 'to_book' otherwise (same default as before this ticket). Always 'to_book' for a bulk
  // plan's items (inferBookedStatus: false) since those are decided choices, not confirmed
  // bookings, however this field reads.
  initialStatus: ReservationStatus
  highlightStatus: boolean
}

// TABI-12: maps the LLM's best-effort extraction onto the shared Add sheet's prefill props,
// so the user reviews/corrects the same form used for manual entry rather than a one-off screen.
export function mapExtractedReservation(
  extracted: ExtractedReservation,
  tripCurrency: string | null,
  options: { inferBookedStatus?: boolean } = {},
): ExtractedReservationPrefill {
  // TABI-271: suppressed for ImportPlanModal's bulk-plan items — a written itinerary's lines
  // are the traveler's decided choices, but never confirmed bookings the way a single
  // document/email extraction is, so they always start to_book regardless of what's in them.
  const inferBookedStatus = options.inferBookedStatus ?? true

  const start = splitNaiveIsoDateTime(extracted.startDateTime)
  const end = splitNaiveIsoDateTime(extracted.endDateTime)

  // Currency is always inherited from the trip, never per-reservation (TABI-16). If the
  // extracted price is in a different currency, don't silently relabel it as the trip's —
  // surface the original figure as a note for the user to reconcile by hand instead.
  const priceMatchesTripCurrency = extracted.price !== null && (!tripCurrency || extracted.price.currency === tripCurrency)

  const noteLines: string[] = []
  if (extracted.price && !priceMatchesTripCurrency) {
    noteLines.push(`Extracted price: ${extracted.price.amount} ${extracted.price.currency}`)
  }

  const statusImpliesBooked = inferBookedStatus && (extracted.confirmationNumber !== null || extracted.paymentStatus === 'paid')

  return {
    defaultType: extracted.type ?? 'stay',
    requireTypeChoice: extracted.type === null,
    defaultStaySubtype: extracted.staySubtype ?? 'hotel',
    defaultTransportSubtype: extracted.transportSubtype ?? 'point_to_point',
    // TABI-271: a flat ("at_disposal") rental has no departure/arrival leg to classify a
    // vehicle mode for — the prompt already says so, but the model doesn't always comply
    // (confirmed: a flat car-rental text returned transportMode "car" anyway). Enforced here
    // in code as the safety net, independent of the prompt's own wording.
    defaultTransportMode: extracted.transportSubtype === 'at_disposal' ? null : extracted.transportMode,
    initialName: extracted.name,
    initialStartAddressText: extracted.startAddress,
    initialEndAddressText: extracted.endAddress,
    initialStartDate: start?.date ?? null,
    initialStartTime: start?.time ?? null,
    initialEndDate: end?.date ?? null,
    initialEndTime: end?.time ?? null,
    initialPriceAmount: priceMatchesTripCurrency ? (extracted.price?.amount ?? null) : null,
    initialConfirmationNumber: extracted.confirmationNumber,
    initialNote: noteLines.length > 0 ? noteLines.join('\n') : null,
    // TABI-26/09 lesson applied here too: PendingImportsSection casts a stored
    // pending_reservation_imports.extracted jsonb value straight to this type ("as unknown as
    // ExtractedReservation") rather than re-validating it through the zod schema — a row saved
    // before these three fields existed has them genuinely `undefined` at runtime despite the
    // type saying otherwise. `!= null` (loose) catches both `null` and `undefined`; `!== null`
    // (strict) would treat that old, undefined value as "the model said something."
    initialPriceBasis: extracted.priceBasis ?? null,
    initialPriceQuantity: extracted.priceQuantity ?? null,
    initialPaid: extracted.paymentStatus === 'paid',
    highlightPriceBasis:
      extracted.price !== null &&
      (extracted.priceBasis != null || (extracted.priceQuantity != null && extracted.priceQuantity > 1)),
    highlightPaid: extracted.paymentStatus === 'paid',
    initialStatus: statusImpliesBooked ? 'booked' : 'to_book',
    highlightStatus: statusImpliesBooked,
  }
}

// Deliberately never routed through `new Date(...)`: an offset-less ISO string would be
// silently reinterpreted in the browser's own timezone. The extraction has no reliable
// timezone of its own — read the date/time digits as printed and let the Add sheet's normal
// submit-time geocoding resolve the real timezone from the address, exactly as if a person had
// typed these fields in by hand from the confirmation.
function splitNaiveIsoDateTime(iso: string | null): { date: string; time: string } | null {
  if (!iso) return null
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/)
  return match ? { date: match[1], time: match[2] } : null
}
