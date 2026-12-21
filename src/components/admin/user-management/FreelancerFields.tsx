'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { CalendarIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TEAMSPACES, getPagesByTeamspace, isNavigablePage } from '@/lib/definitions';
import { SEGMENT_ITEM_CLASS, SELECT_BOX_CLASS, SURFACE } from '@/lib/surfaces';
import { FREELANCER_UNGRANTABLE_PAGES } from '@/lib/userAccess';
import { cn } from '@/lib/utils';
import { addCalendarDays, todayStr } from '@/lib/utils/timezone';

/** The calendar is the heaviest thing here and only a "Pick date" click needs it. */
const Calendar = dynamic(() => import('@/components/ui/calendar').then((m) => m.Calendar), {
  ssr: false,
  loading: () => <Skeleton className="m-3 h-[17rem] w-[17rem]" />,
});

/** `YYYY-MM-DD` ↔ the local-midnight Date the Calendar works in. */
const toDate = (day: string) => new Date(`${day}T00:00:00`);

/** Most end dates are one of these; a date picker is the long way round to a month. */
const PRESETS = [
  { value: 'none', label: 'No end date', days: null },
  { value: '7', label: '1 week', days: 7 },
  { value: '30', label: '1 month', days: 30 },
  { value: '90', label: '3 months', days: 90 },
] as const;

/**
 * The optional last day of access, as `YYYY-MM-DD` or '' for none.
 *
 * Presets first, a calendar for anything else, and one sentence saying what the
 * choice does — the day, and the zone that decides which midnight signs them
 * out. Which segment is on is derived from the value, so there is no second
 * piece of state to drift from it.
 */
export function EndDateField({
  id,
  value,
  onChange,
  timezone,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (day: string) => void;
  timezone: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const today = todayStr(timezone);
  const dayFor = (days: number) => addCalendarDays(today, days);

  const preset = !value ? 'none' : PRESETS.find((p) => p.days !== null && dayFor(p.days) === value)?.value;
  const custom = !!value && !preset;

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend id={`${id}-legend`} className="mb-1.5 text-sm font-medium">
        Access ends
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={preset ?? ''}
          // Radix reports '' when the on segment is clicked again; a choice is
          // not something to un-choose, so keep it.
          onValueChange={(next) => {
            const chosen = PRESETS.find((p) => p.value === next);
            if (chosen) onChange(chosen.days === null ? '' : dayFor(chosen.days));
          }}
          aria-labelledby={`${id}-legend`}
          aria-describedby={`${id}-hint`}
          disabled={disabled}
        >
          {PRESETS.map((p) => (
            <ToggleGroupItem key={p.value} value={p.value} className={SEGMENT_ITEM_CLASS}>
              {p.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              aria-describedby={`${id}-hint`}
              className={cn(
                'text-xs',
                custom && 'border-[#2563eb] bg-[#2563eb] font-medium text-white hover:bg-[#1d4ed8] hover:text-white',
              )}
            >
              <CalendarIcon className="size-3.5" aria-hidden="true" />
              {custom
                ? toDate(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                : 'Pick a date'}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="dark w-auto overflow-hidden p-0" align="start">
            <Calendar
              mode="single"
              selected={value ? toDate(value) : undefined}
              defaultMonth={value ? toDate(value) : undefined}
              disabled={{ before: toDate(today) }}
              onSelect={(date: Date | undefined) => {
                if (date) onChange(date.toLocaleDateString('en-CA'));
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <p id={`${id}-hint`} className="text-xs text-zinc-400" aria-live="polite">
        {value
          ? `Signed out at the end of ${toDate(value).toLocaleDateString('en-GB', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })} (${timezone}).`
          : 'Access stays until you revoke it.'}
      </p>
    </fieldset>
  );
}

/**
 * The pages a freelancer holds, by teamspace. Freelancers join no group, so this
 * is their whole access. Time Tracking is left out: it has its own switch,
 * because it also brings the OS permission steps.
 *
 * Teamspaces are collapsed rows with an "N of M" count rather than thirty-odd
 * checkboxes at once, and the ones that already hold a page open themselves —
 * so what someone can reach is readable from the collapsed list, and only the
 * rows being edited cost any rendering.
 */
export function FreelancerPageList({
  idPrefix,
  selected,
  onToggle,
  disabled,
}: {
  idPrefix: string;
  selected: readonly string[];
  onToggle: (pageId: string, next: boolean) => void;
  disabled?: boolean;
}) {
  const sections = useMemo(
    () =>
      [...TEAMSPACES]
        .sort((a, b) => a.order - b.order)
        .map((space) => ({
          space,
          pages: getPagesByTeamspace(space.id).filter(
            (p) =>
              isNavigablePage(p) &&
              p.pageId !== 'time-tracking' &&
              !FREELANCER_UNGRANTABLE_PAGES.includes(p.pageId),
          ),
        }))
        .filter((s) => s.pages.length > 0),
    [],
  );

  // Opens the rows that hold something, once. Ticking a box later must not
  // reshuffle which rows are open under the cursor.
  const [open, setOpen] = useState<string[]>(() =>
    sections.filter(({ pages }) => pages.some((p) => selected.includes(p.pageId))).map(({ space }) => space.id),
  );

  return (
    <Accordion
      type="multiple"
      value={open}
      onValueChange={setOpen}
      className={cn('rounded-lg px-3', SURFACE)}
    >
      {sections.map(({ space, pages }) => {
        const held = pages.filter((p) => selected.includes(p.pageId)).length;
        return (
          <AccordionItem key={space.id} value={space.id} className="border-white/[0.07]">
            <AccordionTrigger className="items-center py-2.5 hover:no-underline">
              <span className="flex flex-1 items-center justify-between gap-3 pr-1">
                <span>{space.name}</span>
                <span
                  className={cn('text-xs font-normal tabular-nums', held > 0 ? 'text-zinc-200' : 'text-zinc-400')}
                >
                  {held} of {pages.length}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="pb-3">
              <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                {pages.map((page) => {
                  const id = `${idPrefix}-${page.pageId}`;
                  return (
                    <div key={page.pageId} className="flex items-center gap-2">
                      <Checkbox
                        id={id}
                        checked={selected.includes(page.pageId)}
                        onCheckedChange={(next) => onToggle(page.pageId, next === true)}
                        disabled={disabled}
                        className={SELECT_BOX_CLASS}
                      />
                      <Label htmlFor={id} className="cursor-pointer text-sm font-normal">
                        {page.title}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
