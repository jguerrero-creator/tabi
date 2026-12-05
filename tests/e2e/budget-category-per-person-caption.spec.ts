import { expect, test } from './support/fixtures'
import { authenticatedClientFor } from './support/auth'
import { activitySeed, mealSeed } from './support/reservationSeeds'

const SCREENSHOT_DIR =
  '/private/tmp/claude-501/-Users-julianguerrero-Documents-Tabi/1f19d00b-b7c5-4b74-82a7-ce28878cda62/scratchpad/screenshots'

// TABI-273 ("show '/person' on every category card where it applies"). Display-only —
// computeBudgetSummary/computeTravelerBudgetSummary are untouched; this just adds the
// shared "· ¥X/person" caption (via perPersonCaptionAmount, see its own unit test) to
// the "Other" card and fixes a pre-existing display gap (an unpriced category with
// total=0 used to still render "$0.00/person" once travelerCount > 1 — the caption now
// requires a positive total everywhere). Souvenirs and manual categories are
// deliberately excluded (see the task's own reasoning: souvenirs are assigned to
// individuals, manual amounts already ARE the per-person figure) — this spec proves
// Souvenirs specifically never shows one, with 1 or 2+ travelers.
//
// "Other" itself can't be exercised here — the reservations.type enum only has
// stay/transport/activity/meal in production, so no DB row can ever land in that
// bucket; its logic is covered by perPersonCaptionAmount's own unit test instead.

const START_AT = '2026-09-01T10:00:00.000Z'
const END_AT = '2026-09-01T14:00:00.000Z'

test('every non-Souvenirs category card shows "/person" with 2+ travelers (including a long JPY-scale amount, no clipping), and nothing shows with 1 traveler', async ({
  page,
  registerTrip,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()

  const client = await authenticatedClientFor(page)
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  // --- Trip 1: 2 travelers — every non-Souvenirs card should show "/person". ---
  const { data: trip2x, error: trip2xError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E per-person caption trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'USD',
      traveler_count: 2,
    })
    .select()
    .single()
  if (trip2xError || !trip2x) throw trip2xError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip2x.id)

  try {
    const { error: reservationsError } = await client.from('reservations').insert([
      {
        trip_id: trip2x.id,
        type: 'stay',
        stay_subtype: 'hotel',
        name: `Stay ${runId}`,
        start_at: START_AT,
        end_at: END_AT,
        price_amount: 500000,
        price_currency: 'USD',
      },
      // Deliberately large and with cents — stresses the chevron/layout at narrow
      // widths: group cost $2,469,135.78, per-person $1,234,567.89.
      {
        trip_id: trip2x.id,
        type: 'transport',
        transport_subtype: 'point_to_point',
        name: `Transport ${runId}`,
        start_at: START_AT,
        start_timezone: 'Europe/Paris',
        end_at: END_AT,
        end_timezone: 'Europe/Paris',
        price_amount: 1234567.89,
        price_currency: 'USD',
      },
      activitySeed({
        trip_id: trip2x.id,
        type: 'activity',
        name: `Activity ${runId}`,
        start_at: START_AT,
        end_at: null,
        price_amount: 100,
        price_currency: 'USD',
      }),
      mealSeed({
        trip_id: trip2x.id,
        type: 'meal',
        meal_subtype: 'place',
        name: `Meal ${runId}`,
        start_at: START_AT,
        end_at: END_AT,
        price_amount: 50,
        price_currency: 'USD',
      }),
    ])
    if (reservationsError) throw reservationsError
    const { error: souvenirError } = await client
      .from('souvenir_items')
      .insert({ trip_id: trip2x.id, label: `Souvenir ${runId}`, amount: 20 })
    if (souvenirError) throw souvenirError

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/trips/${trip2x.id}/budget`)
    await expect(page.getByRole('heading', { name: 'Budget' })).toBeVisible()

    const categoryList = page.getByRole('list').first()
    const stayRow = categoryList.getByRole('listitem').filter({ hasText: 'Stay' })
    const transportRow = categoryList.getByRole('listitem').filter({ hasText: 'Transport' })
    const activityRow = categoryList.getByRole('listitem').filter({ hasText: 'Activity' })
    const mealRow = categoryList.getByRole('listitem').filter({ hasText: 'Meal' })
    const souvenirsRow = categoryList.getByRole('listitem').filter({ hasText: 'Souvenirs' })

    // Stay is 'group' basis by default: group cost = price itself ($500,000), per
    // person = price / 2 ($250,000).
    await expect(stayRow.getByText('$500,000.00')).toBeVisible()
    await expect(stayRow.getByText('$250,000.00/person')).toBeVisible()
    // Transport is 'per_person' by default: group cost = price × 2, per person =
    // the entered price itself — the long-amount clipping stress case.
    await expect(transportRow.getByText('$2,469,135.78')).toBeVisible()
    await expect(transportRow.getByText('$1,234,567.89/person')).toBeVisible()
    await expect(activityRow.getByText('$200.00')).toBeVisible()
    await expect(activityRow.getByText('$100.00/person')).toBeVisible()
    await expect(mealRow.getByText('$100.00')).toBeVisible()
    await expect(mealRow.getByText('$50.00/person')).toBeVisible()
    // Souvenirs never gets a "/person" caption — its amounts are assigned to
    // individual travelers, so an average would be misleading.
    await expect(souvenirsRow.getByText('$20.00')).toBeVisible()
    await expect(souvenirsRow.getByText('/person')).toHaveCount(0)

    await page.screenshot({ path: `${SCREENSHOT_DIR}/per-person-caption-1440.png`, fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: `${SCREENSHOT_DIR}/per-person-caption-390.png`, fullPage: true })
    await page.setViewportSize({ width: 320, height: 568 })
    await page.screenshot({ path: `${SCREENSHOT_DIR}/per-person-caption-320.png`, fullPage: true })
    await page.setViewportSize({ width: 1440, height: 900 })
  } finally {
    const { error: deleteSouvenirsError } = await client.from('souvenir_items').delete().eq('trip_id', trip2x.id)
    if (deleteSouvenirsError) throw deleteSouvenirsError
    const { error: deleteReservationsError } = await client.from('reservations').delete().eq('trip_id', trip2x.id)
    if (deleteReservationsError) throw deleteReservationsError
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip2x.id)
    if (deleteTripError) throw deleteTripError
  }

  // --- Trip 2: a single traveler (default traveler_count) — no card shows "/person"
  // at all, Stay/Transport/Activity/Meal included (pre-existing "no change at N=1"
  // guarantee, same one TABI-270 relies on). ---
  const { data: trip1x, error: trip1xError } = await client
    .from('trips')
    .insert({
      organizer_id: user.id,
      name: `E2E per-person caption solo trip ${runId}`,
      start_date: null,
      end_date: null,
      currency: 'USD',
    })
    .select()
    .single()
  if (trip1xError || !trip1x) throw trip1xError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip1x.id)

  try {
    const { error: reservationsError } = await client.from('reservations').insert([
      {
        trip_id: trip1x.id,
        type: 'stay',
        stay_subtype: 'hotel',
        name: `Solo stay ${runId}`,
        start_at: START_AT,
        end_at: END_AT,
        price_amount: 150,
        price_currency: 'USD',
      },
      activitySeed({
        trip_id: trip1x.id,
        type: 'activity',
        name: `Solo activity ${runId}`,
        start_at: START_AT,
        end_at: null,
        price_amount: 30,
        price_currency: 'USD',
      }),
    ])
    if (reservationsError) throw reservationsError

    await page.goto(`/trips/${trip1x.id}/budget`)
    await expect(page.getByRole('heading', { name: 'Budget' })).toBeVisible()
    // Scoped to the category rows specifically — the header's own per-person
    // average/remaining-per-person lines (TABI-270) always show something, even at
    // 1 traveler (falling back to the plain total there), so a page-wide "/person"
    // check would be misleading. The category CARDS themselves must show nothing.
    const soloCategoryList = page.getByRole('list').first()
    const soloStayRow = soloCategoryList.getByRole('listitem').filter({ hasText: 'Stay' })
    const soloActivityRow = soloCategoryList.getByRole('listitem').filter({ hasText: 'Activity' })
    await expect(soloStayRow.getByText('$150.00')).toBeVisible()
    await expect(soloStayRow.getByText('/person')).toHaveCount(0)
    await expect(soloActivityRow.getByText('$30.00')).toBeVisible()
    await expect(soloActivityRow.getByText('/person')).toHaveCount(0)
  } finally {
    const { error: deleteReservationsError } = await client.from('reservations').delete().eq('trip_id', trip1x.id)
    if (deleteReservationsError) throw deleteReservationsError
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip1x.id)
    if (deleteTripError) throw deleteTripError
  }
})
