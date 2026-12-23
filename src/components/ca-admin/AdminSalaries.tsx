'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronLeft, ChevronRight, Lock, LockOpen, Pencil, TriangleAlert, Users } from 'lucide-react';
import { Alert, Button, Card, Checkbox, Chip, Input, Label, Skeleton, Tabs, TextField, toast } from '@heroui/react';
import { Button as TextButton } from 'react-aria-components';
import { BasisTag } from '@/components/analytics/analyticsUi';
import { StatTile } from '@/components/charts/StatTile';
import { UserAvatar } from '@/components/people/UserAvatar';
import { CommissionLadder } from '@/components/salary/CommissionLadder';
import { MonthPicker } from '@/components/filters/MonthPicker';
import { SalaryDayTable } from '@/components/salary/SalaryDayTable';
import { SalesReport } from '@/components/salary/SalesReport';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { ApiError, useAuthFetch } from '@/hooks/useAuthFetch';
import { useSalaryMonth } from '@/hooks/useSalaryMonth';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { SALARY_HISTORY_START_MONTH } from '@/lib/salary/salaryConstants';
import { formatMonthLabel } from '@/lib/salary/salaryDate';
import { sumMonth } from '@/lib/salary/salaryEngine';
import { formatHours, formatPercent, formatRelative, formatUsd, pluralise } from '@/lib/salary/salaryFormat';
import type { SalaryMonthTotals, SalaryTierProgress } from '@/lib/salary/salaryTypes';
import { cn } from '@/lib/utils';

/**
 * Payroll: every chat agent's month, and one agent's month in detail, switched
 * in page state rather than a route.
 *
 * The roster shows two warnings per agent — days an admin has edited, and days
 * where sales arrived with no shift on record. They are the two ways a month can
 * be quietly wrong, and both are invisible from the totals alone.
 *
 * **The month and the open agent are owned by the page** (ca-salary.md §10), so
 * Overview and Payroll never disagree about the month, Overview can open someone
 * here, and a link can point at one person (`?agent=`).
 *
 * **Closing the month is one action**: every open agent with no unresolved day
 * is finalised through the single-agent route, one after another, so a failure
 * names exactly who was not closed and everything else stands.
 */

interface RosterRow {
  uid: string;
  displayName: string;
  photoURL: string | null;
  workEmail: string | null;
  totals: SalaryMonthTotals | null;
  tier: SalaryTierProgress | null;
  status: 'open' | 'finalized';
  finalizedAt: string | null;
  finalizedByName: string | null;
  overriddenDays: number;
  missingShiftDays: number;
}

interface RosterResponse {
  month: string;
  rows: RosterRow[];
  payrollTotal: number;
  finalizedCount: number;
}

type SortKey = 'name' | 'gross' | 'commission' | 'hours' | 'wage' | 'salary';
type Sort = { key: SortKey; desc: boolean };

const COLUMNS: Array<{
  key: Exclude<SortKey, 'name'>;
  label: string;
  value: (t: SalaryMonthTotals) => number;
  format: (n: number) => string;
  basis?: 'gross';
}> = [
  { key: 'gross', label: 'Sales', basis: 'gross', value: t => t.grossEarnings, format: n => formatUsd(n) },
  { key: 'commission', label: 'Commission', value: t => t.commission, format: n => formatUsd(n) },
  { key: 'hours', label: 'Hours', value: t => t.hours, format: formatHours },
  { key: 'wage', label: 'Hourly pay', value: t => t.wage, format: n => formatUsd(n) },
  { key: 'salary', label: 'Salary', value: t => t.salary, format: n => formatUsd(n) },
];

/** A row with no month yet reads as zeros — the engine's own empty total, not a hand-built one. */
const ZERO_TOTALS = sumMonth([]);

/** Open, with nothing on the roster saying its figures are still wrong. */
const isReady = (row: RosterRow) => row.status === 'open' && row.missingShiftDays === 0;

export default function AdminSalaries({ month, onMonthChange, agentUid, onAgentChange }: {
  month: string;
  onMonthChange: (month: string) => void;
  /** The agent open in detail, owned by the page (`?agent=`). */
  agentUid: string | null;
  onAgentChange: (uid: string | null) => void;
}) {
  const authFetch = useAuthFetch();
  const [response, setResponse] = useState<RosterResponse | null>(null);
  /** The month the last finished read was for; until it is this one, the panel is loading. */
  const [settledMonth, setSettledMonth] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>({ key: 'salary', desc: true });
  const [closeOpen, setCloseOpen] = useState(false);
  // A fresh dialog per opening: last time's exclusions and failures must not
  // carry into a new close.
  const [closeKey, setCloseKey] = useState(0);
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current;
    // Only the latest request may write.
    const settle = (write: () => void) => {
      if (request !== latest.current) return;
      write();
      setSettledMonth(month);
    };
    return (authFetch(`/api/ca-salary/roster?month=${month}`) as Promise<RosterResponse>).then(
      body => settle(() => { setResponse(body); setError(null); }),
      err => settle(() => setError(err instanceof Error ? err.message : 'Could not load payroll')),
    );
  }, [authFetch, month]);

  useEffect(() => {
    void load();
  }, [load]);

  // One month's rows must never sit under another month's heading.
  const data = response?.month === month ? response : null;
  const loading = settledMonth !== month;

  const sortColumn = COLUMNS.find(c => c.key === sort.key);
  const rows = useMemo(() => {
    const list = [...(data?.rows ?? [])];
    list.sort((a, b) => {
      const diff = sortColumn
        ? sortColumn.value(a.totals ?? ZERO_TOTALS) - sortColumn.value(b.totals ?? ZERO_TOTALS)
        : a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
      return sort.desc ? -diff : diff;
    });
    return list;
  }, [data, sortColumn, sort.desc]);

  const ready = rows.filter(isReady);
  const blocked = rows.filter(r => r.status === 'open' && !isReady(r));

  const selectedIndex = agentUid ? rows.findIndex(r => r.uid === agentUid) : -1;
  const selected = selectedIndex >= 0 ? rows[selectedIndex] : null;

  if (agentUid && !data && loading) return <Skeleton className="h-96 w-full rounded-3xl" />;

  if (selected) {
    const step = (by: number) => onAgentChange(rows[selectedIndex + by].uid);
    return (
      <div className="flex flex-col gap-4">
        {/* Outside the keyed detail, so pressing Next again needs no new Tab. */}
        <div className="flex items-center justify-between gap-2">
          <Button size="sm" variant="ghost" className="-ml-2" onPress={() => { onAgentChange(null); void load(); }}>
            <ArrowLeft className="size-3.5" aria-hidden /> All agents
          </Button>
          <div className="flex items-center gap-1 text-sm text-muted">
            <span className="tabular-nums" aria-live="polite">{selectedIndex + 1} of {rows.length}</span>
            <Button isIconOnly size="sm" variant="ghost" isDisabled={selectedIndex === 0} onPress={() => step(-1)} aria-label="Previous agent">
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button isIconOnly size="sm" variant="ghost" isDisabled={selectedIndex === rows.length - 1} onPress={() => step(1)} aria-label="Next agent">
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
        <AgentDetail key={selected.uid} row={selected} month={month} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Payroll</h2>
          <p className="text-sm tabular-nums text-muted">
            {data ? `${formatUsd(data.payrollTotal)} across ${pluralise(data.rows.length, 'agent')}` : 'Every chat agent’s month'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker month={month} onChange={onMonthChange} earliest={SALARY_HISTORY_START_MONTH} />
          {ready.length > 0 && (
            <Button size="sm" onPress={() => { setCloseKey(k => k + 1); setCloseOpen(true); }}>
              <Lock className="size-3.5" aria-hidden /> Finalise {pluralise(ready.length, 'ready agent')}
            </Button>
          )}
        </div>
      </div>

      {/* Refetches keep the table on screen; only a first load shows a skeleton. */}
      {loading && !data && <Skeleton className="h-80 w-full rounded-3xl" />}
      {error && !loading && <LoadError message={error} onRetry={load} />}

      {data && data.rows.length === 0 && (
        <PageEmptyState
          icon={Users}
          title="No chat agents found"
          description="Add users to the CA group in User Management to see them here."
        />
      )}

      {data && data.rows.length > 0 && (
        <>
            {/* Salary is pinned: it is the figure the page is for, so it never scrolls out of sight. */}
            <PlainTable aria-label={`${formatMonthLabel(month)} payroll, sorted by ${sortColumn?.label ?? 'name'}`} className="[&_td]:px-3 [&_th]:px-3">
              <thead className="table__header">
                <tr>
                  <SortHeader label="Agent" sortKey="name" sort={sort} onSort={setSort} />
                  {COLUMNS.map(c => (
                    <SortHeader key={c.key} label={c.label} basis={c.basis} sortKey={c.key} sort={sort} onSort={setSort} className="text-right" pin={c.key === 'salary' ? 'end' : undefined} />
                  ))}
                </tr>
              </thead>
              <tbody className="table__body">
                {rows.map(row => (
                  <tr key={row.uid} className="table__row">
                    <td className="table__cell">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar name={row.displayName} photoURL={row.photoURL} className="size-8 shrink-0 text-xs" />
                        <div className="min-w-0">
                          <TextButton
                            onPress={() => onAgentChange(row.uid)}
                            aria-label={`Open ${row.displayName}'s ${formatMonthLabel(month)} salary`}
                            className="block max-w-36 xl:max-w-72 cursor-pointer truncate rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus"
                          >
                            {row.displayName}
                          </TextButton>
                          <RowFlags row={row} />
                        </div>
                      </div>
                    </td>
                    {COLUMNS.map(c => (
                      <td key={c.key} data-pin={c.key === 'salary' ? 'end' : undefined} className={cn('table__cell whitespace-nowrap text-right tabular-nums', c.key === 'salary' && 'font-medium')}>
                        {c.format(c.value(row.totals ?? ZERO_TOTALS))}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="table__row">
                  <th scope="row" colSpan={5} className="table__cell text-left font-medium">Payroll total</th>
                  <td data-pin="end" className="table__cell text-right text-base font-semibold tabular-nums">{formatUsd(data.payrollTotal)}</td>
                </tr>
              </tbody>
            </PlainTable>

          <p className="text-sm text-muted">
            {data.finalizedCount === data.rows.length
              ? `All ${pluralise(data.rows.length, 'agent')} finalised for ${formatMonthLabel(month)}.`
              : `${data.finalizedCount} of ${data.rows.length} finalised for ${formatMonthLabel(month)}` +
                (blocked.length > 0
                  ? ` · ${pluralise(blocked.length, 'agent')} ${blocked.length === 1 ? 'has' : 'have'} days with sales but no shift to fix first.`
                  : '.')}
          </p>

          <CloseMonthDialog
            key={closeKey}
            open={closeOpen}
            onClose={() => setCloseOpen(false)}
            month={month}
            ready={ready}
            blocked={blocked}
            onDone={load}
          />
        </>
      )}
    </div>
  );
}

function SortHeader({ label, sortKey, sort, onSort, basis, className, pin }: {
  pin?: 'end';
  label: string;
  basis?: 'gross';
  sortKey: SortKey;
  sort: Sort;
  onSort: (next: Sort) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  const Arrow = sort.desc ? ArrowDown : ArrowUp;
  return (
    // aria-sort belongs on the header cell, not the button inside it.
    <th scope="col" data-pin={pin} aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'} className={cn('table__column', className)}>
      <TextButton
        // Names ascend first; figures descend first — the biggest one is what payroll checks.
        onPress={() => onSort({ key: sortKey, desc: active ? !sort.desc : sortKey !== 'name' })}
        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus"
      >
        {label}
        {basis && <BasisTag basis={basis} />}
        {active && <Arrow className="size-3" aria-hidden />}
      </TextButton>
    </th>
  );
}

/** Each flag says what it means as visible or screen-reader text, never only in a tooltip. */
function RowFlags({ row }: { row: RosterRow }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.tier && (
        <span className="text-xs tabular-nums text-muted">
          {formatPercent(row.tier.currentPercent)}<span className="sr-only"> commission</span>
        </span>
      )}
      {row.status === 'finalized' && (
        <Chip size="sm" variant="soft" color="success"><Lock className="size-3" aria-hidden /> Finalised</Chip>
      )}
      {row.overriddenDays > 0 && (
        <Chip size="sm" variant="soft" color="accent"><Pencil className="size-3" aria-hidden /> {row.overriddenDays} edited
          <span className="sr-only"> {row.overriddenDays === 1 ? 'day' : 'days'}, by an administrator</span>
        </Chip>
      )}
      {row.missingShiftDays > 0 && (
        <Chip size="sm" variant="soft" color="warning"><TriangleAlert className="size-3" aria-hidden /> {row.missingShiftDays} no shift
          <span className="sr-only">: {row.missingShiftDays === 1 ? 'day' : 'days'} with sales but no shift on record</span>
        </Chip>
      )}
    </div>
  );
}

/** The optional note both dialogs record on the month. */
function NoteField({ hint, value, onChange, placeholder, isDisabled }: {
  hint: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  isDisabled: boolean;
}) {
  return (
    <TextField fullWidth value={value} onChange={onChange} isDisabled={isDisabled}>
      <Label>Note ({hint})</Label>
      <Input variant="secondary" placeholder={placeholder} />
    </TextField>
  );
}

function CloseMonthDialog({ open, onClose, month, ready, blocked, onDone }: {
  open: boolean;
  onClose: () => void;
  month: string;
  ready: RosterRow[];
  blocked: RosterRow[];
  onDone: () => Promise<void>;
}) {
  const authFetch = useAuthFetch();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<Array<{ uid: string; name: string; message: string }>>([]);

  // Derived against the rows on screen: an agent who stopped being ready since
  // the dialog opened must not be finalised by a stale tick.
  const included = ready.filter(r => !excluded.has(r.uid));
  const total = included.reduce((sum, r) => sum + (r.totals?.salary ?? 0), 0);
  const busy = progress !== null;

  const toggle = (uid: string, on: boolean) => setExcluded(prev => {
    const next = new Set(prev);
    if (on) next.delete(uid);
    else next.add(uid);
    return next;
  });

  async function run() {
    const failed: typeof failures = [];
    setFailures([]);
    setProgress({ done: 0, total: included.length });
    for (const [index, row] of included.entries()) {
      try {
        await authFetch('/api/ca-salary/finalize', {
          method: 'POST',
          body: JSON.stringify({ userId: row.uid, month, action: 'finalize', reason: note.trim() || undefined }),
        });
      } catch (err) {
        failed.push({
          uid: row.uid,
          name: row.displayName,
          message: err instanceof ApiError ? err.message : 'Could not reach the server',
        });
      }
      setProgress({ done: index + 1, total: included.length });
    }
    setProgress(null);
    void onDone();

    const closed = included.length - failed.length;
    if (failed.length === 0) {
      toast.success(`${pluralise(closed, 'agent')} finalised for ${formatMonthLabel(month)}`, {
        description: 'Each has been told their pay is final.',
      });
      onClose();
    } else {
      // Stay open on a partial failure: the dialog is where the names are.
      setFailures(failed);
      toast.danger(`${pluralise(failed.length, 'agent')} not finalised`, {
        description: closed > 0 ? `${pluralise(closed, 'agent')} finalised.` : undefined,
      });
    }
  }

  return (
    <ConfirmDialog
      open={open}
      size="md"
      status="accent"
      confirmVariant="primary"
      title={`Finalise ${formatMonthLabel(month)}`}
      cancelLabel="Cancel"
      confirmLabel={progress
        ? `Finalising ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
        : `Finalise ${pluralise(included.length, 'agent')}`}
      pending={busy}
      confirmDisabled={included.length === 0}
      onCancel={onClose}
      onConfirm={() => void run()}
      body={
        <div className="flex flex-col gap-4">
          <p>
            Each agent&apos;s month freezes at the figure shown. Later sales for them are refused, no figure can be
            edited, and each agent is notified that their pay is final.
          </p>

          <div role="group" aria-labelledby="close-ready" className="flex flex-col gap-1.5">
            <p id="close-ready" className="text-sm font-medium text-foreground">
              Ready: {pluralise(included.length, 'agent')}, <span className="tabular-nums">{formatUsd(total)}</span>
            </p>
            <ul className="max-h-56 divide-y divide-separator overflow-y-auto rounded-2xl bg-surface-secondary px-3">
              {ready.map(row => (
                <li key={row.uid} className="flex items-center gap-3 py-2 text-foreground">
                  <Checkbox
                    className="min-w-0 flex-1"
                    isSelected={!excluded.has(row.uid)}
                    onChange={on => toggle(row.uid, on)}
                    isDisabled={busy}
                  >
                    <Checkbox.Content className="w-full min-w-0">
                      <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                      <span className="min-w-0 truncate">{row.displayName}</span>
                    </Checkbox.Content>
                  </Checkbox>
                  <span className="tabular-nums">{formatUsd(row.totals?.salary ?? 0)}</span>
                </li>
              ))}
            </ul>
          </div>

          {blocked.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium text-foreground">Held back: fix these first</p>
              <ul className="flex flex-col gap-1">
                {blocked.map(row => (
                  <li key={row.uid} className="flex min-w-0 items-center gap-2">
                    <TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden />
                    <span className="truncate text-foreground">{row.displayName}</span>
                    <span className="shrink-0 text-xs">{pluralise(row.missingShiftDays, 'day')} with sales but no shift</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <NoteField hint="optional, recorded on each month" value={note} onChange={setNote} placeholder="Signed off by finance" isDisabled={busy} />

          {failures.length > 0 && (
            <ul role="alert" className="flex flex-col gap-1 text-danger-soft-foreground">
              {failures.map(f => <li key={f.uid}>{f.name}: {f.message}</li>)}
            </ul>
          )}
        </div>
      }
    />
  );
}

function AgentDetail({ row, month }: { row: RosterRow; month: string }) {
  const { data, loading, error, applyServerMonth, refetch } = useSalaryMonth(month, row.uid);
  const { timezone } = useViewerTimezone();
  const [inspectedDay, setInspectedDay] = useState<string | null>(null);
  const [tab, setTab] = useState('daily');

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar name={row.displayName} photoURL={row.photoURL} className="size-10 shrink-0 text-sm" />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{row.displayName}</h2>
            <p className="text-sm text-muted">{formatMonthLabel(month)}</p>
          </div>
        </div>
        {data && <FinaliseControl userId={row.uid} month={month} status={data.status} salary={data.totals.salary} onDone={refetch} />}
      </div>

      {loading && <Skeleton className="h-96 w-full rounded-3xl" />}
      {error && !loading && <LoadError message={error} onRetry={refetch} />}

      {data && !loading && (
        <>
          {data.status === 'finalized' && (
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>
                  Finalised{data.finalizedByName ? ` by ${data.finalizedByName}` : ''} {formatRelative(data.finalizedAt)}
                </Alert.Title>
                <Alert.Description>These figures are frozen. Reopen the month to change anything.</Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
            {COLUMNS.map(c => (
              <StatTile
                key={c.key}
                label={<>{c.label}{c.basis && <BasisTag basis={c.basis} />}</>}
                value={c.format(c.value(data.totals))}
              />
            ))}
          </div>
          <Card>
            <CommissionLadder tier={data.tier} config={data.config} cumulativeGross={data.totals.grossEarnings} />
          </Card>

          <Tabs selectedKey={tab} onSelectionChange={key => setTab(String(key))}>
            <Tabs.ListContainer className="w-fit">
              <Tabs.List aria-label="Salary views">
                <Tabs.Tab id="daily" className="whitespace-nowrap">Daily breakdown<Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="sales" className="whitespace-nowrap" data-salary-tab="sales">Sales report<Tabs.Indicator /></Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>

            <Tabs.Panel id="daily" className="flex flex-col gap-3 pt-4">
              <SalaryDayTable
                month={data}
                editable
                userId={row.uid}
                onMonthChange={applyServerMonth}
                onInspectDay={day => {
                  setInspectedDay(day);
                  setTab('sales');
                  // The date pressed goes away with this panel; hand focus to the tab it leads to.
                  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-salary-tab="sales"]')?.focus());
                }}
              />
              <p className="max-w-prose text-sm text-muted">
                {data.status === 'finalized'
                  ? 'Reopen the month to edit these figures.'
                  : 'Select any figure to override it. Edits survive a re-import and can be reverted to the calculated value.'}
              </p>
            </Tabs.Panel>

            <Tabs.Panel id="sales" className="pt-4">
              <SalesReport
                month={month}
                userId={row.uid}
                timezone={timezone}
                day={inspectedDay}
                onClearDay={() => setInspectedDay(null)}
                onSelectDay={setInspectedDay}
                allowDelete={data.status !== 'finalized'}
                onDeleted={refetch}
                onRefreshed={() => void refetch()}
              />
            </Tabs.Panel>
          </Tabs>
        </>
      )}
    </>
  );
}

/**
 * Finalising freezes a month for payout; reopening puts it back in play. Both
 * confirm and state the consequence: finalising refuses late sales and tells the
 * agent their pay is final (`salaryFinalized`); reopening is silent, so the admin
 * is told to say so themselves.
 */
function FinaliseControl({ userId, month, status, salary, onDone }: {
  userId: string;
  month: string;
  status: 'open' | 'finalized';
  salary: number;
  onDone: () => Promise<void>;
}) {
  const authFetch = useAuthFetch();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finalising = status === 'open';
  const Icon = finalising ? Lock : LockOpen;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await authFetch('/api/ca-salary/finalize', {
        method: 'POST',
        body: JSON.stringify({ userId, month, action: finalising ? 'finalize' : 'reopen', reason: reason.trim() || undefined }),
      });
      setOpen(false);
      setReason('');
      if (finalising) toast.success('Month finalised', { description: 'The agent has been told their pay is final.' });
      else toast.success('Month reopened');
      void onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant={finalising ? 'primary' : 'secondary'} onPress={() => { setError(null); setOpen(true); }}>
        <Icon className="size-3.5" aria-hidden /> {finalising ? 'Finalise month' : 'Reopen month'}
      </Button>
      <ConfirmDialog
        open={open}
        status={finalising ? 'accent' : 'warning'}
        confirmVariant="primary"
        title={`${finalising ? 'Finalise' : 'Reopen'} ${formatMonthLabel(month)}?`}
        cancelLabel="Cancel"
        confirmLabel={finalising ? 'Finalise' : 'Reopen'}
        pending={busy}
        onCancel={() => setOpen(false)}
        onConfirm={() => void submit()}
        body={
          <div className="flex flex-col gap-4">
            {finalising ? (
              <p>
                The month freezes at <span className="font-semibold tabular-nums text-foreground">{formatUsd(salary)}</span>.
                Later sales for this agent and month will be refused and no figure can be edited. The agent is notified
                that their pay is final.
              </p>
            ) : (
              <p>
                Figures go back to being recalculated from sales and shifts. What was paid stays on record. The agent is
                not notified automatically, so tell them their figures may change.
              </p>
            )}
            <NoteField
              hint="optional"
              value={reason}
              onChange={setReason}
              placeholder={finalising ? 'Signed off by finance' : 'Late correction from the sales export'}
              isDisabled={busy}
            />
            {error && <p role="alert" className="text-danger-soft-foreground">{error}</p>}
          </div>
        }
      />
    </>
  );
}
