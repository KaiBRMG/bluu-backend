'use client';

import Link from 'next/link';
import { format } from 'date-fns';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Chip } from '@heroui/react';
import { cn } from '@/lib/utils';
import { BasisTag, LegendSwatch } from '@/components/analytics/analyticsUi';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import { UserAvatar } from '@/components/people/UserAvatar';
import { dayKeyToDate } from '@/components/analytics/PeriodPicker';
import { formatUsd } from '@/lib/salary/salaryFormat';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { formatCount } from '@/lib/analytics/analyticsFormat';
import { SALE_KIND_COLORS } from '@/lib/analytics/chartColors';
import type { ChatterDailyPoint, IntegrityFlag, SalesBoardRow, TeamSales } from '@/lib/analytics/analyticsTypes';

/**
 * The sales board — Chatter Analytics' primary surface. One ranked list, every agent named, ranked by gross; each row
 * draws its PPV + tips as a bar on **one shared scale**, so the gaps between
 * agents read before any figure does. The viewer's own row is the one
 * in the accent colour.
 *
 * Everything here is sales — the row type carries nothing else, because every
 * agent sees every row.
 */

const gross = (r: { ppvGross: number; tipsGross: number }) => r.ppvGross + r.tipsGross;

/** "6 Oct – 12 Oct", or "1 – 30 Sep" inside one month. */
export function formatDayRange(from: string, to: string): string {
  const a = dayKeyToDate(from);
  const b = dayKeyToDate(to);
  if (!a || !b) return `${from} – ${to}`;
  if (from === to) return format(a, 'd MMM');
  return from.slice(0, 7) === to.slice(0, 7) ? `${format(a, 'd')} – ${format(b, 'd MMM')}` : `${format(a, 'd MMM')} – ${format(b, 'd MMM')}`;
}

/**
 * Change against the comparison period, as an arrow and a percentage. Nothing
 * when there is no comparison; "new" when the earlier period was empty, since
 * any growth from zero is infinite and says nothing.
 */
export function ChangeTag({ now, prev, className }: { now: number; prev: number | null; className?: string }) {
  if (prev === null) return null;
  if (prev <= 0) {
    return now > 0 ? <span className={cn('text-muted', className)}>new this period</span> : null;
  }
  const change = (now - prev) / prev;
  const pct = Math.round(Math.abs(change) * 100);
  if (pct === 0) return <span className={cn('text-muted', className)}>level</span>;
  const up = change > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={cn('inline-flex items-center gap-0.5 tabular-nums', up ? 'text-success-soft-foreground' : 'text-warning-soft-foreground', className)}>
      <Icon className="size-3" aria-hidden />
      <span className="sr-only">{up ? 'up' : 'down'}</span>
      {pct}%
    </span>
  );
}

/** PPV then tips, as one bar whose length is `gross ÷ scale`. */
function SplitBar({ ppv, tips, scale, className }: { ppv: number; tips: number; scale: number; className?: string }) {
  const width = (v: number) => (scale > 0 ? `${(Math.max(v, 0) / scale) * 100}%` : '0%');
  return (
    <span
      role="img"
      aria-label={`PPV ${formatUsd(ppv)}, tips ${formatUsd(tips)}`}
      className={cn('flex h-2.5 w-full gap-px overflow-hidden rounded-[3px] bg-default', className)}
    >
      <span className="h-full rounded-l-[3px]" style={{ width: width(ppv), background: SALE_KIND_COLORS.ppv }} />
      <span className="h-full last:rounded-r-[3px]" style={{ width: width(tips), background: SALE_KIND_COLORS.tip }} />
    </span>
  );
}

const SEVERITY_DOT = { high: 'bg-danger', medium: 'bg-warning' } as const;

/** Column template: rank · agent · bar · gross · detail (stacked below 640px). */
const ROW_GRID =
  'grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[2rem_minmax(0,12rem)_minmax(0,1fr)_6.5rem_minmax(0,10rem)]';

export function SalesBoard({
  rows,
  viewerUid,
  flagsByUid,
  hrefFor,
  ratesShown,
}: {
  rows: SalesBoardRow[];
  viewerUid: string | null;
  /** Admin only: a dot beside a name with flags. */
  flagsByUid?: Map<string, IntegrityFlag[]>;
  /** Admin only: the agent's report. Without it, rows are not links. */
  hrefFor?: (uid: string) => string;
  /** False when the range is too long for per-hour rates (they are null). */
  ratesShown: boolean;
}) {
  const linked = rows.filter(r => r.uid);
  const unlinked = rows.filter(r => !r.uid);
  const scale = Math.max(0, ...rows.map(gross));

  if (linked.length === 0 && unlinked.length === 0) {
    return <p className="text-sm text-muted">No sales and nobody rostered in this period.</p>;
  }

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className={cn(ROW_GRID, 'hidden border-b border-separator px-4 py-2.5 text-xs font-medium text-muted sm:grid')} aria-hidden>
        <span className="text-right">#</span>
        <span>Agent</span>
        <SaleKindLegend />
        <span className="inline-flex items-center justify-end gap-1.5">Sales <BasisTag basis="gross" /></span>
        <span>{ratesShown ? 'Per clocked hour' : 'Accounts'}</span>
      </div>
      {/* The legend again for narrow screens, where the header row is hidden. */}
      <div className="flex items-center gap-3 border-b border-separator px-4 py-2.5 text-xs text-muted sm:hidden">
        <SaleKindLegend />
        <BasisTag basis="gross" />
      </div>

      <ol className="space-y-px p-1.5" aria-label="Agents ranked by gross sales">
        {linked.map((row, i) => (
          <BoardRow
            key={row.uid}
            row={row}
            rank={i + 1}
            scale={scale}
            isViewer={row.uid === viewerUid}
            flags={flagsByUid?.get(row.uid!) ?? []}
            href={hrefFor ? hrefFor(row.uid!) : undefined}
            ratesShown={ratesShown}
          />
        ))}
      </ol>

      {unlinked.length > 0 && (
        <div className="border-t border-separator">
          <p className="px-4 pt-3 text-xs text-muted">
            Archived BuddyX chatters linked to no Bluu agent — their sales are BuddyX&apos;s own figures and hold no place.
          </p>
          <ul className="space-y-px p-1.5">
            {unlinked.map(row => (
              <BoardRow key={row.name} row={row} rank={null} scale={scale} isViewer={false} flags={[]} ratesShown={false} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function BoardRow({
  row,
  rank,
  scale,
  isViewer,
  flags,
  href,
  ratesShown,
}: {
  row: SalesBoardRow;
  rank: number | null;
  scale: number;
  isViewer: boolean;
  flags: IntegrityFlag[];
  href?: string;
  ratesShown: boolean;
}) {
  const total = gross(row);
  const salesMade = row.ppvSales + row.tipsCount;
  const severity = flags.some(f => f.severity === 'high') ? 'high' : flags.length > 0 ? 'medium' : null;

  const body = (
    <>
      <span className="order-1 text-right text-xs tabular-nums text-muted">{rank ?? '—'}</span>

      <span className="order-2 flex min-w-0 items-center gap-2">
        <UserAvatar name={row.name} photoURL={row.photoURL} className="size-6 shrink-0 text-[10px]" />
        <span className="truncate text-sm font-medium">{row.name}</span>
        {isViewer && <Chip size="sm" variant="soft" color="accent" className="shrink-0">You</Chip>}
        {severity && (
          <span className="inline-flex shrink-0 items-center" title={`${flags.length} ${flags.length === 1 ? 'flag' : 'flags'} — see What needs a look`}>
            <span className={cn('size-1.5 rounded-full', SEVERITY_DOT[severity])} aria-hidden />
            <span className="sr-only">
              {flags.length} {flags.length === 1 ? 'flag' : 'flags'}, {severity} severity
            </span>
          </span>
        )}
      </span>

      <span className="order-3 text-right sm:order-4">
        <span className={cn('block text-base font-semibold leading-tight tabular-nums', total === 0 && 'text-muted')}>{formatUsd(total)}</span>
        <span className="block text-xs tabular-nums text-muted">
          {salesMade === 0 ? 'no sales' : `${formatCount(salesMade)} ${salesMade === 1 ? 'sale' : 'sales'}`}
        </span>
      </span>

      <SplitBar ppv={row.ppvGross} tips={row.tipsGross} scale={scale} className="order-4 col-span-2 col-start-2 sm:order-3 sm:col-span-1 sm:col-start-auto" />

      <span className="order-5 col-span-2 col-start-2 flex flex-wrap items-baseline gap-x-2 text-xs text-muted sm:col-span-1 sm:col-start-auto sm:block">
        {ratesShown && (
          <span className="tabular-nums text-foreground sm:block">
            {row.grossPerHour !== null ? `${formatUsd(row.grossPerHour)} / h` : row.uid ? 'under 1h clocked' : '—'}
          </span>
        )}
        <span className="inline-flex flex-wrap items-baseline gap-x-2 text-xs">
          {row.accounts > 0 && <span className="tabular-nums">{row.accounts} {row.accounts === 1 ? 'account' : 'accounts'}</span>}
          <ChangeTag now={total} prev={row.prevGross} />
        </span>
      </span>
    </>
  );

  const rowClass = cn(
    ROW_GRID,
    'rounded-xl px-2.5 py-2.5',
    isViewer && 'bg-accent-soft',
  );

  if (href) {
    return (
      <li>
        <Link
          href={href}
          prefetch={false}
          className={cn(
            rowClass,
            'outline-none transition-colors hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus',
          )}
        >
          {body}
        </Link>
      </li>
    );
  }
  return <li className={rowClass}>{body}</li>;
}

/** The key for every PPV + tips bar on these pages. */
export function SaleKindLegend({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-3 text-xs text-muted', className)}>
      <span className="inline-flex items-center gap-1.5"><LegendSwatch color={SALE_KIND_COLORS.ppv} /> PPV</span>
      <span className="inline-flex items-center gap-1.5"><LegendSwatch color={SALE_KIND_COLORS.tip} /> Tips</span>
    </span>
  );
}

/** Gross by day, tips stacked under PPV. Shared by the team band, the agent's own trend and the report. */
export function DailySalesChart({ daily, className, onSelectDay }: {
  daily: Pick<ChatterDailyPoint, 'day' | 'tipsGross' | 'ppvGross'>[];
  className?: string;
  /** A bar was clicked. Offer the same choice in a control too: bars take no keyboard focus. */
  onSelectDay?: (day: string) => void;
}) {
  return (
    <ChartFrame label="Sales per day, PPV and tips, gross" className={cn('h-52', className)}>
      <BarChart
        data={daily}
        margin={{ left: 4, right: 8, top: 8 }}
        className={onSelectDay && 'cursor-pointer'}
        onClick={onSelectDay && (({ activeLabel }) => { if (activeLabel !== undefined) onSelectDay(String(activeLabel)); })}
      >
        <CartesianGrid vertical={false} />
        <XAxis {...AXIS} dataKey="day" minTickGap={12} tickFormatter={(day: string) => String(Number(day.slice(8)))} />
        <YAxis {...AXIS} width={56} tickFormatter={v => `$${formatCount(Number(v))}`} />
        <Tooltip content={props => <ChartTooltip {...props} formatLabel={formatDayLabelWithWeekday} formatValue={formatUsd} />} />
        {/* The surface-coloured stroke is the gap between stacked parts. */}
        <Bar dataKey="tipsGross" name="Tips" stackId="k" fill={SALE_KIND_COLORS.tip} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} />
        <Bar dataKey="ppvGross" name="PPV" stackId="k" fill={SALE_KIND_COLORS.ppv} stroke="var(--surface)" strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

/**
 * The team's money for the period: one figure, how it moved, the split, and
 * the shape of the period by day. Composed as one band, not a row of tiles —
 * the board below is where the agents are.
 */
export function TeamSalesBand({ team }: { team: TeamSales }) {
  const total = gross(team);
  return (
    <Card role="region" aria-labelledby="team-sales" className="grid gap-6 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
      <div className="flex flex-col">
        <h2 id="team-sales" className="flex items-center gap-1.5 text-base font-medium">
          Team sales <BasisTag basis="gross" />
        </h2>
        <p className="mt-3 text-3xl font-semibold leading-none tabular-nums">{formatUsd(total)}</p>
        {team.prev && (
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
            <ChangeTag now={total} prev={team.prev.gross} className="font-medium" />
            <span>
              vs {formatUsd(team.prev.gross)}, {formatDayRange(team.prev.from, team.prev.to)}
            </span>
          </p>
        )}
        <div className="mt-auto pt-5">
          <SplitBar ppv={team.ppvGross} tips={team.tipsGross} scale={Math.max(total, 0)} />
          <dl className="mt-2 flex gap-5 text-xs">
            <div className="flex items-center gap-1.5">
              <LegendSwatch color={SALE_KIND_COLORS.ppv} />
              <dt className="text-muted">PPV</dt>
              <dd className="tabular-nums">{formatUsd(team.ppvGross)}</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <LegendSwatch color={SALE_KIND_COLORS.tip} />
              <dt className="text-muted">Tips</dt>
              <dd className="tabular-nums">{formatUsd(team.tipsGross)}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted">By day</p>
        <DailySalesChart daily={team.daily} className="mt-1 h-44" />
      </div>
    </Card>
  );
}
