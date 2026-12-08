import { useEffect, useState } from 'react'
import { logClientError } from '../../lib/logError'
import { supabase } from '../../lib/supabase'

export type TripRole = 'owner' | 'editor' | 'viewer'

/**
 * The current user's membership role on a trip, read from trip_members directly --
 * never inferred from trips.organizer_id client-side (that check lives in exactly one
 * place now: the DB policies behind can_access_trip()). Every screen that needs to
 * gate UI by role (Share section, "Shared with you" label, hiding the delete-trip
 * button for non-owners) should go through this hook rather than re-deriving it.
 */
export function useTripRole(tripId: string | undefined) {
  const [role, setRole] = useState<TripRole | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!tripId) {
      setRole(null)
      setLoading(false)
      return
    }

    let cancelled = false
    const currentTripId = tripId

    async function fetchRole() {
      setLoading(true)
      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (userError || !userData.user) {
        if (!cancelled) {
          if (userError) logClientError('useTripRole.getUser', userError)
          setRole(null)
          setLoading(false)
        }
        return
      }

      const { data, error } = await supabase
        .from('trip_members')
        .select('role')
        .eq('trip_id', currentTripId)
        .eq('user_id', userData.user.id)
        .maybeSingle()

      if (cancelled) return
      if (error) {
        logClientError('useTripRole.fetchRole', error)
        setRole(null)
      } else {
        setRole((data?.role as TripRole | undefined) ?? null)
      }
      setLoading(false)
    }

    fetchRole()
    return () => {
      cancelled = true
    }
  }, [tripId])

  return { role, loading }
}
