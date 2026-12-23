'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Card, Chip, Input, Label, Skeleton, TextField, toast } from '@heroui/react';
import { PersonPicker } from '@/components/people/PersonPicker';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import type { GoLoginCapability } from '@/lib/gologin/types';

type BluuStatus = 'active' | 'invited' | 'no-access' | 'archived' | 'deleted';

interface MemberRow {
  uid: string;
  /** Empty when the Bluu account has been deleted. */
  displayName: string;
  workEmail: string;
  bluu: BluuStatus;
  isAdmin: boolean;
  page: { access: 'direct' | 'group' | 'none'; groupName: string | null };
  capabilities: GoLoginCapability[];
  glEmail: string;
  folderName: string;
  linked: boolean;
  joined: boolean;
  seatMissing: boolean;
  memberAddedAtMs: number | null;
}

interface Candidate {
  uid: string;
  displayName: string;
  workEmail: string;
}

interface Overview {
  members: MemberRow[];
  candidates: Candidate[];
  unmapped: { memberId: string; email: string; joined: boolean; role: string }[];
  seats: { used: number; max: number | null; planName: string };
  workspaceName: string;
}

/**
 * Workspace membership — who holds a **paid GoLogin seat**.
 *
 * This is the gate on the whole feature, not a nicety. A free GoLogin account
 * cannot generate an API token, so nobody without a seat can use GoLogin through
 * Bluu whatever page permissions they hold. Granting one here also creates the
 * person's folder and scopes them to it; what they can open is then decided in
 * the Sharing dialog.
 *
 * **Removing a seat costs a person their access and is confirmed.** Sharing
 * changes carry an Undo on their toast; this is a different kind of act — it
 * ends a paid seat and cuts someone off mid-shift, and there is no undo that
 * restores their GoLogin invitation state.
 */
export default function MembersPanel({ onChanged }: { onChanged: () => void }) {
  const authFetch = useAuthFetch();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [confirming, setConfirming] = useState<MemberRow | null>(null);

  const [pickedUid, setPickedUid] = useState<string | null>(null);
  const [email, setEmail] = useState('');

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (force: boolean) => {
      setError(null);
      try {
        const next: Overview = await authFetch(
          `/api/gologin/admin/members${force ? '?refresh=1' : ''}`,
        );
        if (!aliveRef.current) return;
        setData(next);
      } catch (err) {
        if (!aliveRef.current) return;
        setError(err instanceof Error ? err.message : 'Could not load members.');
      } finally {
        if (aliveRef.current) setLoading(false);
      }
    },
    [authFetch],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the last error is cleared as it starts
    void load(false);
  }, [load]);

  const candidates = data?.candidates ?? [];
  // Derived, never corrected in an effect: the chosen person can vanish on a
  // refresh (someone else added them), and writing state back during render is
  // the cascading render `react-hooks/set-state-in-effect` fails the build over.
  const picked = candidates.find((c) => c.uid === pickedUid) ?? null;

  // The work address is the default because it is usually right and always
  // editable — people sign up to GoLogin under whatever address they like, and
  // the seat must be granted to the one they will actually hold.
  const emailValue = email || picked?.workEmail || '';

  const add = async () => {
    if (!picked || !emailValue.trim() || busy) return;
    setBusy(picked.uid);
    try {
      const result: { pageShared: boolean } = await authFetch('/api/gologin/admin/members', {
        method: 'POST',
        body: JSON.stringify({ uid: picked.uid, email: emailValue.trim() }),
      });
      if (result.pageShared) {
        toast.success(`${picked.displayName} added. GoLogin has emailed them an invitation.`, {
          description: 'The GoLogin page has been shared with them.',
        });
      } else {
        // The seat exists; only the page share failed. Say which half, and
        // where the fix is — the row now carries a Share page button.
        toast.warning(`${picked.displayName} added, but the GoLogin page could not be shared.`, {
          description: 'Use Share page on their row to try again.',
        });
      }
      setPickedUid(null);
      setEmail('');
      await load(true);
      onChanged();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not add that member.');
    } finally {
      if (aliveRef.current) setBusy(null);
    }
  };

  const remove = async (member: MemberRow) => {
    setConfirming(null);
    setBusy(member.uid);
    try {
      const result: { pageRevoked: boolean; stillSharedVia: string | null } = await authFetch(
        `/api/gologin/admin/members?uid=${encodeURIComponent(member.uid)}`,
        { method: 'DELETE' },
      );
      const name = member.displayName || 'Deleted user';
      if (!result.pageRevoked) {
        toast.warning(`${name} removed from the workspace, but their GoLogin page access could not be revoked.`, {
          description: 'Remove it on Admin Portal → Sharing.',
        });
      } else if (result.stillSharedVia) {
        // A group grant is shared with everyone in the group, so it is not
        // this panel's to take away — but it must not be reported as gone.
        toast.success(`${name} removed from the workspace.`, {
          description: `They still see the GoLogin page through the ${result.stillSharedVia} group. Change that on Admin Portal → Sharing.`,
        });
      } else {
        toast.success(`${name} removed from the workspace.`, {
          description: 'Their GoLogin page access and permissions have been revoked.',
        });
      }
      await load(true);
      onChanged();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not remove that member.');
    } finally {
      if (aliveRef.current) setBusy(null);
    }
  };

  /** Repair for a seat holder who cannot open the window: share the page alone. */
  const sharePage = async (member: MemberRow) => {
    setBusy(member.uid);
    try {
      await authFetch('/api/gologin/admin/members', {
        method: 'POST',
        body: JSON.stringify({ action: 'share-page', uid: member.uid }),
      });
      toast.success(`GoLogin page shared with ${member.displayName}.`);
      await load(true);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not share the page.');
    } finally {
      if (aliveRef.current) setBusy(null);
    }
  };

  const reconcile = async () => {
    setReconciling(true);
    try {
      const result: {
        provisioned: { uid: string }[];
        alreadyProvisioned: number;
        skippedAdmins: number;
        unmatched: { email: string }[];
        failed: { email: string; reason: string }[];
        pageShared: boolean;
      } = await authFetch('/api/gologin/admin/members', {
        method: 'POST',
        body: JSON.stringify({ action: 'reconcile' }),
      });

      // Every outcome is reported, because they lead to different next steps.
      // The old copy said "Every matched member already has a folder" whenever
      // nothing was provisioned — which read as "all done" on a run where every
      // member had in fact failed to match, and sent the admin away satisfied.
      const done = result.provisioned.length;
      const parts: string[] = [];
      if (done) parts.push(`${done} set up`);
      if (result.alreadyProvisioned) parts.push(`${result.alreadyProvisioned} already done`);
      if (result.skippedAdmins) parts.push(`${result.skippedAdmins} admin${result.skippedAdmins === 1 ? '' : 's'} skipped`);
      if (result.unmatched.length) parts.push(`${result.unmatched.length} unmatched`);
      if (result.failed.length) parts.push(`${result.failed.length} failed`);

      const summary = parts.length ? parts.join(' · ') : 'Nothing to do.';
      if (result.failed.length) {
        // Every failure, named with its address — not `failed[0].reason` alone.
        // Five seats failing for five different reasons reported as one
        // unattributed sentence is indistinguishable from one seat failing, and
        // an admin cannot act on a reason without knowing whose it is. The
        // toast is capped so a wholesale failure does not become a wall; the
        // remainder is counted rather than dropped silently.
        const shown = result.failed.slice(0, 4);
        const rest = result.failed.length - shown.length;
        toast.danger(summary, {
          description: (
            <span className="whitespace-pre-line">
              {[...shown.map((f) => `${f.email}: ${f.reason}`), ...(rest > 0 ? [`…and ${rest} more.`] : [])].join('\n')}
            </span>
          ),
          // Long enough to read several lines, since the detail is the point.
          timeout: 12_000,
        });
      } else if (done && !result.pageShared) {
        toast.warning(summary, {
          description: 'The GoLogin page could not be shared with them. Use Share page on each row.',
        });
      } else if (done) {
        toast.success(summary);
      } else {
        // Not an error, but not a success either — nothing changed, and the
        // admin needs to know that rather than be congratulated.
        toast(summary, {
          description: result.unmatched.length
            ? 'Unmatched seats use a GoLogin address that no Bluu user has. Add them by hand.'
            : undefined,
        });
      }

      await load(true);
      onChanged();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not reconcile members.');
    } finally {
      if (aliveRef.current) setReconciling(false);
    }
  };

  /**
   * Click an unmapped seat to load it into the Add form.
   *
   * The address is already known and usually already correct — retyping it is
   * pure transcription risk, and getting it wrong binds the wrong person to a
   * seat. Picks the Bluu user automatically when exactly one holds that work
   * address, which after the normalisation fix is the common case.
   */
  const mapUnmapped = (email: string) => {
    const key = email.trim().toLowerCase();
    const match = candidates.find((c) => c.workEmail.trim().toLowerCase() === key);
    setPickedUid(match?.uid ?? null);
    setEmail(email);
  };

  const seats = data?.seats;
  const unmapped = data?.unmapped ?? [];
  const members = data?.members ?? [];

  if (loading) {
    return (
      // Shaped like the panel: the Add row, then the member list.
      <div role="status" aria-label="Loading members">
        <Skeleton className="h-4 w-28 rounded-md" />
        <div className="mt-4 flex gap-3">
          <Skeleton className="h-9 flex-1 rounded-xl" />
          <Skeleton className="h-9 flex-1 rounded-xl" />
          <Skeleton className="h-9 w-20 rounded-xl" />
        </div>
        <div className="mt-10 flex flex-col gap-5">
          {['w-36', 'w-44', 'w-28', 'w-40'].map((w) => (
            <div key={w} className="flex items-center justify-between gap-4">
              <div className="flex flex-col gap-2">
                <Skeleton className={`h-4 ${w} rounded-md`} />
                <Skeleton className="h-3 w-56 rounded-md" />
              </div>
              <Skeleton className="h-8 w-20 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) return <LoadError message={error} onRetry={() => load(true)} />;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="members-add" className="flex flex-col gap-3">
        <div>
          <h3 id="members-add" className="font-medium">Add a member</h3>
          <p className="mt-1 text-muted">
            Grants a paid GoLogin seat, shares the GoLogin page with them and creates their profile folder.
            GoLogin emails them an invitation; they can create an API token once they accept it. Management
            permissions are never granted here.
          </p>
        </div>
        {candidates.length === 0 ? (
          <p className="text-muted">Everyone in the registry already holds a seat.</p>
        ) : (
          <div className="flex items-end gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Label>Person</Label>
              <PersonPicker
                label="Person"
                selectionMode="single"
                people={candidates}
                value={pickedUid}
                onChange={(uid) => {
                  setPickedUid(uid);
                  setEmail('');
                }}
                summary={picked?.displayName ?? <span className="text-field-placeholder">Choose a person</span>}
              />
            </div>
            <TextField
              fullWidth variant="secondary" type="email" className="min-w-0 flex-1"
              value={emailValue} onChange={setEmail} isDisabled={!picked}
            >
              <Label>GoLogin email address</Label>
              <Input />
            </TextField>
            <Button
              isDisabled={!picked || !emailValue.trim() || (!!busy && busy !== picked.uid)}
              isPending={!!picked && busy === picked.uid}
              onPress={() => void add()}
            >
              <Plus className="size-4" aria-hidden /> Add
            </Button>
          </div>
        )}
      </section>

      {/* Seats we cannot attribute. Reported rather than guessed at: binding the
          wrong Bluu user to a seat would show one person another's profiles. */}
      {unmapped.length > 0 && (
        <Card variant="secondary">
          <Card.Header className="flex-row items-start justify-between gap-4">
            <div className="min-w-0">
              <Card.Title>
                {unmapped.length} GoLogin {unmapped.length === 1 ? 'seat is' : 'seats are'} not mapped to a Bluu user
              </Card.Title>
              <Card.Description className="mt-1">
                Reconcile matches each address to a Bluu user&rsquo;s login email, creates their profile folder
                and limits their seat to it. It sends no invitations and costs nothing extra. Anyone whose
                GoLogin address differs from their Bluu one stays here; use Map to add them by hand.
              </Card.Description>
            </div>
            <Button variant="secondary" size="sm" className="shrink-0" isPending={reconciling} onPress={() => void reconcile()}>
              Reconcile
            </Button>
          </Card.Header>
          <Card.Content>
            <ul className="divide-y divide-separator">
              {unmapped.map((m) => (
                <li key={m.memberId} className="flex items-center gap-3 py-1.5">
                  <span className="min-w-0 flex-1 truncate">{m.email}</span>
                  {!m.joined && <Chip size="sm">Invite pending</Chip>}
                  {/* Loads the address into the Add form: a retyped address is how
                      the wrong person gets bound to a seat. */}
                  <Button size="sm" variant="ghost" aria-label={`Map ${m.email}`} onPress={() => mapUnmapped(m.email)}>Map</Button>
                </li>
              ))}
            </ul>
          </Card.Content>
        </Card>
      )}

      <section aria-labelledby="members-list">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="members-list" className="font-medium">Members</h3>
          {seats && (
            <p className="text-xs tabular-nums text-muted">
              {seats.used}{seats.max ? ` of ${seats.max}` : ''} seats used
            </p>
          )}
        </div>
        {members.length === 0 ? (
          <p className="mt-3 text-muted">Nobody holds a seat through Bluu yet.</p>
        ) : (
          <ul className="mt-1 divide-y divide-separator">
            {members.map((member) => (
              <li key={member.uid} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`truncate font-medium ${member.displayName ? '' : 'text-muted'}`}>
                      {member.displayName || 'Deleted user'}
                    </span>
                    <SeatChip member={member} />
                  </div>
                  <p className="truncate text-xs text-muted">
                    {member.glEmail}{member.folderName ? ` · ${member.folderName}` : ''}
                  </p>
                  <MemberAccess member={member} />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {/* The repair for a seat nobody can use. Offered only where it
                      would work: a deleted account has no doc to grant to. */}
                  {member.page.access === 'none' && member.bluu !== 'deleted' && !member.isAdmin && (
                    <Button size="sm" variant="secondary" isDisabled={busy === member.uid} onPress={() => void sharePage(member)}>
                      Share page
                    </Button>
                  )}
                  <Button
                    size="sm" variant="danger-soft" isPending={busy === member.uid}
                    aria-label={`Remove ${member.displayName || 'deleted user'}`}
                    onPress={() => setConfirming(member)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!confirming}
        title={`Remove ${confirming?.displayName || 'this deleted user'} from GoLogin?`}
        body={
          <>
            <p>
              This releases their paid seat and cuts off their access immediately, in Bluu and in GoLogin&rsquo;s
              own app. It also unshares the GoLogin page and any GoLogin permissions given to them directly.
            </p>
            <p className="mt-3">
              If you add them again, profiles shared with them individually come back. Shared folders do not, and
              they will have to accept a new invitation and paste a new API token.
            </p>
          </>
        }
        cancelLabel="Cancel"
        confirmLabel="Remove"
        onCancel={() => setConfirming(null)}
        onConfirm={() => { if (confirming) void remove(confirming); }}
      />
    </div>
  );
}

/** Each of these is a different thing being wrong, with a different remedy, so each says which. */
function SeatChip({ member }: { member: MemberRow }) {
  if (member.seatMissing) return <Chip size="sm" variant="soft" color="danger">Seat removed in GoLogin</Chip>;
  if (!member.joined) return <Chip size="sm">Invite pending</Chip>;
  if (!member.linked) return <Chip size="sm">No token yet</Chip>;
  return <Chip size="sm" variant="soft" color="success">Active</Chip>;
}

/**
 * The Bluu account behind a seat. The last three normally release the seat on
 * their own; a row still here in one of them means that failed, or predates it.
 */
const BLUU_STATUS: Record<BluuStatus, { label: string; leftover?: boolean }> = {
  active: { label: 'active' },
  invited: { label: 'not set up yet' },
  'no-access': { label: 'no access', leftover: true },
  archived: { label: 'archived', leftover: true },
  deleted: { label: 'deleted', leftover: true },
};

const CAPABILITY_LABEL: Record<GoLoginCapability, string> = {
  members: 'members',
  profiles: 'profiles',
  folders: 'folders',
  sharing: 'sharing',
};

/**
 * Where the seat holder stands outside GoLogin: their Bluu account, and whether
 * they can open the GoLogin page at all. Unsharing the page never releases a paid
 * seat, and offboarding does so only best-effort, so this is how a manager
 * notices a seat nobody can use.
 */
function MemberAccess({ member }: { member: MemberRow }) {
  const bluu = BLUU_STATUS[member.bluu];
  const closed = !member.isAdmin && member.page.access === 'none';
  const page = member.isAdmin
    ? 'admin, runs on the master token'
    : member.page.access === 'direct'
      ? 'shared'
      : member.page.access === 'group'
        ? `via ${member.page.groupName}`
        : 'not shared, so they cannot open GoLogin';
  return (
    <p className="text-xs text-muted">
      <span className={bluu.leftover ? 'text-danger-soft-foreground' : undefined}>
        Bluu account: {bluu.label}{bluu.leftover && ', but the seat was not released. Remove it'}
      </span>
      {' · '}
      <span className={closed ? 'text-danger-soft-foreground' : undefined}>GoLogin page: {page}</span>
      {member.capabilities.length > 0 && !member.isAdmin && (
        <> · Can manage {member.capabilities.map((c) => CAPABILITY_LABEL[c]).join(', ')}</>
      )}
    </p>
  );
}
