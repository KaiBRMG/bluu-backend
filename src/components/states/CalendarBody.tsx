'use client';

import { Calendar } from '@heroui/react';

/**
 * A date picker's calendar: header, month grid and the year grid its header
 * opens. Rendered inside a `<Calendar>`; without the year grid the header's
 * year button opens nothing.
 */
export function CalendarBody({ weekdayStyle }: { weekdayStyle?: 'narrow' | 'short' | 'long' }) {
  return (
    <>
      <Calendar.Header>
        <Calendar.YearPickerTrigger>
          <Calendar.YearPickerTriggerHeading />
          <Calendar.YearPickerTriggerIndicator />
        </Calendar.YearPickerTrigger>
        <Calendar.NavButton slot="previous" />
        <Calendar.NavButton slot="next" />
      </Calendar.Header>
      <Calendar.Grid weekdayStyle={weekdayStyle}>
        <Calendar.GridHeader>{day => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
        <Calendar.GridBody>{date => <Calendar.Cell date={date} />}</Calendar.GridBody>
      </Calendar.Grid>
      <Calendar.YearPickerGrid>
        <Calendar.YearPickerGridBody>{({ year }) => <Calendar.YearPickerCell year={year} />}</Calendar.YearPickerGridBody>
      </Calendar.YearPickerGrid>
    </>
  );
}
