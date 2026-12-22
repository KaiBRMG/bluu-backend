'use client';

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SEGMENT_ITEM_CLASS } from '@/lib/surfaces';
import { formatDue } from '@/lib/taskAccess';
import { nextOccurrence, ordinal, parseRecurrence, WEEKDAYS } from '@/lib/taskRecurrence';
import { addCalendarDays, getMondayOfWeek } from '@/lib/utils/timezone';
import type { TaskRecurrence } from '@/types/task';

/** What the form starts from: weekly, with no day chosen — the day is a decision, not a default. */
export const EMPTY_RECURRENCE: TaskRecurrence = { every: 'week', weekdays: [] };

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

  return (
    <fieldset className="flex flex-col gap-4 rounded-lg bg-white/[0.04] px-3 py-3">
      <legend className="sr-only">When it repeats</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="task-every">Repeats</Label>
          <Select value={value.every} onValueChange={setEvery}>
            <SelectTrigger id="task-every" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="week">Every week</SelectItem>
              <SelectItem value="2-weeks">Every 2 weeks</SelectItem>
              <SelectItem value="month">Every month</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {value.every === 'month' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="task-month-day">Day of the month</Label>
            <Select value={String(value.monthDay)} onValueChange={v => onChange({ every: 'month', monthDay: Number(v) })}>
              <SelectTrigger id="task-month-day" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-72">
                {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                  <SelectItem key={d} value={String(d)}>{d === 31 ? 'Last day' : ordinal(d)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {value.every === '2-weeks' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="task-week-of">Starting</Label>
            <Select
              value={onThisWeek ? 'this' : 'next'}
              onValueChange={v => onChange({ ...value, weekOf: v === 'this' ? thisWeek : nextWeek })}
            >
              <SelectTrigger id="task-week-of" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="this">This week ({formatDue(thisWeek)})</SelectItem>
                <SelectItem value="next">Next week ({formatDue(nextWeek)})</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {value.every !== 'month' && (
        <div className="flex flex-col gap-1.5">
          <Label id="task-days-label">On</Label>
          <ToggleGroup
            id="task-days"
            type="multiple"
            variant="outline"
            value={weekdays.map(String)}
            onValueChange={v => onChange({ ...value, weekdays: v.map(Number).sort((a, b) => a - b) })}
            aria-labelledby="task-days-label"
            aria-describedby="task-days-hint"
            className="w-full"
          >
            {WEEKDAYS.map((d, i) => (
              <ToggleGroupItem key={d} value={String(i + 1)} aria-label={d} className={`flex-1 px-1 ${SEGMENT_ITEM_CLASS}`}>
                {d.slice(0, 3)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      <p id="task-days-hint" role={showError && !complete ? 'alert' : undefined} className={`text-xs ${showError && !complete ? 'text-red-400' : 'text-zinc-400'}`}>
        {next
          ? `Next due ${next === today ? 'today' : formatDue(next)}.${value.every === 'month' && value.monthDay > 28 && value.monthDay < 31 ? ' In a shorter month, on its last day.' : ''}`
          : 'Choose at least one day.'}
      </p>
    </fieldset>
  );
}
