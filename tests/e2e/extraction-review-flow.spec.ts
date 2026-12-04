import { expect, test } from './support/fixtures'
import { authenticatedClientFor } from './support/auth'

// TABI-12 — "Écran de vérification/correction des données extraites". The AI extraction
// itself (TABI-8, api/extract-reservation.ts) is stubbed here since there's no local
// ANTHROPIC_API_KEY for the e2e dev server — this exercises everything downstream of it: the
// paste-text entry point, mapping the extraction onto the shared Add sheet's prefill fields,
// the "extracted automatically" review banner, and saving the (possibly corrected) result.

test('pasted confirmation text is extracted, shown for review, and saved as a reservation', async ({ page, registerTrip }) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/extract-reservation', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'stay',
          staySubtype: 'hotel',
          transportSubtype: null,
          name: 'Hotel Sakura Kyoto',
          startAddress: '123 Gion St, Kyoto, Japan',
          endAddress: null,
          startDateTime: '2026-08-10T15:00:00',
          endDateTime: '2026-08-13T11:00:00',
          confirmationNumber: 'ABC123',
          price: { amount: 450, currency: 'EUR' },
        },
      }),
    }),
  )

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()

  const client = await authenticatedClientFor(page)
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  const { data: trip, error: tripError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E extraction review trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'EUR',
    })
    .select()
    .single()
  if (tripError || !trip) throw tripError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await expect(page.getByRole('button', { name: 'Import confirmation' })).toBeVisible()
    await page.getByRole('button', { name: 'Import confirmation' }).click()

    await expect(page.getByRole('heading', { name: 'Import Confirmation Email' })).toBeVisible()
    await page
      .getByLabel('Confirmation email or booking text')
      .fill(
        'Booking confirmed: Hotel Sakura Kyoto, 123 Gion St, Kyoto. Check-in Aug 10 2026 15:00, ' +
          'check-out Aug 13 2026 11:00. Confirmation #ABC123. Total: 450 EUR',
      )
    await page.getByRole('button', { name: 'Extract' }).click()

    // Review screen: the shared Add sheet, prefilled, with the extraction-review banner.
    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByText(/extracted automatically/i)).toBeVisible()
    await expect(page.getByLabel('Name')).toHaveValue('Hotel Sakura Kyoto')
    await expect(page.getByLabel('Address')).toHaveValue('123 Gion St, Kyoto, Japan')
    await expect(page.getByLabel('Start date')).toHaveValue('2026-08-10')
    await expect(page.getByLabel('Start time')).toHaveValue('15:00')
    await expect(page.getByLabel('End date')).toHaveValue('2026-08-13')
    await expect(page.getByLabel('End time')).toHaveValue('11:00')
    // TABI-265: getByRole pins this to the number input, not the "Price applies to" <select>
    // (both labels now contain the substring "Price").
    await expect(page.getByRole('spinbutton', { name: /^Price/ })).toHaveValue('450')
    await expect(page.getByLabel('Confirmation number')).toHaveValue('ABC123')
    // TABI-271: a confirmation number pre-selects Booked (not the plain to_book default) and
    // highlights the status control — the user still has the final say.
    await expect(page.getByRole('radio', { name: 'Booked' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByText('From the document: check it')).toBeVisible()

    // Correct one extracted field, as the ticket's spec requires the user be able to.
    await page.getByLabel('Name').fill('Hotel Sakura Kyoto (corrected)')

    const [insertResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/rest/v1/reservations') && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Add reservation', exact: true }).click(),
    ])
    expect(insertResponse.ok()).toBe(true)
    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toHaveCount(0)

    const { data: created, error: fetchError } = await client
      .from('reservations')
      .select('*')
      .eq('trip_id', trip.id)
      .single()
    if (fetchError || !created) throw fetchError ?? new Error('Reservation was not created')
    expect(created.name).toBe('Hotel Sakura Kyoto (corrected)')
    expect(created.type).toBe('stay')
    expect(created.stay_subtype).toBe('hotel')
    expect(created.confirmation_number).toBe('ABC123')
    expect(created.price_amount).toBe(450)
    expect(created.price_currency).toBe('EUR')
    // TABI-271: pre-selected Booked because this mock carries a confirmation number.
    expect(created.status).toBe('booked')
    // 2026-08-10 15:00 JST (UTC+9) => 2026-08-10T06:00:00Z
    expect(created.start_at).toBe('2026-08-10T06:00:00+00:00')
    // 2026-08-13 11:00 JST (UTC+9) => 2026-08-13T02:00:00Z
    expect(created.end_at).toBe('2026-08-13T02:00:00+00:00')
  } finally {
    const { error: deleteReservationsError } = await client.from('reservations').delete().eq('trip_id', trip.id)
    if (deleteReservationsError) throw deleteReservationsError
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

// TABI-15 — "Import via copier-coller / upload d'un email de confirmation". The upload half
// of the same modal: no separate parsing path, the file's raw text is read client-side into the
// same textarea/extraction call the paste path (above) already exercises.
test('uploaded .eml file is read into the text field and extracted the same way as pasted text', async ({ page, registerTrip }) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/extract-reservation', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'activity',
          staySubtype: null,
          transportSubtype: null,
          name: 'Fushimi Inari Guided Tour',
          startAddress: 'Fushimi Inari Taisha, Kyoto, Japan',
          endAddress: null,
          startDateTime: '2026-08-11T09:00:00',
          endDateTime: null,
          confirmationNumber: 'XYZ789',
          price: { amount: 60, currency: 'EUR' },
        },
      }),
    }),
  )

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()

  const client = await authenticatedClientFor(page)
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const { data: trip, error: tripError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E extraction upload trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'EUR',
    })
    .select()
    .single()
  if (tripError || !trip) throw tripError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip.id)

  // A real .eml uses CRLF line endings, but a <textarea>'s .value always normalizes them to
  // LF on read — assert against LF here so the check reflects what the DOM actually reports.
  const emlContent =
    'From: bookings@example.com\nSubject: Your Fushimi Inari Guided Tour\n\n' +
    'Guided tour confirmed for Aug 11 2026 09:00 at Fushimi Inari Taisha, Kyoto. ' +
    'Confirmation #XYZ789. Total: 60 EUR'

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await expect(page.getByRole('heading', { name: 'Import Confirmation Email' })).toBeVisible()

    await page.getByLabel(/Or upload the email file/).setInputFiles({
      name: 'confirmation.eml',
      mimeType: 'message/rfc822',
      buffer: Buffer.from(emlContent),
    })

    // The file's raw text lands in the same textarea the paste path uses — proves there's no
    // separate upload-parsing branch, just a different way of filling the one text field.
    await expect(page.getByLabel('Confirmation email or booking text')).toHaveValue(emlContent)

    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByText(/extracted automatically/i)).toBeVisible()
    await expect(page.getByLabel('Name')).toHaveValue('Fushimi Inari Guided Tour')
  } finally {
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

// TABI-23 — "Upload d'un PDF de confirmation de réservation". A PDF can't be read into the
// shared textarea like the .eml channel above, so it's sent as a base64 'pdf' document straight
// to the same extraction endpoint (api/extract-reservation.ts already supported this kind since
// TABI-8) — still one pipeline, just a different request shape for this one channel.
test('uploaded PDF is sent as a base64 document and extracted into the same review screen', async ({ page, registerTrip }) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())

  let requestBody: { kind?: string; data?: string; text?: string } | null = null
  await page.route('**/api/extract-reservation', async (route) => {
    requestBody = route.request().postDataJSON()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'stay',
          staySubtype: 'ryokan',
          transportSubtype: null,
          name: 'Ryokan Yamashiro',
          startAddress: '1 Onsen Rd, Hakone, Japan',
          endAddress: null,
          startDateTime: '2026-09-05T15:00:00',
          endDateTime: '2026-09-07T10:00:00',
          confirmationNumber: 'PDF456',
          price: { amount: 900, currency: 'EUR' },
        },
      }),
    })
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()

  const client = await authenticatedClientFor(page)
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const { data: trip, error: tripError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E extraction PDF trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'EUR',
    })
    .select()
    .single()
  if (tripError || !trip) throw tripError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await expect(page.getByRole('heading', { name: 'Import Confirmation Email' })).toBeVisible()

    // Not real PDF bytes — the endpoint is stubbed above, so only the request shape matters here.
    await page.getByLabel(/Or upload a PDF confirmation/).setInputFiles({
      name: 'confirmation.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 fake content for e2e'),
    })

    await expect(page.getByText('PDF selected: confirmation.pdf')).toBeVisible()
    // The text field stays empty — the PDF is sent as its own document block, not as text.
    await expect(page.getByLabel('Confirmation email or booking text')).toHaveValue('')

    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByText(/extracted automatically/i)).toBeVisible()
    await expect(page.getByLabel('Name')).toHaveValue('Ryokan Yamashiro')

    expect(requestBody?.kind).toBe('pdf')
    expect(requestBody?.data).toBeTruthy()
    expect(requestBody?.text).toBeUndefined()
  } finally {
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

// TABI-58 — "Upload d'une photo de billet/reçu (parsing via LLM multimodal)". A photo can't be
// read into the shared textarea either, so it's sent as a base64 'image' block (with its mime
// type) straight to the same extraction endpoint (api/extract-reservation.ts already supported
// this kind since TABI-8) — still one pipeline, just a different request shape for this channel.
test('uploaded photo is sent as a base64 image and extracted into the same review screen', async ({ page, registerTrip }) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())

  let requestBody: { kind?: string; data?: string; text?: string; mediaType?: string } | null = null
  await page.route('**/api/extract-reservation', async (route) => {
    requestBody = route.request().postDataJSON()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'activity',
          staySubtype: null,
          transportSubtype: null,
          name: 'Tsukiji Outer Market Food Tour',
          startAddress: 'Tsukiji, Tokyo, Japan',
          endAddress: null,
          startDateTime: '2026-09-05T08:00:00',
          endDateTime: null,
          confirmationNumber: 'PHOTO789',
          price: { amount: 140, currency: 'EUR' },
        },
      }),
    })
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()

  const client = await authenticatedClientFor(page)
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const { data: trip, error: tripError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E extraction photo trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'EUR',
    })
    .select()
    .single()
  if (tripError || !trip) throw tripError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await expect(page.getByRole('heading', { name: 'Import Confirmation Email' })).toBeVisible()

    // A 1x1 PNG — the endpoint is stubbed above, so only the request shape matters here.
    const pngBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    )
    await page.getByLabel(/Or take\/upload a photo/).setInputFiles({
      name: 'ticket.png',
      mimeType: 'image/png',
      buffer: pngBuffer,
    })

    await expect(page.getByText('Photo selected: ticket.png')).toBeVisible()
    // The text field stays empty — the photo is sent as its own image block, not as text.
    await expect(page.getByLabel('Confirmation email or booking text')).toHaveValue('')

    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByText(/extracted automatically/i)).toBeVisible()
    await expect(page.getByLabel('Name')).toHaveValue('Tsukiji Outer Market Food Tour')

    expect(requestBody?.kind).toBe('image')
    expect(requestBody?.data).toBeTruthy()
    expect(requestBody?.mediaType).toBe('image/png')
    expect(requestBody?.text).toBeUndefined()
  } finally {
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

// TABI-11 — "Gestion des cas d'échec d'extraction". When the extraction call itself fails
// (network error, Claude refusal, schema mismatch — anything api/extract-reservation.ts surfaces
// as a non-ok response), the import modal must never dead-end: it shows an error and a way into
// the same manual-entry form used everywhere else, per the "one shared detail screen" rule
// (no separate failure-recovery screen). The "incomplete but not failed" half of the ticket is
// already covered by extraction-review-flow's other tests, which extract a reservation with some
// fields null (e.g. endDateTime above) and land on the same reviewable/editable form.
test('a failed extraction shows an error and falls back to a clean manual-entry form', async ({ page, registerTrip }) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/extract-reservation', (route) =>
    route.fulfill({
      status: 502,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Failed to extract reservation' }),
    }),
  )

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()

  const client = await authenticatedClientFor(page)
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const { data: trip, error: tripError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E extraction failure trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'EUR',
    })
    .select()
    .single()
  if (tripError || !trip) throw tripError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await expect(page.getByRole('heading', { name: 'Import Confirmation Email' })).toBeVisible()

    await page.getByLabel('Confirmation email or booking text').fill('Some booking confirmation text')
    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByText('Could not read this confirmation. You can enter it manually instead.')).toBeVisible()
    const fallbackCta = page.getByRole('button', { name: 'Enter manually instead' })
    await expect(fallbackCta).toBeVisible()
    await fallbackCta.click()

    // Lands on the same shared Add sheet manual entry uses — no prefill, no extraction banner,
    // and the type selector starts expanded since there's no extracted type to inherit.
    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByText(/extracted automatically/i)).toHaveCount(0)
    await expect(page.getByLabel('Name')).toHaveValue('')
    await expect(page.getByLabel('Type')).toBeVisible()
  } finally {
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

// TABI-265/268 + the Meal ticket's step 7 — one combined extraction pass. priceBasis pre-fills
// "Price applies to", paymentStatus "paid" pre-checks Paid (once status moves off the default
// to_book, which hides it), both get the "From the document" highlight until edited, and a
// meal-typed extraction opens the same Add sheet already on Meal.
async function setUpExtractionTrip(client: Awaited<ReturnType<typeof authenticatedClientFor>>, name: string) {
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')
  const { data: trip, error } = await client
    .from('trips')
    .insert({ organizer_id: user.id, name, start_date: null, end_date: null, currency: 'EUR' })
    .select()
    .single()
  if (error || !trip) throw error ?? new Error('Trip insert returned no row')
  return trip
}

test('priceBasis "group" and paymentStatus "paid" pre-fill and highlight the review screen, and are saved', async ({
  page,
  registerTrip,
}) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/extract-reservation', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'activity',
          staySubtype: null,
          transportSubtype: null,
          transportMode: null,
          name: 'Private Tea Ceremony',
          startAddress: 'Uji, Kyoto, Japan',
          endAddress: null,
          startDateTime: '2026-08-12T14:00:00',
          endDateTime: null,
          confirmationNumber: null,
          price: { amount: 180, currency: 'EUR' },
          priceBasis: 'group',
          priceQuantity: 3,
          paymentStatus: 'paid',
        },
      }),
    }),
  )

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()
  const client = await authenticatedClientFor(page)
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const trip = await setUpExtractionTrip(client, `E2E priceBasis-paid ${runId}`)
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await page.getByLabel('Confirmation email or booking text').fill('Private tea ceremony for 3, 180 EUR total, payment received.')
    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByLabel('Price applies to')).toHaveValue('group')
    await expect(page.getByText('From the document: check it — mentions 3 people')).toBeVisible()

    // TABI-271: paymentStatus "paid" alone (no confirmation number in this mock) pre-selects
    // Booked, so Paid is immediately visible and checked, with its own highlight — no manual
    // status click needed, unlike before this fix.
    await expect(page.getByRole('radio', { name: 'Booked' })).toHaveAttribute('aria-checked', 'true')
    const paidCheckbox = page.getByRole('checkbox', { name: 'Paid' })
    await expect(paidCheckbox).toBeChecked()
    // Two separate "From the document: check it" markers right now — status and Paid both.
    await expect(page.getByText('From the document: check it', { exact: true })).toHaveCount(2)

    // Editing the basis clears ITS OWN highlight but not status's or Paid's — never overwritten,
    // independent controls.
    await page.getByLabel('Price applies to').selectOption('per_person')
    await expect(page.getByText('From the document: check it — mentions 3 people')).toHaveCount(0)
    await expect(page.getByText('From the document: check it', { exact: true })).toHaveCount(2)
    await expect(paidCheckbox).toBeChecked()

    const [insertResponse] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/reservations') && res.request().method() === 'POST'),
      page.getByRole('button', { name: 'Add reservation', exact: true }).click(),
    ])
    expect(insertResponse.ok()).toBe(true)

    const { data: created, error: fetchError } = await client.from('reservations').select('*').eq('trip_id', trip.id).single()
    if (fetchError || !created) throw fetchError ?? new Error('Reservation was not created')
    expect(created.status).toBe('booked')
    expect(created.price_basis).toBe('per_person') // the user's own edit, not the extracted "group"
    expect(created.paid_at).not.toBeNull() // Paid stayed checked
  } finally {
    const { error: deleteReservationsError } = await client.from('reservations').delete().eq('trip_id', trip.id)
    if (deleteReservationsError) throw deleteReservationsError
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

test('paymentStatus "to_pay" and "unknown" both leave Paid unchecked with no highlight', async ({ page, registerTrip }) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/extract-reservation', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'activity',
          staySubtype: null,
          transportSubtype: null,
          transportMode: null,
          name: 'Cooking Class',
          startAddress: 'Osaka, Japan',
          endAddress: null,
          startDateTime: null,
          endDateTime: null,
          confirmationNumber: null,
          price: { amount: 70, currency: 'EUR' },
          priceBasis: null,
          priceQuantity: null,
          paymentStatus: 'to_pay',
        },
      }),
    }),
  )

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()
  const client = await authenticatedClientFor(page)
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const trip = await setUpExtractionTrip(client, `E2E payment-to-pay ${runId}`)
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await page.getByLabel('Confirmation email or booking text').fill('Cooking class in Osaka, 70 EUR, pay at the venue.')
    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    // Default basis for an Activity (per_person) shows plainly, no highlight either way.
    await expect(page.getByLabel('Price applies to')).toHaveValue('per_person')
    await expect(page.getByText('Default for this type')).toBeVisible()
    await expect(page.getByText(/From the document/)).toHaveCount(0)

    await page.getByRole('radio', { name: 'Booked' }).click()
    await expect(page.getByRole('checkbox', { name: 'Paid' })).not.toBeChecked()
    await expect(page.getByText(/From the document/)).toHaveCount(0)
  } finally {
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})

test('a restaurant confirmation extracted as type "meal" opens the same Add sheet already on Meal', async ({
  page,
  registerTrip,
}) => {
  await page.route('https://maps.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/extract-reservation', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        result: {
          type: 'meal',
          staySubtype: null,
          transportSubtype: null,
          transportMode: null,
          name: 'Sushi Dai',
          startAddress: 'Tsukiji, Tokyo, Japan',
          endAddress: null,
          startDateTime: '2026-08-13T19:00:00',
          endDateTime: null,
          confirmationNumber: 'TF1234',
          price: { amount: 120, currency: 'EUR' },
          priceBasis: 'per_person',
          priceQuantity: 2,
          paymentStatus: 'unknown',
        },
      }),
    }),
  )

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()
  const client = await authenticatedClientFor(page)
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const trip = await setUpExtractionTrip(client, `E2E meal extraction ${runId}`)
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('button', { name: 'Import confirmation' }).click()
    await page
      .getByLabel('Confirmation email or booking text')
      .fill('TheFork: your table for 2 at Sushi Dai, Tsukiji, Aug 13 2026 19:00 is confirmed. Ref TF1234.')
    await page.getByRole('button', { name: 'Extract' }).click()

    await expect(page.getByRole('heading', { name: 'Add Reservation' })).toBeVisible()
    await expect(page.getByText('Meal', { exact: true }).first()).toBeVisible()
    await expect(page.getByLabel('Name')).toHaveValue('Sushi Dai')
    await expect(page.getByLabel('Price applies to')).toHaveValue('per_person')
    // TABI-271: the confirmation number alone ("Ref TF1234") pre-selects Booked for a Meal too,
    // even though paymentStatus is "unknown" here — either signal is enough on its own.
    await expect(page.getByRole('radio', { name: 'Booked' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('checkbox', { name: 'Paid' })).not.toBeChecked()
  } finally {
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})
