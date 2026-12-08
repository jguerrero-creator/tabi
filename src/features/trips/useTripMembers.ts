import { useCallback, useEffect, useState } from 'react'
import { logClientError } from '../../lib/logError'
import { supabase } from '../../lib/supabase'
import type { Tables } from '../../types/database.types'

export type TripMember = Tables<'trip_members'>

/**
 * A trip's membership list (owner + any editors/viewers). Names are deliberately not
 * shown here — profiles is self-read-only (one user can only SELECT their own row),
 * so there is no way to resolve another member's display name from the client today.
 * Showing role + joined date only is a known, reported limitation (see step (c)'s
 * follow-ups), not an oversight.
 */
export function useTripMembers(tripId: string) {
  const [members, setMembers] = useState<TripMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchMembers = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('trip_members')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true })

    if (fetchError) {
      logClientError('useTripMembers.fetchMembers', fetchError)
      setError(fetchError.message)
    } else {
      setMembers(data ?? [])
    }
    setLoading(false)
  }, [tripId])

  useEffect(() => {
    fetchMembers()
  }, [fetchMembers])

  const removeMember = useCallback(
    async (userId: string) => {
      const { error: deleteError } = await supabase
        .from('trip_members')
        .delete()
        .eq('trip_id', tripId)
        .eq('user_id', userId)
      if (deleteError) throw deleteError
      setMembers((prev) => prev.filter((member) => member.user_id !== userId))
    },
    [tripId],
  )

  return { members, loading, error, removeMember, refetch: fetchMembers }
}
