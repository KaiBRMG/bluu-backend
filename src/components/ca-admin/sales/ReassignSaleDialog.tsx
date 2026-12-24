'use client';

import { useState, type ReactNode } from 'react';
import { Button, Label, Modal, TextArea, TextField, toast } from '@heroui/react';
import { AttrChip, BasisTag, FanLabel } from '@/components/analytics/analyticsUi';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { holderName, SaleHolderNote } from '@/components/salary/SaleHolderNote';
import { PersonPicker } from '@/components/people/PersonPicker';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { activeChatAgents, useBasicUsers } from '@/hooks/useBasicUsers';
import { reassignRefusal } from '@/lib/disputes/disputeRules';
import { formatMonthLabel } from '@/lib/salary/salaryDate';
import { formatSaleDateTime, formatUsd } from '@/lib/salary/salaryFormat';
import { saleTypeLabel, SOURCE_NAME } from '@/lib/salary/saleTypes';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import { NOBODY, SCHEDULE_REASON, scheduleTarget, type Schedule } from './salesLedger';

/**
 * Assign or reassign one sale. The agents the shift schedule had on the account
 * come first, then whoever the source credits, all labelled: "put it where the
 * schedule says" and "put it back" are the two commonest corrections. A reason
 * is required, because it is shown on the row and on the agent's report.
 *
 * The server re-checks everything (open dispute, finalised months, archived
 * target) in a transaction; a refusal keeps the dialog open as it was. Mount it
 * afresh per opening (`key`): it starts from the sale it is given.
 */
export function ReassignSaleDialog({ sale, open, names, schedule, timezone, onClose, onDone }: {
  sale: SalarySale;
  open: boolean;
  names: Record<string, string>;
  schedule: Schedule;
  timezone: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const authFetch = useAuthFetch();
  const { users } = useBasicUsers(open);
  // An off-schedule sale with one agent on shift opens with that fix chosen.
  const [target, setTarget] = useState(() => scheduleTarget(sale, schedule) ?? '');
  const [reason, setReason] = useState(target ? SCHEDULE_REASON : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const match = schedule[sale.saleId];
  const onShift = match?.scheduled ?? [];
  const nameOf = (uid: string | null) => holderName(uid, { ...Object.fromEntries(users.map(u => [u.uid, u.displayName])), ...names });
  const agents = activeChatAgents(users);
  // Only people a sale can be moved to: the server refuses an archived target.
  const assignable = new Set(agents.map(u => u.uid));
  const pinned = new Set(
    [...onShift, sale.sourceUserId, sale.buddyxUserId].filter((uid): uid is string => Boolean(uid) && assignable.has(uid!)),
  );

  const source = SOURCE_NAME[sale.source];
  const toUserId = target === NOBODY ? null : target || undefined;
  const backToSource = toUserId !== undefined && toUserId === sale.sourceUserId;
  // The server's own rule, so the button and the refusal can never disagree.
  const unchanged =
    toUserId !== undefined &&
    reassignRefusal(
      { userId: sale.userId, sourceUserId: sale.sourceUserId, hasTransfer: Boolean(sale.transfer), removed: false, disputeId: null, month: sale.month },
      toUserId,
      () => false,
    ) === 'same';

  const gross = formatUsd(sale.signedGross);
  const consequence = unchanged
    ? 'It is already held there.'
    : [
        backToSource &&
          (sale.attributedBy === 'schedule'
            ? 'Clears the override: the sale goes back to the agent on shift.'
            : sale.attributedBy === 'departed'
              ? 'Clears the override: the sale goes back to unassigned.'
              : `Clears the override: the sale matches ${source} again.`),
        sale.userId ? `${nameOf(sale.userId)} loses ${gross} gross.` : `${gross} gross, unassigned until now.`,
        toUserId ? `${nameOf(toUserId)} gains it.` : 'It will count toward nobody.',
        `Both agents’ ${formatMonthLabel(sale.month)} figures recompute.`,
      ].filter(Boolean).join(' ');

  const reasonFor = (uid: string) => {
    const tags = [
      onShift.includes(uid) && 'On shift',
      uid === sale.buddyxUserId && `Matches ${source}`,
      uid === sale.sourceUserId && sale.attributedBy === 'schedule' && 'Assigned by shift',
    ].filter(Boolean);
    return tags.join(' · ') || undefined;
  };

  const submit = async () => {
    if (toUserId === undefined) return;
    if (reason.trim().length < 3) {
      setError('Say why. It is shown on the ledger and on the agent’s report.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authFetch(`/api/ca-sales/${encodeURIComponent(sale.saleId)}/transfer`, {
        method: 'PUT',
        body: JSON.stringify({ toUserId, reason: reason.trim() }),
      });
      toast.success(
        backToSource
          ? sale.attributedBy === 'schedule' ? 'Sale back with the agent on shift' : `Sale back on ${source}’s attribution`
          : !toUserId ? 'Sale unassigned'
          : `Sale ${sale.userId ? 'reassigned' : 'assigned'} to ${nameOf(toUserId)}`,
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reassign the sale');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={next => { if (!next && !busy) onClose(); }} isKeyboardDismissDisabled={busy}>
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>{sale.userId ? 'Reassign sale' : 'Assign sale'}</Modal.Heading>
            <p className="text-sm text-muted">Moves the sale in Bluu Backend. Pay follows it.</p>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">
            <dl className="flex flex-col gap-1.5 text-sm">
              <Row label="Sale">
                <span className="tabular-nums">{gross}</span>
                <BasisTag basis="gross" />
                <AttrChip>{saleTypeLabel(sale.type)}</AttrChip>
                <span className="tabular-nums text-muted">{formatSaleDateTime(sale.occurredAt, timezone)}</span>
              </Row>
              <Row label="Creator">
                {sale.creatorId ? <CreatorChip creatorId={sale.creatorId} name={sale.creatorName || undefined} size="xs" /> : sale.creatorName || '—'}
              </Row>
              <Row label="Fan"><FanLabel name={sale.fanName} fanId={sale.fanId} className="min-w-0" /></Row>
              <Row label="Held by">{nameOf(sale.userId)} <SaleHolderNote sale={sale} names={names} /></Row>
              <Row label="On shift">
                {onShift.length ? onShift.map(nameOf).join(', ') : <span className="text-muted">Nobody scheduled on this account</span>}
                {match?.differs && <span className="text-warning">Off schedule</span>}
              </Row>
              <Row label="Sale ID"><span className="break-all font-mono text-xs">{sale.saleId}</span></Row>
            </dl>

            <div className="flex flex-col gap-1.5">
              <PersonPicker
                label="Move to"
                showLabel
                selectionMode="single"
                variant="secondary"
                isClearable={false}
                placeholder="Pick an agent"
                value={target}
                isDisabled={busy}
                // Whoever the sale most likely belongs to comes first, and says why.
                people={[
                  ...agents.filter(u => pinned.has(u.uid)).map(u => ({ ...u, detail: reasonFor(u.uid) })),
                  ...agents.filter(u => !pinned.has(u.uid)),
                ]}
                nameOf={nameOf}
                extras={[
                  { id: NOBODY, label: `Nobody (unassigned${sale.sourceUserId === null && sale.attributedBy !== 'departed' ? `, matches ${source}` : ''})` },
                ]}
                onChange={value => {
                  if (!value) return;
                  setTarget(value);
                  setError(null);
                  if (onShift.includes(value) && !reason.trim()) setReason(SCHEDULE_REASON);
                }}
              />
              {toUserId !== undefined && <p className="text-xs text-muted" aria-live="polite">{consequence}</p>}
            </div>

            <TextField fullWidth value={reason} onChange={value => { setReason(value); setError(null); }} maxLength={500} isDisabled={busy}>
              <Label>Why</Label>
              <TextArea rows={2} variant="secondary" placeholder="They were on shift with this fan; the sale was credited to the sender." />
            </TextField>

            {error && <p role="alert" className="text-sm text-danger-soft-foreground">{error}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onClose} isDisabled={busy}>Cancel</Button>
            <Button onPress={() => void submit()} isDisabled={toUserId === undefined || unchanged} isPending={busy}>
              {sale.userId ? 'Reassign' : 'Assign'}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3">
      <dt className="text-muted">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</dd>
    </div>
  );
}
