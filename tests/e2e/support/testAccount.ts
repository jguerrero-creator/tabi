import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/types/database.types'
import { SUPABASE_URL } from './env'

/**
 * TABI shared-trips step (c): the invite/join e2e spec needs a second, real
 * EMAIL-authenticated identity (an anonymous session cannot accept an invitation by
 * design) that isn't already sitting in the app's own browser session. Creating one
 * via the Supabase Admin API (service-role key, read from .env.local the same way
 * tests/e2e/support/env.ts already loads it) is the most robust option available —
 * it's a real account exercised through the real UI login flow, not a mocked RPC.
 *
 * If SUPABASE_SERVICE_ROLE_KEY isn't present, callers should skip the spec and say
 * so explicitly (`test.skip`) rather than fall back to mocking accept_trip_invitation.
 */
export function hasServiceRoleKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
}

function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY not set in .env.local -- cannot create a real email test account')
  }
  return createClient<Database>(SUPABASE_URL, key)
}

export interface TestEmailAccount {
  userId: string
  email: string
  password: string
}

export async function createTestEmailAccount(): Promise<TestEmailAccount> {
  const client = adminClient()
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const email = `tabi-e2e-invitee-${runId}@example.com`
  const password = `Test-${Math.random().toString(36).slice(2, 10)}!A1`

  const { data, error } = await client.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (error || !data.user) throw error ?? new Error('createUser returned no user')

  return { userId: data.user.id, email, password }
}

export async function deleteTestEmailAccount(userId: string): Promise<void> {
  const client = adminClient()
  const { error } = await client.auth.admin.deleteUser(userId)
  if (error) throw error
}
