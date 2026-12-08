// TABI shared-trips step (c): the invitation token lives only in the URL fragment
// (never a query string, never sent to any server, never logged) and in
// sessionStorage while the invitee works through account creation/login — both are
// plain strings, no network or React dependency, so this module stays trivially
// unit-testable.

const JOIN_TOKEN_STORAGE_KEY = 'tabi.joinToken'

/** Reads `token=...` out of a URL fragment like `#token=abc123` or `#foo=bar&token=abc123`. */
export function parseTokenFromFragment(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  if (!raw) return null
  const token = new URLSearchParams(raw).get('token')
  return token && token.trim() ? token.trim() : null
}

// globalThis.sessionStorage, not window.sessionStorage: identical in a real browser,
// but lets a unit test stub sessionStorage directly without needing a DOM/jsdom.
export function storeJoinToken(token: string): void {
  try {
    globalThis.sessionStorage.setItem(JOIN_TOKEN_STORAGE_KEY, token)
  } catch {
    // sessionStorage unavailable (private mode, storage disabled) -- the token
    // just won't survive the account-creation flow; callers already handle a
    // missing token as a normal (if less convenient) case.
  }
}

export function peekJoinToken(): string | null {
  try {
    return globalThis.sessionStorage.getItem(JOIN_TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function clearJoinToken(): void {
  try {
    globalThis.sessionStorage.removeItem(JOIN_TOKEN_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export type AcceptInvitationErrorKey =
  | 'invalid_token'
  | 'expired'
  | 'revoked'
  | 'exhausted'
  | 'authentication_required'
  | 'generic'

const KNOWN_ERROR_KEYS: readonly string[] = [
  'invalid_token',
  'expired',
  'revoked',
  'exhausted',
  'authentication_required',
]

/** Maps accept_trip_invitation's raw Postgres exception message to a typed key the UI can switch on. Anything unrecognized (network failure, a changed/unknown server message) falls back to 'generic'. */
export function mapAcceptInvitationErrorKey(rawMessage: string | null | undefined): AcceptInvitationErrorKey {
  if (rawMessage && KNOWN_ERROR_KEYS.includes(rawMessage)) {
    return rawMessage as AcceptInvitationErrorKey
  }
  return 'generic'
}
