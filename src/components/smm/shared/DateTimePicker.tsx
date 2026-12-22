'use client';

import { useState } from 'react';
import { CalendarDateTime } from '@internationalized/date';
import { Calendar, DateField, DatePicker, Label } from '@heroui/react';
import { CalendarBody } from '@/components/states/CalendarBody';

const toCalendar = (d: Date) =>
  new CalendarDateTime(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes());

/**
 * Date **and** time for scheduled posts. Post times matter to the bonus system —
 * the qualifying windows are measured in hours (3d12h / 5d12h / 7d12h) from the
 * post's timestamp.
 *
 * Everything here is local time; callers convert to UTC on save. `value` is
 * only replaced when the user edits the field, so an untouched date keeps its
 * seconds and never reads as changed.
 */
export function DateTimePicker({ label, value, onChange }: {
  label: string;
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
}) {
  // A day picked on an empty field takes the current time.
  const [now] = useState(() => toCalendar(new Date()));

  return (
    <DatePicker
      granularity="minute"
      placeholderValue={now}
      value={value ? toCalendar(value) : null}
      onChange={next => onChange(next
        ? new Date(next.year, next.month - 1, next.day, 'hour' in next ? next.hour : 0, 'minute' in next ? next.minute : 0)
        : undefined)}
    >
      <Label>{label}</Label>
      <DateField.Group fullWidth variant="secondary">
        <DateField.Input>{segment => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger>
            <DatePicker.TriggerIndicator />
          </DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <DatePicker.Popover>
        <Calendar aria-label={label}>
          <CalendarBody />
        </Calendar>
      </DatePicker.Popover>
    </DatePicker>
  );
}
