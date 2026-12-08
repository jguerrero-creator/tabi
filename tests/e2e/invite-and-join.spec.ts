import type { Page } from '@playwright/test'
import { authenticatedClientFor } from './support/auth'
import { expect, test } from './support/fixtures'
import { createTestEmailAccount, deleteTestEmailAccount, hasServiceRoleKey } from './support/testAccount'

// TABI shared-trips step (c). Two independent browser contexts: A (owner, anonymous
// — same as any first-time visitor) and B (invitee, a REAL email account created via
// the Supabase Admin API in setup, then signed in through the actual UI login flow —
// not a mocked RPC). SUPABASE_SERVICE_ROLE_KEY is present in this environment's
// .env.local (confirmed in tests/e2e/support/testAccount.ts's own check), so the
// spec runs for real; if it weren't, this file would report that limitation via
// test.skip rather than fake the RPC.
//
// Run this spec on its own, not batched with others — it burns through more
// anonymous sign-ins per run (one per fresh browser context: A, B before login, B2,
// B3) than a typical spec, and the anonymous-sign-in burst limiter is shared across
// the whole suite.

test('owner shares a trip via an invitation link; invitee joins, edits, and sees it revoked/exhausted correctly', async ({
  browser,
  registerTrip,
}) => {
  test.skip(!hasServiceRoleKey(), 'SUPABASE_SERVICE_ROLE_KEY not set in .env.local — cannot create a real email test account for the invitee without one, and this spec intentionally does not mock accept_trip_invitation as a fallback.')

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const tripName = `E2E Invite ${runId}`
  const renamedTripName = `E2E Invite ${runId} (edited by B)`

  const contextA = await browser.newContext()
  const pageA = await contextA.newPage()
  await pageA.goto('/')
  await expect(pageA.getByRole('heading', { name: 'My Trips' })).toBeVisible()
  const clientA = await authenticatedClientFor(pageA)

  const invitee = await createTestEmailAccount()
  // A genuinely separate, never-a-member identity — reusing `invitee` here would hit
  // accept_trip_invitation's idempotent "already a member" path instead of the
  // exhausted (max_uses reached) path this check is actually meant to exercise.
  const outsider = await createTestEmailAccount()
  const extraContexts: { close: () => Promise<void> }[] = [contextA]

  try {
    const tripId = await createTrip(pageA, tripName)
    registerTrip(clientA, tripId)

    // --- Share section screenshots (320 / 390 / 1440), owner view ---
    // The edit-trip sheet scrolls internally (fixed Cancel/Save header per CLAUDE.md
    // #16), so a plain viewport screenshot at the top would just show the Trip name
    // field, not Share — screenshotting the ShareSection element directly instead,
    // which Playwright scrolls into view on its own before capturing.
    await pageA.getByRole('button', { name: 'Edit trip' }).first().click()
    const shareSection = pageA.getByTestId('share-section')
    await expect(shareSection).toBeVisible()
    for (const width of [320, 390, 1440]) {
      await pageA.setViewportSize({ width, height: 900 })
      await assertNoHorizontalOverflow(pageA)
      await shareSection.screenshot({ path: `test-results/share-section-${width}.png` })
    }
    await pageA.setViewportSize({ width: 390, height: 900 })

    // --- Owner creates the first (editor) invitation link ---
    await pageA.getByRole('button', { name: 'Invite someone' }).click()
    await expect(pageA.getByText("Here's your invite link")).toBeVisible()
    const linkOne = await pageA.getByLabel("Here's your invite link").inputValue()
    expect(linkOne).toContain('/join#token=')
    await pageA.getByRole('button', { name: 'Done' }).click()

    // --- Owner creates a second invitation, to be revoked ---
    await pageA.getByRole('button', { name: 'Invite someone' }).click()
    const linkTwo = await pageA.getByLabel("Here's your invite link").inputValue()
    await pageA.getByRole('button', { name: 'Done' }).click()
    await pageA.getByRole('button', { name: 'Revoke' }).first().click()
    await pageA.getByRole('button', { name: 'Revoke', exact: true }).last().click()
    await expect(pageA.getByText('Cancelled')).toBeVisible()
    await pageA.getByRole('button', { name: 'Cancel' }).last().click() // close the edit-trip sheet

    // --- B opens the first link as a brand-new anonymous visitor ---
    const contextB = await browser.newContext()
    extraContexts.push(contextB)
    const pageB = await contextB.newPage()
    await pageB.goto(`/join${linkOne.slice(linkOne.indexOf('#'))}`)

    // Fragment must be stripped from the address bar immediately.
    await expect(pageB).toHaveURL(/\/join$/)

    // /join screenshots (320 / 390 / 1440), invitee's "needs account" state
    await expect(pageB.getByText('Create your account or sign in to join this trip.')).toBeVisible()
    for (const width of [320, 390, 1440]) {
      await pageB.setViewportSize({ width, height: 900 })
      await assertNoHorizontalOverflow(pageB)
      await pageB.screenshot({ path: `test-results/join-screen-${width}.png` })
    }
    await pageB.setViewportSize({ width: 390, height: 900 })

    await pageB.getByRole('button', { name: 'Create account or log in' }).click()
    await pageB.getByRole('button', { name: 'Already have an account? Log in' }).click()
    await pageB.getByLabel('Email').fill(invitee.email)
    await pageB.getByLabel('Password').fill(invitee.password)
    await pageB.getByRole('button', { name: 'Log in' }).click()

    // AccountModal's login success is a hard reload back to /join (redirectTo),
    // which then auto-resumes and completes the join — ending on the trip itself.
    await pageB.waitForURL(new RegExp(`/trips/${tripId}`), { timeout: 15000 })

    // --- B edits something as editor: rename the trip from the shared list ---
    await pageB.goto('/')
    await expect(pageB.getByText('Shared with you')).toBeVisible()
    await expect(pageB.getByRole('button', { name: 'Delete trip' })).toHaveCount(0)
    await pageB.getByRole('button', { name: 'Edit trip' }).first().click()
    await pageB.getByLabel('Trip name').fill(renamedTripName)
    await pageB.getByRole('button', { name: 'Save changes' }).click()
    await expect(pageB.getByText('Saved')).toBeVisible()

    // --- A sees B's edit ---
    await pageA.reload()
    await expect(pageA.getByText(renamedTripName)).toBeVisible()

    // --- Same link opened again by B (reload): no error loop, just resumes cleanly ---
    await pageB.goto(`/join${linkOne.slice(linkOne.indexOf('#'))}`)
    await pageB.waitForURL(new RegExp(`/trips/${tripId}`), { timeout: 15000 })

    // --- Token already used by someone else (B3, fresh anonymous visitor) ---
    const contextB3 = await browser.newContext()
    extraContexts.push(contextB3)
    const pageB3 = await contextB3.newPage()
    await pageB3.goto(`/join${linkOne.slice(linkOne.indexOf('#'))}`)
    await pageB3.getByRole('button', { name: 'Create account or log in' }).click()
    // `outsider`, not `invitee` — must be a different, never-a-member user so the
    // RPC actually reaches its exhausted check instead of short-circuiting on the
    // "already a member" path.
    await pageB3.getByRole('button', { name: 'Already have an account? Log in' }).click()
    await pageB3.getByLabel('Email').fill(outsider.email)
    await pageB3.getByLabel('Password').fill(outsider.password)
    await pageB3.getByRole('button', { name: 'Log in' }).click()
    await pageB3.waitForURL(/\/join$/)
    await expect(pageB3.getByText('This link has already been used.')).toBeVisible()

    // --- Revoked link (B2, fresh anonymous visitor + the same invitee login) ---
    const contextB2 = await browser.newContext()
    extraContexts.push(contextB2)
    const pageB2 = await contextB2.newPage()
    await pageB2.goto(`/join${linkTwo.slice(linkTwo.indexOf('#'))}`)
    await pageB2.getByRole('button', { name: 'Create account or log in' }).click()
    await pageB2.getByRole('button', { name: 'Already have an account? Log in' }).click()
    await pageB2.getByLabel('Email').fill(invitee.email)
    await pageB2.getByLabel('Password').fill(invitee.password)
    await pageB2.getByRole('button', { name: 'Log in' }).click()
    await pageB2.waitForURL(/\/join$/)
    await expect(pageB2.getByText('This link was cancelled.')).toBeVisible()
  } finally {
    // registerTrip (fixtures.ts) already deletes the trip itself as part of
    // Playwright's own test teardown — nothing to do for it here.
    for (const ctx of extraContexts) await ctx.close().catch(() => {})
    await deleteTestEmailAccount(invitee.userId).catch(() => {})
    await deleteTestEmailAccount(outsider.userId).catch(() => {})
  }
})

async function createTrip(page: Page, name: string): Promise<string> {
  await page.locator('header').getByRole('button', { name: 'New Trip' }).click()
  await page.getByLabel('Trip name').fill(name)

  const [response] = await Promise.all([
    page.waitForResponse((res) => res.url().includes('/rest/v1/trips') && res.request().method() === 'POST'),
    page.getByRole('button', { name: 'Create Trip' }).click(),
  ])

  const created = (await response.json()) as { id: string }
  await expect(page.getByText(name)).toBeVisible()
  return created.id
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1) // allow 1px of sub-pixel rounding
}
