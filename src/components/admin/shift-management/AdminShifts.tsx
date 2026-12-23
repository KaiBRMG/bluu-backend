'use client';

import { useMemo, useState } from 'react';
import { CalendarOff, ChevronDown, ChevronLeft, ChevronRight, Plus, RefreshCcw } from 'lucide-react';
import { parseDate } from '@internationalized/date';
import { Button, Calendar, Popover, Skeleton, Switch } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { PersonLabel } from '@/components/people/PersonLabel';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { CalendarBody } from '@/components/states/CalendarBody';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { useShifts, getMondayOfWeek, todayStr } from '@/hooks/useShifts';
import type { CreateShiftPayload, UpdateShiftPayload } from '@/hooks/useShifts';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { rosterGaps, type Interval } from '@/lib/shiftCoverage';
import { formatClock } from '@/lib/shiftOverview';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import { addCalendarDays, toLocalDateStr } from '@/lib/utils/timezone';
import ShiftCard from './ShiftCard';
import ShiftModal from './ShiftModal';

const DAY_MS = 24 * 60 * 60 * 1000;

/** An absent `userId` leaves the employee to be chosen in the form. */
type ModalState =
  | { mode: 'create'; userId?: string; date: string }
  | { mode: 'edit'; shift: ExpandedShift };

function dayLabel(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}

const weekday = (day: string) => dayLabel(day, { weekday: 'short' });

/** A week of everyone's shifts: people down the side, days across. */
export default function AdminShifts({ onOpenPerson }: { onOpenPerson: (uid: string) => void }) {
  const { timezone } = useViewerTimezone();
  const today = todayStr(timezone);
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(today));
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [group, setGroup] = useState('all');
  const [showUnscheduled, setShowUnscheduled] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);

  const { shifts, users, loading, error, refetch, createShift, updateShift, deleteShift } = useShifts(weekStart);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i)), [weekStart]);

  const groups = useMemo(
    () => [...new Set(users.flatMap(u => u.groups))].filter(g => g !== 'unassigned').sort(),
    [users],
  );

  const inGroup = useMemo(() => users.filter(u => group === 'all' || u.groups.includes(group)), [users, group]);

  const rows = useMemo(() => {
    const scheduled = new Set(shifts.map(s => s.userId));
    return inGroup
      .filter(u => showUnscheduled || scheduled.has(u.uid))
      .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
  }, [inGroup, shifts, showUnscheduled]);

  // Keyed by the viewer's own day, so a shift sits in the column they read it in.
  const cells = useMemo(() => {
    const map = new Map<string, ExpandedShift[]>();
    for (const shift of shifts) {
      const key = `${shift.userId}:${toLocalDateStr(shift.occurrenceStart, timezone)}`;
      map.set(key, [...(map.get(key) ?? []), shift]);
    }
    return map;
  }, [shifts, timezone]);

  const gaps = useMemo(() => {
    const uids = new Set(inGroup.map(u => u.uid));
    const loadedFrom = Date.parse(`${weekStart}T00:00:00Z`);
    return rosterGaps(
      shifts.filter(s => uids.has(s.userId)),
      weekDays,
      timezone,
      { start: loadedFrom, end: loadedFrom + 7 * DAY_MS },
    );
  }, [inGroup, shifts, weekDays, weekStart, timezone]);

  let body;
  if (error) {
    body = <LoadError message={error} onRetry={refetch} />;
  } else if (loading && users.length === 0) { // a reload after a save keeps the grid up
    body = (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading the schedule">
        {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
      </div>
    );
  } else if (rows.length === 0) {
    const filtered = group !== 'all';
    body = (
      <PageEmptyState
        icon={CalendarOff}
        title={filtered ? `Nobody in ${group} has a shift this week` : 'No shifts this week'}
        description="Show unscheduled people to add one from the grid."
        action={
          <>
            <Button variant="secondary" onPress={() => setShowUnscheduled(true)}>Show unscheduled</Button>
            {filtered && <Button variant="tertiary" onPress={() => setGroup('all')}>Clear filters</Button>}
          </>
        }
      />
    );
  } else {
    body = (
      <>
        <PlainTable aria-label={`Shifts, week of ${dayLabel(weekStart, { day: 'numeric', month: 'long' })}`} className="[&_table]:min-w-272 [&_table]:table-fixed">
          <thead className="table__header">
            <tr>
              <th scope="col" className="table__column sticky left-0 z-10 w-44 bg-surface-secondary">Person</th>
              {weekDays.map(day => (
                <th
                  key={day}
                  scope="col"
                  aria-current={day === today ? 'date' : undefined}
                  className={`table__column ${day === today ? 'text-accent-soft-foreground' : ''}`}
                >
                  {weekday(day)} <span className="tabular-nums">{dayLabel(day, { day: 'numeric', month: 'short' })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="table__body">
            {rows.map(user => (
              <tr key={user.uid} className="table__row">
                <th scope="row" className="table__cell sticky left-0 z-10 bg-surface px-2 text-left align-top font-normal">
                  <Button
                    variant="ghost"
                    className="w-full justify-start px-2 font-normal"
                    aria-label={`Open ${user.displayName}`}
                    onPress={() => onOpenPerson(user.uid)}
                  >
                    <PersonLabel name={user.displayName} photoURL={user.photoURL} />
                  </Button>
                </th>
                {weekDays.map(day => {
                  const dayShifts = cells.get(`${user.uid}:${day}`) ?? [];
                  return (
                    <td key={day} className="table__cell group/cell p-1 align-top">
                      <div className="flex flex-col gap-1">
                        {dayShifts.map(shift => (
                          <ShiftCard
                            key={shift.shiftId + shift.occurrenceStart}
                            shift={shift}
                            user={user}
                            viewerTimezone={timezone}
                            onPress={() => setModal({ mode: 'edit', shift })}
                            onLeaveAction={refetch}
                          />
                        ))}
                        <Button
                          variant="ghost"
                          size="sm"
                          fullWidth
                          // Beside a shift it only shows on approach; focus always reveals it.
                          className={dayShifts.length > 0
                            ? 'h-6 text-muted opacity-0 group-hover/cell:opacity-100 data-[focus-visible]:opacity-100'
                            : 'h-12 text-muted'}
                          aria-label={`Add a shift for ${user.displayName} on ${dayLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                          onPress={() => setModal({ mode: 'create', userId: user.uid, date: day })}
                        >
                          <Plus className="size-4" />
                        </Button>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </PlainTable>
        <GapsLine gaps={gaps} who={group === 'all' ? 'nobody' : `nobody in ${group}`} timezone={timezone} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageActions>
        <Button
          size="sm"
          className="ml-auto"
          isDisabled={users.length === 0}
          onPress={() => setModal({ mode: 'create', date: weekDays.includes(today) ? today : weekStart })}
        >
          <Plus className="size-4" /> New shift
        </Button>
      </PageActions>

      <div className="flex flex-wrap items-center gap-2">
        <Button isIconOnly variant="ghost" aria-label="Previous week" onPress={() => setWeekStart(addCalendarDays(weekStart, -7))}>
          <ChevronLeft className="size-4" />
        </Button>
        <Popover isOpen={weekPickerOpen} onOpenChange={setWeekPickerOpen}>
          <Button variant="secondary" className="tabular-nums">
            Week of {dayLabel(weekStart, { day: 'numeric', month: 'short', year: 'numeric' })}
            <ChevronDown className="size-4" aria-hidden />
          </Button>
          <Popover.Content placement="bottom start">
            <Popover.Dialog aria-label="Choose a week">
              <Calendar
                aria-label="Week"
                firstDayOfWeek="mon"
                value={parseDate(weekStart)}
                onChange={date => { setWeekStart(getMondayOfWeek(date.toString())); setWeekPickerOpen(false); }}
              >
                <CalendarBody weekdayStyle="narrow" />
              </Calendar>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
        <Button isIconOnly variant="ghost" aria-label="Next week" onPress={() => setWeekStart(addCalendarDays(weekStart, 7))}>
          <ChevronRight className="size-4" />
        </Button>
        <Button variant="tertiary" isDisabled={weekDays.includes(today)} onPress={() => setWeekStart(getMondayOfWeek(today))}>
          Today
        </Button>
        <OptionSelect
          aria-label="Group"
          variant="primary"
          className="w-44"
          value={group}
          options={[{ value: 'all', label: 'All groups' }, ...groups.map(g => ({ value: g, label: g }))]}
          onChange={setGroup}
        />
        <Switch isSelected={showUnscheduled} onChange={setShowUnscheduled}>
          <Switch.Content>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            Show unscheduled
          </Switch.Content>
        </Switch>
        <Button isIconOnly variant="ghost" className="ml-auto" aria-label="Refresh the schedule" isPending={loading} onPress={refetch}>
          <RefreshCcw className="size-4" />
        </Button>
      </div>

      {body}

      {modal && (
        <ShiftModal
          mode={modal.mode}
          shift={modal.mode === 'edit' ? modal.shift : undefined}
          prefillUserId={modal.mode === 'create' ? modal.userId ?? '' : undefined}
          prefillDate={modal.mode === 'create' ? modal.date : undefined}
          users={users}
          viewerTimezone={timezone}
          onSave={(shiftId, payload) => shiftId
            ? updateShift(shiftId, payload as UpdateShiftPayload)
            : createShift(payload as CreateShiftPayload)}
          onDelete={modal.mode === 'edit' ? deleteShift : undefined}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

/** When nobody is scheduled, in words: a hole in a grid of people is easy to miss. */
function GapsLine({ gaps, who, timezone }: { gaps: ReturnType<typeof rosterGaps>; who: string; timezone: string }) {
  const span = (iv: Interval) => {
    const end = formatClock(iv.end, timezone);
    return `${formatClock(iv.start, timezone)}–${end === '00:00' ? '24:00' : end}`;
  };
  const describe = (day: string, list: Interval[]) => {
    const text = list.map(span).join(', ');
    return `${weekday(day)} ${text === '00:00–24:00' ? 'all day' : text}`;
  };
  const open = gaps.filter(d => d.gaps.length > 0);
  const unknown = gaps.filter(d => d.unknown.length > 0);

  return (
    <p className="text-sm text-muted">
      {open.length > 0 ? (
        <>
          <span className="font-medium text-foreground">Gaps, {who} scheduled:</span>{' '}
          <span className="tabular-nums">{open.map(d => describe(d.day, d.gaps)).join(' · ')}</span>
        </>
      ) : (
        'No gaps: someone is scheduled at every hour checked.'
      )}
      {unknown.length > 0 && (
        <span className="block tabular-nums">Not checked: {unknown.map(d => describe(d.day, d.unknown)).join(' · ')}. Open the neighbouring week to see it.</span>
      )}
    </p>
  );
}
