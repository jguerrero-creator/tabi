import type { Database } from './database.types'

export type PackingItem = Database['public']['Tables']['packing_items']['Row']
export type NewPackingItem = Database['public']['Tables']['packing_items']['Insert']

export const PACKING_ITEM_LABEL_MAX_LENGTH = 120
export const PACKING_ITEM_NOTE_MAX_LENGTH = 300
