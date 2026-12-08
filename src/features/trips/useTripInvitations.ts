import { useCallback, useEffect, useState } from 'react'
import { logClientError } from '../../lib/logError'
import { supabase } from '../../lib/supabase'
import type { Tables } from '../../types/database.types'

export type TripInvitation = Tables<'trip_invitations'>
/** Kept ready for the later step that ships viewer invitations too (not exposed in
 * the UI yet) -- the RPC already takes the role as a plain param either way. */
export type InvitationRole = 'editor' | 'viewer'

export function useTripInvitations(tripId: string) {
  const [invitations, setInvitations] = useState<TripInvitation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchInvitations = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('trip_invitations')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false })

    if (fetchError) {
      logClientError('useTripInvitations.fetchInvitations', fetchError)
      setError(fetchError.message)
    } else {
      setInvitations(data ?? [])
    }
    setLoading(false)
  }, [tripId])

  useEffect(() => {
    fetchInvitations()
  }, [fetchInvitations])

  /** Returns the raw token — shown to the owner exactly once, never persisted (only
   * its hash is, by the RPC itself). */
  const createInvitation = useCallback(
    async (role: InvitationRole): Promise<string> => {
      const { data, error: rpcError } = await supabase.rpc('create_trip_invitation', {
        p_trip_id: tripId,
        p_role: role,
      })
      if (rpcError) throw rpcError
      await fetchInvitations()
      return data as string
    },
    [tripId, fetchInvitations],
  )

  const revokeInvitation = useCallback(async (invitationId: string) => {
    const revokedAt = new Date().toISOString()
    const { error: updateError } = await supabase
      .from('trip_invitations')
      .update({ revoked_at: revokedAt })
      .eq('id', invitationId)
    if (updateError) throw updateError
    setInvitations((prev) =>
      prev.map((invitation) => (invitation.id === invitationId ? { ...invitation, revoked_at: revokedAt } : invitation)),
    )
  }, [])

  return { invitations, loading, error, createInvitation, revokeInvitation, refetch: fetchInvitations }
}
