import { test } from 'node:test'
import assert from 'node:assert'
import {
  clearJoinToken,
  mapAcceptInvitationErrorKey,
  parseTokenFromFragment,
  peekJoinToken,
  storeJoinToken,
} from '../../src/lib/joinToken.ts'

// TABI shared-trips step (c). No DOM/jsdom in this test runner (see
// register-loader.mjs) -- sessionStorage is stubbed directly on globalThis, which is
// exactly what joinToken.ts itself reads/writes (not window.sessionStorage), so the
// stub below exercises the real code path, not a parallel one.
class MemoryStorage {
  private store = new Map<string, string>()
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value)
  }
  removeItem(key: string): void {
    this.store.delete(key)
  }
}

function withFreshStorage<T>(fn: () => T): T {
  ;(globalThis as { sessionStorage?: unknown }).sessionStorage = new MemoryStorage()
  return fn()
}

test('parseTokenFromFragment reads token= out of a plain fragment', () => {
  assert.equal(parseTokenFromFragment('#token=abc123'), 'abc123')
})

test('parseTokenFromFragment reads token= alongside other params, in either order', () => {
  assert.equal(parseTokenFromFragment('#foo=bar&token=abc123'), 'abc123')
  assert.equal(parseTokenFromFragment('#token=abc123&foo=bar'), 'abc123')
})

test('parseTokenFromFragment works whether or not the leading # is included', () => {
  assert.equal(parseTokenFromFragment('token=abc123'), 'abc123')
})

test('parseTokenFromFragment returns null for an empty fragment', () => {
  assert.equal(parseTokenFromFragment(''), null)
  assert.equal(parseTokenFromFragment('#'), null)
})

test('parseTokenFromFragment returns null for garbage with no token key (no crash)', () => {
  assert.equal(parseTokenFromFragment('#blahblah'), null)
  assert.equal(parseTokenFromFragment('#foo=bar'), null)
})

test('parseTokenFromFragment returns null for an empty token value', () => {
  assert.equal(parseTokenFromFragment('#token='), null)
  assert.equal(parseTokenFromFragment('#token=%20'), null) // whitespace-only
})

test('sessionStorage lifecycle: store, peek, clear', () => {
  withFreshStorage(() => {
    assert.equal(peekJoinToken(), null)
    storeJoinToken('my-token')
    assert.equal(peekJoinToken(), 'my-token')
    clearJoinToken()
    assert.equal(peekJoinToken(), null)
  })
})

test('storing a new token overwrites a previously stored one', () => {
  withFreshStorage(() => {
    storeJoinToken('first')
    storeJoinToken('second')
    assert.equal(peekJoinToken(), 'second')
  })
})

test('peek/store/clear never throw even if sessionStorage is unavailable', () => {
  const original = (globalThis as { sessionStorage?: unknown }).sessionStorage
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (globalThis as any).sessionStorage
  assert.doesNotThrow(() => storeJoinToken('x'))
  assert.doesNotThrow(() => peekJoinToken())
  assert.doesNotThrow(() => clearJoinToken())
  assert.equal(peekJoinToken(), null)
  ;(globalThis as { sessionStorage?: unknown }).sessionStorage = original
})

test('mapAcceptInvitationErrorKey passes through every known error code', () => {
  assert.equal(mapAcceptInvitationErrorKey('invalid_token'), 'invalid_token')
  assert.equal(mapAcceptInvitationErrorKey('expired'), 'expired')
  assert.equal(mapAcceptInvitationErrorKey('revoked'), 'revoked')
  assert.equal(mapAcceptInvitationErrorKey('exhausted'), 'exhausted')
  assert.equal(mapAcceptInvitationErrorKey('authentication_required'), 'authentication_required')
})

test('mapAcceptInvitationErrorKey falls back to generic for anything else', () => {
  assert.equal(mapAcceptInvitationErrorKey('some network error'), 'generic')
  assert.equal(mapAcceptInvitationErrorKey(''), 'generic')
  assert.equal(mapAcceptInvitationErrorKey(null), 'generic')
  assert.equal(mapAcceptInvitationErrorKey(undefined), 'generic')
})
