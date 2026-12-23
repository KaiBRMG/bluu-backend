'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, Description, FieldError, Input, Label, Skeleton, TextField, toast } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { cn } from '@/lib/utils';
import { useLeaveAllowances } from '@/hooks/useLeaveAllowances';
import {
  MAX_ADJUSTMENT,
  MAX_ALLOTMENT,
  describeLeaveBalance,
  formatLeavePeriod,
  formatRemaining,
  isWholeDays,
  type LeaveBalance,
} from '@/lib/leave/leaveBalance';
import { WholeNumberField } from '../settingsParts';

/**
 * One person's leave: their standing allowance, and each balance they can
 * currently spend with a one-off adjustment for that period.
 *
 * Balances are derived (`lib/leave/leaveBalance.ts`) — allowance + adjustment −
 * requests in the period — so this never types a "remaining" number. An
 * adjustment is the only way to give or take days for one month, and it needs
 * a note, because "why does she have six days in November" is a question
 * someone will ask. Every change lands in the leave ledger with who made it.
 */
export function PersonLeave({ uid }: { uid: string }) {
  const { data, loading, error, reload, save } = useLeaveAllowances(uid);
  const person = data?.people[0];

  // Drafts over the saved figures, rather than state copied from props: a
  // reload after saving shows the new figures with nothing to re-sync.
  const [unpaidDraft, setUnpaid] = useState<string | undefined>();
  const [paidDraft, setPaid] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  if (loading && !data) return <Skeleton className="h-56 w-full max-w-md rounded-xl" />;
  if (error && !data) return <LoadError message={error} onRetry={reload} />;
  if (!person) return <p className="text-sm text-muted">No record for this person.</p>;

  const savedUnpaid = String(person.allotment.unpaid);
  const savedPaid = String(person.allotment.paid);
  const unpaid = unpaidDraft ?? savedUnpaid;
  const paid = paidDraft ?? savedPaid;
  const dirty = unpaid !== savedUnpaid || (person.hasPaidLeave && paid !== savedPaid);
  const canSave = dirty && isWholeDays(unpaid, MAX_ALLOTMENT.unpaid) && isWholeDays(paid, MAX_ALLOTMENT.paid);

  const saveAllotment = async () => {
    setSaving(true);
    try {
      // The server treats a value equal to the default as "follow the default".
      await save({
        uid,
        allotment: {
          unpaidPerMonth: Number(unpaid),
          ...(person.hasPaidLeave ? { paidPerYear: Number(paid) } : {}),
        },
      });
      setUnpaid(undefined);
      setPaid(undefined);
      toast.success(`Leave allowance saved for ${person.displayName}`);
    } catch (err) {
      toast.danger('Could not save the allowance', { description: err instanceof Error ? err.message : 'Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const balances = [...person.balances.unpaid, ...person.balances.paid];

  const allowance = (label: string, value: string, max: number, onChange: (v: string) => void, custom: boolean, off = false) => (
    <WholeNumberField
      label={label}
      value={value}
      onChange={onChange}
      isDisabled={off || saving}
      error={isWholeDays(value, max) ? undefined : `0 to ${max}`}
      description={!custom && !off && 'Default'}
    />
  );

  return (
    <div className="flex max-w-md flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div>
          <h3 className="text-sm font-medium">Allowance</h3>
          <p className="mt-0.5 text-sm text-muted">
            Days they get every month (unpaid) and every year (paid). Unused days don&apos;t carry over.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {allowance('Unpaid per month', unpaid, MAX_ALLOTMENT.unpaid, setUnpaid, person.allotment.unpaidCustom)}
          {allowance('Paid per year', paid, MAX_ALLOTMENT.paid, setPaid, person.allotment.paidCustom, !person.hasPaidLeave)}
        </div>

        {!person.hasPaidLeave && (
          <p className="text-xs text-muted">
            Paid leave is off for this person. Turn it on in{' '}
            <Link href="/admin-portal/user-management" prefetch={false} className="text-foreground underline underline-offset-2">
              Employee Registry
            </Link>
            .
          </p>
        )}

        {dirty && (
          <div className="flex justify-end gap-2">
            <Button
              variant="tertiary"
              size="sm"
              isDisabled={saving}
              onPress={() => {
                setUnpaid(undefined);
                setPaid(undefined);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" isDisabled={!canSave} isPending={saving} onPress={() => void saveAllotment()}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </div>
        )}
      </section>

      <section>
        <h3 className="text-sm font-medium">Balances</h3>
        <p className="mt-0.5 text-sm text-muted">
          Unpaid leave comes out of the month it is requested in, so next month&apos;s stays untouched until then. Adjust a period to give or take days for that period only.
        </p>
        <ul className="mt-2 divide-y divide-separator">
          {balances.map(balance => (
            <BalanceLine
              key={`${balance.type}:${balance.period}`}
              balance={balance}
              onSave={(days, note) => save({ uid, adjustment: { type: balance.type, period: balance.period, days, note } })}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function BalanceLine({ balance, onSave }: { balance: LeaveBalance; onSave: (days: number, note: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState(String(balance.adjustment));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = Number(days);
  const daysValid = /^-?\d+$/.test(days.trim()) && Math.abs(parsed) <= MAX_ADJUSTMENT;
  const needsNote = parsed !== 0;
  const changed = daysValid && parsed !== balance.adjustment;
  const canSave = changed && (!needsNote || note.trim().length >= 3);
  const label = `${balance.type === 'paid' ? 'Paid' : 'Unpaid'} · ${formatLeavePeriod(balance.period)}`;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave(parsed, note.trim());
      toast.success(parsed === 0 ? `Adjustment removed for ${label}` : `Adjustment saved for ${label}`);
      setEditing(false);
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the adjustment');
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm">{label}</p>
          <p className="text-xs tabular-nums text-muted">{describeLeaveBalance(balance)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={cn('text-lg font-semibold tabular-nums', balance.remaining < 0 && 'text-warning-soft-foreground')}>
            {formatRemaining(balance.remaining)}
            <span className="sr-only"> left</span>
          </span>
          {!editing && (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Adjust ${label}`}
              onPress={() => {
                setDays(String(balance.adjustment));
                setNote('');
                setError(null);
                setEditing(true);
              }}
            >
              Adjust
            </Button>
          )}
        </div>
      </div>

      {editing && (
        <div className="mt-2 flex flex-col gap-3 rounded-xl bg-surface-secondary p-3">
          {/* Not `inputMode="numeric"`: that keypad has no minus sign. */}
          <TextField
            autoFocus
            variant="secondary"
            value={days}
            onChange={setDays}
            isInvalid={!daysValid}
            validationBehavior="aria"
            isDisabled={busy}
          >
            <Label>Days ±</Label>
            <Input autoComplete="off" className="w-28 tabular-nums" />
            {daysValid
              ? <Description>The total adjustment for this period, e.g. 2 or -1. 0 removes it.</Description>
              : <FieldError>A whole number from -{MAX_ADJUSTMENT} to {MAX_ADJUSTMENT}.</FieldError>}
          </TextField>
          {needsNote && (
            <TextField fullWidth isRequired variant="secondary" maxLength={280} value={note} onChange={setNote} isDisabled={busy}>
              <Label>Why</Label>
              <Input placeholder="Family event, agreed with the CA lead" />
            </TextField>
          )}
          {error && <p role="alert" className="text-sm text-danger-soft-foreground">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="tertiary" isDisabled={busy} onPress={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" isDisabled={!canSave} isPending={busy} onPress={() => void submit()}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
