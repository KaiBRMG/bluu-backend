'use client';

import { DateRangeField } from '@/components/filters/DateRangeField';
import { OptionSelect } from '@/components/smm/shared/OptionSelect';
import { type PresetId, type DateRange, PRESET_LABELS, presetRange, yesterdayStr } from './analyticsTypes';

const OPTIONS = [
  ...Object.entries(PRESET_LABELS).map(([value, label]) => ({ value, label })),
  { value: 'custom', label: 'Custom range' },
];

/** A preset, or a custom range that ends yesterday at the latest (the rollup is nightly). */
export function TimeRangePicker({ preset, range, onChange }: {
  preset: PresetId;
  range: DateRange;
  onChange: (preset: PresetId, range: DateRange) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <OptionSelect
        aria-label="Period"
        variant="primary"
        className="w-40"
        value={preset}
        options={OPTIONS}
        onChange={id => onChange(id as PresetId, id === 'custom' ? range : presetRange(id as PresetId))}
      />
      {preset === 'custom' && (
        <DateRangeField
          hideLabel
          label="Custom range"
          start={range.start}
          end={range.end}
          max={yesterdayStr()}
          onChange={(start, end) => onChange('custom', { start, end })}
        />
      )}
    </div>
  );
}
