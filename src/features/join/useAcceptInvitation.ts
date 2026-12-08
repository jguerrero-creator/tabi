import { useCallback, useState } from 'react'
import { logClientError } from '../../lib/logError'
import { mapAcceptInvitationErrorKey, type AcceptInvitationErrorKey } from '../../lib/joinToken'
import { supabase } from '../../lib/supabase'

type AcceptState = 'idle' | 'accepting' | 'success' | 'error'

export type AcceptResult = { ok: true; tripId: string } | { ok: false; errorKey: AcceptInvitationErrorKey }

/**
 * Thin wrapper around the accept_trip_invitation RPC (TABI shared-trips step c) —
 * the RPC itself is idempotent for an existing member (returns their current role
 * unchanged, consumes no use), so "already a member" and "freshly joined" both come
 * back through the success path here with no special-casing needed by the caller.
 *
 * accept() returns its outcome directly (not just via `state`/`errorKey`) so a
 * caller can react to it immediately in the same tick — relying on the hook's own
 * state updating and re-rendering first would go stale on a retry that fails with
 * the *same* error key twice in a row (no state change to react to).
 */
export function useAcceptInvitation() {
  const [state, setState] = useState<AcceptState>('idle')
  const [errorKey, setErrorKey] = useState<AcceptInvitationErrorKey | null>(null)

  const accept = useCallback(async (token: string): Promise<AcceptResult> => {
    setState('accepting')
    setErrorKey(null)

    const { data, error } = await supabase.rpc('accept_trip_invitation', { p_token: token })
    if (error) {
      logClientError('useAcceptInvitation.accept', error)
      const key = mapAcceptInvitationErrorKey(error.message)
      setErrorKey(key)
      setState('error')
      return { ok: false, errorKey: key }
    }

    setState('success')
    return { ok: true, tripId: data.trip_id }
  }, [])

  return { state, errorKey, accept }
}
