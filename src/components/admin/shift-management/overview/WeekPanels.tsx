'use client';

import { memo, useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button, Card, Skeleton, Table } from '@heroui/react';
import { PersonLabel } from '@/components/people/PersonLabel';
import type { AnalyticsData, AnalyticsUserRow } from '@/hooks/useAnalyticsData';
import type { OverviewPerson } from '@/lib/shiftOverview';
import {
  STATUS_ABSENT,
  STATUS_LATE,
  STATUS_ON_TIME,
  formatDateShort,
  formatDuration,
  formatPercent,
} from '../analytics/analyticsTypes';

/**
 * The period half of the Overview: the last seven settled days, from the same
 * nightly rollups the Analytics view reads (one request, shared by both panels).
 * Range-independent on purpose — it answers "how did the team do this week"
 * before anyone picks a filter.
 */

function Stat({ label, value, meta }: { label: string; value: string; meta: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="min-w-0">
        <div className="text-sm">{label}</div>
        <div className="text-xs tabular-nums text-muted">{meta}</div>
      </dt>
      <dd className="shrink-0 text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export const WeekSummary = memo(function WeekSummary({
  data,
  loading,
  error,
  onRetry,
  onOpenAnalytics,
}: {
  data: AnalyticsData | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenAnalytics: () => void;
}) {
  const a = data?.adherence;
  const t = data?.totals;
  const w = data?.wellbeing;
  const maxDay = useMemo(
    () => Math.max(1, ...(a?.byDate ?? []).map(d => d.onTime + d.late + d.absent)),
    [a],
  );

  return (
    <Card role="region" aria-labelledby="week-title">
      <Card.Header>
        <Card.Title id="week-title">Last 7 days</Card.Title>
        {data && (
          <Card.Description className="tabular-nums">
            {formatDateShort(data.range.start)} – {formatDateShort(data.range.end)}
          </Card.Description>
        )}
      </Card.Header>
      <Card.Content>

      {loading ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading the last 7 days">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-9 w-full rounded-xl" />)}
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          <p>The week did not load: {error}</p>
          <Button size="sm" variant="secondary" onPress={onRetry}>Retry</Button>
        </div>
      ) : !data || !t || !a || !w || data.meta.rollupCount === 0 ? (
        <p className="text-sm text-muted">No tracked time in the last 7 days.</p>
      ) : (
        <>
          <dl className="divide-y divide-separator">
            <Stat
              label="Worked"
              value={formatDuration(t.workingSeconds + t.breakSeconds)}
              meta={`${t.activeUserCount} ${t.activeUserCount === 1 ? 'person' : 'people'} · ${t.avgDayWorkingSeconds !== null ? `${formatDuration(t.avgDayWorkingSeconds)} a day each` : 'no full days'}`}
            />
            <Stat
              label="Rostered hours covered"
              value={formatPercent(a.coverageRatio)}
              meta={`${formatDuration(a.workedInShiftSeconds)} of ${formatDuration(a.scheduledSeconds)} scheduled`}
            />
            <div className="py-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt>
                  <div className="text-sm">On time</div>
                  <div className="text-xs tabular-nums text-muted">
                    {a.onTime} on time · {a.late} late · {a.absent} missed
                  </div>
                </dt>
                <dd className="text-base font-semibold tabular-nums">{formatPercent(a.punctuality)}</dd>
              </div>
              {/* One column per day: shifts stacked by outcome. The counts above
                  carry the same facts in text, so colour is never the only route. */}
              <div className="mt-2 flex h-8 items-end gap-1" role="img" aria-label={a.byDate.map(d => `${formatDateShort(d.date)}: ${d.onTime} on time, ${d.late} late, ${d.absent} missed`).join('; ')}>
                {a.byDate.map(d => {
                  const total = d.onTime + d.late + d.absent;
                  return (
                    <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={formatDateShort(d.date)}>
                      {total === 0 ? (
                        <span className="h-px w-full bg-border" />
                      ) : (
                        <div className="flex w-full flex-col-reverse overflow-hidden rounded-xs" style={{ height: `${(total / maxDay) * 100}%` }}>
                          <span style={{ flexGrow: d.onTime, background: STATUS_ON_TIME }} />
                          <span style={{ flexGrow: d.late, background: STATUS_LATE }} />
                          <span style={{ flexGrow: d.absent, background: STATUS_ABSENT }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <Stat
              label="Breaks"
              value={`${w.noBreakDays}`}
              meta={`days worked without one · ${w.usersOverAllowance} over allowance`}
            />
          </dl>
          <p className="mt-1 text-xs text-muted">
            Computed nightly, so it ends yesterday
            {data.meta.provisionalDays > 0 && ` · ${data.meta.provisionalDays} day${data.meta.provisionalDays === 1 ? '' : 's'} still provisional`}
          </p>
        </>
      )}

      </Card.Content>
      <Card.Footer>
        <Button variant="tertiary" size="sm" onPress={onOpenAnalytics}>
          Full analytics <ArrowRight className="size-4" />
        </Button>
      </Card.Footer>
    </Card>
  );
});

/** A person with no rollup in the window: all zeros, no punctuality or activity to speak of. */
function emptyRow(p: OverviewPerson): AnalyticsUserRow {
  return {
    userId: p.uid, displayName: p.displayName, photoURL: p.photoURL,
    workingSeconds: 0, idleSeconds: 0, breakSeconds: 0, activityMean: null,
    focusRatio: null, fragmentationRatio: null, daysWorked: 0, noBreakDays: 0,
    longestFocusBlockSeconds: 0, maxConsecutiveDays: 0, punctuality: null,
    lateCount: 0, absentCount: 0,
  };
}

export const TeamWeek = memo(function TeamWeek({
  data,
  people,
  loading,
  onOpen,
}: {
  data: AnalyticsData | null;
  /** The whole time-tracking roster — a person with no hours still gets a row. */
  people: OverviewPerson[];
  loading: boolean;
  onOpen: (uid: string) => void;
}) {
  // Roster first, so someone who tracked nothing is listed (as zeros) rather than missing;
  // then anyone with data who is not on the roster. A–Z: a known name is found by
  // position .
  const rows = useMemo(() => {
    const stats = new Map((data?.byUser ?? []).map(u => [u.userId, u]));
    const all: AnalyticsUserRow[] = people.map(p => stats.get(p.uid) ?? emptyRow(p));
    const listed = new Set(people.map(p => p.uid));
    for (const u of data?.byUser ?? []) if (!listed.has(u.userId)) all.push(u);
    return all.sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }));
  }, [data, people]);

  return (
    <Card role="region" aria-labelledby="team-title">
      <Card.Header>
        <Card.Title id="team-title">Timesheets, last 7 days</Card.Title>
        <Card.Description>
          {data && <span className="tabular-nums">{rows.length} people · </span>}
          Activity is the share of screenshot intervals with keyboard or mouse input. It measures input, not
          output — reading and calls count as inactive.
        </Card.Description>
      </Card.Header>
      <Card.Content>
        {loading ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading timesheets">
            {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 w-full rounded-xl" />)}
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted">No people to show.</p>
        ) : (
          <Table variant="secondary">
            <Table.ScrollContainer>
              <Table.Content aria-labelledby="team-title" onRowAction={key => onOpen(String(key))}>
                <Table.Header>
                  <Table.Column isRowHeader>Person</Table.Column>
                  <Table.Column>Worked</Table.Column>
                  <Table.Column>Days</Table.Column>
                  <Table.Column>On time</Table.Column>
                  <Table.Column>Late</Table.Column>
                  <Table.Column>Missed</Table.Column>
                  <Table.Column>Days without a break</Table.Column>
                  <Table.Column>Activity</Table.Column>
                </Table.Header>
                <Table.Body>
                  {rows.map(u => (
                    <Table.Row key={u.userId} id={u.userId} className="cursor-pointer tabular-nums">
                      <Table.Cell><PersonLabel name={u.displayName} photoURL={u.photoURL} /></Table.Cell>
                      <Table.Cell>{formatDuration(u.workingSeconds + u.breakSeconds)}</Table.Cell>
                      <Table.Cell>{u.daysWorked}</Table.Cell>
                      <Table.Cell>{formatPercent(u.punctuality)}</Table.Cell>
                      <Table.Cell className={u.lateCount > 0 ? 'text-warning-soft-foreground' : 'text-muted'}>{u.lateCount}</Table.Cell>
                      <Table.Cell className={u.absentCount > 0 ? 'text-danger-soft-foreground' : 'text-muted'}>{u.absentCount}</Table.Cell>
                      <Table.Cell className={u.noBreakDays > 0 ? 'text-warning-soft-foreground' : 'text-muted'}>{u.noBreakDays}</Table.Cell>
                      <Table.Cell>{u.activityMean !== null ? `${Math.round(u.activityMean)}%` : '—'}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        )}
      </Card.Content>
    </Card>
  );
});
