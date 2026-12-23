'use client';

import { Label, ListBox, Select, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { formatDue } from '@/lib/taskAccess';
import { nextOccurrence, ordinal, parseRecurrence, WEEKDAYS } from '@/lib/taskRecurrence';
import { addCalendarDays, getMondayOfWeek } from '@/lib/utils/timezone';
import { cn } from '@/lib/utils';
import type { TaskRecurrence } from '@/types/task';

/** What the form starts from: weekly, with no day chosen — the day is a decision, not a default. */
export const EMPTY_RECURRENCE: TaskRecurrence = { every: 'week', weekdays: [] };

function SimpleSelect({
  label,
  value,
  onChange,
  options,
  id,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { id: string; label: string }[];
  id?: string;
}) {
  return (
    <Select fullWidth value={value} onChange={v => { if (typeof v === 'string') onChange(v); }} id={id}>
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox className="max-h-72 overflow-y-auto">
          {options.map(o => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
              {o.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

/**
 * How often a recurring task comes round, and on which day. The value may be
 * incomplete while it is being filled in; `parseRecurrence` says when it is not.
 */
export function RecurrenceFields({
  value,
  onChange,
  today,
  showError,
}: {
  value: TaskRecurrence;
  onChange: (next: TaskRecurrence) => void;
  today: string;
  showError: boolean;
}) {
  const weekdays = value.every === 'month' ? [] : value.weekdays;
  const thisWeek = getMondayOfWeek(today);
  const nextWeek = addCalendarDays(thisWeek, 7);

  const setEvery = (every: string) => {
    if (every === 'month') onChange({ every, monthDay: Number(today.slice(8)) });
    else if (every === '2-weeks') onChange({ every, weekdays, weekOf: thisWeek });
    else onChange({ every: 'week', weekdays });
  };

  const complete = parseRecurrence(value);
  const next = complete && nextOccurrence(complete, today);
  // A stored fortnight keeps its original week; only its phase matters here.
  const onThisWeek =
    value.every === '2-weeks' &&
    ((Date.parse(thisWeek) - Date.parse(value.weekOf)) / 604_800_000) % 2 === 0;
  const invalid = showError && !complete;

  return (
    <fieldset className="flex flex-col gap-4 rounded-xl bg-fill p-3">
      <legend className="sr-only">When it repeats</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <SimpleSelect
          label="Repeats"
          value={value.every}
          onChange={setEvery}
          options={[
            { id: 'week', label: 'Every week' },
            { id: '2-weeks', label: 'Every 2 weeks' },
            { id: 'month', label: 'Every month' },
          ]}
        />

        {value.every === 'month' && (
          <SimpleSelect
            label="Day of the month"
            value={String(value.monthDay)}
            onChange={v => onChange({ every: 'month', monthDay: Number(v) })}
            options={Array.from({ length: 31 }, (_, i) => i + 1).map(d => ({
              id: String(d),
              label: d === 31 ? 'Last day' : ordinal(d),
            }))}
          />
        )}

        {value.every === '2-weeks' && (
          <SimpleSelect
            label="Starting"
            value={onThisWeek ? 'this' : 'next'}
            onChange={v => onChange({ ...value, weekOf: v === 'this' ? thisWeek : nextWeek })}
            options={[
              { id: 'this', label: `This week (${formatDue(thisWeek)})` },
              { id: 'next', label: `Next week (${formatDue(nextWeek)})` },
            ]}
          />
        )}
      </div>

      {value.every !== 'month' && (
        <div className="flex flex-col gap-1.5">
          <span id="task-days-label" className="text-sm font-medium">On</span>
          {/* The wrapper carries the id the form's "focus the first problem" looks for. */}
          <div id="task-days">
          <ToggleButtonGroup
            selectionMode="multiple"
            fullWidth
            size="sm"
            selectedKeys={new Set(weekdays.map(String))}
            onSelectionChange={keys =>
              onChange({ ...value, weekdays: Array.from(keys, k => Number(k)).sort((a, b) => a - b) })
            }
            aria-labelledby="task-days-label"
            aria-describedby="task-days-hint"
          >
            {WEEKDAYS.map((d, i) => (
              <ToggleButton key={d} id={String(i + 1)} aria-label={d}>
                {d.slice(0, 3)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          </div>
        </div>
      )}

      <p id="task-days-hint" role={invalid ? 'alert' : undefined} className={cn('text-xs', invalid ? 'text-danger-soft-foreground' : 'text-muted')}>
        {next
          ? `Next due ${next === today ? 'today' : formatDue(next)}.${value.every === 'month' && value.monthDay > 28 && value.monthDay < 31 ? ' In a shorter month, on its last day.' : ''}`
          : 'Choose at least one day.'}
      </p>
    </fieldset>
  );
}
