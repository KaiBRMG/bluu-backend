'use client';

import { useEffect, useMemo, useState } from 'react';
import { RefreshCcw } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { useAnalyticsData } from '@/hooks/useAnalyticsData';
import { useShiftOverview } from '@/hooks/useShiftOverview';
import { STATE_CONFIG } from '@/lib/stateColors';
import {
  deriveAttention,
  LIVE_STATES,
  type LiveState,
  formatClock,
  type LiveSession,
  type OverviewPerson,
} from '@/lib/shiftOverview';
import { presetRange } from '../analytics/analyticsTypes';
import { AttentionQueue } from './AttentionQueue';
import type { PersonSection } from './PersonSheet';
import { TodayTimeline } from './TodayTimeline';
import { TeamWeek, WeekSummary } from './WeekPanels';

/**
 * A minute clock for the derivations that age ("idle for 24m", "not in yet").
 * Once a minute, aligned to the minute — not the 1 Hz tick the docs warn
 * preempts navigation (CLAUDE.md, sidebar hang issue 2).
 */
function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      setNow(Date.now());
      interval = setInterval(() => setNow(Date.now()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => { clearTimeout(timeout); if (interval) clearInterval(interval); };
  }, []);
  return now;
}

/** One array, so the memoised week table is not redrawn by a new empty one. */
const NOBODY: OverviewPerson[] = [];

const WEEK_RANGE = presetRange('7d');

interface ShiftOverviewProps {
  /** The page's single `active_sessions` listener, shared with the person drawer. */
  activeSessions: LiveSession[];
  liveLoading: boolean;
  onOpenPerson: (uid: string, section?: PersonSection, date?: string) => void;
  onOpenAnalytics: () => void;
  onOpenPersonAnalytics: (uid: string) => void;
}

export default function ShiftOverview({ activeSessions, liveLoading, onOpenPerson, onOpenAnalytics, onOpenPersonAnalytics }: ShiftOverviewProps) {
  const now = useMinuteClock();
  const { data, loading, refreshing, error, refresh } = useShiftOverview();
  const week = useAnalyticsData('company', null, WEEK_RANGE.start, WEEK_RANGE.end);

  const people = useMemo(
    () => new Map<string, OverviewPerson>((data?.people ?? []).map(p => [p.uid, p])),
    [data],
  );

  // `useActiveUsers` rows are a structural superset of LiveSession — filter only.
  const live: LiveSession[] = useMemo(
    () => activeSessions.filter(s => people.has(s.userId)),
    [activeSessions, people],
  );

  const items = useMemo(() => (data ? deriveAttention(data, live, now) : []), [data, live, now]);

  const counts = useMemo(() => {
    const byState = Object.fromEntries(LIVE_STATES.map(st => [st, 0])) as Record<LiveState, number>;
    for (const s of live) byState[s.currentState] += 1;
    const todayShifts = (data?.shifts ?? []).filter(
      s => data && s.end > data.todayBounds.start && s.start < data.todayBounds.end,
    );
    const scheduled = new Set(todayShifts.map(s => s.userId)).size;
    const yetToStart = new Set(todayShifts.filter(s => s.start > now).map(s => s.userId)).size;
    return { byState, scheduled, yetToStart };
  }, [live, data, now]);

  const clearContext = `${live.length} clocked in · ${counts.scheduled} scheduled today · no missed shifts or open records since yesterday`;
  const firstLoad = loading || liveLoading;

  return (
    <div className="flex flex-col gap-4">
      {/* The floor in one sentence. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        {firstLoad ? (
          <Skeleton className="h-5 w-96 max-w-full rounded-md" />
        ) : (
          <>
            <span><strong className="font-semibold tabular-nums text-foreground">{live.length}</strong> clocked in</span>
            {LIVE_STATES.filter(state => counts.byState[state] > 0).map(state => (
              <span key={state} className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full" style={{ background: STATE_CONFIG[state].color }} />
                <span className="tabular-nums text-foreground">{counts.byState[state]}</span>
                {STATE_CONFIG[state].label.toLowerCase()}
              </span>
            ))}
            <span>
              <span className="tabular-nums text-foreground">{counts.scheduled}</span> scheduled today
              {counts.yetToStart > 0 && <> · <span className="tabular-nums text-foreground">{counts.yetToStart}</span> still to start</>}
            </span>
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {data && (
            <span className="text-xs tabular-nums">
              Shifts as of {formatClock(data.generatedAt, data.timezone)} · live states update on their own
            </span>
          )}
          <Button variant="ghost" isIconOnly aria-label="Refresh shifts and records" onPress={refresh} isPending={refreshing}>
            <RefreshCcw className={refreshing ? 'size-4 animate-spin' : 'size-4'} />
          </Button>
        </div>
      </div>

      {error && <LoadError message={`Today's shifts and records: ${error}`} onRetry={refresh} />}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* A failed first load has nothing to say; an empty queue would read as "all clear". */}
          {(data || !error) && (
            <>
              <AttentionQueue
                items={items}
                people={people}
                loading={firstLoad}
                clearContext={clearContext}
                onOpen={onOpenPerson}
              />
              <TodayTimeline
                data={data}
                live={live}
                people={people}
                now={now}
                loading={firstLoad}
                onOpen={uid => onOpenPerson(uid, 'timeline', data?.today)}
              />
            </>
          )}
        </div>
        <WeekSummary
          data={week.data}
          loading={week.loading && !week.data}
          error={week.error}
          onRetry={week.refetch}
          onOpenAnalytics={onOpenAnalytics}
        />
      </div>

      <TeamWeek
        data={week.data}
        people={data?.people ?? NOBODY}
        loading={(week.loading && !week.data) || (loading && !data)}
        onOpen={onOpenPersonAnalytics}
      />
    </div>
  );
}
