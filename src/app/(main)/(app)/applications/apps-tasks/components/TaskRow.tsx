'use client';

import { ChevronDown, ListTodo, LogOut, Repeat } from 'lucide-react';
import { Dropdown, Label } from '@heroui/react';
import { Button as RowButton } from 'react-aria-components';
import { UserAvatar } from '@/components/people/UserAvatar';
import { asksAtClockOut, formatDue, isClosed, isOnToday, statusesFor } from '@/lib/taskAccess';
import { describeRecurrence, nextOccurrence, WEEKDAYS } from '@/lib/taskRecurrence';
import { TASK_STATUS_TONE } from '@/lib/taskStatus';
import { cn } from '@/lib/utils';
import { addCalendarDays } from '@/lib/utils/timezone';
import { KIND_LABEL, type TaskDocument, type TaskStatus } from '@/types/task';

/** A person as a row draws them. An empty name is someone who no longer exists. */
export interface TaskPerson {
  name: string;
  photoURL: string | null;
}

/** HeroUI's soft chip, as a class list, so the status menu's trigger can wear it. */
const CHIP_CLASS: Record<string, string> = {
  default: 'chip chip--sm chip--soft chip--default',
  accent: 'chip chip--sm chip--soft chip--accent',
  success: 'chip chip--sm chip--soft chip--success',
  warning: 'chip chip--sm chip--soft chip--warning',
};

/**
 * The status as a chip that is also the control: one press, a menu of the
 * statuses this KIND of task has. It is the most frequent action on the page,
 * so it acts on the row without opening the task.
 */
function StatusMenu({ task, onSetStatus }: { task: TaskDocument; onSetStatus: (status: TaskStatus) => void }) {
  return (
    <Dropdown>
      <RowButton
        aria-label={`Status of ${task.title || 'task'}: ${task.status}. Change status`}
        className={cn(
          CHIP_CLASS[TASK_STATUS_TONE[task.status]],
          'relative shrink-0 cursor-pointer gap-1 outline-none focus-visible:ring-2 focus-visible:ring-focus',
        )}
      >
        {task.status}
        <ChevronDown className="size-3 opacity-70" aria-hidden />
      </RowButton>
      <Dropdown.Popover placement="bottom end" className="min-w-40">
        <Dropdown.Menu
          aria-label="Status"
          selectionMode="single"
          selectedKeys={new Set([task.status])}
          onAction={key => { if (key !== task.status) onSetStatus(key as TaskStatus); }}
        >
          {statusesFor(task.kind).map(s => (
            <Dropdown.Item key={s} id={s} textValue={s}>
              <Dropdown.ItemIndicator />
              <Label>{s}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/** "today", "tomorrow", "Thu 8 Jan" — a near day by name, any other by date. */
function dayName(date: string, today: string): string {
  if (date === today) return 'today';
  if (date === addCalendarDays(today, 1)) return 'tomorrow';
  const weekday = WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7].slice(0, 3);
  return `${weekday} ${formatDue(date)}`;
}

/** The row's one date line, and the token that colours it. */
function when(task: TaskDocument, today: string): { text: string; tone?: string } {
  if (task.kind === 'role') {
    if (!task.recurrence) return { text: 'No day set', tone: 'text-warning' };
    const rhythm = describeRecurrence(task.recurrence);
    if (task.status !== 'Active') return { text: rhythm };
    const next = nextOccurrence(task.recurrence, today);
    if (!next) return { text: rhythm };
    return next === today
      ? { text: `Due today · ${rhythm}`, tone: 'text-foreground' }
      : { text: `Next ${dayName(next, today)} · ${rhythm}` };
  }
  if (!task.dueDate) return { text: 'No due date' };
  if (isClosed(task)) return { text: `Due ${formatDue(task.dueDate)}` };
  if (task.dueDate < today) return { text: `Overdue · ${formatDue(task.dueDate)}`, tone: 'text-danger-soft-foreground' };
  return { text: `Due ${dayName(task.dueDate, today)}`, tone: task.dueDate === today ? 'text-foreground' : undefined };
}

/**
 * One task in the list — the same row for an assignee and an admin; an admin's
 * also says who holds it (`assignee`). Pressing the row opens the task; the
 * status menu acts in place (REDESIGN.md §4.7). A recurring task that is on
 * today is raised a step.
 */
export function TaskRow({
  task,
  today,
  creator,
  assignee,
  onOpen,
  onSetStatus,
}: {
  task: TaskDocument;
  /** `YYYY-MM-DD` in the viewer's zone. */
  today: string;
  creator: TaskPerson;
  /** Passed only where more than one person's work is on screen. */
  assignee?: TaskPerson;
  onOpen: () => void;
  onSetStatus: (status: TaskStatus) => void;
}) {
  const closed = isClosed(task);
  const recurring = task.kind === 'role';
  const KindIcon = recurring ? Repeat : ListTodo;
  const { text, tone } = when(task, today);
  const creatorName = creator.name || 'Deleted user';
  const assigneeName = assignee ? assignee.name || 'Deleted user' : null;

  return (
    <li
      className={cn(
        'relative flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-fill-hover',
        recurring && isOnToday(task, today) && 'bg-fill',
      )}
    >
      {/* The whole row opens the task; only the status menu sits above it. */}
      <RowButton
        onPress={onOpen}
        aria-label={`Open ${task.title || 'untitled task'}`}
        data-task-id={task.id}
        className="absolute inset-0 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      />

      <KindIcon className="size-4 shrink-0 text-muted" aria-label={KIND_LABEL[task.kind]} />

      <div className="pointer-events-none flex min-w-0 flex-1 flex-col gap-0.5">
        <p className={cn('truncate text-sm font-medium', closed ? 'text-muted line-through' : 'text-foreground')}>
          {task.title || 'Untitled'}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
          <span className={cn('tabular-nums', tone && cn('font-medium', tone))}>{text}</span>
          {task.blocksClockOut && !closed && (
            <span className={cn('inline-flex items-center gap-1', asksAtClockOut(task, today) && 'text-warning')}>
              <LogOut className="size-3 shrink-0" aria-hidden />
              {!recurring ? 'Asked at clock-out' : task.recurrence ? 'Asked at clock-out on the day' : 'Asked at clock-out once it has a day'}
            </span>
          )}
          <span className="sr-only">Created by {creatorName}</span>
        </p>
      </div>

      {assigneeName !== null && (
        <span className="pointer-events-none hidden min-w-0 max-w-40 items-center gap-2 text-sm sm:flex">
          <UserAvatar name={assigneeName} photoURL={assignee?.photoURL} className="size-6 text-[10px]" />
          <span className="truncate">{assigneeName}</span>
        </span>
      )}

      <span className="pointer-events-none hidden shrink-0 items-center gap-1.5 text-xs text-muted md:flex" aria-hidden>
        by
        <UserAvatar name={creatorName} photoURL={creator.photoURL} className="size-5 text-[9px]" />
      </span>

      <StatusMenu task={task} onSetStatus={onSetStatus} />
    </li>
  );
}
