'use client';

import { memo, useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Skeleton, toast } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { PlainTable } from '@/components/tables/PlainTable';
import { useLeaveAllowances, type LeaveAllowanceRow } from '@/hooks/useLeaveAllowances';
import {
  MAX_ALLOTMENT,
  describeLeaveBalance,
  formatLeavePeriod,
  formatRemaining,
  isWholeDays,
  signedDays,
  type LeaveBalance,
} from '@/lib/leave/leaveBalance';
import { formatMonthName } from '@/lib/salary/salaryDate';
import { pluralise } from '@/lib/salary/salaryFormat';
import { WholeNumberField, WideSection } from './settingsParts';

/**
 * Shift Management → Settings → Leave: how much leave each person gets, and
 * what is left of it.
 *
 * Unpaid leave is a **monthly** allowance and paid leave a **yearly** one; unpaid
 * leave is charged to the month it was requested in (never the shift's month),
 * paid leave to the year of the shift, and nothing carries over or resets
 * (`lib/leave/leaveBalance.ts`). So this table edits the standing allowance,
 * and shows the balances for this month and next — next month's stays full
 * until that month arrives and requests are made in it. One-off adjustments for
 * a single month are made from the person's own Leave tab, where the note they
 * need can be written.
 */

type Draft = Record<string, { unpaid?: string; paid?: string }>;

export default function AdminLeave() {
  const { data, loading, error, reload, save } = useLeaveAllowances();
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);

  const dirty = useMemo(() => {
    if (!data) return [];
    return data.people.filter(person => {
      const d = draft[person.uid];
      if (!d) return false;
      return (
        (d.unpaid !== undefined && d.unpaid !== String(person.allotment.unpaid)) ||
        (d.paid !== undefined && d.paid !== String(person.allotment.paid))
      );
    });
  }, [data, draft]);

  const invalid = dirty.some(person => {
    const d = draft[person.uid];
    return (
      (d.unpaid !== undefined && !isWholeDays(d.unpaid, MAX_ALLOTMENT.unpaid)) ||
      (d.paid !== undefined && !isWholeDays(d.paid, MAX_ALLOTMENT.paid))
    );
  });

  const edit = useCallback((uid: string, field: 'unpaid' | 'paid', value: string) =>
    setDraft(prev => ({ ...prev, [uid]: { ...prev[uid], [field]: value } })), []);

  if (loading && !data) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (error && !data) return <LoadError message={error} onRetry={reload} />;
  if (!data) return null;

  const { defaults, periods } = data;

  const [thisMonth, nextMonth] = periods.unpaid;
  const year = periods.paid[0];

  async function saveAll() {
    setSaving(true);
    // People are independent: save them together, report each failure by
    // name, and reload the table once rather than once per person. The server
    // treats a value equal to the default as "follow the default".
    const results = await Promise.allSettled(
      dirty.map(person => {
        const d = draft[person.uid];
        return save(
          {
            uid: person.uid,
            allotment: {
              ...(d.unpaid !== undefined ? { unpaidPerMonth: Number(d.unpaid) } : {}),
              ...(d.paid !== undefined ? { paidPerYear: Number(d.paid) } : {}),
            },
          },
          { reload: false },
        );
      }),
    );
    await reload();
    setSaving(false);
    const failed = results.flatMap((r, i) =>
      r.status === 'rejected'
        ? [`${dirty[i].displayName}: ${r.reason instanceof Error ? r.reason.message : 'failed'}`]
        : [],
    );
    if (failed.length === 0) {
      toast.success(
        `Leave allowance saved for ${dirty.length === 1 ? dirty[0].displayName : pluralise(dirty.length, 'person', 'people')}`,
      );
      setDraft({});
    } else {
      toast.danger('Some allowances were not saved', { description: failed.join(' · ') });
    }
  }

  return (
    <WideSection
      title="Leave"
      description={
        <>
          Unpaid leave is a monthly allowance (default {defaults.unpaidPerMonth}) and paid leave a yearly one (default{' '}
          {defaults.paidPerYear}). Unpaid leave comes out of the month it was requested in, paid leave out of the year of
          the shift, and unused days don&apos;t carry over. Open a person to add or remove days for one month.
        </>
      }
      action={dirty.length > 0 && (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="tertiary" isDisabled={saving} onPress={() => setDraft({})}>Discard</Button>
          <Button size="sm" isDisabled={invalid} isPending={saving} onPress={() => void saveAll()}>
            {saving ? 'Saving…' : dirty.length === 1 ? 'Save change' : `Save ${pluralise(dirty.length, 'change')}`}
          </Button>
        </div>
      )}
    >
      {data.people.length === 0 ? (
        <p className="text-sm text-muted">No active employees.</p>
      ) : (
        <PlainTable aria-label="Leave allowances" className="[&_table]:min-w-190">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column">Person</th>
              <th scope="col" className="table__column">Unpaid / month</th>
              <th scope="col" className="table__column">Paid / year</th>
              <th scope="col" className="table__column text-right">Unpaid left · {shortMonth(thisMonth)}</th>
              <th scope="col" className="table__column text-right">Unpaid left · {shortMonth(nextMonth)}</th>
              <th scope="col" className="table__column text-right">Paid left · {year}</th>
            </tr>
          </thead>
          <tbody className="table__body">
            {data.people.map(person => (
              <AllowanceRow
                key={person.uid}
                person={person}
                draft={draft[person.uid]}
                onEdit={edit}
                disabled={saving}
              />
            ))}
          </tbody>
        </PlainTable>
      )}

      <p className="text-xs text-muted">
        Paid leave is switched on per person in{' '}
        <Link href="/admin-portal/user-management" prefetch={false} className="text-foreground underline underline-offset-2">
          Employee Registry
        </Link>
        .
      </p>
    </WideSection>
  );
}

/** Memoised: typing in one row must not redraw everyone's fields. */
const AllowanceRow = memo(function AllowanceRow({
  person,
  draft,
  onEdit,
  disabled,
}: {
  person: LeaveAllowanceRow;
  draft: Draft[string] | undefined;
  onEdit: (uid: string, field: 'unpaid' | 'paid', value: string) => void;
  disabled: boolean;
}) {
  const [now, next] = person.balances.unpaid;
  const [year] = person.balances.paid;

  const input = (field: 'unpaid' | 'paid', per: string, custom: boolean) => {
    const value = draft?.[field] ?? String(person.allotment[field]);
    return (
      <div className="flex items-center gap-2">
        <WholeNumberField
          hideLabel
          label={`${person.displayName}: ${field} days per ${per}`}
          value={value}
          error={isWholeDays(value, MAX_ALLOTMENT[field]) ? undefined : `0 to ${MAX_ALLOTMENT[field]}`}
          onChange={v => onEdit(person.uid, field, v)}
          isDisabled={disabled}
        />
        {!custom && <span className="text-xs text-muted">default</span>}
      </div>
    );
  };

  return (
    <tr className="table__row">
      <th scope="row" className="table__cell text-left font-normal">
        <span className="block truncate text-sm font-medium">{person.displayName}</span>
        {person.workEmail && <span className="block truncate text-xs text-muted">{person.workEmail}</span>}
      </th>
      <td className="table__cell">{input('unpaid', 'month', person.allotment.unpaidCustom)}</td>
      <td className="table__cell">
        {person.hasPaidLeave
          ? input('paid', 'year', person.allotment.paidCustom)
          : <span className="text-xs text-muted">No paid leave</span>}
      </td>
      <BalanceCell balance={now} />
      <BalanceCell balance={next} />
      <BalanceCell balance={year} />
    </tr>
  );
});

/** Days left, with what it is made of for anyone who asks. Negative shows as over. */
function BalanceCell({ balance }: { balance: LeaveBalance | undefined }) {
  if (!balance) return <td className="table__cell text-right text-muted">—</td>;
  const detail = `${formatLeavePeriod(balance.period)}: ${describeLeaveBalance(balance)}`;
  return (
    <td className="table__cell text-right tabular-nums" title={detail}>
      <span className={balance.remaining < 0 ? 'text-warning-soft-foreground' : undefined}>{formatRemaining(balance.remaining)}</span>
      {balance.adjustment !== 0 && (
        <span className="ml-1.5 text-xs text-muted">({signedDays(balance.adjustment)})</span>
      )}
      <span className="sr-only"> — {detail}</span>
    </td>
  );
}

function shortMonth(period: string | undefined): string {
  return period ? formatMonthName(period, true) : '';
}
