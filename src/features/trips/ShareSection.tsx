import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Spinner } from '../../components/ui/Spinner'
import { formatDateHeader } from '../../lib/datetime'
import { logClientError } from '../../lib/logError'
import { strings } from '../../lib/strings'
import { showSavedToast } from '../../lib/toast'
import { useTripInvitations, type TripInvitation } from './useTripInvitations'
import { useTripMembers, type TripMember } from './useTripMembers'
import { useTripRole } from './useTripRole'

interface ShareSectionProps {
  tripId: string
}

/**
 * Owner-only "Share" section on the trip edit sheet (TABI shared-trips step c).
 * Gated entirely on useTripRole() here — the one place this check lives, per the
 * step's own instruction not to scatter organizer_id checks around screens. An
 * editor/viewer rendering this component sees nothing at all; the DB would refuse
 * every write here anyway (can_access_trip(..., 'owner')), this is purely so they
 * never see owner-only controls in the first place.
 *
 * Only ever creates 'editor' invitations in this step — viewer invitations are
 * deliberately not exposed in the UI yet (the role param is already plumbed
 * through so that's a UI-only change later, not a new RPC).
 */
export function ShareSection({ tripId }: ShareSectionProps) {
  const { role, loading: roleLoading } = useTripRole(tripId)
  const { invitations, loading: invitationsLoading, createInvitation, revokeInvitation } = useTripInvitations(tripId)
  const { members, loading: membersLoading, removeMember } = useTripMembers(tripId)

  const [newLink, setNewLink] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [revokingInvitation, setRevokingInvitation] = useState<TripInvitation | null>(null)
  const [revoking, setRevoking] = useState(false)
  const [removingMember, setRemovingMember] = useState<TripMember | null>(null)
  const [removing, setRemoving] = useState(false)
  const [rowError, setRowError] = useState<string | null>(null)

  if (roleLoading) return null
  if (role !== 'owner') return null

  async function handleInvite() {
    setCreating(true)
    setCreateError(null)
    try {
      const token = await createInvitation('editor')
      setNewLink(`${window.location.origin}/join#token=${token}`)
    } catch (err) {
      logClientError('ShareSection.handleInvite', err)
      setCreateError(strings.share.errorGeneric)
    } finally {
      setCreating(false)
    }
  }

  async function handleCopy() {
    if (!newLink) return
    try {
      await navigator.clipboard.writeText(newLink)
      showSavedToast(strings.share.copiedToast)
    } catch (err) {
      logClientError('ShareSection.handleCopy', err)
    }
  }

  async function handleNativeShare() {
    if (!newLink) return
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url: newLink })
      } catch {
        // User cancelled the share sheet — not an error.
      }
    } else {
      await handleCopy()
    }
  }

  async function handleConfirmRevoke() {
    if (!revokingInvitation) return
    setRevoking(true)
    setRowError(null)
    try {
      await revokeInvitation(revokingInvitation.id)
      setRevokingInvitation(null)
    } catch (err) {
      logClientError('ShareSection.handleConfirmRevoke', err)
      setRowError(strings.share.errorRevoke)
    } finally {
      setRevoking(false)
    }
  }

  async function handleConfirmRemove() {
    if (!removingMember) return
    setRemoving(true)
    setRowError(null)
    try {
      await removeMember(removingMember.user_id)
      setRemovingMember(null)
    } catch (err) {
      logClientError('ShareSection.handleConfirmRemove', err)
      setRowError(strings.share.errorRemove)
    } finally {
      setRemoving(false)
    }
  }

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <div data-testid="share-section" className="space-y-4 border-t border-slate-200 pt-4">
      <div>
        <p className="mb-1 block text-sm font-medium text-slate-700">{strings.share.sectionTitle}</p>

        {newLink ? (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-sm font-medium text-slate-900">{strings.share.linkTitle}</p>
            <p className="text-xs text-slate-500">{strings.share.linkIntro}</p>
            <input
              readOnly
              value={newLink}
              onFocus={(event) => event.target.select()}
              aria-label={strings.share.linkTitle}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-600 focus:outline-none"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setNewLink(null)}>
                {strings.share.doneCta}
              </Button>
              {canNativeShare && (
                <Button type="button" variant="secondary" onClick={handleNativeShare}>
                  {strings.share.shareCta}
                </Button>
              )}
              <Button type="button" onClick={handleCopy}>
                {strings.share.copyCta}
              </Button>
            </div>
          </div>
        ) : (
          <Button type="button" onClick={handleInvite} disabled={creating}>
            {creating ? strings.share.creating : strings.share.inviteCta}
          </Button>
        )}
        {createError && <p className="mt-1 text-xs text-red-600">{createError}</p>}
      </div>

      <div>
        <p className="mb-1 block text-sm font-medium text-slate-700">{strings.share.invitationsTitle}</p>
        {invitationsLoading ? (
          <Spinner />
        ) : invitations.length === 0 ? (
          <p className="text-xs text-slate-500">{strings.share.invitationsEmpty}</p>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {invitations.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} onRevoke={setRevokingInvitation} />
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-1 block text-sm font-medium text-slate-700">{strings.share.membersTitle}</p>
        {membersLoading ? (
          <Spinner />
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {members.map((member) => (
              <MemberRow key={member.user_id} member={member} onRemove={setRemovingMember} />
            ))}
          </ul>
        )}
      </div>

      {rowError && <p className="text-xs text-red-600">{rowError}</p>}

      {revokingInvitation && (
        <ConfirmDialog
          title={strings.share.revokeConfirmTitle}
          message={strings.share.revokeConfirmMessage}
          confirmLabel={strings.share.revokeConfirmCta}
          cancelLabel={strings.share.revokeCancelCta}
          onConfirm={handleConfirmRevoke}
          onCancel={() => setRevokingInvitation(null)}
          confirming={revoking}
        />
      )}

      {removingMember && (
        <ConfirmDialog
          title={strings.share.removeConfirmTitle}
          message={strings.share.removeConfirmMessage}
          confirmLabel={strings.share.removeConfirmCta}
          cancelLabel={strings.share.removeCancelCta}
          onConfirm={handleConfirmRemove}
          onCancel={() => setRemovingMember(null)}
          confirming={removing}
        />
      )}
    </div>
  )
}

function InvitationRow({
  invitation,
  onRevoke,
}: {
  invitation: TripInvitation
  onRevoke: (invitation: TripInvitation) => void
}) {
  const used = invitation.use_count >= invitation.max_uses
  const revoked = invitation.revoked_at !== null
  const roleLabel = invitation.role === 'viewer' ? strings.share.invitationRoleViewer : strings.share.invitationRoleEditor

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{roleLabel}</p>
        <p className="text-xs text-slate-500">{strings.share.invitationCreated(formatDateHeader(invitation.created_at, null))}</p>
        <p className="text-xs text-slate-500">
          {revoked
            ? strings.share.invitationRevoked
            : used
              ? strings.share.invitationUsed
              : `${strings.share.invitationNotUsed} — ${strings.share.invitationExpires(formatDateHeader(invitation.expires_at, null))}`}
        </p>
      </div>
      {!revoked && !used && (
        <button
          type="button"
          onClick={() => onRevoke(invitation)}
          className="shrink-0 text-sm font-medium text-red-600 hover:text-red-700"
        >
          {strings.share.revokeCta}
        </button>
      )}
    </li>
  )
}

function MemberRow({ member, onRemove }: { member: TripMember; onRemove: (member: TripMember) => void }) {
  const roleLabel =
    member.role === 'owner'
      ? strings.share.memberRoleOwner
      : member.role === 'viewer'
        ? strings.share.memberRoleViewer
        : strings.share.memberRoleEditor

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{roleLabel}</p>
        <p className="text-xs text-slate-500">{strings.share.memberJoined(formatDateHeader(member.created_at, null))}</p>
      </div>
      {member.role !== 'owner' && (
        <button
          type="button"
          onClick={() => onRemove(member)}
          className="shrink-0 text-sm font-medium text-red-600 hover:text-red-700"
        >
          {strings.share.removeCta}
        </button>
      )}
    </li>
  )
}
