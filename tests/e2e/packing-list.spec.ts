import { expect, test } from './support/fixtures'
import { authenticatedClientFor } from './support/auth'

// Manual packing list (TABI): items x named travelers, tick box per traveler. No
// weather, no auto-generation (TABI-73 stays untouched). Two tests only, to stay
// within the anonymous sign-in burst limiter (each test() = one fresh sign-in) —
// everything the first test needs (CRUD, counters, comment, cascade-no-orphan,
// three viewport widths) is packed into one sequential run, same style as
// trip-travelers.spec.ts. Never run this file alongside other e2e specs in the
// same burst; run it on its own small batch.

const SCREENSHOT_DIR =
  '/private/tmp/claude-501/-Users-julianguerrero-Documents-Tabi/4e1d52e2-6e28-4d67-acd0-e11a9477713e/scratchpad/screenshots'

async function createTrip(
  client: Awaited<ReturnType<typeof authenticatedClientFor>>,
  name: string,
  travelerNames: string[],
) {
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) throw new Error('Anonymous sign-in did not produce a user')
  const { data: trip, error } = await client
    .from('trips')
    .insert({ organizer_id: user.id, name, currency: 'USD', traveler_count: Math.max(travelerNames.length, 1) })
    .select()
    .single()
  if (error || !trip) throw error ?? new Error('Trip insert returned no row')

  for (const travelerName of travelerNames) {
    const { error: travelerError } = await client.from('trip_travelers').insert({ trip_id: trip.id, name: travelerName })
    if (travelerError) throw travelerError
  }

  return trip
}

test('packing list: add/tick/counters, rename, comment, delete, no orphan after deleting a traveler, 320/390/1440 layouts', async ({
  page,
  registerTrip,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()
  const client = await authenticatedClientFor(page)
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const tripName = `E2E packing ${runId}`
  const trip = await createTrip(client, tripName, ['Alice', 'Bob'])
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}`)
    await page.getByRole('link', { name: 'Packing' }).click()
    await expect(page).toHaveURL(`/trips/${trip.id}/packing`)
    // exact: true — the desktop sidebar's own h1 (the trip name) and this test's trip
    // name both contain "packing" case-insensitively, which otherwise collides with a
    // substring match.
    await expect(page.getByRole('heading', { name: 'Packing', exact: true })).toBeVisible()

    // Empty state.
    await expect(page.getByText('No items yet')).toBeVisible()

    // --- Add 3 items via the inline input + Enter, no modal. Creation order: Passport (0), Toothbrush (1), Charger (2). ---
    const addInput = page.getByPlaceholder('Add an item…')
    for (const label of ['Passport', 'Toothbrush', 'Charger']) {
      await addInput.fill(label)
      await Promise.all([
        page.waitForResponse((res) => res.url().includes('/rest/v1/packing_items') && res.request().method() === 'POST'),
        addInput.press('Enter'),
      ])
      await expect(page.getByRole('button', { name: `Rename ${label}` })).toBeVisible()
    }
    const rows = page.locator('tbody tr')
    await expect(rows).toHaveCount(3)

    // Two named travelers -> two columns (Alice, Bob), not a single "Packed" column.
    await expect(page.locator('th', { hasText: 'Alice' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Bob' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Packed' })).toHaveCount(0)

    // --- Tick all 3 items for Alice only. ---
    for (const label of ['Passport', 'Toothbrush', 'Charger']) {
      await Promise.all([
        page.waitForResponse((res) => res.url().includes('/rest/v1/packing_item_checks') && res.request().method() === 'POST'),
        page.getByRole('checkbox', { name: `Mark ${label} packed for Alice` }).check(),
      ])
    }
    await expect(page.locator('th', { hasText: 'Alice' })).toContainText('3/3')
    await expect(page.locator('th', { hasText: 'Bob' })).toContainText('0/3')
    for (const label of ['Passport', 'Toothbrush', 'Charger']) {
      await expect(page.getByRole('checkbox', { name: `Mark ${label} packed for Bob` })).not.toBeChecked()
    }

    // Untick one for Alice — counter drops back down.
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_item_checks') && res.request().method() === 'DELETE'),
      page.getByRole('checkbox', { name: 'Mark Charger packed for Alice' }).uncheck(),
    ])
    await expect(page.locator('th', { hasText: 'Alice' })).toContainText('2/3')

    // --- Rename (row 1 = Toothbrush, by creation order — located by index since the
    // rename <input> that replaces the label button carries no text of its own). ---
    const toothbrushRow = rows.nth(1)
    await toothbrushRow.getByRole('button', { name: 'Rename Toothbrush' }).click()
    const renameInput = toothbrushRow.locator('input').first()
    await renameInput.fill('Toothbrush + toothpaste')
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_items') && res.request().method() === 'PATCH'),
      renameInput.press('Enter'),
    ])
    await expect(toothbrushRow.getByRole('button', { name: 'Rename Toothbrush + toothpaste' })).toBeVisible()

    // --- Comment, at a wide viewport (the dedicated Comment column, not the narrow under-label line). ---
    await page.setViewportSize({ width: 1440, height: 900 })
    const passportRow = rows.nth(0)
    await passportRow.locator('button:visible', { hasText: 'Add comment' }).click()
    const commentInput = passportRow.locator('input[placeholder="Add a comment…"]:visible')
    await commentInput.fill('Keep in carry-on')
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_items') && res.request().method() === 'PATCH'),
      commentInput.press('Enter'),
    ])
    // Both note-editor instances (the hidden narrow one and the visible wide one)
    // receive the same note, so scope to the visible button to avoid a strict-mode
    // ambiguity — same reasoning as commentInput's :visible scoping above.
    await expect(passportRow.locator('button:visible', { hasText: 'Keep in carry-on' })).toBeVisible()

    // A 301-char comment is rejected with a visible message — the editor stays open
    // (not silently closed back to the old value) so the user can fix it in place.
    await passportRow.locator('button:visible', { hasText: 'Keep in carry-on' }).click()
    const editInput = passportRow.locator('input[placeholder="Add a comment…"]:visible')
    await editInput.fill('x'.repeat(301))
    await editInput.press('Enter')
    await expect(passportRow.getByText('Comment must be 300 characters or fewer.')).toBeVisible()
    await expect(editInput).toBeVisible()

    // Clearing the comment (continuing the same edit session) stores null, not ''.
    await editInput.fill('')
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_items') && res.request().method() === 'PATCH'),
      editInput.press('Enter'),
    ])
    await expect(passportRow.locator('button:visible', { hasText: 'Add comment' })).toBeVisible()
    const { data: passportRowDb } = await client
      .from('packing_items')
      .select('note')
      .eq('trip_id', trip.id)
      .eq('label', 'Passport')
      .single()
    expect(passportRowDb?.note).toBeNull()

    // --- Delete an item (row 2 = Charger) via the shared ConfirmDialog, never window.confirm. ---
    await page.getByRole('button', { name: 'Delete Charger' }).click()
    await expect(page.getByRole('heading', { name: 'Delete this item?' })).toBeVisible()
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_items') && res.request().method() === 'DELETE'),
      page.getByRole('button', { name: 'Delete', exact: true }).click(),
    ])
    await expect(page.getByRole('button', { name: 'Delete Charger' })).toHaveCount(0)
    await expect(rows).toHaveCount(2)

    // --- Deleting a traveler cascades their checks away — no orphan rows left behind. ---
    const { data: aliceRow } = await client.from('trip_travelers').select('id').eq('trip_id', trip.id).eq('name', 'Alice').single()
    expect(aliceRow).not.toBeNull()
    const { count: aliceChecksBefore } = await client
      .from('packing_item_checks')
      .select('*', { count: 'exact', head: true })
      .eq('traveler_id', aliceRow!.id)
    expect(aliceChecksBefore).toBeGreaterThan(0)
    await client.from('trip_travelers').delete().eq('id', aliceRow!.id)
    const { count: aliceChecksAfter } = await client
      .from('packing_item_checks')
      .select('*', { count: 'exact', head: true })
      .eq('traveler_id', aliceRow!.id)
    expect(aliceChecksAfter).toBe(0)

    // --- Layouts at 320/390/1440 — no clipping, tick boxes stay reachable. ---
    await page.reload()
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
      await expect(page.getByRole('heading', { name: 'Packing', exact: true })).toBeVisible()
      const table = page.locator('table')
      const tableBox = await table.boundingBox()
      expect(tableBox).not.toBeNull()
      // The table's own scroll container may exceed the viewport (that's the point of
      // horizontal scroll), but the page body itself must never widen past it.
      const bodyScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(bodyScrollWidth).toBeLessThanOrEqual(width + 1)
      await page.screenshot({ path: `${SCREENSHOT_DIR}/packing-list-${width}.png` })
    }
  } finally {
    await client.from('trips').delete().eq('id', trip.id)
  }
})

test('packing list: 1 named traveler collapses to a single "Packed" column', async ({ page, registerTrip }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Trips' })).toBeVisible()
  const client = await authenticatedClientFor(page)
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const trip = await createTrip(client, `E2E packing solo ${runId}`, ['Solo Traveler'])
  registerTrip(client, trip.id)

  try {
    await page.goto(`/trips/${trip.id}/packing`)
    const addInput = page.getByPlaceholder('Add an item…')
    await addInput.fill('Passport')
    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_items') && res.request().method() === 'POST'),
      addInput.press('Enter'),
    ])

    await expect(page.locator('th', { hasText: 'Packed' })).toBeVisible()
    await expect(page.locator('th', { hasText: 'Solo Traveler' })).toHaveCount(0)

    await Promise.all([
      page.waitForResponse((res) => res.url().includes('/rest/v1/packing_item_checks') && res.request().method() === 'POST'),
      page.getByRole('checkbox', { name: 'Mark Passport packed for Packed' }).check(),
    ])
    await expect(page.locator('th', { hasText: 'Packed' })).toContainText('1/1')
  } finally {
    await client.from('trips').delete().eq('id', trip.id)
  }
})
