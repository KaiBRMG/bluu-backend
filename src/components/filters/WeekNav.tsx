'use client';

import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { parseDate } from '@internationalized/date';
import { Button, Calendar, Popover } from '@heroui/react';
import { CalendarBody } from '@/components/states/CalendarBody';
import { getMondayOfWeek } from '@/hooks/useShifts';
import { addCalendarDays, dayLabel } from '@/lib/utils/timezone';

/** ‹ Week of … › Today: moves a page by whole weeks, always landing on a Monday. */
export function WeekNav({ weekStart, today, onChange }: {
  /** The Monday shown, `YYYY-MM-DD`. */
  weekStart: string;
  today: string;
  onChange: (weekStart: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const thisWeek = getMondayOfWeek(today);
  return (
    <div className="mr-2 flex items-center gap-2">
      <Button isIconOnly variant="ghost" aria-label="Previous week" onPress={() => onChange(addCalendarDays(weekStart, -7))}>
        <ChevronLeft className="size-4" />
      </Button>
      <Popover isOpen={open} onOpenChange={setOpen}>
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
              onChange={date => { onChange(getMondayOfWeek(date.toString())); setOpen(false); }}
            >
              <CalendarBody weekdayStyle="narrow" />
            </Calendar>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      <Button isIconOnly variant="ghost" aria-label="Next week" onPress={() => onChange(addCalendarDays(weekStart, 7))}>
        <ChevronRight className="size-4" />
      </Button>
      <Button variant="tertiary" isDisabled={weekStart === thisWeek} onPress={() => onChange(thisWeek)}>
        Today
      </Button>
    </div>
  );
}
