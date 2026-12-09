import { useMemo, useState, type KeyboardEvent } from 'react'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { PACKING_ITEM_LABEL_MAX_LENGTH, type PackingItem } from '../../types/packingItem'
import type { PackingItemCheck } from '../../types/packingItemCheck'
import type { TripTraveler } from '../../types/tripTraveler'
import { computePackingCounters } from './computePackingCounters'
import { PackingItemRow, type PackingColumnCell } from './PackingItemRow'

interface PackingTableProps {
  items: PackingItem[]
  travelers: TripTraveler[]
  checks: PackingItemCheck[]
  systemTravelerId: string | null
  isChecked: (itemId: string, travelerId: string) => boolean
  onToggle: (itemId: string, travelerId: string) => Promise<void>
  onToggleSolo: (itemId: string, soloTravelerId: string | null) => Promise<void>
  onCreateItem: (label: string) => Promise<unknown>
  onRenameItem: (itemId: string, label: string) => Promise<unknown>
  onSetNote: (itemId: string, note: string | null) => Promise<unknown>
  onDeleteItem: (itemId: string) => Promise<void>
}

interface Column {
  id: string
  label: string
  travelerId: string | null
}

export function PackingTable({
  items,
  travelers,
  checks,
  systemTravelerId,
  isChecked,
  onToggle,
  onToggleSolo,
  onCreateItem,
  onRenameItem,
  onSetNote,
  onDeleteItem,
}: PackingTableProps) {
  const [newLabel, setNewLabel] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const isSolo = travelers.length <= 1
  const soloTravelerId = travelers.length === 1 ? travelers[0].id : systemTravelerId

  const columns: Column[] = useMemo(() => {
    if (isSolo) return [{ id: 'solo', label: strings.packingMenu.packedColumnLabel, travelerId: soloTravelerId }]
    return travelers.map((traveler) => ({ id: traveler.id, label: traveler.name, travelerId: traveler.id }))
  }, [isSolo, soloTravelerId, travelers])

  const counters = useMemo(
    () => computePackingCounters(items.length, checks, columns.map((c) => c.travelerId).filter((id): id is string => id != null)),
    [items.length, checks, columns],
  )

  const isEmpty = items.length === 0

  async function handleAdd() {
    const trimmed = newLabel.trim()
    if (!trimmed) return
    setAdding(true)
    setAddError(null)
    try {
      await onCreateItem(trimmed)
      setNewLabel('')
    } catch (err) {
      logClientError('PackingTable.handleAdd', err)
      setAddError(strings.packingMenu.errorGeneric)
    } finally {
      setAdding(false)
    }
  }

  function handleAddKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAdd()
    }
  }

  async function handleConfirmDelete() {
    if (!deletingItemId) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await onDeleteItem(deletingItemId)
      setDeletingItemId(null)
    } catch (err) {
      logClientError('PackingTable.handleConfirmDelete', err)
      setDeleteError(strings.packingMenu.errorGeneric)
    } finally {
      setDeleting(false)
    }
  }

  const deletingItem = items.find((item) => item.id === deletingItemId)

  return (
    <div className="space-y-3">
      {isEmpty ? (
        <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
          <p className="text-sm font-medium text-slate-900">{strings.packingMenu.emptyTitle}</p>
          <p className="text-xs text-slate-500">{strings.packingMenu.emptyBody}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-max border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {strings.packingMenu.itemColumnLabel}
                </th>
                {columns.map((column) => (
                  <th key={column.id} className="min-w-[72px] px-1 py-2 text-center text-xs font-semibold text-slate-700">
                    <div className="truncate">{column.label}</div>
                    <div className="font-normal text-slate-400">
                      {strings.packingMenu.counterLabel(counters[column.travelerId ?? '']?.packed ?? 0, items.length)}
                    </div>
                  </th>
                ))}
                <th className="hidden min-w-[160px] px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 sm:table-cell">
                  {strings.packingMenu.commentColumnLabel}
                </th>
                <th className="w-11" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const cells: PackingColumnCell[] = columns.map((column) => ({
                  id: column.id,
                  label: column.label,
                  checked: column.travelerId != null && isChecked(item.id, column.travelerId),
                  onToggle:
                    column.id === 'solo'
                      ? () => onToggleSolo(item.id, travelers[0]?.id ?? null)
                      : () => onToggle(item.id, column.travelerId!),
                }))
                return (
                  <PackingItemRow
                    key={item.id}
                    item={item}
                    columns={cells}
                    onRename={onRenameItem}
                    onSetNote={onSetNote}
                    onRequestDelete={setDeletingItemId}
                  />
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center gap-2 px-1">
        <input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={handleAddKeyDown}
          maxLength={PACKING_ITEM_LABEL_MAX_LENGTH}
          placeholder={strings.packingMenu.addPlaceholder}
          disabled={adding}
          aria-label={strings.packingMenu.addPlaceholder}
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
        />
      </div>
      {addError && <p className="px-1 text-xs text-red-600">{addError}</p>}

      {deletingItem && (
        <ConfirmDialog
          title={strings.packingMenu.deleteConfirmTitle}
          message={deleteError ? `${strings.packingMenu.deleteConfirmMessage} ${deleteError}` : strings.packingMenu.deleteConfirmMessage}
          confirmLabel={strings.packingMenu.deleteConfirmCta}
          cancelLabel={strings.packingMenu.cancel}
          onConfirm={handleConfirmDelete}
          onCancel={() => {
            setDeletingItemId(null)
            setDeleteError(null)
          }}
          confirming={deleting}
        />
      )}
    </div>
  )
}
