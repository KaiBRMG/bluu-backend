'use client';

import { useState } from 'react';
import { Button, Input, TextField } from '@heroui/react';
import { holderName } from '@/components/salary/SaleHolderNote';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { activeChatAgents, useBasicUsers } from '@/hooks/useBasicUsers';
import { round2 } from '@/lib/salary/salaryEngine';
import { formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import { NOBODY, SCHEDULE_REASON, scheduleTarget, type SaleMove, type Schedule } from './salesLedger';

const ON_SHIFT = '__on_shift__';

/**
 * Moves the ticked rows together. It **holds its height at zero selection**, so
 * the first tick never shoves the row under the cursor. *Each to the agent on
 * shift* is one request with several targets.
 */
export function BulkBar({ selected, schedule, names, onClear, onMove }: {
  selected: SalarySale[];
  schedule: Schedule;
  names: Record<string, string>;
  onClear: () => void;
  onMove: (moves: SaleMove[], reason: string) => Promise<boolean>;
}) {
  const { users } = useBasicUsers(selected.length > 0);
  const [picked, setPicked] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (selected.length === 0) {
    return (
      <p className="flex min-h-14 items-center text-sm text-muted">
        Select sales to move them together, or use “Move here” on an off-schedule row.
      </p>
    );
  }

  const onShift = selected.flatMap(s => {
    const to = scheduleTarget(s, schedule);
    return to ? [{ saleId: s.saleId, toUserId: to }] : [];
  });
  const target = picked === ON_SHIFT && onShift.length === 0 ? '' : picked;
  const agents = activeChatAgents(users);
  const gross = selected.reduce((sum, s) => round2(sum + s.signedGross), 0);
  const moves: SaleMove[] = target === ON_SHIFT
    ? onShift
    : target ? selected.map(s => ({ saleId: s.saleId, toUserId: target === NOBODY ? null : target })) : [];
  const ready = moves.length > 0 && reason.trim().length >= 3 && !busy;
  const staying = selected.length - onShift.length;

  const run = async () => {
    if (!ready) return;
    setBusy(true);
    const ok = await onMove(moves, reason.trim());
    setBusy(false);
    if (ok) {
      setPicked('');
      setReason('');
    }
  };

  return (
    <div className="flex min-h-14 flex-col justify-center gap-2 rounded-2xl bg-accent-soft px-4 py-2" role="group" aria-label="Move the selected sales">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium tabular-nums">
          {pluralise(selected.length, 'sale')} selected <span className="font-normal text-muted">· {formatUsd(gross)} gross</span>
        </p>
        <Button size="sm" variant="ghost" onPress={onClear} isDisabled={busy}>Clear</Button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <OptionSelect
            aria-label="Move the selected sales to"
            variant="primary"
            className="w-72"
            placeholder="Move to…"
            value={target}
            isDisabled={busy}
            options={[
              ...(onShift.length > 0
                ? [{ value: ON_SHIFT, label: `Each to the agent on shift (${staying === 0 ? 'all' : `${onShift.length} of ${selected.length}`})` }]
                : []),
              ...agents.map(u => ({ value: u.uid, label: u.displayName })),
              { value: NOBODY, label: 'Nobody (unassigned)' },
            ]}
            onChange={value => {
              setPicked(value);
              if (value === ON_SHIFT && !reason.trim()) setReason(SCHEDULE_REASON);
            }}
          />
          <TextField
            aria-label="Why the sales are moving"
            className="w-64"
            value={reason}
            onChange={setReason}
            maxLength={500}
            isDisabled={busy}
            onKeyDown={e => {
              if (e.key === 'Enter') void run();
              if (e.key === 'Escape') onClear();
            }}
          >
            <Input placeholder="Why (shown on the ledger)" />
          </TextField>
          <Button onPress={() => void run()} isDisabled={!ready && !busy} isPending={busy}>
            Move {target === ON_SHIFT ? onShift.length : selected.length}
          </Button>
        </div>
      </div>
      {target === ON_SHIFT && staying > 0 && (
        <p className="text-xs text-muted">
          {pluralise(staying, 'sale')} {staying === 1 ? 'stays where it is: it is' : 'stay where they are: they are'} not off schedule, or more than one agent was on shift.
        </p>
      )}
      {target && target !== ON_SHIFT && target !== NOBODY && (
        <p className="text-xs text-muted">
          {holderName(target, { ...names, ...Object.fromEntries(users.map(u => [u.uid, u.displayName])) })} gains {formatUsd(gross)} gross; every holder&apos;s figures recompute.
        </p>
      )}
    </div>
  );
}
