'use client';

import { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { CalendarCheck, CalendarOff, RefreshCcw } from 'lucide-react';
import { Button, Switch, toast } from '@heroui/react';
import type { ShiftDraft } from '@/components/admin/shift-management/ShiftEditor';
import { useAuth } from '@/components/AuthProvider';
import { ShiftCalendarGrid, ShiftCalendarSkeleton, type GridRow } from '@/components/ca-shift-calendar/ShiftCalendarGrid';
import { WeekNav } from '@/components/filters/WeekNav';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useCaShiftCalendar, type CalendarPerson, type CalendarShift } from '@/hooks/useCaShiftCalendar';
import { useAssignableAccounts, useCreatorMap, useCreatorsStatus, useRefreshCreators } from '@/hooks/useCreators';
import { useMinuteClock } from '@/hooks/useMinuteClock';
import { getMondayOfWeek, todayStr, type ShiftUser } from '@/hooks/useShifts';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import type { Creator } from '@/lib/campaignTracking';
import { computeAccountWeek, formatDuration, indexShiftsByAccount, localDayStartMs, MINUTE_MS } from '@/lib/shiftCoverage';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import { addCalendarDays } from '@/lib/utils/timezone';

// Editors only — readers never download the dialog.
const ShiftEditor = dynamic(() => import('@/components/admin/shift-management/ShiftEditor').then(m => m.ShiftEditor));

/**
 * Shift Calendar — `/ca-portal/shift-calendar`.
 *
 * The Shift Management schedule with the axes swapped: creators (and their
 * sub-accounts) down the side, the week across. Same shifts, same roster
 * service; see `/api/ca-shift-calendar`. Agents read it; `shift-management`
 * holders also create and edit from it through the shared shift form.
 *
 * Display only — coverage here never feeds pay (ca-salary.md §14).
 */
export default function ShiftCalendarPage() {
  const { user } = useAuth();
  const { timezone } = useViewerTimezone();
  const now = useMinuteClock();
  const today = todayStr(timezone);
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(today));
  const [gapsOnly, setGapsOnly] = useState(false);
  const [draft, setDraft] = useState<ShiftDraft | null>(null);

  const { loaded, canEdit, shifts, users, loading, error, refetch, createShift, updateShift, deleteShift } = useCaShiftCalendar(weekStart);
  const accounts = useAssignableAccounts();
  const accountIndex = useCreatorMap();
  const accountsStatus = useCreatorsStatus();
  const refreshAccounts = useRefreshCreators();

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i)), [weekStart]);
  const weekIsOver = localDayStartMs(addCalendarDays(weekStart, 7), timezone) <= now;

  const people = useMemo(() => new Map<string, CalendarPerson>(users.map(u => [u.uid, u])), [users]);

  const weeks = useMemo(() => {
    const byAccount = indexShiftsByAccount(shifts);

    // Every active account, plus an archived one that still holds a shift this
    // week — dropping it would hide hours somebody is paid for.
    const list: Creator[] = [...accounts];
    const seen = new Set(list.map(a => a.creatorID));
    for (const id of byAccount.keys()) {
      const hit = accountIndex.get(id);
      if (hit && !seen.has(id)) { list.push(hit); seen.add(id); }
    }
    return list.map(account => ({
      account,
      week: computeAccountWeek(account.creatorID, byAccount.get(account.creatorID) ?? [], weekDays, timezone),
    }));
  }, [accounts, accountIndex, shifts, weekDays, timezone]);

  const rows: GridRow[] = useMemo(() => {
    // A week that is over has nothing left to fill; report its gaps whole.
    const from = weekIsOver ? 0 : now;
    return weeks.map(({ account, week }) => {
      let upcomingGapMs = 0;
      for (const d of week.days) {
        for (const g of d.gaps) upcomingGapMs += Math.max(0, g.end - Math.max(g.start, from));
      }
      return { account, week, upcomingGapMs };
    });
  }, [weeks, weekIsOver, now]);

  const uncovered = useMemo(() => rows.filter(r => r.upcomingGapMs >= MINUTE_MS), [rows]);
  const visibleRows = gapsOnly ? uncovered : rows;

  const onAdd = useCallback((creatorId: string, date: string) => setDraft({ creatorId, date }), []);
  // `canEdit` is what makes the full occurrence, and so this cast, true.
  const onOpenShift = useCallback((shift: CalendarShift) => setDraft({ shift: shift as unknown as ExpandedShift }), []);

  // The routes need the shift's owner to refresh that agent's own calendar.
  const ownerId = draft && 'shift' in draft ? draft.shift.userId : '';
  const writes = useMemo(() => ({
    createShift: async (payload: Parameters<typeof createShift>[0]) => {
      await createShift(payload);
      toast.success('Shift created');
    },
    updateShift: async (shiftId: string, payload: Parameters<typeof updateShift>[1]) => {
      await updateShift(shiftId, payload, ownerId);
      toast.success('Shift updated');
    },
    deleteShift: async (shiftId: string, mode: 'single' | 'future' | 'series', overrideDate?: string) => {
      await deleteShift(shiftId, mode, ownerId, overrideDate);
      toast.success('Shift deleted');
    },
  }), [createShift, updateShift, deleteShift, ownerId]);

  const period = weekStart === getMondayOfWeek(today) ? 'for the rest of this week' : 'in this week';
  const accountsFailed = accountsStatus === 'failed';
  const ready = loaded && accountsStatus === 'ready';

  let body = null;
  if (accountsFailed) {
    body = <LoadError message="Could not load the creator accounts." onRetry={refreshAccounts} />;
  } else if (!ready) {
    body = error ? null : <ShiftCalendarSkeleton />; // the error itself is shown above
  } else if (visibleRows.length > 0) {
    body = (
      <ShiftCalendarGrid
        rows={visibleRows}
        weekDays={weekDays}
        today={today}
        now={now}
        timezone={timezone}
        people={people}
        viewerUid={user?.uid ?? null}
        canEdit={canEdit}
        onAdd={onAdd}
        onOpenShift={onOpenShift}
      />
    );
  } else if (rows.length === 0) {
    body = <PageEmptyState icon={CalendarOff} title="No creator accounts yet" description="Accounts appear here once they are added in Creator Management." />;
  } else {
    body = (
      <PageEmptyState
        icon={CalendarCheck}
        title={`No account has gaps ${period}`}
        action={<Button variant="secondary" onPress={() => setGapsOnly(false)}>Show all accounts</Button>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <WeekNav weekStart={weekStart} today={today} onChange={setWeekStart} />
        <Switch isSelected={gapsOnly} onChange={setGapsOnly}>
          <Switch.Content>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            Only accounts with gaps
          </Switch.Content>
        </Switch>
        <Button isIconOnly variant="ghost" className="ml-auto" aria-label="Refresh the calendar" isPending={loading} onPress={() => void refetch()}>
          <RefreshCcw className="size-4" />
        </Button>
      </div>

      {error && <LoadError message={error} onRetry={refetch} />}

      {ready && rows.length > 0 && (
        <p role="status" className="text-sm text-muted">
          {uncovered.length > 0 ? (
            <>
              <span className="font-medium tabular-nums text-foreground">
                {uncovered.length} {uncovered.length === 1 ? 'account has' : 'accounts have'} uncovered hours
              </span>{' '}
              {period}
              <span className="tabular-nums"> · {formatDuration(uncovered.reduce((sum, r) => sum + r.upcomingGapMs, 0))} in total</span>
            </>
          ) : (
            `No gaps ${period}.`
          )}
        </p>
      )}

      {body}

      {canEdit && draft && (
        <ShiftEditor draft={draft} users={users as ShiftUser[]} timezone={timezone} week={writes} onClose={() => setDraft(null)} />
      )}
    </div>
  );
}
