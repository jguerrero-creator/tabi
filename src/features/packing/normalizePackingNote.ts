/** Trims a packing item's comment and stores an empty result as null — shared by every save path (inline edit on blur/Enter). */
export function normalizePackingNote(raw: string): string | null {
  const trimmed = raw.trim()
  return trimmed === '' ? null : trimmed
}
