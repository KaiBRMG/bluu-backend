'use client';

import { memo, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Receipt, Trash2, Undo2 } from 'lucide-react';
import { Alert, Button, Card, Chip, Skeleton, toast } from '@heroui/react';
import {
  AttrChip, BasisTag, FanLabel, GROSS_NOTE, KpiTile, LEDGER_PPV_ATTRIBUTION, LEDGER_TIPS_ATTRIBUTION, ReportSection,
} from '@/components/analytics/analyticsUi';
import { DailySalesChart, SaleKindLegend } from '@/components/analytics/SalesBoard';
import { useAuth } from '@/components/AuthProvider';
import { CreatorChip } from '@/components/creators/CreatorChip';
import { DateRangeField } from '@/components/filters/DateRangeField';
import type { Facet } from '@/components/filters/FacetMenu';
import { FilterBar } from '@/components/filters/FilterBar';
import { Segmented } from '@/components/filters/Segmented';
import { SyncFreshness } from '@/components/onlymonster/SyncFreshness';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useCanOpenFanReports } from '@/hooks/useCanOpenFanReports';
import { ONLYMONSTER_CUTOVER_AT, SALARY_TZ_OFFSET_MINUTES, SALES_CUTOVER_AT } from '@/lib/salary/salaryConstants';
import { currentDayKey, daysInMonth, formatDayLabel, formatDayLabelWithWeekday, toDayKey } from '@/lib/salary/salaryDate';
import { formatUsd, pluralise, signedMoneyClass } from '@/lib/salary/salaryFormat';
import type { SalarySale } from '@/lib/salary/salaryTypes';
import { saleTypeLabel, SOURCE_NAME } from '@/lib/salary/saleTypes';
import { cn } from '@/lib/utils';
import { HintedLabel } from '@/components/Hint';
import { SALARY_DAY_HINT, SaleWhen } from './SalaryClock';
import { SaleHolderNote } from './SaleHolderNote';

/** A source cutover in the salary clock — from the one constant, not retyped. */
function cutoverLabel(at: number): string {
  const local = new Date(at + SALARY_TZ_OFFSET_MINUTES * 60_000);
  const hh = String(local.getUTCHours()).padStart(2, '0');
  const mm = String(local.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} on ${formatDayLabel(toDayKey(at))} ${local.getUTCFullYear()}`;
}

/** Rows drawn before "Show the remaining…": a busy month runs to hundreds of sales. */
const INITIAL_ROWS = 150;

type Kind = 'all' | 'tip' | 'ppv';
const KINDS = [{ value: 'all', label: 'All' }, { value: 'tip', label: 'Tips' }, { value: 'ppv', label: 'PPV' }] as const;

interface Sum {
  gross: number;
  count: number;
}

interface SalesReportResponse {
  sales: SalarySale[];
  names: Record<string, string>;
  totals: { gross: number; net: number; count: number; reversals: number };
  byKind: { tip: Sum & { net: number }; ppv: Sum & { net: number } };
  byCreator: Array<Sum & { creatorId: string | null; name: string }>;
  byType: Array<Sum & { name: string }>;
  byDay: Array<{ day: string; tips: number; ppv: number }>;
  /** Sales inside the agent's approved leave shifts: listed, not paid. Agent view only. */
  excludedForLeave?: { count: number; gross: number };
  transferredAway: SalarySale[];
  transfers: { inGross: number; inCount: number; outGross: number; outCount: number };
  finalized: boolean;
  spansCutover: boolean;
}

interface SalesReportProps {
  month: string;
  userId?: string | null;
  timezone: string;
  /** Restricts the ledger to a single day and shows a way back to the month. */
  day?: string | null;
  onClearDay?: () => void;
  /** A bar in the daily chart was clicked — reuse the page's inspected-day state. */
  onSelectDay?: (day: string) => void;
  /** Payroll only — lets an admin remove an Infloww history row. */
  allowDelete?: boolean;
  onDeleted?: () => void;
  /** After the header's OnlyMonster refresh: the page reloads what sits beside this report (the salary month). */
  onRefreshed?: () => void;
}

const creatorKey = (row: { creatorId: string | null }, name: string) => row.creatorId ?? `name:${name}`;

/**
 * Every individual sale behind a month's figures — **breakdown first**: tips and
 * PPV (each saying how it is attributed), the daily split, where it came from.
 * The ledger follows, because a missing tip is found by narrowing to a day and a
 * creator, and then it is a dispute away.
 *
 * Reversals are shown, not hidden: a refund the agent cannot see is a figure
 * they cannot reconcile.
 *
 * Bluu Backend is the source of truth for sales, so this report can disagree
 * with the source — never silently. A sale held here that the source credits
 * elsewhere carries a `SaleHolderNote` saying why; sales credited to them that
 * are held elsewhere are listed at the foot. A PPV the agent sent while someone
 * else was on shift on that account is not theirs and is not listed.
 *
 * The month is fetched once; the day, the range and every filter narrow it in
 * place, so the breakdown above the ledger stays the month's.
 */
export function SalesReport({
  month, userId, timezone, day = null, onClearDay, onSelectDay, allowDelete = false, onDeleted, onRefreshed,
}: SalesReportProps) {
  const { user } = useAuth();
  const params = new URLSearchParams({ month });
  if (userId) params.set('userId', userId);
  const { data, loading, error, reload } = useAnalytics<SalesReportResponse>(`/api/ca-salary/sales?${params}`);

  if (loading && !data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading sales">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}
        </div>
        <Skeleton className="h-72 rounded-3xl" />
        <Skeleton className="h-80 rounded-3xl" />
      </div>
    );
  }
  if (error && !data) return <LoadError message={error} onRetry={() => reload(true)} />;
  if (!data) return null;

  const ownView = !userId || userId === user?.uid;
  const agent = ownView ? 'you' : 'this agent';
  const { transfers } = data;
  const moved = transfers.inCount + transfers.outCount > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {data.finalized ? <AttrChip>Finalised — figures frozen</AttrChip> : <span />}
        <SyncFreshness onRefreshed={() => { void reload(true); onRefreshed?.(); }} />
      </div>
      {/* A failed refresh keeps the figures and says they are the earlier ones. */}
      {error && <LoadError message={`${error}. The figures below are from the last time this loaded.`} onRetry={() => reload(true)} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiTile
          label="Tips" basis="gross" tip={LEDGER_TIPS_ATTRIBUTION}
          value={formatUsd(data.byKind.tip.gross)}
          meta={`${pluralise(data.byKind.tip.count, 'tip')} · ${formatUsd(data.byKind.tip.net)} net`}
        />
        <KpiTile
          label="PPV" basis="gross" tip={LEDGER_PPV_ATTRIBUTION}
          value={formatUsd(data.byKind.ppv.gross)}
          meta={`${pluralise(data.byKind.ppv.count, 'PPV')} · ${formatUsd(data.byKind.ppv.net)} net`}
        />
        <KpiTile
          label="Total" basis="gross" tip={GROSS_NOTE}
          value={formatUsd(data.totals.gross)}
          meta={`${pluralise(data.totals.count, 'sale')} · ${formatUsd(data.totals.net)} net after the platform's share`}
        />
        <KpiTile
          label="Moved" basis="gross"
          tip="Sales an approved dispute or an admin moved to or from you. A sale credited to the agent on shift by the schedule is not a move. Pay follows Bluu Backend."
          value={moved ? `+${formatUsd(transfers.inGross)} / −${formatUsd(transfers.outGross)}` : '—'}
          meta={moved ? `${transfers.inCount} moved to ${agent} · ${transfers.outCount} moved away` : 'Nothing moved'}
          href={transfers.outCount > 0 ? '#transferred-away' : undefined}
        />
      </div>

      {data.byDay.length > 0 && (
        <ReportSection
          title="Sales by day"
          basis="gross"
          note={`Salary days run midnight to midnight SAST.${onSelectDay ? ' Select a day to see its sales below.' : ''}`}
          action={<SaleKindLegend />}
        >
          <DailySalesChart daily={data.byDay.map(d => ({ day: d.day, tipsGross: d.tips, ppvGross: d.ppv }))} onSelectDay={onSelectDay} />
        </ReportSection>
      )}

      {data.sales.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          <BreakdownList
            title="By creator"
            rows={data.byCreator.map(r => ({
              key: creatorKey(r, r.name),
              label: r.creatorId ? <CreatorChip creatorId={r.creatorId} name={r.name || undefined} size="xs" /> : r.name || '—',
              gross: r.gross,
            }))}
          />
          <BreakdownList title="By type" rows={data.byType.map(r => ({ key: r.name, label: saleTypeLabel(r.name), gross: r.gross }))} />
        </div>
      )}

      {/* Only the agent's own report offers a dispute: an admin reading someone else's has nothing to dispute. */}
      {ownView && (
        <p className="text-sm text-muted">
          If you are missing sales,{' '}
          <Link href="/ca-portal/dashboard" prefetch={false} className="rounded-sm text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-focus">
            dispute
          </Link>{' '}
          them.
        </p>
      )}

      {data.sales.length === 0 ? (
        <PageEmptyState icon={Receipt} title="No sales yet" description="No sales recorded for this month yet." />
      ) : (
        <Ledger
          // The range, search and facets belong to the month they were set in.
          key={`${month}:${userId ?? ''}`}
          data={data}
          month={month}
          day={day}
          onClearDay={onClearDay}
          timezone={timezone}
          viewerUid={userId ?? user?.uid ?? null}
          onDeleted={allowDelete ? () => { void reload(true); onDeleted?.(); } : undefined}
        />
      )}

      {data.transferredAway.length > 0 && (
        <section id="transferred-away" className="flex flex-col gap-3 pt-2" aria-labelledby="transferred-away-title">
          <div>
            <h2 id="transferred-away-title" className="text-base font-medium">Credited to {agent}, held elsewhere</h2>
            <p className="max-w-prose text-sm text-muted">
              Credited to {agent} by the shift schedule, but an approved dispute or an admin moved them. They don&apos;t count
              toward this month — pay follows Bluu Backend.
            </p>
          </div>
          <SalesTable rows={data.transferredAway} names={data.names} timezone={timezone} showSource={false} away />
        </section>
      )}
    </div>
  );
}

// ─── Ledger ──────────────────────────────────────────────────────────

function Ledger({ data, month, day, onClearDay, timezone, viewerUid, onDeleted }: {
  data: SalesReportResponse;
  month: string;
  day: string | null;
  onClearDay?: () => void;
  timezone: string;
  viewerUid: string | null;
  /** Given only where a sale may be removed. */
  onDeleted?: () => void;
}) {
  // Bounded to the month, so a range can't point at rows this view doesn't hold.
  // It defaults to the 1st → today (a past month: the whole of it).
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  const today = currentDayKey();
  const defaultTo = today < monthStart || today > monthEnd ? monthEnd : today;

  const [query, setQuery] = useState('');
  const [creator, setCreator] = useState<string | null>(null);
  const [type, setType] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('all');
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [removing, setRemoving] = useState<SalarySale | null>(null);

  const from = range?.from ?? monthStart;
  const to = range?.to ?? defaultTo;
  const rangeChanged = from !== monthStart || to !== defaultTo;
  const needle = useDeferredValue(query).trim().toLowerCase();

  const { filtered, creators, types } = useMemo(() => {
    const byCreator = new Map<string, number>();
    const byType = new Map<string, number>();
    const rows: SalarySale[] = [];
    for (const sale of data.sales) {
      if (day && sale.day !== day) continue;
      if (sale.day < from || sale.day > to) continue;
      if (kind !== 'all' && sale.kind !== kind) continue;
      if (needle && !sale.fanName.toLowerCase().includes(needle) && !sale.fanId.includes(needle)
        && !sale.creatorName.toLowerCase().includes(needle)) continue;
      const key = creatorKey(sale, sale.creatorName);
      const creatorOk = !creator || key === creator;
      const typeOk = !type || sale.type === type;
      if (typeOk) byCreator.set(key, (byCreator.get(key) ?? 0) + 1);
      if (creatorOk) byType.set(sale.type, (byType.get(sale.type) ?? 0) + 1);
      if (creatorOk && typeOk) rows.push(sale);
    }
    return {
      filtered: rows,
      creators: data.byCreator.map((r): Facet => {
        const value = creatorKey(r, r.name);
        return { value, label: r.name || '—', count: byCreator.get(value) ?? 0 };
      }),
      types: data.byType.map((r): Facet => ({ value: r.name, label: saleTypeLabel(r.name), count: byType.get(r.name) ?? 0 })),
    };
  }, [data, day, from, to, kind, needle, creator, type]);

  const hasFilters = needle !== '' || !!creator || !!type || kind !== 'all' || rangeChanged;
  const clear = () => {
    setQuery('');
    setCreator(null);
    setType(null);
    setKind('all');
    setRange(null);
  };

  // The total is the net of every row, and a reversal is a negative row, so when
  // one is in view the foot says so. Rows during leave count toward neither part.
  const counted = (rows: SalarySale[]) => rows.reduce((sum, sale) => sum + (sale.duringLeave ? 0 : sale.signedGross), 0);
  const reversals = filtered.filter(sale => sale.status === 'reverse');
  const total = counted(filtered);
  const reversed = counted(reversals);
  const inScope = day ? data.sales.filter(s => s.day === day).length : data.sales.length;
  const visible = useMemo(() => (showAll ? filtered : filtered.slice(0, INITIAL_ROWS)), [filtered, showAll]);
  const hidden = filtered.length - visible.length;

  return (
    <section className="flex flex-col gap-4" aria-label="Individual sales">
      {day && (
        <Alert status="accent">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Sales on {formatDayLabelWithWeekday(day)}</Alert.Title>
            <Alert.Description>{SALARY_DAY_HINT}</Alert.Description>
          </Alert.Content>
          {onClearDay && (
            <Button size="sm" variant="secondary" onPress={onClearDay}>
              <Undo2 className="size-3.5" aria-hidden /> Whole month
            </Button>
          )}
        </Alert>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented aria-label="Kind" value={kind} options={KINDS} onChange={setKind} />
          <DateRangeField
            label="Days" hideLabel start={from} end={to} min={monthStart} max={monthEnd}
            onChange={(start, end) => setRange({ from: start, to: end })}
          />
        </div>
        <FilterBar
          searchLabel="Search sales by fan, fan ID or creator"
          placeholder="Search fan, ID or creator"
          query={query}
          onQueryChange={setQuery}
          filters={[
            { key: 'creator', label: 'Creator', facets: creators, selected: creator ? [creator] : [], single: true, onChange: ([v]) => setCreator(v ?? null) },
            { key: 'type', label: 'Type', facets: types, selected: type ? [type] : [], single: true, onChange: ([v]) => setType(v ?? null) },
          ]}
          hasFilters={hasFilters}
          onClearAll={clear}
        />
      </div>

      {filtered.length === 0 ? (
        <PageEmptyState
          icon={Receipt}
          title={hasFilters ? 'Nothing matches these filters' : day ? `No sales on ${formatDayLabelWithWeekday(day)}` : 'No sales in this range'}
          description={hasFilters ? `Clear them to see all ${pluralise(inScope, 'sale')}.` : undefined}
          action={
            hasFilters ? <Button size="sm" variant="secondary" onPress={clear}>Clear filters</Button>
              : day && onClearDay ? <Button size="sm" variant="secondary" onPress={onClearDay}>See the whole month</Button>
              : undefined
          }
        />
      ) : (
        <>
          <SalesTable
            rows={visible}
            names={data.names}
            timezone={timezone}
            showSource={data.spansCutover}
            viewerUid={viewerUid}
            onRemove={onDeleted && setRemoving}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
            <p>
              {hasFilters ? (
                <>Showing {filtered.length} of {pluralise(inScope, 'sale')}</>
              ) : (
                <>
                  {pluralise(filtered.length - reversals.length, 'sale')}
                  {reversals.length > 0 && <> + {pluralise(reversals.length, 'reversal')}</>}
                </>
              )}
              {' · '}<span className="font-medium tabular-nums text-foreground">{formatUsd(total)}</span> gross
              {reversals.length > 0 && <> ({formatUsd(total - reversed)} sold − {formatUsd(Math.abs(reversed))} reversed)</>}
              {!hasFilters && (data.excludedForLeave?.count ?? 0) > 0 && (
                <> · {pluralise(data.excludedForLeave!.count, 'sale')} during leave not counted</>
              )}
            </p>
            {hidden > 0 && (
              <Button size="sm" variant="secondary" onPress={() => setShowAll(true)}>Show the remaining {pluralise(hidden, 'sale')}</Button>
            )}
          </div>
        </>
      )}

      {data.spansCutover && (
        <p className="text-xs text-muted">
          Sales came from Infloww until {cutoverLabel(SALES_CUTOVER_AT)} and from BuddyX until {cutoverLabel(ONLYMONSTER_CUTOVER_AT)} (salary
          time); later sales come from OnlyMonster.
        </p>
      )}

      {onDeleted && <RemoveSale sale={removing} onClose={() => setRemoving(null)} onRemoved={onDeleted} />}
    </section>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────

/** Memoised: typing in the search box must not redraw every sale of the month. */
const SalesTable = memo(function SalesTable({ rows, names, timezone, showSource, away = false, viewerUid = null, onRemove }: {
  rows: SalarySale[];
  names: Record<string, string>;
  timezone: string;
  showSource: boolean;
  /** Sales that left: struck through, and each says where it went. */
  away?: boolean;
  viewerUid?: string | null;
  onRemove?: (sale: SalarySale) => void;
}) {
  // A fan's name opens their report, for anyone who can read Fan Analytics.
  const fanReports = useCanOpenFanReports();
  return (
    <PlainTable aria-label={away ? 'Sales transferred away' : 'Individual sales'} className="[&_table]:min-w-2xl [&_td]:py-2">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column">
            <HintedLabel label="When" hint="In your own timezone. Pay counts each sale on its SAST day, so a late-night sale can show a different date. Hover a time for both." />
          </th>
          <th scope="col" className="table__column">Creator</th>
          <th scope="col" className="table__column">Type</th>
          <th scope="col" className="table__column">Fan</th>
          {/* A column named only by its basis is labelled by the tag alone. */}
          <th scope="col" className="table__column text-right"><BasisTag basis="gross" /></th>
          {onRemove && <th scope="col" className="table__column w-10"><span className="sr-only">Actions</span></th>}
        </tr>
      </thead>
      <tbody className="table__body">
        {rows.map(sale => (
          <tr key={sale.saleId} className="table__row">
            <td className="table__cell whitespace-nowrap tabular-nums text-muted">
              <SaleWhen occurredAt={sale.occurredAt} day={sale.day} timezone={timezone} />
            </td>
            <td className="table__cell">
              {sale.creatorId ? <CreatorChip creatorId={sale.creatorId} name={sale.creatorName || undefined} size="xs" /> : sale.creatorName || '—'}
            </td>
            <td className="table__cell">
              <div className="flex flex-wrap items-center gap-1.5">
                <AttrChip>{saleTypeLabel(sale.type)}</AttrChip>
                {showSource && <AttrChip>{SOURCE_NAME[sale.source]}</AttrChip>}
                {sale.status === 'reverse' && <Chip size="sm" variant="soft" color="danger">Reversed</Chip>}
                {away ? (
                  <span className="inline-flex items-center gap-1 text-xs">
                    <ArrowUpRight className="size-3" aria-hidden />
                    {sale.userId ? `Moved to ${names[sale.userId] ?? 'another agent'}` : 'Unassigned'}
                    {sale.assignment === 'admin' ? ' by an admin' : ' by a dispute'}
                  </span>
                ) : (
                  <>
                    <SaleHolderNote sale={sale} names={names} viewerUid={viewerUid} />
                    {sale.disputeId && <span className="text-xs">Disputed</span>}
                    {sale.duringLeave && (
                      <AttrChip title="Made during an approved leave shift, so it does not count toward pay.">During leave — not counted</AttrChip>
                    )}
                  </>
                )}
              </div>
            </td>
            <td className="table__cell max-w-56">
              <FanLabel name={sale.fanName} fanId={sale.fanId} className="block" linkToReport={fanReports} />
            </td>
            <td className={cn('table__cell whitespace-nowrap text-right tabular-nums', away || sale.duringLeave ? 'text-muted line-through' : signedMoneyClass(sale.signedGross))}>
              {formatUsd(sale.signedGross)}
            </td>
            {onRemove && (
              <td className="table__cell !py-0.5 text-right">
                {/* Synced rows have no delete: a wrongly held one is a dispute. */}
                {sale.source === 'infloww' && (
                  <Button
                    isIconOnly size="sm" variant="ghost" className="text-muted"
                    aria-label={`Remove the ${formatUsd(sale.signedGross)} sale to ${sale.fanName || sale.fanId}`}
                    onPress={() => onRemove(sale)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </PlainTable>
  );
});

function BreakdownList({ title, rows }: { title: string; rows: Array<{ key: string; label: ReactNode; gross: number }> }) {
  const max = Math.max(...rows.map(r => Math.abs(r.gross)), 1);
  return (
    <Card className="gap-3">
      <h2 className="flex items-center gap-1.5 text-base font-medium">{title} <BasisTag basis="gross" /></h2>
      <ul className="flex flex-col gap-1.5">
        {rows.slice(0, 6).map(row => (
          <li key={row.key} className="relative">
            {/* Behind the row, not beside it, so the label keeps its full width. */}
            <span className="absolute inset-y-0 left-0 rounded-md bg-accent-soft" style={{ width: `${(Math.abs(row.gross) / max) * 100}%` }} aria-hidden />
            <span className="relative flex items-center justify-between gap-3 px-2 py-1 text-sm">
              <span className="min-w-0 truncate">{row.label}</span>
              <span className={cn('shrink-0 tabular-nums', signedMoneyClass(row.gross))}>{formatUsd(row.gross)}</span>
            </span>
          </li>
        ))}
      </ul>
      {rows.length > 6 && <p className="px-2 text-xs text-muted">+{rows.length - 6} more</p>}
    </Card>
  );
}

/** Removing an Infloww sale is destructive and changes a payout, so it confirms. */
function RemoveSale({ sale, onClose, onRemoved }: { sale: SalarySale | null; onClose: () => void; onRemoved: () => void }) {
  const authFetch = useAuthFetch();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };
  const remove = async () => {
    if (!sale) return;
    setPending(true);
    setError(null);
    try {
      await authFetch(`/api/ca-salary/sales?saleId=${encodeURIComponent(sale.saleId)}`, { method: 'DELETE' });
      toast.success('Sale removed');
      close();
      onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the sale');
    } finally {
      setPending(false);
    }
  };

  return (
    <ConfirmDialog
      open={!!sale}
      title="Remove this sale?"
      body={
        <>
          <p>
            It stops counting toward the agent&apos;s gross and commission straight away. This can&apos;t be undone — Infloww history is no
            longer imported, so nothing will bring it back.
          </p>
          {error && <p role="alert" className="mt-2 text-danger-soft-foreground">{error}</p>}
        </>
      }
      cancelLabel="Cancel"
      confirmLabel="Remove"
      pending={pending}
      onCancel={close}
      onConfirm={() => void remove()}
    />
  );
}
