'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { compareByDueThenRecent, compareByDueThenStatus, isClosed, isOnToday } from '@/lib/taskAccess';
import { nextOccurrence } from '@/lib/taskRecurrence';
import { addCalendarDays } from '@/lib/utils/timezone';
import type { TaskDocument } from '@/types/task';

/** An admin's band holds the whole team's; past this it would push the board off the screen. */
const RECURRING_CAP = 6;

/**
 * Column counts follow the board's OWN width, not the window's: the sidebar and
 * the people rail take a different share each time. The page is the `@container`.
 */
export const COLUMN_GRID = 'grid gap-x-5 gap-y-8 @md:grid-cols-2 @2xl:grid-cols-3';
export const CARD_GRID = 'grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3';

interface BoardProps {
  /** Already searched and scoped by the page. */
  tasks: TaskDocument[];
  today: string;
  renderCard: (task: TaskDocument) => ReactNode;
}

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

/** Recurring work: its own raised band (fill only — a border would nest frames) above the board, because it comes round whatever else is on. */
function RecurringBand({
  tasks,
  today,
  renderCard,
  cap,
}: BoardProps & { cap?: number }) {
  const [showAll, setShowAll] = useState(false);
  if (tasks.length === 0) return null;
  const onToday = tasks.filter(t => isOnToday(t, today)).length;
  // Whatever is due today is never behind "Show all".
  const limit = cap === undefined ? tasks.length : Math.max(cap, onToday);
  const shown = showAll ? tasks : tasks.slice(0, limit);
  return (
    <section aria-labelledby="recurring-heading" className="rounded-xl bg-white/[0.025] p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="recurring-heading" className="text-lg font-semibold text-white">Recurring</h2>
        <p className="text-xs tabular-nums text-zinc-400">
          {onToday > 0 ? `${onToday} due today` : 'None due today'}
        </p>
      </div>
      <ul className={CARD_GRID}>{shown.map(renderCard)}</ul>
      {tasks.length > limit && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowAll(v => !v)}
          className="mt-2 h-7 px-2 text-xs text-zinc-400 hover:text-white"
        >
          {showAll ? 'Show fewer' : `Show all ${tasks.length}`}
        </Button>
      )}
    </section>
  );
}

function Column({
  label,
  empty,
  tasks,
  renderCard,
}: {
  label: string;
  empty: string;
  tasks: TaskDocument[];
  renderCard: BoardProps['renderCard'];
}) {
  return (
    <section aria-label={label} className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-white/[0.07] pb-2">
        <h2 className="text-sm font-semibold text-white">{label}</h2>
        <span className="text-xs tabular-nums text-zinc-400">{tasks.length}</span>
      </div>
      {tasks.length > 0 ? (
        <ul className="flex flex-col gap-2">{tasks.map(renderCard)}</ul>
      ) : (
        <p className="text-xs text-zinc-400">{empty}</p>
      )}
    </section>
  );
}

const split = (tasks: TaskDocument[]) => {
  const open = tasks.filter(t => !isClosed(t));
  return { recurring: open.filter(t => t.kind === 'role'), once: open.filter(t => t.kind === 'once-off') };
};

/** What do I do now? Columns are WHEN; within one, by date and then status. */
export function AssigneeBoard({ tasks, today, renderCard }: BoardProps) {
  const { recurring, once } = split(tasks);
  const weekEnd = addCalendarDays(today, 7);
  const sorted = once.sort(compareByDueThenStatus);
  const now = sorted.filter(t => t.dueDate !== null && t.dueDate <= today);
  const soon = sorted.filter(t => t.dueDate !== null && t.dueDate > today && t.dueDate <= weekEnd);
  const later = sorted.filter(t => t.dueDate === null || t.dueDate > weekEnd);
  const columns = [
    { label: 'Due now', empty: 'Nothing due today.', tasks: now },
    { label: 'Next 7 days', empty: 'Nothing due this week.', tasks: soon },
    { label: 'Later', empty: 'Nothing further out.', tasks: later },
  ];
  return (
    <div className="flex flex-col gap-8">
      <RecurringBand
        tasks={sortRecurring(recurring, today, false)}
        today={today}
        renderCard={renderCard}
      />
      <div className={COLUMN_GRID}>
        {columns.map(c => <Column key={c.label} {...c} renderCard={renderCard} />)}
      </div>
    </div>
  );
}

/** Where is everyone's work? Columns are STATUS; within one, soonest due first. */
export function AdminBoard({ tasks, today, renderCard }: BoardProps) {
  const { recurring, once } = split(tasks);
  const sorted = once.sort(compareByDueThenRecent);
  const columns = [
    { label: 'To do', empty: 'Nothing waiting to start.' },
    { label: 'In progress', empty: 'Nothing under way.' },
    { label: 'Blocked', empty: 'Nobody is stuck.' },
  ];
  return (
    <div className="flex flex-col gap-8">
      <RecurringBand
        tasks={sortRecurring(recurring, today, true)}
        today={today}
        renderCard={renderCard}
        cap={RECURRING_CAP}
      />
      <div className={COLUMN_GRID}>
        {columns.map(c => (
          <Column key={c.label} {...c} tasks={sorted.filter(t => t.status === c.label)} renderCard={renderCard} />
        ))}
      </div>
    </div>
  );
}
