'use client';

/** The parts every dispute surface shares: who, what, when, where it stands, and the two verdicts. */

import { useRef, useState, type ReactNode } from 'react';
import { Button, Chip, Description, Input, Label, TextField } from '@heroui/react';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { Hint } from '@/components/Hint';
import { PersonLabel } from '@/components/people/PersonLabel';
import { NO_ONE } from '@/lib/disputes/disputeRules';
import { cn } from '@/lib/utils';
import type { ApprovalStatus, DisputeDocument } from '@/types/firestore';
import {
  disputeStage,
  formatSaleDate,
  STAGE_COLOR,
  STAGE_HINT,
  STAGE_LABEL,
  type DisputeStageInput,
} from './disputeStatus';

export type DisputeVerdict = Extract<ApprovalStatus, 'Approved' | 'Rejected'>;

/** Someone on a dispute. `none` is what a claim nobody holds reads as. */
export function Person({ name, photoURL, none = 'No reviewer', className }: {
  name: string;
  photoURL: string | null;
  none?: string;
  className?: string;
}) {
  if (name === NO_ONE) return <span className="text-sm text-muted">{none}</span>;
  return <PersonLabel name={name} photoURL={photoURL} className={className} />;
}

/**
 * The creator on a dispute. The server's name is passed on only when it actually
 * resolved one: `serialiseDispute` falls back to the raw id, and `CreatorChip`
 * treats a supplied name as an override, so that id would hide the name the
 * shared roster already knows.
 */
export function DisputeCreatorChip({ dispute, className }: {
  dispute: Pick<DisputeDocument, 'Creator' | 'creatorName' | 'creatorPhotoURL'>;
  className?: string;
}) {
  const resolved = dispute.creatorName && dispute.creatorName !== dispute.Creator;
  return (
    <CreatorChip
      creatorId={dispute.Creator}
      name={resolved ? dispute.creatorName : undefined}
      photoURL={resolved ? dispute.creatorPhotoURL : undefined}
      size="xs"
      className={className}
    />
  );
}

/** What a claim covers: the creator (or "2 creators") and, past one, how many sales. */
export function DisputeScope({ dispute }: { dispute: DisputeDocument }) {
  const count = dispute.version === 2 ? dispute.sales.length : 1;
  const creators = dispute.version === 2 ? new Set(dispute.sales.map(s => s.creatorId ?? s.creatorName)).size : 1;
  if (creators > 1 || dispute.Creator === 'multiple') {
    return <span className="text-sm text-muted">{count} sales, {creators} creators</span>;
  }
  return (
    <>
      <DisputeCreatorChip dispute={dispute} className="min-w-0" />
      {count > 1 && <span className="shrink-0 text-sm text-muted">{count} sales</span>}
    </>
  );
}

/** Where a dispute stands. `hint` explains it on hover and focus; leave it off where the sentence is already written out. */
export function StageChip({ dispute, hint = false }: { dispute: DisputeStageInput; hint?: boolean }) {
  const stage = disputeStage(dispute);
  const chip = <Chip size="sm" variant="soft" color={STAGE_COLOR[stage]} className="shrink-0 whitespace-nowrap">{STAGE_LABEL[stage]}</Chip>;
  return hint ? <Hint hint={STAGE_HINT[stage]} className="rounded-2xl">{chip}</Hint> : chip;
}

/** Sale times are the whole argument in a dispute, so the zone they are read in rides along on hover. */
export function SaleDate({ iso, timezone, format = formatSaleDate, className }: {
  iso: string | null;
  timezone: string;
  format?: (iso: string, timezone: string) => string;
  className?: string;
}) {
  if (!iso) return <span className={cn('text-muted', className)}>—</span>;
  return (
    <time dateTime={iso} title={`${formatSaleDate(iso, timezone)} · ${timezone}`} className={cn('whitespace-nowrap tabular-nums', className)}>
      {format(iso, timezone)}
    </time>
  );
}

// ─── Reasons and verdicts ─────────────────────────────────────────────

/** The filer reads this verbatim, so it is a line, not a paragraph. */
const REASON_MAX = 50;

export interface ReasonCopy {
  label: string;
  description: string;
  confirm: string;
  /** Characters needed before it can be sent. 0 makes the reason optional. */
  min: number;
}

/** An admin reversing a holder's approval. It takes back money an agent was told they have. */
export const OVERTURN_COPY: ReasonCopy = {
  label: 'Why is this being overturned?',
  description: 'Every moved sale goes back. The filer sees this.',
  confirm: 'Overturn',
  min: 3,
};

const REJECT_COPY: ReasonCopy = {
  label: 'Why reject it? (optional)',
  description: 'The filer sees this.',
  confirm: 'Reject dispute',
  min: 0,
};

/**
 * A reason, asked for in place. One component for every reject, overturn and
 * un-transfer. Escape cancels it without closing the drawer it sits in.
 *
 * The typed words live here, so a write that fails (`onConfirm` rejects, after
 * its owner has said why in a toast) leaves them where they were.
 */
export function ReasonForm({ copy, onCancel, onConfirm, onBusyChange }: {
  copy: ReasonCopy;
  onCancel: () => void;
  onConfirm: (reason?: string) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const text = reason.trim();
  const ready = text.length >= copy.min && !busy;

  const confirm = async () => {
    setBusy(true);
    onBusyChange?.(true);
    try {
      await onConfirm(text || undefined);
    } catch {
      // Toasted by the owner.
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  return (
    <form
      className="flex w-full flex-col gap-3"
      onSubmit={e => {
        e.preventDefault();
        if (ready) void confirm();
      }}
      onKeyDown={e => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (!busy) onCancel();
      }}
    >
      <TextField fullWidth autoFocus isRequired={copy.min > 0} validationBehavior="aria" isDisabled={busy} value={reason} onChange={setReason} maxLength={REASON_MAX}>
        <Label>{copy.label}</Label>
        <Input />
        <Description className="flex justify-between gap-3">
          {copy.description}
          <span className="shrink-0 tabular-nums">{reason.length}/{REASON_MAX}</span>
        </Description>
      </TextField>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="tertiary" isDisabled={busy} onPress={onCancel}>Cancel</Button>
        <Button size="sm" type="submit" variant="danger" isPending={busy} isDisabled={!ready && !busy}>{copy.confirm}</Button>
      </div>
    </form>
  );
}

/** Approve, or reject with a reason in the same place. `onAction` toasts, and rejects when the write failed. */
export function VerdictBar({ what, leading, onAction, onBusyChange }: {
  /** Names the dispute for assistive tech: "the $50.00 dispute from Queen". */
  what: string;
  /** What sits before the buttons. */
  leading?: ReactNode;
  onAction: (verdict: DisputeVerdict, reason?: string) => Promise<void>;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [approving, setApproving] = useState(false);
  const rejectRef = useRef<HTMLButtonElement>(null);

  if (rejecting) {
    return (
      <ReasonForm
        copy={REJECT_COPY}
        onBusyChange={onBusyChange}
        onCancel={() => {
          setRejecting(false);
          requestAnimationFrame(() => rejectRef.current?.focus());
        }}
        onConfirm={reason => onAction('Rejected', reason)}
      />
    );
  }

  const approve = async () => {
    setApproving(true);
    onBusyChange?.(true);
    try {
      await onAction('Approved');
    } catch {
      // Toasted by the owner.
    } finally {
      setApproving(false);
      onBusyChange?.(false);
    }
  };

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      {leading}
      <div className="ml-auto flex gap-2">
        <Button ref={rejectRef} size="sm" variant="secondary" isDisabled={approving} aria-label={`Reject ${what}`} onPress={() => setRejecting(true)}>Reject</Button>
        <Button size="sm" isPending={approving} aria-label={`Approve ${what}`} onPress={() => void approve()}>Approve</Button>
      </div>
    </div>
  );
}
