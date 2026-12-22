'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, Calendar, Popover } from '@heroui/react';
import { parseDate } from '@internationalized/date';
import { CalendarBody } from '@/components/states/CalendarBody';

/** One `YYYY-MM-DD` day, picked from a calendar. `max` is the last day allowed. */
export function DayPicker({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: string;
  max: string;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Button variant="secondary" aria-label={`${label} ${value}`} className="tabular-nums">
        {value}
        <ChevronDown aria-hidden className="size-4" />
      </Button>
      <Popover.Content placement="bottom end">
        <Popover.Dialog aria-label={label}>
          <Calendar
            aria-label={label}
            value={parseDate(value)}
            maxValue={parseDate(max)}
            onChange={next => {
              onChange(next.toString());
              setOpen(false);
            }}
          >
            <CalendarBody weekdayStyle="narrow" />
          </Calendar>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
