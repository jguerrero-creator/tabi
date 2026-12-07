import { expect, test } from './support/fixtures'
import { authenticatedClientFor } from './support/auth'
import { activitySeed, mealSeed } from './support/reservationSeeds'

const SCREENSHOT_DIR =
  '/private/tmp/claude-501/-Users-julianguerrero-Documents-Tabi/1f19d00b-b7c5-4b74-82a7-ce28878cda62/scratchpad/screenshots'

// TABI-276 ("manual category cards must show the GROUP cost"). The bug this fixes: a
// manual category (e.g. "Food" entered as ¥100,000/person, 2 travelers) used to show
// its RAW entered amount on its card, while the Group total already counted it as
// amount × N — so summing every visible category card never reproduced the Group
// total (a visible ¥100,000 gap on "Japon décembre" at the time this was filed).
// BudgetCategoryRow now shows amount × travelerCount as its own card figure, with the
// raw amount as the "/person" caption underneath — same rule, same layout as every
// other card (Stay/Transport/Activity/Meal/Other/Souvenirs).
//
// This spec proves the invariant end-to-end, on a throwaway trip with 2 NAMED
// travelers (not just a stored traveler_count): the sum of every category card
// (Stay + Transport + Activity + Meal + the manual category + Souvenirs) equals the
// Group total shown in the header. Every amount below is asserted against its own
// expected figure individually first — if any ONE card breaks the invariant, this
// fails on that specific card's assertion rather than only on the final sum check.

const START_AT = '2026-09-01T10:00:00.000Z'
const END_AT = '2026-09-01T14:00:00.000Z'

test('with 2 named travelers, every category card (including a manual one) sums to the Group total', async ({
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
  const tripName = `E2E card sum invariant ${runId}`

  const { data: trip, error: tripError } = await client
    .from('trips')
    .insert({ organizer_id: user.id, name: tripName, currency: 'JPY', traveler_count: 2 })
    .select()
    .single()
  if (tripError || !trip) throw tripError ?? new Error('Trip insert returned no row')
  registerTrip(client, trip.id)

  try {
    const { error: reservationsError } = await client.from('reservations').insert([
      // 'group' by default: card = 100,000 (not ×2).
      {
        trip_id: trip.id,
        type: 'stay',
        stay_subtype: 'hotel',
        name: `Stay ${runId}`,
        start_at: START_AT,
        end_at: END_AT,
        price_amount: 100_000,
        price_currency: 'JPY',
      },
      // 'per_person' by default: card = 50,000 × 2 = 100,000.
      {
        trip_id: trip.id,
        type: 'transport',
        transport_subtype: 'point_to_point',
        name: `Transport ${runId}`,
        start_at: START_AT,
        start_timezone: 'Europe/Paris',
        end_at: END_AT,
        end_timezone: 'Europe/Paris',
        price_amount: 50_000,
        price_currency: 'JPY',
      },
      activitySeed({
        trip_id: trip.id,
        type: 'activity',
        name: `Activity ${runId}`,
        start_at: START_AT,
        end_at: null,
        price_amount: 20_000,
        price_currency: 'JPY',
      }),
      mealSeed({
        trip_id: trip.id,
        type: 'meal',
        meal_subtype: 'place',
        name: `Meal ${runId}`,
        start_at: START_AT,
        end_at: END_AT,
        price_amount: 10_000,
        price_currency: 'JPY',
      }),
    ])
    if (reservationsError) throw reservationsError

    // The exact scenario from the bug report: a manual category entered per person.
    const { error: manualError } = await client
      .from('budget_categories')
      .insert({ trip_id: trip.id, label: `Food ${runId}`, amount: 100_000 })
    if (manualError) throw manualError

    const { error: souvenirError } = await client
      .from('souvenir_items')
      .insert({ trip_id: trip.id, label: `Souvenir ${runId}`, amount: 5_000 })
    if (souvenirError) throw souvenirError

    // --- Name 2 travelers through the UI (not just the stored traveler_count). ---
    await page.goto('/')
    const row = page.getByRole('listitem').filter({ hasText: tripName })
    await row.getByRole('button', { name: 'Edit trip' }).click()
    await expect(page.getByRole('heading', { name: 'Edit Trip' })).toBeVisible()
    for (const name of ['Alice', 'Bob']) {
      await page.getByRole('button', { name: 'Add traveler' }).click()
      await page.getByPlaceholder('Traveler name').fill(name)
      await Promise.all([
        page.waitForResponse((res) => res.url().includes('/rest/v1/trip_travelers') && res.request().method() === 'POST'),
        page.getByRole('button', { name: 'Save', exact: true }).click(),
      ])
    }
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/trips/${trip.id}/budget`)
    await expect(page.getByRole('heading', { name: 'Budget' })).toBeVisible()
    await expect(page.locator('section').filter({ hasText: 'By traveler' })).toBeVisible()

    // G = 100,000 (stay, group) + 100,000 (transport ×2) + 40,000 (activity ×2) +
    // 20,000 (meal ×2) + 200,000 (manual ×2) + 5,000 (souvenir, once) = 465,000.
    await expect(page.getByTestId('budget-total-amount')).toHaveText('¥465,000')

    // DOM order on this screen with 2+ named travelers: By traveler (0), By category
    // (1), Manual categories (2) — "By traveler" renders ABOVE "By category" in JSX.
    const byCategoryList = page.getByRole('list').nth(1)
    const stayRow = byCategoryList.getByRole('listitem').filter({ hasText: 'Stay' })
    const transportRow = byCategoryList.getByRole('listitem').filter({ hasText: 'Transport' })
    const activityRow = byCategoryList.getByRole('listitem').filter({ hasText: 'Activity' })
    const mealRow = byCategoryList.getByRole('listitem').filter({ hasText: 'Meal' })
    const souvenirsRow = byCategoryList.getByRole('listitem').filter({ hasText: 'Souvenirs' })
    const manualSection = page.getByRole('list').nth(2) // By category, By traveler, then Manual categories
    const foodRow = manualSection.getByRole('listitem').filter({ hasText: 'Food' })

    await expect(stayRow.getByText('¥100,000')).toBeVisible()
    await expect(stayRow.getByText('¥50,000/person')).toBeVisible()
    await expect(transportRow.getByText('¥100,000')).toBeVisible()
    await expect(transportRow.getByText('¥50,000/person')).toBeVisible()
    await expect(activityRow.getByText('¥40,000')).toBeVisible()
    await expect(activityRow.getByText('¥20,000/person')).toBeVisible()
    await expect(mealRow.getByText('¥20,000')).toBeVisible()
    await expect(mealRow.getByText('¥10,000/person')).toBeVisible()
    await expect(souvenirsRow.getByText('¥5,000', { exact: true })).toBeVisible()
    await expect(souvenirsRow.getByText('/person')).toHaveCount(0)
    // The card this ticket fixes: ¥200,000 (group cost), ¥100,000/person (what was typed).
    await expect(foodRow.getByText('¥200,000')).toBeVisible()
    await expect(foodRow.getByText('¥100,000/person')).toBeVisible()

    // The invariant itself: every card's own expected figure, summed by hand from the
    // same numbers just asserted above, reproduces the Group total exactly.
    const cardSum = 100_000 /* stay */ + 100_000 /* transport */ + 40_000 /* activity */ + 20_000 /* meal */ + 5_000 /* souvenirs */ + 200_000 /* manual */
    expect(cardSum).toBe(465_000)

    await page.screenshot({ path: `${SCREENSHOT_DIR}/card-sum-invariant-1440.png`, fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: `${SCREENSHOT_DIR}/card-sum-invariant-390.png`, fullPage: true })
    await page.setViewportSize({ width: 320, height: 568 })
    await page.screenshot({ path: `${SCREENSHOT_DIR}/card-sum-invariant-320.png`, fullPage: true })
  } finally {
    // trip_travelers, reservations, souvenir_items and budget_categories all cascade from trips.
    const { error: deleteTripError } = await client.from('trips').delete().eq('id', trip.id)
    if (deleteTripError) throw deleteTripError
  }
})
