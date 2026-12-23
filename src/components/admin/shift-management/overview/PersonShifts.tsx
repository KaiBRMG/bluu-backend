'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button, Skeleton } from '@heroui/react';
import { LoadError } from '@/components/states/LoadError';
import { useShifts, getMondayOfWeek, todayStr } from '@/hooks/useShifts';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { addCalendarDays, toLocalDateStr } from '@/lib/utils/timezone';
import type { CreateShiftPayload, UpdateShiftPayload } from '@/hooks/useShifts';
import type { ExpandedShift } from '@/lib/utils/recurrence';
import ShiftCard from '../ShiftCard';
import ShiftModal from '../ShiftModal';

type ModalState =
  | { mode: 'create'; date: string }
  | { mode: 'edit'; shift: ExpandedShift };

function dayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  });
}

/**
 * One person's week, as a column of days rather than the Schedule grid's row —
 * the grid's seven columns do not fit a drawer, and a person's week reads
 * top to bottom anyway. Same cards, same modal, same writes as the grid; the
 * week fetch is shared with the Schedule view through `useShifts`' cache.
 */
export function PersonShifts({ uid, date }: { uid: string; date?: string }) {
  const { timezone: tz } = useViewerTimezone();
  const today = todayStr(tz);
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(date ?? today));
  const [modal, setModal] = useState<ModalState | null>(null);
  const { shifts, users, loading, error, refetch, createShift, updateShift, deleteShift } = useShifts(weekStart);

  const user = users.find(u => u.uid === uid);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addCalendarDays(weekStart, i)), [weekStart]);
  const byDay = useMemo(() => {
    const map = new Map<string, ExpandedShift[]>();
    for (const s of shifts) {
      if (s.userId !== uid) continue;
      const key = toLocalDateStr(s.occurrenceStart, tz);
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    for (const list of map.values()) list.sort((a, b) => a.occurrenceStart - b.occurrenceStart);
    return map;
  }, [shifts, uid, tz]);

  let body;
  if (error) {
    body = <LoadError message={error} onRetry={refetch} />;
  } else if (loading && users.length === 0) { // a reload after a save keeps the week up
    body = (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading shifts">
        {days.map(d => <Skeleton key={d} className="h-12 w-full rounded-xl" />)}
      </div>
    );
  } else if (!user) {
    body = <p className="text-sm text-muted">This person can&apos;t be scheduled — they don&apos;t have time tracking access.</p>;
  } else {
    body = (
      <ul className="divide-y divide-separator">
        {days.map(day => {
          const list = byDay.get(day) ?? [];
          const isToday = day === today;
          return (
            <li key={day} className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-start gap-3 py-2.5">
              <span className={`pt-1.5 text-sm tabular-nums ${isToday ? 'font-semibold' : 'text-muted'}`}>
                {dayLabel(day)}{isToday && <span className="sr-only"> (today)</span>}
              </span>
              <div className="flex flex-col gap-1.5">
                {list.length === 0 ? (
                  <span className="pt-1.5 text-sm text-muted">No shift</span>
                ) : (
                  list.map(s => (
                    <ShiftCard
                      key={s.shiftId + s.occurrenceStart}
                      shift={s}
                      user={user}
                      viewerTimezone={tz}
                      onPress={() => setModal({ mode: 'edit', shift: s })}
                      onLeaveAction={refetch}
                    />
                  ))
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Add a shift on ${dayLabel(day)}`}
                onPress={() => setModal({ mode: 'create', date: day })}
              >
                <Plus className="size-4" /> Add
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <Button isIconOnly variant="ghost" aria-label="Previous week" onPress={() => setWeekStart(addCalendarDays(weekStart, -7))}>
          <ChevronLeft className="size-4" />
        </Button>
        <span className="min-w-48 text-center text-sm tabular-nums">{dayLabel(days[0])} – {dayLabel(days[6])}</span>
        <Button isIconOnly variant="ghost" aria-label="Next week" onPress={() => setWeekStart(addCalendarDays(weekStart, 7))}>
          <ChevronRight className="size-4" />
        </Button>
        {weekStart !== getMondayOfWeek(today) && (
          <Button variant="tertiary" size="sm" onPress={() => setWeekStart(getMondayOfWeek(today))}>This week</Button>
        )}
      </div>

      {body}

      {modal && (
        <ShiftModal
          mode={modal.mode}
          shift={modal.mode === 'edit' ? modal.shift : undefined}
          prefillUserId={modal.mode === 'create' ? uid : undefined}
          prefillDate={modal.mode === 'create' ? modal.date : undefined}
          users={users}
          viewerTimezone={tz}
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
