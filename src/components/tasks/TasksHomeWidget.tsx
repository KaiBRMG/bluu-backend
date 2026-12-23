'use client';

import { useMemo } from 'react';
import { Button, Card, Chip, Link, Skeleton, toast } from '@heroui/react';
import { Circle, CircleCheck, LogOut } from 'lucide-react';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import { useTasks } from '@/hooks/useTasks';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { compareByDueThenRecent, formatDue, isAssignedTask, isClosed, isOnToday } from '@/lib/taskAccess';
import { todayStr } from '@/lib/utils/timezone';
import { cn } from '@/lib/utils';
import type { TaskDocument } from '@/types/task';
import { undoToast } from '@/lib/undoToast';

const TASKS_HREF = '/applications/apps-tasks';
/** Rows shown before "+N more" — the widget is a glance, the page is the list. */
const MAX_ROWS = 5;
const MAX_RECURRING_CHIPS = 3;

/**
 * Home widget: your own outstanding once-off tasks, soonest due first, and the
 * recurring ones that are on today. The one action is checking a task off (with an Undo) — everything else
 * lives on the Tasks page, one click away.
 *
 * Always YOUR tasks: for an admin `useTasks` also returns everyone's, so the
 * assignee filter here is what keeps the widget personal.
 */
export function TasksHomeWidget() {
  const { tasks, loading, error, refresh, actor, setStatus } = useTasks();
  const { timezone } = useViewerTimezone();
  useBootPhase('home-tasks', loading);
  const today = todayStr(timezone);

  const { open, recurring } = useMemo(() => {
    const mine = (tasks ?? []).filter(t => t.assigneeUid === actor.uid);
    return {
      open: mine.filter(t => t.kind === 'once-off' && !isClosed(t)).sort(compareByDueThenRecent),
      recurring: mine.filter(t => t.kind === 'role' && isOnToday(t, today)).sort((a, b) => a.title.localeCompare(b.title)),
    };
  }, [tasks, actor.uid, today]);

  const markDone = (task: TaskDocument) => {
    const previous = task.status;
    setStatus(task.id, 'Done').then(
      () => {
        undoToast(
          'Marked done',
          () => void setStatus(task.id, previous).catch(e => toast.danger(e instanceof Error ? e.message : 'Could not undo')),
          { description: task.title },
        );
      },
      e => toast.danger(e instanceof Error ? e.message : 'Could not update the task'),
    );
  };

  const shown = open.slice(0, MAX_ROWS);
  const hidden = open.length - shown.length;

  return (
    <Card>
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title className="flex items-center gap-2">
          Tasks
          {open.length > 0 && <span className="tabular-nums text-muted">{open.length}</span>}
        </Card.Title>
        <Link href={TASKS_HREF} className="text-sm">
          View all
        </Link>
      </Card.Header>
      <Card.Content>
        {loading ? (
          <div className="flex flex-col gap-2" aria-hidden>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <Skeleton className="size-5 shrink-0 rounded-full" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-[60%] rounded-md" />
                  <Skeleton className="h-2.5 w-[30%] rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ) : error && !tasks ? (
          <p role="alert" className="text-sm text-muted">
            Could not load your tasks.{' '}
            <Link onPress={() => void refresh().catch(() => toast.danger('Could not load your tasks'))}>Try again</Link>
          </p>
        ) : open.length === 0 && recurring.length === 0 ? (
          <p className="text-sm text-muted">
            Nothing outstanding.{' '}
            <Link href={TASKS_HREF}>{actor.isAdmin ? 'Manage the team’s tasks' : 'Add a task'}</Link>.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {open.length > 0 ? (
              <ul className="-mx-2 flex flex-col">
                {shown.map(t => {
                  const overdue = t.dueDate !== null && t.dueDate < today;
                  return (
                    <li
                      key={t.id}
                      className="relative flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition-colors focus-within:bg-fill-hover hover:bg-fill-hover"
                    >
                      {/* Row = one link to the page; only the check button sits above it. */}
                      <Link
                        href={TASKS_HREF}
                        aria-label={`Open ${t.title || 'untitled task'} in Tasks`}
                        className="absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      />
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label={`Mark ${t.title || 'task'} done`}
                        onPress={() => markDone(t)}
                        className="group/check relative shrink-0 rounded-full"
                      >
                        <Circle className="size-5 text-muted group-hover/check:hidden group-data-[focus-visible=true]/check:hidden" aria-hidden />
                        <CircleCheck className="hidden size-5 text-success group-hover/check:block group-data-[focus-visible=true]/check:block" aria-hidden />
                      </Button>
                      <div className="pointer-events-none min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{t.title || 'Untitled'}</p>
                        {(t.dueDate || isAssignedTask(t) || t.blocksClockOut) && (
                          <p className="flex items-center gap-x-2 overflow-hidden whitespace-nowrap text-xs text-muted">
                            {t.dueDate && (
                              <span className={cn('shrink-0 tabular-nums', overdue && 'font-medium text-danger-soft-foreground')}>
                                {overdue ? 'Overdue · ' : 'Due '}
                                {formatDue(t.dueDate)}
                              </span>
                            )}
                            {isAssignedTask(t) && <span className="min-w-0 truncate">From {t.createdByName ?? 'a deleted user'}</span>}
                            {t.blocksClockOut && (
                              <span className="inline-flex shrink-0 items-center gap-1 text-warning">
                                <LogOut className="size-3" aria-hidden /> Asked at clock-out
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">No open tasks.</p>
            )}

            {hidden > 0 && (
              <Link href={TASKS_HREF} className="text-xs">
                +{hidden} more
              </Link>
            )}

            {recurring.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-separator pt-3">
                <span className="mr-1 text-xs text-muted">Recurring today</span>
                {recurring.slice(0, MAX_RECURRING_CHIPS).map(r => (
                  <Chip key={r.id} size="sm" className="max-w-[10rem]">
                    <Chip.Label className="truncate">{r.title}</Chip.Label>
                  </Chip>
                ))}
                {recurring.length > MAX_RECURRING_CHIPS && (
                  <span className="text-xs tabular-nums text-muted">+{recurring.length - MAX_RECURRING_CHIPS}</span>
                )}
              </div>
            )}
          </div>
        )}
      </Card.Content>
    </Card>
  );
}
