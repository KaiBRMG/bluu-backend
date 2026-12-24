'use client';

import { ChevronDown, ListTodo, LogOut, Repeat } from 'lucide-react';
import { Card, Dropdown, Label } from '@heroui/react';
import { Button as PlainButton } from 'react-aria-components';
import { UserAvatar } from '@/components/people/UserAvatar';
import { asksAtClockOut, formatDue, isClosed, isOnToday, statusesFor } from '@/lib/taskAccess';
import { describeRecurrence, nextOccurrence, WEEKDAYS } from '@/lib/taskRecurrence';
import { TASK_STATUS_TONE } from '@/lib/taskStatus';
import { cn } from '@/lib/utils';
import { addCalendarDays } from '@/lib/utils/timezone';
import { KIND_LABEL, type TaskDocument, type TaskStatus } from '@/types/task';

/** A person as a card draws them. An empty name is someone who no longer exists. */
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
 * so it acts on the card without opening the task.
 */
function StatusMenu({ task, onSetStatus }: { task: TaskDocument; onSetStatus: (status: TaskStatus) => void }) {
  return (
    <Dropdown>
      <PlainButton
        aria-label={`Status of ${task.title || 'task'}: ${task.status}. Change status`}
        className={cn(
          CHIP_CLASS[TASK_STATUS_TONE[task.status]],
          'pointer-events-auto relative shrink-0 cursor-pointer gap-1 outline-none focus-visible:ring-2 focus-visible:ring-focus',
        )}
      >
        {task.status}
        <ChevronDown className="size-3 opacity-70" aria-hidden />
      </PlainButton>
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

/** The card's one date line, and the token that colours it. */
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
 * One task on the board — the same card for an assignee and an admin; an
 * admin's also says who holds it (`assignee`). Pressing the card opens the task;
 * the status menu acts in place (REDESIGN.md §4.7). A recurring task that is on
 * today sits one surface step higher than the rest.
 */
export function TaskCard({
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
    <li className="min-w-0">
      <Card
        className={cn(
          'h-full transition-colors',
          recurring && isOnToday(task, today)
            ? 'bg-surface-secondary hover:bg-surface-tertiary'
            : 'hover:bg-surface-secondary',
        )}
      >
        {/* The whole card opens the task; only the status menu sits above it. */}
        <PlainButton
          onPress={onOpen}
          aria-label={`Open ${task.title || 'untitled task'}`}
          data-task-id={task.id}
          className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        />

        <div className="pointer-events-none flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted">
            <KindIcon className="size-3.5 shrink-0" aria-hidden /> {KIND_LABEL[task.kind]}
          </span>
          <StatusMenu task={task} onSetStatus={onSetStatus} />
        </div>

        <div className="pointer-events-none flex flex-col gap-1">
          <p
            className={cn(
              'line-clamp-2 text-sm font-medium leading-snug wrap-anywhere',
              closed ? 'text-muted line-through' : 'text-foreground',
            )}
          >
            {task.title || 'Untitled'}
          </p>
          <p className={cn('text-xs tabular-nums', tone ?? 'text-muted')}>{text}</p>
          {task.blocksClockOut && !closed && (
            <p className={cn('flex items-start gap-1 text-xs', asksAtClockOut(task, today) ? 'text-warning' : 'text-muted')}>
              <LogOut className="mt-0.5 size-3 shrink-0" aria-hidden />
              {!recurring ? 'Asked at clock-out' : task.recurrence ? 'Asked at clock-out on the day' : 'Asked at clock-out once it has a day'}
            </p>
          )}
        </div>

        <div className="pointer-events-none mt-auto flex items-center justify-between gap-3 text-xs">
          {assigneeName !== null && (
            <span className="flex min-w-0 items-center gap-2">
              <UserAvatar name={assigneeName} photoURL={assignee?.photoURL} className="size-6 text-[10px]" />
              <span className="truncate">{assigneeName}</span>
            </span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-1.5 text-muted">
            <span className="sr-only">Created by {creatorName}</span>
            <span aria-hidden>by</span>
            <span aria-hidden className="flex">
              <UserAvatar name={creatorName} photoURL={creator.photoURL} className="size-5 text-[9px]" />
            </span>
          </span>
        </div>
      </Card>
    </li>
  );
}
