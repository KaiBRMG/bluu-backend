'use client';

import { parseTime } from '@internationalized/date';
import { Label, TimeField } from '@heroui/react';

/** A time of day as 24-hour `HH:mm`. Cleared, it is an empty string. */
export function ClockField({ label, value, isDisabled, onChange }: {
  label: string;
  value: string;
  isDisabled?: boolean;
  onChange: (time: string) => void;
}) {
  return (
    <TimeField
      hourCycle={24} isDisabled={isDisabled} value={/^\d{2}:\d{2}$/.test(value) ? parseTime(value) : null}
      onChange={next => onChange(next ? next.toString().slice(0, 5) : '')}
    >
      <Label>{label}</Label>
      <TimeField.Group fullWidth variant="secondary">
        <TimeField.Input>{segment => <TimeField.Segment segment={segment} />}</TimeField.Input>
      </TimeField.Group>
    </TimeField>
  );
}
