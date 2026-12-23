'use client';

import { Calendar, DateField, DatePicker, Label } from '@heroui/react';
import { CalendarBody } from '@/components/states/CalendarBody';
import { toCalendarDate } from '@/lib/utils/calendarDate';

/** One calendar day as `YYYY-MM-DD`, typed or picked. Cleared, it is an empty string. */
export function DayField({ label, value, isDisabled, onChange }: {
  label: string;
  value: string;
  isDisabled?: boolean;
  onChange: (day: string) => void;
}) {
  return (
    <DatePicker value={toCalendarDate(value)} isDisabled={isDisabled} onChange={day => onChange(day ? day.toString() : '')}>
      <Label>{label}</Label>
      <DateField.Group fullWidth variant="secondary">
        <DateField.Input>{segment => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger><DatePicker.TriggerIndicator /></DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <DatePicker.Popover>
        <Calendar aria-label={label}><CalendarBody /></Calendar>
      </DatePicker.Popover>
    </DatePicker>
  );
}
