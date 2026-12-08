import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { clearJoinToken, parseTokenFromFragment, peekJoinToken, storeJoinToken, type AcceptInvitationErrorKey } from '../../lib/joinToken'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { supabase } from '../../lib/supabase'
import { AccountModal } from '../account/AccountModal'
import { useAcceptInvitation } from './useAcceptInvitation'

type ScreenState = 'resolving' | 'needs_account' | 'accepting' | 'no_token' | 'error'

/**
 * TABI shared-trips step (c). The screen an invitation link
 * (https://.../join#token=...) lands on.
 *
 * Security: the token lives only in the URL *fragment* (never a query string, so it
 * is never sent to any server and never appears in access logs), is stripped from
 * the URL via history.replaceState before anything else happens, is never passed to
 * logClientError/console, and is cleared from sessionStorage on success and on
 * sign-out, and never written anywhere server-side (only accept_trip_invitation's
 * sha256 hash of it is, transiently, to look up the row).
 *
 * The "flows span several screens" risk called out in the task doesn't actually
 * apply to this app's architecture: AccountModal (signup incl. the OTP step, and
 * login) is a modal overlay, not a route change, so the token sitting quietly in
 * sessionStorage the whole time is sufficient — there is no navigation to survive
 * except the one deliberate case this screen handles explicitly: AccountModal's own
 * post-login/post-sign-out hard reload (needed because nothing in this app listens
 * for auth state changes), which this screen points back at itself via
 * `redirectTo="/join"`.
 */
export function JoinScreen() {
  const navigate = useNavigate()
  const [state, setState] = useState<ScreenState>('resolving')
  const [errorKey, setErrorKey] = useState<AcceptInvitationErrorKey | null>(null)
  const [showAccountModal, setShowAccountModal] = useState(false)
  const { accept } = useAcceptInvitation()
  // Guards against React StrictMode's dev-only double-invoke of effects: without
  // this, the hash would get consumed (stripped + stored) twice in a row, which is
  // harmless on its own, but keeps "has the hash already been consumed" obviously
  // deterministic rather than relying on history.replaceState's side effect alone.
  const hashConsumedRef = useRef(false)

  // No-referrer specifically for this page, not site-wide — added on mount, removed
  // on unmount so it never leaks onto any other route.
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'referrer'
    meta.content = 'no-referrer'
    document.head.appendChild(meta)
    return () => {
      document.head.removeChild(meta)
    }
  }, [])

  const tryAccept = useCallback(async () => {
    setState('resolving')
    setErrorKey(null)

    const token = peekJoinToken()
    if (!token) {
      setState('no_token')
      return
    }

    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError) logClientError('JoinScreen.getUser', userError)
    if (!userData?.user || userData.user.is_anonymous) {
      // Shows the explainer + a button first, rather than popping the modal
      // immediately — a user landing here cold gets a beat to read why before a
      // modal takes over the screen.
      setState('needs_account')
      return
    }

    setState('accepting')
    const result = await accept(token)
    if (result.ok) {
      clearJoinToken()
      navigate(`/trips/${result.tripId}`, { replace: true })
      return
    }

    if (result.errorKey === 'authentication_required') {
      // A race (session expired between our own is_anonymous check and the RPC
      // call) rather than a real terminal error — send them back through step 6.
      setState('needs_account')
      return
    }

    // Cleared for every definitive failure (the token is genuinely dead either way)
    // but kept for 'generic' (network-shaped) errors, so the retry button can reuse
    // the same token instead of forcing the invitee to re-open the original link.
    if (result.errorKey !== 'generic') clearJoinToken()

    setErrorKey(result.errorKey)
    setState('error')
  }, [accept, navigate])

  useEffect(() => {
    if (!hashConsumedRef.current) {
      hashConsumedRef.current = true
      const fromHash = parseTokenFromFragment(window.location.hash)
      if (fromHash) {
        storeJoinToken(fromHash)
        window.history.replaceState(null, '', window.location.pathname)
      }
    }
    tryAccept()
    // Intentionally run once on mount — tryAccept is re-invoked explicitly from the
    // retry button and the AccountModal onClose handler below, not via a dependency
    // change (the token/auth state it reads can't be meaningfully "watched").
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleAccountModalClose() {
    setShowAccountModal(false)
    tryAccept()
  }

  function handleSignedOut() {
    clearJoinToken()
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-center">
      {state === 'resolving' && (
        <>
          <Spinner />
          <p className="text-sm text-slate-600">{strings.join.resolvingTitle}</p>
        </>
      )}

      {state === 'accepting' && (
        <>
          <Spinner />
          <p className="text-sm text-slate-600">{strings.join.acceptingTitle}</p>
        </>
      )}

      {state === 'needs_account' && !showAccountModal && (
        <>
          <h1 className="text-lg font-semibold text-slate-900">{strings.join.explainerTitle}</h1>
          <p className="max-w-xs text-sm text-slate-600">{strings.join.explainerBody}</p>
          <Button type="button" onClick={() => setShowAccountModal(true)}>
            {strings.join.continueCta}
          </Button>
        </>
      )}

      {(state === 'no_token' || state === 'error') && (
        <>
          <h1 className="text-lg font-semibold text-slate-900">{strings.join.explainerTitle}</h1>
          <p className="max-w-xs text-sm text-red-600">
            {state === 'no_token' ? strings.join.errors.invalid_token : strings.join.errors[errorKey ?? 'generic']}
          </p>
          <div className="flex gap-2">
            {state === 'error' && (
              <Button type="button" variant="secondary" onClick={tryAccept}>
                {strings.join.retryCta}
              </Button>
            )}
            <Button type="button" onClick={() => navigate('/')}>
              {strings.join.goToTripsCta}
            </Button>
          </div>
        </>
      )}

      {showAccountModal && (
        <AccountModal onClose={handleAccountModalClose} redirectTo="/join" onSignedOut={handleSignedOut} />
      )}
    </div>
  )
}
