'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@heroui/react';
import { compareByDueThenRecent, isClosed, isOnToday } from '@/lib/taskAccess';
import { nextOccurrence } from '@/lib/taskRecurrence';
import type { TaskDocument } from '@/types/task';

/** An admin's recurring section holds the whole team's; past this it would push the rest down. */
const RECURRING_CAP = 6;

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

function Section({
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
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3 border-b border-separator px-3 pb-2">
        <h2 id={id} className="text-sm font-semibold">{label}</h2>
        <span className="text-xs tabular-nums text-muted">{meta}</span>
      </div>
      {children}
    </section>
  );
}

/**
 * The open tasks, grouped (REDESIGN.md §4.4, Tasks: "grouped by status").
 * Recurring work always comes first because it comes round whatever else is
 * on; then To do, In progress and Blocked, each soonest due first (overdue
 * leads). An empty status group is left out rather than drawn empty.
 */
export function TaskList({
  tasks,
  today,
  isAdmin,
  renderRow,
}: {
  /** Already searched and scoped by the page. */
  tasks: TaskDocument[];
  today: string;
  isAdmin: boolean;
  renderRow: (task: TaskDocument) => ReactNode;
}) {
  const [showAllRecurring, setShowAllRecurring] = useState(false);
  const open = tasks.filter(t => !isClosed(t));
  const recurring = sortRecurring(open.filter(t => t.kind === 'role'), today, isAdmin);
  const once = open.filter(t => t.kind === 'once-off').sort(compareByDueThenRecent);

  const onToday = recurring.filter(t => isOnToday(t, today)).length;
  // Whatever is due today is never behind "Show all".
  const limit = isAdmin ? Math.max(RECURRING_CAP, onToday) : recurring.length;
  const shownRecurring = showAllRecurring ? recurring : recurring.slice(0, limit);

  const groups = (['To do', 'In progress', 'Blocked'] as const)
    .map(status => ({ status, rows: once.filter(t => t.status === status) }))
    .filter(g => g.rows.length > 0);

  return (
    <div className="flex flex-col gap-6">
      {recurring.length > 0 && (
        <Section id="tasks-recurring" label="Recurring" meta={onToday > 0 ? `${onToday} due today` : 'None due today'}>
          <ul className="flex flex-col">{shownRecurring.map(renderRow)}</ul>
          {recurring.length > limit && (
            <Button variant="ghost" size="sm" className="self-start" onPress={() => setShowAllRecurring(v => !v)}>
              {showAllRecurring ? 'Show fewer' : `Show all ${recurring.length}`}
            </Button>
          )}
        </Section>
      )}
      {groups.map(g => (
        <Section key={g.status} id={`tasks-${g.status.replace(' ', '-').toLowerCase()}`} label={g.status} meta={g.rows.length}>
          <ul className="flex flex-col">{g.rows.map(renderRow)}</ul>
        </Section>
      ))}
    </div>
  );
}
