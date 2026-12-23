'use client';

import { parseDate } from '@internationalized/date';
import { DateField, DateRangePicker, Label, RangeCalendar } from '@heroui/react';

/** A first and last calendar day (inclusive), as `YYYY-MM-DD`, typed or picked. */
export function DateRangeField({ label, hideLabel = false, start, end, min, max, isInvalid, onChange }: {
  label: string;
  hideLabel?: boolean;
  /** Empty strings for a range still to be chosen. */
  start: string;
  end: string;
  /** The first and last days that can be chosen. */
  min?: string;
  max?: string;
  isInvalid?: boolean;
  onChange: (start: string, end: string) => void;
}) {
  return (
    <DateRangePicker
      aria-label={hideLabel ? label : undefined}
      value={start && end ? { start: parseDate(start), end: parseDate(end) } : null}
      minValue={min ? parseDate(min) : undefined}
      maxValue={max ? parseDate(max) : undefined}
      isInvalid={isInvalid}
      onChange={next => { if (next) onChange(next.start.toString(), next.end.toString()); }}
    >
      {!hideLabel && <Label>{label}</Label>}
      <DateField.Group>
        <DateField.InputContainer>
          <DateField.Input slot="start">{segment => <DateField.Segment segment={segment} />}</DateField.Input>
          <DateRangePicker.RangeSeparator />
          <DateField.Input slot="end">{segment => <DateField.Segment segment={segment} />}</DateField.Input>
        </DateField.InputContainer>
        <DateField.Suffix>
          <DateRangePicker.Trigger>
            <DateRangePicker.TriggerIndicator />
          </DateRangePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <DateRangePicker.Popover>
        <RangeCalendar aria-label={label}>
          <RangeCalendar.Header>
            <RangeCalendar.Heading />
            <RangeCalendar.NavButton slot="previous" />
            <RangeCalendar.NavButton slot="next" />
          </RangeCalendar.Header>
          <RangeCalendar.Grid>
            <RangeCalendar.GridHeader>
              {day => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
            </RangeCalendar.GridHeader>
            <RangeCalendar.GridBody>{date => <RangeCalendar.Cell date={date} />}</RangeCalendar.GridBody>
          </RangeCalendar.Grid>
        </RangeCalendar>
      </DateRangePicker.Popover>
    </DateRangePicker>
  );
}
