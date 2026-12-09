import { useState } from 'react'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { PACKING_ITEM_LABEL_MAX_LENGTH, PACKING_ITEM_NOTE_MAX_LENGTH, type PackingItem } from '../../types/packingItem'
import { normalizePackingNote } from './normalizePackingNote'

export interface PackingColumnCell {
  id: string
  label: string
  checked: boolean
  onToggle: () => Promise<void>
}

interface PackingItemRowProps {
  item: PackingItem
  columns: PackingColumnCell[]
  onRename: (itemId: string, label: string) => Promise<unknown>
  onSetNote: (itemId: string, note: string | null) => Promise<unknown>
  onRequestDelete: (itemId: string) => void
}

export function PackingItemRow({ item, columns, onRename, onSetNote, onRequestDelete }: PackingItemRowProps) {
  const [editingLabel, setEditingLabel] = useState(false)
  const [labelDraft, setLabelDraft] = useState(item.label)
  const [labelError, setLabelError] = useState<string | null>(null)
  const [savingCellId, setSavingCellId] = useState<string | null>(null)
  const [toggleError, setToggleError] = useState<string | null>(null)

  function startRename() {
    setLabelDraft(item.label)
    setLabelError(null)
    setEditingLabel(true)
  }

  async function commitRename() {
    const trimmed = labelDraft.trim()
    setEditingLabel(false)
    if (!trimmed || trimmed === item.label) return
    try {
      await onRename(item.id, trimmed)
    } catch (err) {
      logClientError('PackingItemRow.commitRename', err)
      setLabelError(strings.packingMenu.errorGeneric)
    }
  }

  async function handleToggle(cell: PackingColumnCell) {
    setSavingCellId(cell.id)
    setToggleError(null)
    try {
      await cell.onToggle()
    } catch (err) {
      logClientError('PackingItemRow.handleToggle', err)
      setToggleError(strings.packingMenu.errorGeneric)
    } finally {
      setSavingCellId(null)
    }
  }

  /** Throws (rather than swallowing) on both validation and save failure, so the
   * comment editor that called this can keep itself open and show the error right
   * there instead of silently closing back to the old value. */
  async function handleSaveNote(raw: string) {
    const normalized = normalizePackingNote(raw)
    if (normalized && normalized.length > PACKING_ITEM_NOTE_MAX_LENGTH) {
      throw new Error(strings.packingMenu.errorNoteTooLong)
    }
    if (normalized === item.note) return
    try {
      await onSetNote(item.id, normalized)
    } catch (err) {
      logClientError('PackingItemRow.handleSaveNote', err)
      throw new Error(strings.packingMenu.errorGeneric)
    }
  }

  return (
    <tr className="border-b border-slate-100 last:border-b-0">
      <td className="sticky left-0 z-10 min-w-[140px] max-w-[220px] bg-white px-3 py-2 align-top">
        {editingLabel ? (
          <input
            autoFocus
            value={labelDraft}
            maxLength={PACKING_ITEM_LABEL_MAX_LENGTH}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitRename()
              }
            }}
            className="w-full rounded border border-slate-300 px-2 py-1 text-sm focus:border-teal-600 focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={startRename}
            aria-label={strings.packingMenu.renameAria(item.label)}
            className="block w-full truncate text-left text-sm font-medium text-slate-900 hover:underline"
          >
            {item.label}
          </button>
        )}
        {(labelError || toggleError) && <p className="mt-0.5 text-xs text-red-600">{labelError ?? toggleError}</p>}

        {/* Narrow screens (< 640px): comment as a muted line under the label, no extra column. */}
        <div className="mt-1 sm:hidden">
          <PackingNoteEditor note={item.note} onSave={handleSaveNote} variant="inline" />
        </div>
      </td>

      {columns.map((cell) => (
        <td key={cell.id} className="px-1 py-2 text-center">
          <label className="mx-auto flex h-11 w-11 items-center justify-center">
            <input
              type="checkbox"
              checked={cell.checked}
              disabled={savingCellId === cell.id}
              onChange={() => handleToggle(cell)}
              aria-label={strings.packingMenu.toggleAria(item.label, cell.label)}
              className="h-5 w-5 accent-teal-600"
            />
          </label>
        </td>
      ))}

      <td className="hidden min-w-[160px] px-3 py-2 align-top sm:table-cell">
        <PackingNoteEditor note={item.note} onSave={handleSaveNote} variant="column" />
      </td>

      <td className="px-2 py-2 text-right">
        <button
          type="button"
          onClick={() => onRequestDelete(item.id)}
          aria-label={strings.packingMenu.deleteAria(item.label)}
          className="flex h-11 w-11 items-center justify-center text-lg leading-none text-slate-400 hover:text-red-600"
        >
          ×
        </button>
      </td>
    </tr>
  )
}

interface PackingNoteEditorProps {
  note: string | null
  onSave: (raw: string) => Promise<void>
  variant: 'inline' | 'column'
}

/** Tap to edit, save on blur or Enter, Escape cancels — never a modal. Rendered twice (inline under the label on narrow screens, as its own column on wide ones), each with independent local state. */
function PackingNoteEditor({ note, onSave, variant }: PackingNoteEditorProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(note ?? '')
  const [error, setError] = useState<string | null>(null)

  function startEditing() {
    setDraft(note ?? '')
    setError(null)
    setEditing(true)
  }

  async function commit() {
    setError(null)
    try {
      await onSave(draft)
      setEditing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : strings.packingMenu.errorGeneric)
    }
  }

  function cancel() {
    setDraft(note ?? '')
    setEditing(false)
    setError(null)
  }

  if (editing) {
    return (
      <div>
        <input
          autoFocus
          value={draft}
          placeholder={strings.packingMenu.commentPlaceholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancel()
            }
          }}
          className="w-full rounded border border-slate-300 px-2 py-1 text-xs focus:border-teal-600 focus:outline-none"
        />
        {error && <p className="mt-0.5 text-xs text-red-600">{error}</p>}
      </div>
    )
  }

  if (note) {
    return (
      <button
        type="button"
        onClick={startEditing}
        className={`block w-full truncate text-left text-xs text-slate-500 hover:underline ${variant === 'inline' ? 'italic' : ''}`}
      >
        {note}
      </button>
    )
  }

  return (
    <button type="button" onClick={startEditing} className="text-left text-xs text-slate-400 hover:text-slate-600 hover:underline">
      {strings.packingMenu.addCommentCta}
    </button>
  )
}
