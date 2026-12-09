import { useCallback, useEffect, useState } from 'react'
import { logClientError } from '../../lib/logError'
import { supabase } from '../../lib/supabase'
import type { PackingItemCheck } from '../../types/packingItemCheck'

/** Internal marker name for the lazily-created is_system traveler row — never shown anywhere (useTripTravelers.ts filters it out). */
const SYSTEM_TRAVELER_NAME = '__packing_only__'

/**
 * Packed/not-packed state for every (item, traveler) pair on a trip — existence-only:
 * a row means packed, no row means not packed (packing_item_checks).
 *
 * At 0 named travelers there's no real trip_travelers row for the single "Packed"
 * column to reference (packing_item_checks.traveler_id is part of its primary key,
 * so it can never be null) — `systemTravelerId` lazily resolves/creates one is_system
 * row the first time a tick actually happens, never eagerly on mount.
 */
export function useTripPackingChecks(tripId: string) {
  const [checks, setChecks] = useState<PackingItemCheck[]>([])
  const [systemTravelerId, setSystemTravelerId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchChecks = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [checksResult, systemTravelerResult] = await Promise.all([
      supabase.from('packing_item_checks').select('*').eq('trip_id', tripId),
      supabase.from('trip_travelers').select('id').eq('trip_id', tripId).eq('is_system', true).maybeSingle(),
    ])

    if (checksResult.error) {
      logClientError('useTripPackingChecks.fetchChecks', checksResult.error)
      setError(checksResult.error.message)
    } else {
      setChecks(checksResult.data ?? [])
    }
    if (systemTravelerResult.error) {
      logClientError('useTripPackingChecks.fetchSystemTraveler', systemTravelerResult.error)
    } else {
      setSystemTravelerId(systemTravelerResult.data?.id ?? null)
    }
    setLoading(false)
  }, [tripId])

  useEffect(() => {
    fetchChecks()
  }, [fetchChecks])

  const ensureSystemTraveler = useCallback(async (): Promise<string> => {
    if (systemTravelerId) return systemTravelerId
    const { data, error: createError } = await supabase
      .from('trip_travelers')
      .insert({ trip_id: tripId, name: SYSTEM_TRAVELER_NAME, is_system: true })
      .select('id')
      .single()
    if (createError) throw createError
    setSystemTravelerId(data.id)
    return data.id
  }, [tripId, systemTravelerId])

  const isChecked = useCallback(
    (itemId: string, travelerId: string) => checks.some((check) => check.item_id === itemId && check.traveler_id === travelerId),
    [checks],
  )

  const toggleCheck = useCallback(
    async (itemId: string, travelerId: string) => {
      const wasChecked = checks.some((check) => check.item_id === itemId && check.traveler_id === travelerId)

      if (wasChecked) {
        setChecks((prev) => prev.filter((check) => !(check.item_id === itemId && check.traveler_id === travelerId)))
        const { error: deleteError } = await supabase
          .from('packing_item_checks')
          .delete()
          .eq('item_id', itemId)
          .eq('traveler_id', travelerId)
        if (deleteError) {
          setChecks((prev) => [...prev, { item_id: itemId, trip_id: tripId, traveler_id: travelerId, created_at: new Date().toISOString() }])
          throw deleteError
        }
      } else {
        const optimistic: PackingItemCheck = {
          item_id: itemId,
          trip_id: tripId,
          traveler_id: travelerId,
          created_at: new Date().toISOString(),
        }
        setChecks((prev) => [...prev, optimistic])
        const { error: insertError } = await supabase
          .from('packing_item_checks')
          .insert({ item_id: itemId, trip_id: tripId, traveler_id: travelerId })
        if (insertError) {
          setChecks((prev) => prev.filter((check) => !(check.item_id === itemId && check.traveler_id === travelerId)))
          throw insertError
        }
      }
    },
    [checks, tripId],
  )

  /** Toggles the single "Packed" column (0 or 1 named travelers) — lazily creates the is_system row on first use when there are 0. */
  const toggleSoloCheck = useCallback(
    async (itemId: string, soloTravelerId: string | null) => {
      const travelerId = soloTravelerId ?? (await ensureSystemTraveler())
      await toggleCheck(itemId, travelerId)
    },
    [ensureSystemTraveler, toggleCheck],
  )

  return { checks, systemTravelerId, loading, error, isChecked, toggleCheck, toggleSoloCheck, refetch: fetchChecks }
}
