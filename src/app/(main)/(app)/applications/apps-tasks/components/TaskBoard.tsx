'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { compareByDueThenRecent, compareByDueThenStatus, isClosed, isOnToday } from '@/lib/taskAccess';
import { nextOccurrence } from '@/lib/taskRecurrence';
import { addCalendarDays } from '@/lib/utils/timezone';
import type { TaskDocument } from '@/types/task';

/** An admin's recurring section holds the whole team's; past this it would push the rest down. */
const RECURRING_CAP = 6;

/**
 * Column counts follow the board's OWN width, not the window's: the sidebar and
 * the people list take a different share each time. The page is the `@container`.
 */
const COLUMN_GRID = 'grid gap-x-4 gap-y-6 @md:grid-cols-2 @2xl:grid-cols-3';
export const CARD_GRID = 'grid gap-x-4 gap-y-3 @md:grid-cols-2 @3xl:grid-cols-3';

/** Due today, then (for an admin, who can fix it) no day set, then by next occurrence; paused last. */
function sortRecurring(tasks: TaskDocument[], today: string, unscheduledFirst: boolean): TaskDocument[] {
  const key = (t: TaskDocument) => {
    if (t.status !== 'Active') return '~';
    if (isOnToday(t, today)) return '0';
    if (!t.recurrence) return unscheduledFirst ? '1' : '9999';
    return nextOccurrence(t.recurrence, today) ?? '9999';
  };
  return tasks
    .map(t => ({ t, k: key(t) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.t.title.localeCompare(b.t.title)))
    .map(x => x.t);
}

/** A titled part of the board: the recurring grid, one column, or Completed. */
export function BoardSection({
  id,
  label,
  meta,
  children,
}: {
  id: string;
  label: string;
  meta: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 border-b border-separator pb-2">
        <h2 id={id} className="text-sm font-semibold">{label}</h2>
        <span className="text-xs tabular-nums text-muted">{meta}</span>
      </div>
      {children}
    </section>
  );
}

interface Column {
  id: string;
  label: string;
  /** Said in place of cards, so the three columns hold their places. */
  empty: string;
  tasks: TaskDocument[];
}

/** An assignee asks "what do I do now?", so their columns are WHEN; within one, by date and then status. */
function columnsByDate(once: TaskDocument[], today: string): Column[] {
  const weekEnd = addCalendarDays(today, 7);
  const sorted = [...once].sort(compareByDueThenStatus);
  return [
    { id: 'now', label: 'Due now', empty: 'Nothing due today.', tasks: sorted.filter(t => t.dueDate !== null && t.dueDate <= today) },
    { id: 'week', label: 'Next 7 days', empty: 'Nothing due this week.', tasks: sorted.filter(t => t.dueDate !== null && t.dueDate > today && t.dueDate <= weekEnd) },
    { id: 'later', label: 'Later', empty: 'Nothing further out.', tasks: sorted.filter(t => t.dueDate === null || t.dueDate > weekEnd) },
  ];
}

/** An admin asks "where is everyone's work?", so theirs are STATUS; within one, soonest due first. */
function columnsByStatus(once: TaskDocument[]): Column[] {
  const sorted = [...once].sort(compareByDueThenRecent);
  return [
    { id: 'to-do', label: 'To do', empty: 'Nothing waiting to start.', tasks: sorted.filter(t => t.status === 'To do') },
    { id: 'in-progress', label: 'In progress', empty: 'Nothing under way.', tasks: sorted.filter(t => t.status === 'In progress') },
    { id: 'blocked', label: 'Blocked', empty: 'Nobody is stuck.', tasks: sorted.filter(t => t.status === 'Blocked') },
  ];
}

/**
 * The open tasks as cards. Recurring work always comes first because it comes
 * round whatever else is on; then once-off work in three columns.
 */
export function TaskBoard({
  tasks,
  today,
  isAdmin,
  renderCard,
}: {
  /** Already searched and scoped by the page. */
  tasks: TaskDocument[];
  today: string;
  isAdmin: boolean;
  renderCard: (task: TaskDocument) => ReactNode;
}) {
  const [showAllRecurring, setShowAllRecurring] = useState(false);
  const open = tasks.filter(t => !isClosed(t));
  const recurring = sortRecurring(open.filter(t => t.kind === 'role'), today, isAdmin);
  const once = open.filter(t => t.kind === 'once-off');
  const columns = isAdmin ? columnsByStatus(once) : columnsByDate(once, today);

  const onToday = recurring.filter(t => isOnToday(t, today)).length;
  // Whatever is due today is never behind "Show all".
  const limit = isAdmin ? Math.max(RECURRING_CAP, onToday) : recurring.length;
  const shownRecurring = showAllRecurring ? recurring : recurring.slice(0, limit);

  return (
    <div className="flex flex-col gap-8">
      {recurring.length > 0 && (
        <BoardSection id="tasks-recurring" label="Recurring" meta={onToday > 0 ? `${onToday} due today` : 'None due today'}>
          <ul className={CARD_GRID}>{shownRecurring.map(renderCard)}</ul>
          {recurring.length > limit && (
            <Button variant="ghost" size="sm" className="self-start" onPress={() => setShowAllRecurring(v => !v)}>
              {showAllRecurring ? 'Show fewer' : `Show all ${recurring.length}`}
            </Button>
          )}
        </BoardSection>
      )}
      <div className={COLUMN_GRID}>
        {columns.map(c => (
          <BoardSection key={c.id} id={`tasks-${c.id}`} label={c.label} meta={c.tasks.length}>
            {c.tasks.length > 0 ? (
              <ul className="flex flex-col gap-3">{c.tasks.map(renderCard)}</ul>
            ) : (
              <p className="text-xs text-muted">{c.empty}</p>
            )}
          </BoardSection>
        ))}
      </div>
    </div>
  );
}
