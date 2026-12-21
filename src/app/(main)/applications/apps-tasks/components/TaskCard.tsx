'use client';

import { Check, ChevronDown, ListTodo, LogOut, Repeat } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserAvatarLabel } from '@/components/UserAvatarLabel';
import { asksAtClockOut, formatDue, isClosed, isOnToday, statusesFor } from '@/lib/taskAccess';
import { describeRecurrence, nextOccurrence, WEEKDAYS } from '@/lib/taskRecurrence';
import { TASK_STATUS_COLORS } from '@/lib/taskStatus';
import { cn } from '@/lib/utils';
import { getAvatarColor, getInitials } from '@/lib/utils/avatar';
import { addCalendarDays } from '@/lib/utils/timezone';
import { KIND_LABEL, type TaskDocument, type TaskStatus } from '@/types/task';

/** A person as a card draws them. An empty name is someone who no longer exists. */
export interface TaskPerson {
  name: string;
  photoURL: string | null;
}

/**
 * The status as a chip that is also the control: one click, a menu of the
 * statuses this KIND of task has. It is the most frequent action on the page, so
 * it never opens a dialog.
 */
function StatusChip({ task, onSetStatus }: { task: TaskDocument; onSetStatus: (status: TaskStatus) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Status of ${task.title || 'task'}: ${task.status}. Change status`}
          className={cn(
            'relative inline-flex min-h-6 shrink-0 items-center gap-1 rounded-full px-2 py-0.5',
            'text-xs font-medium transition-[filter] hover:brightness-125',
            'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            TASK_STATUS_COLORS[task.status]
          )}
        >
          {task.status}
          <ChevronDown className="size-3 opacity-70" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        {statusesFor(task.kind).map(s => (
          <DropdownMenuItem key={s} onSelect={() => s !== task.status && onSetStatus(s)}>
            <span className="flex-1">{s}</span>
            {s === task.status && <Check className="size-3.5 text-zinc-300" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "today", "tomorrow", "Thu 8 Jan" — a near day by name, any other by date. */
function dayName(date: string, today: string): string {
  if (date === today) return 'today';
  if (date === addCalendarDays(today, 1)) return 'tomorrow';
  const weekday = WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7].slice(0, 3);
  return `${weekday} ${formatDue(date)}`;
}

/** The card's one date line, and whether it needs a state colour. */
function when(task: TaskDocument, today: string): { text: string; tone?: string } {
  if (task.kind === 'role') {
    if (!task.recurrence) return { text: 'No day set', tone: 'text-orange-400' };
    const rhythm = describeRecurrence(task.recurrence);
    if (task.status !== 'Active') return { text: rhythm };
    const next = nextOccurrence(task.recurrence, today);
    if (!next) return { text: rhythm };
    return next === today
      ? { text: `Due today · ${rhythm}`, tone: 'text-white' }
      : { text: `Next ${dayName(next, today)} · ${rhythm}` };
  }
  if (!task.dueDate) return { text: 'No due date' };
  if (isClosed(task)) return { text: `Due ${formatDue(task.dueDate)}` };
  if (task.dueDate < today) return { text: `Overdue · ${formatDue(task.dueDate)}`, tone: 'text-red-400' };
  return { text: `Due ${dayName(task.dueDate, today)}`, tone: task.dueDate === today ? 'text-white' : undefined };
}

/**
 * One task on the board — the same card for an assignee and an admin; an admin's
 * also says who holds it (`assignee`). A recurring task that is on today sits one
 * overlay step higher than the rest.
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

  return (
    <li
      className={cn(
        'relative flex min-w-0 flex-col gap-2.5 rounded-xl border p-3 transition-colors duration-[120ms]',
        recurring && isOnToday(task, today)
          ? 'border-white/20 bg-white/[0.08] hover:bg-white/[0.11]'
          : 'border-white/[0.07] bg-white/[0.04] hover:bg-white/[0.07]'
      )}
    >
      {/* The whole card opens the task; only the status chip and the creator sit above it. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${task.title || 'untitled task'}`}
        data-task-id={task.id}
        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.08] px-1.5 py-0.5 text-[11px] font-medium text-zinc-300">
          <KindIcon className="size-3" aria-hidden /> {KIND_LABEL[task.kind]}
        </span>
        <StatusChip task={task} onSetStatus={onSetStatus} />
      </div>

      <div className="flex flex-col gap-1">
        <p
          className={cn(
            'line-clamp-2 break-words text-sm font-medium leading-snug',
            closed ? 'text-zinc-400 line-through decoration-zinc-600' : 'text-white'
          )}
        >
          {task.title || 'Untitled'}
        </p>
        <p className={cn('text-xs tabular-nums', tone ? cn('font-medium', tone) : 'text-zinc-400')}>{text}</p>
        {task.blocksClockOut && !closed && (
          <p className={cn('flex items-center gap-1 text-xs', asksAtClockOut(task, today) ? 'text-orange-400' : 'text-zinc-400')}>
            <LogOut className="size-3 shrink-0" aria-hidden />
            {!recurring ? 'Asked at clock-out' : task.recurrence ? 'Asked at clock-out on the day' : 'Asked at clock-out once it has a day'}
          </p>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3">
        {assignee ? <UserAvatarLabel name={assignee.name} photoURL={assignee.photoURL} /> : <span />}
        {/* Raised so its title shows on hover; still opens the card, so it is not a dead spot. */}
        <span
          className="relative flex shrink-0 cursor-default items-center gap-1.5 text-[11px] text-zinc-400"
          title={`Created by ${creatorName}`}
          onClick={onOpen}
        >
          <span aria-hidden>by</span>
          <span className="sr-only">Created by {creatorName}</span>
          <Avatar className="size-5" style={{ background: getAvatarColor(creatorName) }} aria-hidden>
            {creator.photoURL && <AvatarImage src={creator.photoURL} alt="" />}
            <AvatarFallback className="text-[9px]" style={{ background: getAvatarColor(creatorName), color: '#fff' }}>
              {getInitials(creatorName)}
            </AvatarFallback>
          </Avatar>
        </span>
      </div>
    </li>
  );
}
