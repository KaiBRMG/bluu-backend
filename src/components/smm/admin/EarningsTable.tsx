'use client';

import { useState } from 'react';
import { Input, TextField, toast } from '@heroui/react';
import { PersonLabel } from '@/components/people/PersonLabel';
import { PlainTable } from '@/components/tables/PlainTable';
import type { UserTotalRow } from '@/hooks/useSmmBonus';

/** Editable payout cell — commits an absolute override on blur when changed. */
function PayoutCell({
  name,
  value,
  onSave,
}: {
  name: string;
  value: number;
  onSave: (amount: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value.toFixed(2));
  // Re-sync the draft when the payout changes (effect-free render-phase adjustment).
  const [committed, setCommitted] = useState(value);
  if (committed !== value) {
    setCommitted(value);
    setDraft(value.toFixed(2));
  }

  return (
    <TextField type="number" variant="secondary" aria-label={`Payout for ${name}`} value={draft} onChange={setDraft} className="w-28">
      <Input
        min={0}
        step="0.01"
        onBlur={async () => {
          const amount = Number(draft);
          // An emptied field is not a payout of 0.
          if (!draft.trim() || Number.isNaN(amount) || amount === value) {
            setDraft(value.toFixed(2));
            return;
          }
          try {
            await onSave(amount);
          } catch (err) {
            toast.danger(err instanceof Error ? err.message : 'Failed to update payout');
            setDraft(value.toFixed(2));
          }
        }}
      />
    </TextField>
  );
}

/** Current-round earnings — one row per user in userTotals, editable payout. */
export function EarningsTable({
  totals,
  onUpdate,
}: {
  totals: UserTotalRow[];
  onUpdate: (uid: string, amount: number) => Promise<void>;
}) {
  if (totals.length === 0) {
    return <div className="py-8 text-center text-sm text-muted">No earnings yet.</div>;
  }

  return (
    <PlainTable aria-label="Earnings">
      <thead className="table__header">
        <tr>
          <th className="table__column">User</th>
          <th className="table__column">Payout</th>
        </tr>
      </thead>
      <tbody className="table__body">
        {totals.map(t => (
          <tr key={t.uid} className="table__row">
            <td className="table__cell"><PersonLabel name={t.displayName} photoURL={t.photoURL ?? null} /></td>
            <td className="table__cell">
              <PayoutCell name={t.displayName} value={t.total} onSave={amount => onUpdate(t.uid, amount)} />
            </td>
          </tr>
        ))}
      </tbody>
    </PlainTable>
  );
}
