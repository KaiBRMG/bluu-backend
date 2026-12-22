'use client';

import { useMemo, useState } from 'react';
import { getLocalTimeZone, parseDate } from '@internationalized/date';
import { CalendarIcon } from 'lucide-react';
import { Accordion, Button, Calendar, Checkbox, Popover, ToggleButton, ToggleButtonGroup, type Key } from '@heroui/react';
import { CalendarBody } from '@/components/states/CalendarBody';
import { TEAMSPACES, getPagesByTeamspace, isNavigablePage } from '@/lib/definitions';
import { FREELANCER_UNGRANTABLE_PAGES } from '@/lib/userAccess';
import { toCalendarDate } from '@/lib/utils/calendarDate';
import { addCalendarDays, todayStr } from '@/lib/utils/timezone';

/** A `YYYY-MM-DD` as words. The Date is local midnight, so no zone can shift the day. */
const dayWords = (day: string, options: Intl.DateTimeFormatOptions) =>
  parseDate(day).toDate(getLocalTimeZone()).toLocaleDateString('en-GB', options);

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
        <ToggleButtonGroup
          size="sm"
          selectionMode="single"
          // A choice is not something to un-choose; a custom date leaves none on.
          disallowEmptySelection
          selectedKeys={preset ? [preset] : []}
          onSelectionChange={(keys: Set<Key>) => {
            const chosen = PRESETS.find((p) => p.value === [...keys][0]);
            if (chosen) onChange(chosen.days === null ? '' : dayFor(chosen.days));
          }}
          aria-labelledby={`${id}-legend`}
          aria-describedby={`${id}-hint`}
          isDisabled={disabled}
        >
          {PRESETS.map((p) => (
            <ToggleButton key={p.value} id={p.value}>
              {p.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>

        <Popover isOpen={open} onOpenChange={setOpen}>
          <Button
            variant={custom ? 'primary' : 'tertiary'}
            size="sm"
            isDisabled={disabled}
            aria-describedby={`${id}-hint`}
          >
            <CalendarIcon className="size-3.5" aria-hidden />
            {custom ? dayWords(value, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Pick a date'}
          </Button>
          <Popover.Content placement="bottom start">
            <Popover.Dialog>
              <Calendar
                aria-label="Last day of access"
                value={toCalendarDate(value)}
                defaultFocusedValue={toCalendarDate(value) ?? toCalendarDate(today)!}
                minValue={toCalendarDate(today)!}
                onChange={(date) => {
                  onChange(date.toString());
                  setOpen(false);
                }}
              >
                <CalendarBody />
              </Calendar>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted" aria-live="polite">
        {value
          ? `Signed out at the end of ${dayWords(value, { weekday: 'long', day: 'numeric', month: 'long' })} (${timezone}).`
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
  const [open, setOpen] = useState<Set<Key>>(
    () =>
      new Set(
        sections.filter(({ pages }) => pages.some((p) => selected.includes(p.pageId))).map(({ space }) => space.id),
      ),
  );

  return (
    <Accordion allowsMultipleExpanded expandedKeys={open} onExpandedChange={setOpen} variant="surface">
      {sections.map(({ space, pages }) => {
        const held = pages.filter((p) => selected.includes(p.pageId)).length;
        return (
          <Accordion.Item key={space.id} id={space.id}>
            <Accordion.Heading>
              <Accordion.Trigger>
                <span className="flex flex-1 items-center justify-between gap-3 pr-3">
                  <span>{space.name}</span>
                  <span className={held > 0 ? 'text-xs tabular-nums' : 'text-xs tabular-nums text-muted'}>
                    {held} of {pages.length}
                  </span>
                </span>
                <Accordion.Indicator />
              </Accordion.Trigger>
            </Accordion.Heading>
            <Accordion.Panel>
              <Accordion.Body>
                <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                  {pages.map((page) => (
                    <Checkbox
                      key={page.pageId}
                      id={`${idPrefix}-${page.pageId}`}
                      isSelected={selected.includes(page.pageId)}
                      onChange={(next) => onToggle(page.pageId, next)}
                      isDisabled={disabled}
                    >
                      <Checkbox.Content>
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        {page.title}
                      </Checkbox.Content>
                    </Checkbox>
                  ))}
                </div>
              </Accordion.Body>
            </Accordion.Panel>
          </Accordion.Item>
        );
      })}
    </Accordion>
  );
}
