'use client';

import { memo, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
// A shift is a line that opens, not a HeroUI button.
import { Button as LineButton } from 'react-aria-components';
import { CreatorAvatar } from '@/components/creators/CreatorChip';
import { UserAvatar } from '@/components/people/UserAvatar';
import { PlainTable } from '@/components/tables/PlainTable';
import type { CalendarPerson, CalendarShift } from '@/hooks/useCaShiftCalendar';
import type { Creator } from '@/lib/campaignTracking';
import { splitShiftAccounts } from '@/lib/salary/shiftAccounts';
import { formatDuration, MINUTE_MS, type AccountWeek, type DayCoverage, type Interval } from '@/lib/shiftCoverage';
import { formatClock } from '@/lib/shiftOverview';
import { cn } from '@/lib/utils';
import { dayLabel } from '@/lib/utils/timezone';

/**
 * The Shift Calendar grid: creators as rows, days as columns — the Shift
 * Management schedule turned around.
 *
 * Each cell lists the agents on that account that day over a 24-hour strip:
 * grey where somebody is on, the warning colour where nobody is. The hours are
 * also written out, because a coloured bar alone says nothing to a screen
 * reader or a colour-blind reader. A gap in the past is neutral — it is
 * history, nothing to act on — so the warning only ever means "still to fill".
 *
 * Lines are grey on purpose: Schedule colours each agent, which across forty
 * creator rows turns into a rainbow. The face identifies them here.
 */

export interface GridRow {
  account: Creator;
  week: AccountWeek;
  /** Uncovered ms still ahead of now (or in the whole week, if it is over). */
  upcomingGapMs: number;
}

interface Props {
  rows: GridRow[];
  weekDays: string[];
  today: string;
  now: number;
  timezone: string;
  people: Map<string, CalendarPerson>;
  viewerUid: string | null;
  canEdit: boolean;
  onAdd: (accountId: string, day: string) => void;
  onOpenShift: (shift: CalendarShift) => void;
}

/** "09:00–17:00", the end of a day read as 24:00 rather than 00:00. */
function span({ start, end }: Interval, tz: string): string {
  const to = formatClock(end, tz);
  return `${formatClock(start, tz)}–${to === '00:00' ? '24:00' : to}`;
}

/** What the line says about when; an open side ('20:30–') runs into the next day or came from the last. */
function whenLabel(shift: CalendarShift, day: DayCoverage, tz: string): string {
  const startsBefore = shift.occurrenceStart < day.dayStart;
  const endsAfter = shift.occurrenceEnd > day.dayEnd;
  if (startsBefore && endsAfter) return 'all day';
  if (startsBefore) return `–${formatClock(shift.occurrenceEnd, tz)}`;
  if (endsAfter) return `${formatClock(shift.occurrenceStart, tz)}–`;
  // On the hour, the minutes only cost the name its room.
  return span({ start: shift.occurrenceStart, end: shift.occurrenceEnd }, tz).replaceAll(':00', '');
}

function CoverageStrip({ day, past }: { day: DayCoverage; past: boolean }) {
  const length = day.dayEnd - day.dayStart;
  const pct = (ms: number) => `${(ms / length) * 100}%`;
  const hasGap = day.gapMs >= MINUTE_MS;
  return (
    <div aria-hidden className={cn('relative h-1 overflow-hidden rounded-full', hasGap && !past ? 'bg-warning' : 'bg-default')}>
      {day.covered.map(iv => (
        <span
          key={iv.start}
          className="absolute inset-y-0 bg-muted"
          style={{ left: pct(iv.start - day.dayStart), width: pct(iv.end - iv.start) }}
        />
      ))}
    </div>
  );
}

interface CellProps {
  account: Creator;
  day: DayCoverage;
  past: boolean;
  tz: string;
  people: Map<string, CalendarPerson>;
  viewerUid: string | null;
  canEdit: boolean;
  onAdd: (accountId: string, day: string) => void;
  onOpenShift: (shift: CalendarShift) => void;
}

const Cell = memo(function Cell({ account, day, past, tz, people, viewerUid, canEdit, onAdd, onOpenShift }: CellProps) {
  const hasGap = day.gapMs >= MINUTE_MS;
  const shifts = day.shifts as CalendarShift[];

  return (
    <td className="table__cell group/cell p-1.5 align-top">
      <div className="flex flex-col gap-1">
        {shifts.map(shift => {
          const name = people.get(shift.userId)?.displayName ?? 'Unknown agent';
          const mine = shift.userId === viewerUid;
          const split = splitShiftAccounts(shift.creatorIds, shift.overtimeCreatorIds);
          const overtime = !!shift.isOvertime || split.isFullyOvertime || split.overtimeIds.includes(account.creatorID);
          const when = whenLabel(shift, day, tz);
          const full = `${name}, ${span({ start: shift.occurrenceStart, end: shift.occurrenceEnd }, tz)}${overtime ? ', overtime' : ''}`;
          const line = cn(
            'flex w-full min-w-0 items-center gap-1 rounded-lg px-1 py-0.5 text-left text-xs',
            mine ? 'bg-accent-soft' : 'bg-default',
          );
          const body = (
            <>
              <UserAvatar name={name} photoURL={people.get(shift.userId)?.photoURL} className="size-4 shrink-0 text-[8px]" />
              <span className={cn('min-w-0 flex-1 truncate', mine && 'font-medium text-accent-soft-foreground')}>
                {mine ? 'You' : name.split(' ')[0]}
              </span>
              {overtime && <span className="shrink-0 font-medium text-warning-soft-foreground">OT</span>}
              <span className="shrink-0 tabular-nums text-muted">{when}</span>
            </>
          );
          return (
            <span key={shift.shiftId + shift.occurrenceStart} title={full} className="block min-w-0">
              {canEdit ? (
                <LineButton
                  aria-label={`Edit shift: ${full}`}
                  onPress={() => onOpenShift(shift)}
                  className={cn(line, 'cursor-pointer outline-none transition-colors hover:bg-default-hover data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus')}
                >
                  {body}
                </LineButton>
              ) : (
                <span className={line}>{body}</span>
              )}
            </span>
          );
        })}

        <CoverageStrip day={day} past={past} />

        <div className="flex min-h-6 items-center justify-between gap-1">
          {hasGap && (
            <span
              title={`Nobody on ${day.gaps.map(gap => span(gap, tz)).join(', ')}`}
              className={cn('text-xs tabular-nums', past ? 'text-muted' : 'text-warning-soft-foreground')}
            >
              {shifts.length === 0 ? 'Nobody on' : `${formatDuration(day.gapMs)} gap`}
            </span>
          )}
          {canEdit && (
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              // Only shows on approach where the day is already covered; focus always reveals it.
              className={cn('ml-auto size-6 min-w-6 text-muted', (!hasGap || past) && 'opacity-0 group-hover/cell:opacity-100 data-[focus-visible]:opacity-100')}
              aria-label={`Add a shift for ${account.stageName} on ${dayLabel(day.day, { weekday: 'long', day: 'numeric', month: 'long' })}`}
              onPress={() => onAdd(account.creatorID, day.day)}
            >
              <Plus className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    </td>
  );
});

export function ShiftCalendarGrid({ rows, weekDays, today, now, timezone, people, viewerUid, canEdit, onAdd, onOpenShift }: Props) {
  const header = useMemo(
    () => weekDays.map(day => ({ day, weekday: dayLabel(day, { weekday: 'short' }), date: dayLabel(day) })),
    [weekDays],
  );

  return (
    <PlainTable
      aria-label={`Shifts by creator, week of ${dayLabel(weekDays[0], { day: 'numeric', month: 'long' })}`}
      className="[&_table]:min-w-284 [&_table]:table-fixed"
    >
      <thead className="table__header">
        <tr>
          <th scope="col" className="table__column sticky left-0 z-10 w-44 bg-surface-secondary">Creator</th>
          {header.map(({ day, weekday, date }) => (
            <th
              key={day}
              scope="col"
              aria-current={day === today ? 'date' : undefined}
              className={cn('table__column', day === today && 'text-accent-soft-foreground')}
            >
              {weekday} <span className="tabular-nums">{date}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="table__body">
        {rows.map(({ account, week, upcomingGapMs }) => (
          <tr key={account.creatorID} className="table__row">
            <th
              scope="row"
              className={cn('table__cell sticky left-0 z-10 bg-surface text-left align-top font-normal', account.isSubAccount && 'pl-7')}
            >
              <div className="flex min-w-0 items-center gap-2">
                <CreatorAvatar creatorId={account.creatorID} className="size-7 text-[11px]" />
                <div className="min-w-0">
                  <div className="truncate text-sm" title={account.stageName}>{account.stageName}</div>
                  {account.isArchived && <div className="text-xs text-muted">Archived</div>}
                  {upcomingGapMs >= MINUTE_MS && (
                    <div className="text-xs tabular-nums text-warning-soft-foreground">{formatDuration(upcomingGapMs)} of gaps</div>
                  )}
                </div>
              </div>
            </th>
            {week.days.map(day => (
              <Cell
                key={day.day}
                account={account}
                day={day}
                past={day.dayEnd <= now}
                tz={timezone}
                people={people}
                viewerUid={viewerUid}
                canEdit={canEdit}
                onAdd={onAdd}
                onOpenShift={onOpenShift}
              />
            ))}
          </tr>
        ))}
      </tbody>
    </PlainTable>
  );
}

export function ShiftCalendarSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading the shift calendar">
      {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
    </div>
  );
}
