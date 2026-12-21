'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, RefreshCw, Search, Users } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { useTasks } from '@/hooks/useTasks';
import { useBasicUsers } from '@/hooks/useBasicUsers';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { isAssignableUser, isClosed, isClosedStatus } from '@/lib/taskAccess';
import { cn } from '@/lib/utils';
import { todayStr } from '@/lib/utils/timezone';
import type { TaskDocument, TaskStatus } from '@/types/task';
import { PeopleRail, type PersonLoad } from './components/PeopleRail';
import { AdminBoard, AssigneeBoard, CARD_GRID, COLUMN_GRID } from './components/TaskBoards';
import { TaskCard, type TaskPerson } from './components/TaskCard';
import { TaskDialog, type AssigneeOption } from './components/TaskDialog';

/** Completed cards are capped so a long history never buries the live work. */
const CLOSED_CAP = 24;

function BoardSkeleton() {
  return (
    <div className={COLUMN_GRID} role="status" aria-label="Loading tasks">
      {[3, 2, 2].map((n, c) => (
        <div key={c} className="flex flex-col gap-2">
          <Skeleton className="mb-2 h-5 w-24" />
          {Array.from({ length: n }).map((_, i) => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}
        </div>
      ))}
    </div>
  );
}

/**
 * Tasks — an org-wide page (a universal page, like Resources) with two views on
 * one collection. An **assignee** sees their own work arranged by when it is due.
 * An **admin** sees everyone's, arranged by status, with a rail of who is carrying
 * what; they hand work out and never hold a list of their own here.
 *
 * Who gets which data is decided by `lib/taskAccess.ts` on the server
 * (`/api/tasks`) — nothing here is load-bearing for security.
 */
export default function TasksPage() {
  const { tasks, loading: tasksLoading, refreshing, refresh, error: tasksError, actor, createTask, updateTask, setStatus, deleteTask } = useTasks();
  const { users, loading: usersLoading, error: usersError, refetch: refetchUsers } = useBasicUsers(actor.isAdmin);
  // An admin's cards name people, so the board waits for the directory too.
  const loading = tasksLoading || (actor.isAdmin && usersLoading);
  // Without it every assignee would read as a deleted user, so its failure is the board's.
  const error = tasksError || (actor.isAdmin && users.length === 0 ? usersError : null);
  const { userData } = useUserData();
  const { timezone } = useViewerTimezone();

  const [query, setQuery] = useState('');
  // Typing stays instant; the filter passes over every task catch up a beat behind.
  const deferredQuery = useDeferredValue(query);
  const [person, setPerson] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  // `null` = closed; `'new'` = creating; otherwise the id being opened.
  const [openId, setOpenId] = useState<string | 'new' | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const today = todayStr(timezone);
  const all = useMemo(() => tasks ?? [], [tasks]);
  const openTask = openId && openId !== 'new' ? all.find(t => t.id === openId) ?? null : null;

  const people = useMemo(() => {
    const m = new Map<string, AssigneeOption>();
    for (const u of users) {
      m.set(u.uid, {
        uid: u.uid,
        name: u.displayName || `${u.firstName} ${u.lastName}`.trim() || u.workEmail,
        photoURL: u.photoURL ?? null,
      });
    }
    return m;
  }, [users]);

  /**
   * Archived and deactivated people cannot be handed new work, and an admin never
   * assigns to themselves — unless the open task is already theirs, so that saving
   * it does not force a reassignment.
   */
  const holdsOpenTask = openTask?.assigneeUid === actor.uid;
  const assigneeOptions = useMemo(
    () => users
      .filter(u => isAssignableUser(u) && (u.uid !== actor.uid || holdsOpenTask))
      .map(u => people.get(u.uid)!)
      .sort((a, b) => a.name.localeCompare(b.name)),
    [users, people, actor.uid, holdsOpenTask]
  );

  const q = deferredQuery.trim().toLowerCase();
  const matching = useMemo(
    () => (q ? all.filter(t => `${t.title} ${t.text}`.toLowerCase().includes(q)) : all),
    [all, q]
  );

  // Counted against the search, so a number is a promise about what clicking it shows.
  const loads: PersonLoad[] = useMemo(() => {
    if (!actor.isAdmin) return [];
    const m = new Map<string, PersonLoad>();
    const at = (uid: string) => {
      let load = m.get(uid);
      if (!load) {
        const p = people.get(uid);
        load = { uid, name: p?.name ?? '', photoURL: p?.photoURL ?? null, open: 0, overdue: 0 };
        m.set(uid, load);
      }
      return load;
    };
    for (const t of matching) {
      if (isClosed(t)) continue;
      const load = at(t.assigneeUid);
      load.open += 1;
      if (t.dueDate !== null && t.dueDate < today) load.overdue += 1;
    }
    if (person) at(person); // the selection never vanishes from under the reader
    return [...m.values()].sort((a, b) => (a.name || '~').localeCompare(b.name || '~'));
  }, [actor.isAdmin, matching, people, person, today]);

  const visible = useMemo(
    () => (person ? matching.filter(t => t.assigneeUid === person) : matching),
    [matching, person]
  );
  const closed = useMemo(
    () => visible.filter(isClosed).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [visible]
  );
  const openCount = visible.length - closed.length;

  const reportFailure = (e: unknown) =>
    void toast.error(e instanceof Error ? e.message : 'Could not update the status');

  /** Finishing a task takes its card off the board, so that one change says so, with an Undo. */
  const changeStatus = (id: string, status: TaskStatus) => {
    const before = all.find(t => t.id === id);
    return setStatus(id, status).then(() => {
      if (!before || !isClosedStatus(status)) return;
      toast(status === 'Done' ? 'Marked done' : 'Recurring task ended', {
        description: before.title,
        action: { label: 'Undo', onClick: () => void setStatus(id, before.status).catch(reportFailure) },
      });
    }, reportFailure);
  };

  /**
   * A status change re-renders the card in another column (or takes it off the
   * board), which unmounts the menu that had focus. Pick it back up from the
   * card's new place, or the board, once the menu has closed — and say what moved.
   */
  const moveCard = (task: TaskDocument, status: TaskStatus) => {
    void changeStatus(task.id, status);
    setAnnouncement(`${task.title || 'Task'} moved to ${status}`);
    setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const target =
        document.querySelector<HTMLElement>(`[data-task-id="${task.id}"]`) ?? document.getElementById('task-board');
      target?.focus({ preventScroll: true });
    }, 200);
  };

  const onRefresh = () => {
    if (usersError) void refetchUsers();
    return refresh().then(
      () => toast.success('Tasks up to date'),
      e => toast.error(e instanceof Error ? e.message : 'Could not refresh tasks')
    );
  };

  const creatorOf = (t: TaskDocument): TaskPerson => {
    const known = people.get(t.createdBy);
    if (known) return known;
    if (t.createdBy === actor.uid) return { name: userData?.displayName ?? '', photoURL: userData?.photoURL ?? null };
    return { name: t.createdByName ?? '', photoURL: t.createdByPhotoURL };
  };

  const renderCard = (t: TaskDocument) => (
    <TaskCard
      key={t.id}
      task={t}
      today={today}
      creator={creatorOf(t)}
      assignee={actor.isAdmin ? people.get(t.assigneeUid) ?? { name: '', photoURL: null } : undefined}
      onOpen={() => setOpenId(t.id)}
      onSetStatus={s => moveCard(t, s)}
    />
  );

  const Board = actor.isAdmin ? AdminBoard : AssigneeBoard;
  const newLabel = actor.isAdmin ? 'Assign task' : 'New task';
  const showRail = actor.isAdmin && !loading && !error && all.length > 0;
  const personName = person ? people.get(person)?.name || 'Deleted user' : null;

  const rail = (
    <PeopleRail
      people={loads}
      total={loads.reduce((n, p) => n + p.open, 0)}
      selected={person}
      onSelect={setPerson}
    />
  );

  return (
    <AppLayout>
      <div className="max-w-7xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="mb-2 text-2xl font-bold tracking-tight">Tasks</h1>
            <p className="text-sm text-zinc-400">
              {actor.isAdmin
                ? 'Who is working on what. Assign work and set what is asked at clock-out.'
                : 'What needs you now, and what is coming up.'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={onRefresh}
              disabled={refreshing || loading}
              aria-label="Refresh tasks"
              title="Refresh tasks"
              className="shrink-0"
            >
              <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} aria-hidden />
            </Button>
            <Button onClick={() => setOpenId('new')} disabled={loading} className="shrink-0">
              <Plus className="size-4" /> {newLabel}
            </Button>
          </div>
        </div>

        <div className={cn('mt-8 grid items-start gap-8', showRail && 'lg:grid-cols-[14rem_minmax(0,1fr)]')}>
          {showRail && <div className="hidden lg:sticky lg:top-4 lg:block">{rail}</div>}

          <div id="task-board" tabIndex={-1} className="@container flex min-w-0 flex-col gap-6 outline-none">
            <p role="status" className="sr-only">{announcement}</p>
            {!loading && !error && all.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="relative max-w-md flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
                  <Input
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search tasks"
                    aria-label="Search tasks by title or details"
                    className="h-9 pl-9 text-sm"
                  />
                </div>
                {showRail && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="min-w-0 max-w-48 lg:hidden">
                        <Users className="size-4" /> <span className="truncate">{personName ?? 'Everyone'}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="max-h-[70vh] w-64 overflow-y-auto p-3">{rail}</PopoverContent>
                  </Popover>
                )}
              </div>
            )}

            {loading ? (
              <BoardSkeleton />
            ) : error ? (
              <p className="py-6 text-sm text-zinc-400">Couldn&apos;t load tasks. Use Refresh to try again.</p>
            ) : all.length === 0 ? (
              <div className="py-8 text-sm text-zinc-400">
                <p className="text-zinc-200">{actor.isAdmin ? 'Nobody has any tasks yet.' : 'You have no tasks.'}</p>
                <p className="mt-1">
                  {actor.isAdmin ? 'Work you assign appears here, by person and status. ' : 'Anything an admin assigns you appears here. '}
                  <button type="button" onClick={() => setOpenId('new')} className="text-white underline underline-offset-2 hover:no-underline">
                    {actor.isAdmin ? 'Assign the first one' : 'Add one for yourself'}
                  </button>
                  .
                </p>
              </div>
            ) : openCount === 0 ? (
              <p className="py-6 text-sm text-zinc-400">
                {q ? 'No open tasks match that search.' : personName ? `${personName} has nothing outstanding.` : 'Nothing outstanding.'}
                {(q || person) && (
                  <>
                    {' '}
                    <button
                      type="button"
                      onClick={() => { setQuery(''); setPerson(null); }}
                      className="text-white underline underline-offset-2 hover:no-underline"
                    >
                      Show everything
                    </button>
                    .
                  </>
                )}
              </p>
            ) : (
              <Board tasks={visible} today={today} renderCard={renderCard} />
            )}

            {!loading && !error && closed.length > 0 && (
              <section aria-label="Completed" className="flex flex-col items-start gap-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowClosed(v => !v)}
                  aria-expanded={showClosed}
                  className="-ml-2 h-7 px-2 text-xs text-zinc-400 hover:text-white"
                >
                  {showClosed ? 'Hide' : 'Show'} completed ({closed.length})
                </Button>
                {showClosed && (
                  <>
                    <ul className={cn('w-full', CARD_GRID)}>{closed.slice(0, CLOSED_CAP).map(renderCard)}</ul>
                    {closed.length > CLOSED_CAP && (
                      <p className="text-xs text-zinc-400">Showing the {CLOSED_CAP} most recent. Search to find older ones.</p>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        </div>
      </div>

      {openId && (openId === 'new' || openTask) && (
        <TaskDialog
          key={openId}
          open
          onOpenChange={o => !o && setOpenId(null)}
          task={openTask}
          actor={actor}
          assigneeOptions={assigneeOptions}
          defaultAssignee={person && assigneeOptions.some(o => o.uid === person) ? person : null}
          today={today}
          onCreate={createTask}
          onUpdate={updateTask}
          onDelete={deleteTask}
          onSetStatus={changeStatus}
        />
      )}
    </AppLayout>
  );
}
