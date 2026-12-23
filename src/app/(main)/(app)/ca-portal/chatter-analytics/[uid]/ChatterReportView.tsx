'use client';

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { KpiTile, ReportSection } from '@/components/analytics/analyticsUi';
import { LoadError } from '@/components/states/LoadError';
import { chatterAnalyticsUrl, useChatterPeriod } from '@/components/analytics/chatterPeriods';
import { FlagList, integrityBasis } from '@/components/analytics/integrityUi';
import { PeriodPicker } from '@/components/analytics/PeriodPicker';
import { DailySalesChart, SaleKindLegend } from '@/components/analytics/SalesBoard';
import { ShiftTimeline } from '@/components/analytics/ShiftTimeline';
import { usePageTitle } from '@/components/frame/PageTitleContext';
import { SyncFreshness } from '@/components/onlymonster/SyncFreshness';
import { PlainTable } from '@/components/tables/PlainTable';
import { useAnalytics } from '@/hooks/useAnalytics';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { formatCount, formatDuration } from '@/lib/analytics/analyticsFormat';
import type { ChatterReport, ReportAccount, ReportShift } from '@/lib/analytics/analyticsTypes';
import { SEQUENTIAL_COLOR } from '@/lib/analytics/chartColors';
import { formatUsd } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

/**
 * One chat agent's report — `/ca-portal/chatter-analytics/[uid]`, `ca-admin`
 * only (the API refuses anyone else; the page inherits Chatter Analytics'
 * permission by path).
 *
 * Reads top to bottom as the question an admin brings to it: what did this
 * agent sell and where do they stand, which accounts and which days it came
 * from, what was flagged, and then every shift with the sales made in it —
 * each opening to its minute-level timeline. Display only: nothing here
 * changes worked time or pay.
 */

/**
 * The client half of the report. `uid` arrives as a prop from the server page
 * (`page.tsx`), never from `useParams()`: under Cache Components this route is
 * partially prerendered, and a client component in the prerendered shell reads
 * the dynamic-param *placeholder* (`%%drp:uid:…%%`), which went to the API as
 * the agent id and produced an empty report for everyone.
 */
export function ReportView({ uid }: { uid: string }) {
  const { period, from, to, picker } = useChatterPeriod();
  const url = chatterAnalyticsUrl(`/api/analytics/chatters/${encodeURIComponent(uid)}`, period, from, to);
  const { data, loading, error, reload } = useAnalytics<ChatterReport>(url);
  // The agent's name is the page title (the frame's header), once it has loaded.
  usePageTitle({ record: data ? (data.name ?? 'Agent report') : loading ? null : 'Agent report' });
  const backHref = chatterAnalyticsUrl('/ca-portal/chatter-analytics', period, from, to) ?? '/ca-portal/chatter-analytics';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={backHref}
          prefetch={false}
          className="inline-flex items-center gap-1 rounded-sm text-sm text-muted outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus"
        >
          <ArrowLeft className="size-4" aria-hidden /> Chatter Analytics
        </Link>
        <PeriodPicker {...picker(data)} />
        <SyncFreshness className="ml-auto" />
      </div>

      {!url ? (
        <p className="text-sm text-muted">The end date must be on or after the start date.</p>
      ) : data ? (
        <ReportBody report={data} />
      ) : error && !loading ? (
        <LoadError message={error} onRetry={() => reload(true)} />
      ) : (
        <ReportSkeleton />
      )}
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the report">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}
      </div>
      <Skeleton className="h-64 rounded-3xl" />
      <Skeleton className="h-72 rounded-3xl" />
    </div>
  );
}

function ReportBody({ report }: { report: ChatterReport }) {
  const { integrity, metrics, onlymonsterCredit } = report;
  const flaggedMinutes = integrity ? integrity.regularMinutes + integrity.modifierOnlyMinutes + integrity.staticMinutes : null;
  const gross = (metrics?.ppvGross ?? 0) + (metrics?.tipsGross ?? 0);
  const hours = report.clockedMs / 3_600_000;
  const anySales = report.daily.some(d => d.ppvGross !== 0 || d.tipsGross !== 0);

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        <KpiTile
          label="Sales"
          basis="gross"
          value={formatUsd(gross)}
          meta={
            <>
              {metrics ? `${formatUsd(metrics.ppvGross)} PPV · ${formatUsd(metrics.tipsGross)} tips` : 'No sales'}
              {/* D13: OnlyMonster's own figure, a lead for an admin, never pay. */}
              {onlymonsterCredit && (
                <span className="block">
                  OnlyMonster attributes {formatUsd(onlymonsterCredit.gross)}{onlymonsterCredit.differs && ' (check the schedule)'}
                </span>
              )}
            </>
          }
        />
        <KpiTile label="Place on the board" value={report.rank ? `#${report.rank.position}` : '—'} meta={report.rank ? `of ${report.rank.of} agents` : undefined} />
        <KpiTile label="Per clocked hour" basis="gross" value={hours >= 1 ? formatUsd(gross / hours) : '—'} meta={`${formatDuration(report.clockedMs)} clocked`} />
        <KpiTile label="Messages" value={formatCount(metrics?.totalMessages ?? null)} meta={metrics?.fansChatted != null ? `${formatCount(metrics.fansChatted)} fans chatted` : undefined} />
        <KpiTile label="Flagged time" value={flaggedMinutes === null ? '—' : formatDuration(flaggedMinutes * 60_000)} meta={integrityBasis(integrity)} />
      </div>

      {anySales && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <ReportSection title="Sales by day" basis="gross" action={<SaleKindLegend />}>
            <DailySalesChart daily={report.daily} />
          </ReportSection>
          <ReportSection title="By account" basis="gross">
            <AccountList accounts={report.accounts} />
          </ReportSection>
        </div>
      )}

      <ReportSection title="What needs a look">
        <FlagList flags={report.flags} withNames={false} cleanLine="Nothing flagged this period." />
        <MonitoringLine report={report} />
      </ReportSection>

      <ReportSection
        title="Shifts"
        note="Newest first, with any session worked outside the schedule. Sales are those made during the shift. Messages count whole hours, so a shift that starts mid-hour reads slightly high."
      >
        <ShiftTable report={report} />
      </ReportSection>
    </>
  );
}

/** Where the agent's money came from: one bar per account on a shared scale, largest first. */
function AccountList({ accounts }: { accounts: ReportAccount[] }) {
  const scale = Math.max(0, ...accounts.map(a => a.gross));
  return (
    <ul className="flex flex-col gap-3">
      {accounts.map(a => (
        <li key={a.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{a.name}</span>
            <span className="shrink-0 font-medium tabular-nums">{formatUsd(a.gross)}</span>
          </div>
          <div className="mt-1 flex items-center gap-3">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-default" aria-hidden>
              <span
                className="block h-full rounded-full"
                style={{ width: scale > 0 ? `${(Math.max(a.gross, 0) / scale) * 100}%` : '0%', background: SEQUENTIAL_COLOR }}
              />
            </span>
            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted">
              {formatCount(a.sales)} {a.sales === 1 ? 'sale' : 'sales'}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Whether the integrity numbers above can be trusted to be complete, said once, plainly. */
function MonitoringLine({ report }: { report: ChatterReport }) {
  const i = report.integrity;
  let text: string | null = null;
  if (!report.inputMonitoring && !i) {
    text = `Input monitoring is off for ${report.name}, so typing rhythm and unchanged screens are not checked. Turn it on in Shift Management → Settings.`;
  } else if (!report.inputMonitoring) {
    text = `Input monitoring is off for ${report.name} now; the figures below are from when it was on.`;
  } else if (i?.inputSource === 'counters' && i.permission === 'denied') {
    text = `${report.name} has not allowed Input Monitoring on their Mac, so typing is read from coarse system counters — a Shift jiggler still shows, a filler key does not.`;
  } else if (!i) {
    text = 'Input monitoring is on, but no monitored screenshot has landed in this period yet. It needs app v0.17.0 and screenshots on.';
  }
  return text ? <p className="text-sm text-muted">{text}</p> : null;
}

function ShiftTable({ report }: { report: ChatterReport }) {
  const { timezone } = useViewerTimezone();
  const [open, setOpen] = useState<number | null>(null);
  const day = useMemo(() => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: timezone }), [timezone]);
  const clock = useMemo(() => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timezone }), [timezone]);

  if (report.shifts.length === 0) {
    return <p className="text-sm text-muted">No shifts or clocked sessions in this period.</p>;
  }

  return (
    <PlainTable aria-label="Shifts" className="[&_table]:min-w-3xl [&_table]:table-fixed">
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column w-72">Shift</th>
          <th scope="col" className="table__column text-right">Clocked</th>
          <th scope="col" className="table__column text-right">Sales (gross)</th>
          <th scope="col" className="table__column text-right">Messages</th>
          <th scope="col" className="table__column text-right">Flagged</th>
        </tr>
      </thead>
      <tbody className="table__body">
        {report.shifts.map((s, i) => {
          const isOpen = open === i;
          return (
            <Fragment key={`${s.startMs}-${i}`}>
              <tr className="table__row">
                <td className="table__cell px-2">
                  <Button
                    variant="ghost"
                    className="h-auto justify-start gap-2 px-2 py-1.5 text-left font-normal"
                    aria-expanded={isOpen}
                    onPress={() => setOpen(isOpen ? null : i)}
                  >
                    <ChevronRight className={cn('size-4 text-muted transition-transform', isOpen && 'rotate-90')} aria-hidden />
                    <span>
                      <span className="block tabular-nums">{day.format(s.startMs)} · {clock.format(s.startMs)}–{clock.format(s.endMs)}</span>
                      <span className="block text-xs text-muted">{shiftKind(s)}</span>
                    </span>
                  </Button>
                </td>
                <td className="table__cell whitespace-nowrap text-right tabular-nums">{formatDuration(s.clockedMs)}</td>
                <td className="table__cell whitespace-nowrap text-right tabular-nums">
                  {s.salesCount === 0 ? (
                    <span className="text-muted">None</span>
                  ) : (
                    <>
                      {formatUsd(s.gross)}
                      <span className="block text-xs text-muted">{s.salesCount} {s.salesCount === 1 ? 'sale' : 'sales'}</span>
                    </>
                  )}
                </td>
                <td className="table__cell whitespace-nowrap text-right tabular-nums">
                  {s.messages === null
                    ? <span className="text-muted" title="No hourly data for this shift. BuddyX’s hourly archive ends 5 Nov 2026.">—</span>
                    : formatCount(s.messages)}
                </td>
                <td className="table__cell whitespace-nowrap text-right tabular-nums">{flaggedCell(s)}</td>
              </tr>
              {isOpen && (
                <tr className="table__row">
                  <td colSpan={5} className="table__cell pb-5">
                    <ShiftTimeline uid={report.uid} startMs={s.startMs} endMs={s.endMs} scheduled={s.scheduled} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </PlainTable>
  );
}

function shiftKind(s: ReportShift): string {
  if (!s.scheduled) return 'Unscheduled session';
  const parts = [s.isOvertime ? 'Overtime shift' : 'Scheduled shift'];
  if (s.accounts > 0) parts.push(`${s.accounts} ${s.accounts === 1 ? 'account' : 'accounts'}`);
  return parts.join(' · ');
}

function flaggedCell(s: ReportShift) {
  const parts: string[] = [];
  if (s.regularMinutes > 0) parts.push(`${s.regularMinutes}m regular`);
  if (s.modifierOnlyMinutes > 0) parts.push(`${s.modifierOnlyMinutes}m modifier`);
  if (s.staticMinutes > 0) parts.push(`${s.staticMinutes}m static`);
  if (parts.length === 0) return <span className="text-muted">{s.monitored ? 'None' : '—'}</span>;
  return <span className="text-warning-soft-foreground">{parts.join(' · ')}</span>;
}
