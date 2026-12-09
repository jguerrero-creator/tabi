import { useCallback, useEffect, useState } from 'react'
import { logClientError } from '../../lib/logError'
import { supabase } from '../../lib/supabase'
import type { PackingItem } from '../../types/packingItem'

/**
 * Packing list items (manual, no auto-generation — TABI-73 stays untouched).
 * Every mutation updates local state immediately and rolls back on failure,
 * since this screen is a table of frequent small taps (add/rename/note/delete)
 * that should never feel like they're waiting on the network.
 */
export function useTripPackingItems(tripId: string) {
  const [items, setItems] = useState<PackingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchItems = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('packing_items')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true })

    if (fetchError) {
      logClientError('useTripPackingItems.fetchItems', fetchError)
      setError(fetchError.message)
    } else {
      setItems(data ?? [])
    }
    setLoading(false)
  }, [tripId])

  useEffect(() => {
    fetchItems()
  }, [fetchItems])

  const createItem = useCallback(
    async (label: string): Promise<PackingItem> => {
      const tempId = `temp-${crypto.randomUUID()}`
      const optimistic: PackingItem = {
        id: tempId,
        trip_id: tripId,
        label,
        note: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      setItems((prev) => [...prev, optimistic])

      const { data, error: createError } = await supabase
        .from('packing_items')
        .insert({ trip_id: tripId, label })
        .select()
        .single()

      if (createError) {
        setItems((prev) => prev.filter((item) => item.id !== tempId))
        throw createError
      }
      setItems((prev) => prev.map((item) => (item.id === tempId ? data : item)))
      return data
    },
    [tripId],
  )

  const renameItem = useCallback(async (itemId: string, label: string) => {
    let previous: PackingItem | undefined
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          previous = item
          return { ...item, label }
        }
        return item
      }),
    )

    const { data, error: updateError } = await supabase
      .from('packing_items')
      .update({ label })
      .eq('id', itemId)
      .select()
      .single()

    if (updateError) {
      if (previous) setItems((prev) => prev.map((item) => (item.id === itemId ? previous! : item)))
      throw updateError
    }
    setItems((prev) => prev.map((item) => (item.id === itemId ? data : item)))
    return data
  }, [])

  const setNote = useCallback(async (itemId: string, note: string | null) => {
    let previous: PackingItem | undefined
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          previous = item
          return { ...item, note }
        }
        return item
      }),
    )

    const { data, error: updateError } = await supabase
      .from('packing_items')
      .update({ note })
      .eq('id', itemId)
      .select()
      .single()

    if (updateError) {
      if (previous) setItems((prev) => prev.map((item) => (item.id === itemId ? previous! : item)))
      throw updateError
    }
    setItems((prev) => prev.map((item) => (item.id === itemId ? data : item)))
    return data
  }, [])

  const deleteItem = useCallback(
    async (itemId: string) => {
      let previous: PackingItem | undefined
      let previousIndex = -1
      setItems((prev) => {
        previousIndex = prev.findIndex((item) => item.id === itemId)
        previous = prev[previousIndex]
        return prev.filter((item) => item.id !== itemId)
      })

      const { error: deleteError } = await supabase.from('packing_items').delete().eq('id', itemId)
      if (deleteError) {
        if (previous) {
          setItems((prev) => {
            const next = [...prev]
            next.splice(Math.min(previousIndex, next.length), 0, previous!)
            return next
          })
        }
        throw deleteError
      }
    },
    [],
  )

  return { items, loading, error, createItem, renameItem, setNote, deleteItem, refetch: fetchItems }
}
