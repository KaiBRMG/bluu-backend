'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Button, Description, Label, TextArea, TextField } from '@heroui/react';
import type { CampaignEntry } from '@/lib/campaignTracking';
import { titleOf } from './entryModel';

/**
 * Approve, or send back with a reason, without leaving the row or the record.
 * A write that fails resolves `false`, and the typed reason stays.
 */
export function DecisionBar({ entry, leading, approveLabel = 'Approve', isDisabled, onApprove, onReject }: {
  entry: CampaignEntry;
  /** What sits before the buttons. */
  leading?: ReactNode;
  approveLabel?: string;
  isDisabled?: boolean;
  onApprove: () => Promise<boolean>;
  onReject: (reason: string) => Promise<boolean>;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const off = isDisabled || busy !== null;
  const title = titleOf(entry);

  // A decided request leaves the list by itself, so on success the buttons stay busy until it does.
  const run = async (kind: 'approve' | 'reject', write: () => Promise<boolean>) => {
    setBusy(kind);
    if (!(await write())) setBusy(null);
  };

  const cancel = () => {
    setRejecting(false);
    requestAnimationFrame(() => rejectRef.current?.focus());
  };

  if (rejecting) {
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={e => {
          e.preventDefault();
          if (reason.trim() && !off) void run('reject', () => onReject(reason.trim()));
        }}
      >
        <TextField fullWidth autoFocus isRequired variant="secondary" validationBehavior="aria" isDisabled={busy !== null} value={reason} onChange={setReason}>
          <Label>What needs to change?</Label>
          <TextArea rows={3} />
          <Description>The chat agent is notified, sees this, and can send it for approval again.</Description>
        </TextField>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="tertiary" isDisabled={off} onPress={cancel}>Cancel</Button>
          <Button size="sm" type="submit" variant="danger" isPending={busy === 'reject'} isDisabled={off || !reason.trim()}>Send back</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {leading}
      <div className="ml-auto flex gap-2">
        <Button ref={rejectRef} size="sm" variant="secondary" isDisabled={off} aria-label={`Reject ${title}`} onPress={() => setRejecting(true)}>Reject</Button>
        {entry.status !== 'In Progress' && (
          <Button size="sm" isPending={busy === 'approve'} isDisabled={off} aria-label={`${approveLabel} ${title}`} onPress={() => void run('approve', onApprove)}>
            {approveLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
