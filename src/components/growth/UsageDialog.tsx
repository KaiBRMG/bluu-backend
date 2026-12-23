'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert, Button, Modal, Skeleton } from '@heroui/react';
import { AXIS, ChartFrame, ChartTooltip } from '@/components/charts/Chart';
import { StatTile } from '@/components/charts/StatTile';
import { LoadError } from '@/components/states/LoadError';
import { PlainTable } from '@/components/tables/PlainTable';
import { useApifyUsage } from '@/hooks/useApifyUsage';
import { formatAge } from '@/lib/growth/postMetrics';
import type { ApifyUsageReport } from '@/types/firestore';
import { useSlowNow } from './postUi';

/**
 * What Apify charged, month by month: what it came to, where it went, and which
 * runs did it. Every figure is read from Apify's own records, and a month in
 * progress is shown as spent **so far**, never projected.
 *
 * This only reads. Nothing here may start a run (rule 9d).
 */

// ─── Month arithmetic ────────────────────────────────────────────────

/**
 * Stepped locally rather than with `components/salary/MonthPicker`, which looks
 * identical and is not interchangeable: that control's month boundary is
 * `Africa/Harare` because a salary day is (cross-cutting rule 9f). Runs are
 * bucketed by UTC day in the service, so the picker has to be UTC too — a
 * picker whose "September" is two hours out from the aggregation's is a bug
 * that shows up once a month, at the worst possible moment.
 */
function monthKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

function stepMonth(month: string, by: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

function monthLabel(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

// ─── Money ───────────────────────────────────────────────────────────

/**
 * These amounts span four orders of magnitude — a single refresh is fractions
 * of a cent and a month is a few dollars — so a fixed two decimals would render
 * most of the call log as `$0.00` and make the dialog look broken. Precision
 * follows magnitude, and a genuine zero is the one value allowed to read `$0`:
 * a run that has not finished has not been billed yet, and padding it out to
 * `$0.0000` implies a measurement that has not happened.
 */
function money(usd: number): string {
  if (usd === 0) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  });
}

function formatDayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
  });
}

function formatDuration(secs: number | null): string {
  if (secs === null) return '—';
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

const shortMonth = (month: string) => monthLabel(month).split(' ')[0];
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

// ─── Pieces ──────────────────────────────────────────────────────────

/**
 * Against *the same number of days* into last month, never all of it: 17 days
 * beside a whole month reads as a saving nobody made. No colour: spend moving a
 * few percent is not a status.
 */
function TrendTile({ usage, isCurrent }: { usage: ApifyUsageReport; isCurrent: boolean }) {
  const c = usage.comparison;
  if (!c || c.toDateUsd <= 0) {
    return <StatTile label="Against last month" value="—" hint={c ? 'Nothing billed last month' : 'No record of last month yet'} />;
  }
  const change = Math.round(((usage.totalUsd - c.toDateUsd) / c.toDateUsd) * 100);
  return (
    <StatTile
      label="Against last month"
      value={`${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change)}%`}
      hint={isCurrent
        ? `${money(c.toDateUsd)} by day ${c.dayReached} of ${shortMonth(c.month)}`
        : `${money(c.toDateUsd)} in ${shortMonth(c.month)}`}
    />
  );
}

/** A day nothing ran has no bar and says so, apart from a day that ran and cost nothing. */
function DailySpend({ usage }: { usage: ApifyUsageReport }) {
  const { days, runs } = useMemo(() => {
    const [year, month] = usage.month.split('-').map(Number);
    const byDate = new Map(usage.daily.map((d) => [d.date, d]));
    const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return {
      days: Array.from({ length }, (_, i) => {
        const date = `${usage.month}-${String(i + 1).padStart(2, '0')}`;
        return { date, usd: byDate.get(date)?.usd ?? 0 };
      }),
      runs: new Map(usage.daily.map((d) => [d.date, d.runs])),
    };
  }, [usage]);

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Spend by day (UTC)</h3>
      <ChartFrame label={`Spend per day, ${monthLabel(usage.month)}`} className="h-40">
        <BarChart data={days} margin={{ left: 4, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis {...AXIS} dataKey="date" minTickGap={24} tickFormatter={(d: string) => String(Number(d.slice(8)))} />
          <YAxis {...AXIS} width={52} tickFormatter={money} />
          <Tooltip
            content={(props) => (
              <ChartTooltip
                {...props}
                formatLabel={(d) => `${formatDayMonth(d)} · ${runs.has(d) ? plural(runs.get(d)!, 'run') : 'nothing ran'}`}
                formatValue={money}
              />
            )}
          />
          <Bar dataKey="usd" name="Spend" fill="var(--accent)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartFrame>
    </section>
  );
}

function ActorBreakdown({ usage }: { usage: ApifyUsageReport }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 id="usage-actors" className="text-sm font-medium">Where it went</h3>
      <PlainTable aria-labelledby="usage-actors">
        <thead className="table__header">
          <tr>
            <th scope="col" className="table__column">Actor</th>
            <th scope="col" className="table__column text-right">Runs</th>
            <th scope="col" className="table__column text-right">Failed</th>
            <th scope="col" className="table__column text-right">Cost</th>
            <th scope="col" className="table__column text-right">Share</th>
          </tr>
        </thead>
        <tbody className="table__body">
          {usage.actors.map((actor) => (
            <tr key={actor.actorId} className="table__row">
              <th scope="row" className="table__cell text-left font-normal">
                {actor.label ?? actor.actorName}
                {/* What someone would search the Apify console for. */}
                {actor.label && <span className="block text-xs break-all text-muted">{actor.actorName}</span>}
              </th>
              <td className="table__cell text-right tabular-nums">{actor.runs}</td>
              <td className={`table__cell text-right tabular-nums ${actor.failed > 0 ? 'text-danger-soft-foreground' : 'text-muted'}`}>{actor.failed}</td>
              <td className="table__cell text-right tabular-nums">{money(actor.usd)}</td>
              <td className="table__cell text-right tabular-nums text-muted">
                {usage.totalUsd > 0 ? Math.round((actor.usd / usage.totalUsd) * 100) : 0}%
              </td>
            </tr>
          ))}
        </tbody>
      </PlainTable>
    </section>
  );
}

function statusClass(status: string): string {
  if (status === 'SUCCEEDED') return 'text-muted';
  return status === 'RUNNING' || status === 'READY' ? 'text-accent' : 'text-danger-soft-foreground';
}

function RunLog({ usage }: { usage: ApifyUsageReport }) {
  // The short names the table above has already taught, not sixty-character slugs.
  const labels = new Map(usage.actors.map((a) => [a.actorId, a.label ?? a.actorName]));

  return (
    <section className="flex flex-col gap-3">
      <h3 id="usage-runs" className="text-sm font-medium">
        Latest {plural(usage.recentRuns.length, 'run')} (UTC)
      </h3>
      <PlainTable aria-labelledby="usage-runs">
        <thead className="table__header">
          <tr>
            <th scope="col" className="table__column">Started</th>
            <th scope="col" className="table__column">Actor</th>
            <th scope="col" className="table__column">Status</th>
            <th scope="col" className="table__column text-right">Took</th>
            <th scope="col" className="table__column text-right">Cost</th>
          </tr>
        </thead>
        <tbody className="table__body">
          {usage.recentRuns.map((run) => (
            <tr key={run.id} className="table__row" title={run.actorName}>
              <td className="table__cell whitespace-nowrap tabular-nums">{formatDateTime(run.startedAt)}</td>
              <td className="table__cell">{labels.get(run.actorId) ?? run.actorName}</td>
              <td className={`table__cell ${statusClass(run.status)}`}>{run.status.toLowerCase()}</td>
              <td className="table__cell text-right tabular-nums text-muted">{formatDuration(run.durationSecs)}</td>
              <td className="table__cell text-right tabular-nums">{money(run.usd)}</td>
            </tr>
          ))}
        </tbody>
      </PlainTable>
    </section>
  );
}

/** On the slow clock, so it cannot sit at "just now" while the dialog stays open. */
function SyncedAt({ syncedAt }: { syncedAt: string | null }) {
  const now = useSlowNow();
  return (
    <span className="mr-auto text-xs text-muted">
      {syncedAt ? `Read from Apify ${formatAge(syncedAt, new Date(now))}` : 'Not read yet'}
    </span>
  );
}

// ─── The dialog ──────────────────────────────────────────────────────

/** Mounted only while open, so nothing is fetched until someone asks. */
export function UsageDialog({ onClose }: { onClose: () => void }) {
  const [month, setMonth] = useState(monthKey);
  const { usage, loading, refreshing, error, refresh } = useApifyUsage(month);

  const current = monthKey();
  const previous = stepMonth(month, -1);
  const next = stepMonth(month, 1);

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-4xl">
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Apify usage</Modal.Heading>
            <p className="text-sm text-muted">
              What follower reads and post refreshes cost, from Apify’s own billing records.
            </p>
            <div className="flex items-center gap-1">
              <Button isIconOnly size="sm" variant="ghost" onPress={() => setMonth(previous)} aria-label={`Previous month, ${monthLabel(previous)}`}>
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <span className="min-w-36 text-center text-sm font-medium" aria-live="polite">{monthLabel(month)}</span>
              <Button isIconOnly size="sm" variant="ghost" isDisabled={next > current} onPress={() => setMonth(next)} aria-label={`Next month, ${monthLabel(next)}`}>
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-6 text-foreground">
            {error && <LoadError message={error} onRetry={refresh} />}
            {!usage && !error && (
              <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading usage">
                <div className="grid gap-3 sm:grid-cols-3">
                  {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}
                </div>
                <Skeleton className="h-40 rounded-3xl" />
              </div>
            )}
            {usage && (
              <>
                {usage.staleReason && (
                  <Alert status="warning">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>These figures are from the last successful read</Alert.Title>
                      <Alert.Description>Apify could not be reached. {usage.staleReason}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}

                <div className="grid gap-3 sm:grid-cols-3 [&>*]:bg-surface-secondary">
                  <StatTile
                    label="Billed"
                    value={money(usage.totalUsd)}
                    hint={month === current ? 'So far this month' : 'Month complete'}
                  />
                  <StatTile
                    label="Runs"
                    value={usage.runs.toLocaleString('en-US')}
                    hint={usage.runs === 0 ? 'Nothing ran' : `Across ${plural(usage.actors.length, 'actor')}`}
                  />
                  <TrendTile usage={usage} isCurrent={month === current} />
                </div>

                {/* A billing cycle need not start on the 1st, so this is its own period. */}
                {usage.cycle && (
                  <p className="text-xs text-muted">
                    Apify’s billing cycle, {formatDayMonth(usage.cycle.startAt)} to {formatDayMonth(usage.cycle.endAt)}:{' '}
                    <span className="tabular-nums text-foreground">{money(usage.cycle.creditsUsd)}</span> across the whole
                    account. Much more than the figure above means runs are being started outside this app.
                  </p>
                )}

                {usage.runs === 0 ? (
                  <p className="text-sm text-muted">Nothing ran in {monthLabel(month)}.</p>
                ) : (
                  <>
                    <DailySpend usage={usage} />
                    <ActorBreakdown usage={usage} />
                    {usage.recentRuns.length > 0 && <RunLog usage={usage} />}
                  </>
                )}
              </>
            )}
          </Modal.Body>

          <Modal.Footer className="items-center">
            <SyncedAt syncedAt={usage?.syncedAt ?? null} />
            <Button size="sm" variant="secondary" onPress={refresh} isPending={refreshing} isDisabled={loading}>
              <RefreshCw className="size-4" aria-hidden /> Refresh
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
