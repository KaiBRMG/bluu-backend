'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, ListTodo, Plus, RefreshCw, SearchX, Users } from 'lucide-react';
import { Button, Kbd, Popover, SearchField, Skeleton, toast } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useTasks } from '@/hooks/useTasks';
import { useBasicUsers } from '@/hooks/useBasicUsers';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { isAssignableUser, isClosed, isClosedStatus } from '@/lib/taskAccess';
import { isTypingTarget } from '@/lib/unsavedTyping';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { cn } from '@/lib/utils';
import { todayStr } from '@/lib/utils/timezone';
import type { TaskDocument, TaskStatus } from '@/types/task';
import { PeopleRail, type PersonLoad } from './components/PeopleRail';
import { TaskList } from './components/TaskList';
import { TaskRow, type TaskPerson } from './components/TaskRow';
import { TaskDrawer, type AssigneeOption } from './components/TaskDrawer';

/** Completed rows are capped so a long history never buries the live work. */
const CLOSED_CAP = 24;

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-1" role="status" aria-busy="true">
      <span className="sr-only">Loading tasks</span>
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2.5">
          <Skeleton className="size-4 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-[40%] rounded-md" />
            <Skeleton className="h-2.5 w-[22%] rounded-md" />
          </div>
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/**
 * Tasks — an org-wide page (a universal page, like Resources) on the Index
 * pattern (REDESIGN.md §4.4): a filter bar over the open tasks grouped by
 * status, each opening in a drawer. An **assignee** sees their own work. An
 * **admin** sees everyone's, beside the list of who is carrying what; they hand
 * work out and never hold a list of their own here.
 *
 * Who gets which data is decided by `lib/taskAccess.ts` on the server
 * (`/api/tasks`) — nothing here is load-bearing for security. Search, person
 * and "show completed" are kept in the URL (`lib/urlParams.ts`).
 */
export default function TasksPage() {
  const { tasks, loading: tasksLoading, refreshing, refresh, error: tasksError, actor, createTask, updateTask, setStatus, deleteTask } = useTasks();
  const { users, loading: usersLoading, error: usersError, refetch: refetchUsers } = useBasicUsers(actor.isAdmin);
  // An admin's rows name people, so the list waits for the directory too.
  const loading = tasksLoading || (actor.isAdmin && usersLoading);
  // Without it every assignee would read as a deleted user, so its failure is the list's.
  const error = tasksError || (actor.isAdmin && users.length === 0 ? usersError : null);
  const { userData } = useUserData();
  const { timezone } = useViewerTimezone();

  const [query, setQuery] = useState(() => readUrlParams().get('q') ?? '');
  // Typing stays instant; the filter passes over every task catch up a beat behind.
  const deferredQuery = useDeferredValue(query);
  const [person, setPerson] = useState<string | null>(() => readUrlParams().get('person'));
  const [showClosed, setShowClosed] = useState(() => readUrlParams().get('completed') === '1');
  // `null` = closed; `'new'` = creating; otherwise the id being opened.
  const [openId, setOpenId] = useState<string | 'new' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (person) params.set('person', person);
    if (showClosed) params.set('completed', '1');
    writeUrlParams(params);
  }, [query, person, showClosed]);

  // `/` focuses search from anywhere on the page (REDESIGN.md §4.7).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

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
    void toast.danger(e instanceof Error ? e.message : 'Could not update the status');

  /** Finishing a task takes its row out of the list, so that one change says so, with an Undo. */
  const changeStatus = (id: string, status: TaskStatus) => {
    const before = all.find(t => t.id === id);
    return setStatus(id, status).then(() => {
      if (!before || !isClosedStatus(status)) return;
      const toastId = toast(status === 'Done' ? 'Marked done' : 'Recurring task ended', {
        description: before.title,
        actionProps: {
          children: 'Undo',
          onPress: () => {
            toast.close(toastId);
            void setStatus(id, before.status).catch(reportFailure);
          },
        },
      });
    }, reportFailure);
  };

  /**
   * A status change re-renders the row in another group (or takes it out),
   * which unmounts the menu that had focus. Pick it back up from the row's new
   * place, or the list, once the menu has closed — and say what moved.
   */
  const moveRow = (task: TaskDocument, status: TaskStatus) => {
    void changeStatus(task.id, status);
    setAnnouncement(`${task.title || 'Task'} moved to ${status}`);
    setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const target =
        document.querySelector<HTMLElement>(`[data-task-id="${task.id}"]`) ?? document.getElementById('task-list');
      target?.focus({ preventScroll: true });
    }, 200);
  };

  const onRefresh = () => {
    if (usersError) void refetchUsers();
    return refresh().then(
      () => toast.success('Tasks up to date'),
      e => toast.danger(e instanceof Error ? e.message : 'Could not refresh tasks')
    );
  };

  const creatorOf = (t: TaskDocument): TaskPerson => {
    const known = people.get(t.createdBy);
    if (known) return known;
    if (t.createdBy === actor.uid) return { name: userData?.displayName ?? '', photoURL: userData?.photoURL ?? null };
    return { name: t.createdByName ?? '', photoURL: t.createdByPhotoURL };
  };

  const renderRow = (t: TaskDocument) => (
    <TaskRow
      key={t.id}
      task={t}
      today={today}
      creator={creatorOf(t)}
      assignee={actor.isAdmin ? people.get(t.assigneeUid) ?? { name: '', photoURL: null } : undefined}
      onOpen={() => setOpenId(t.id)}
      onSetStatus={s => moveRow(t, s)}
    />
  );

  const newLabel = actor.isAdmin ? 'Assign task' : 'New task';
  const showRail = actor.isAdmin && !loading && !error && all.length > 0;
  const personName = person ? people.get(person)?.name || 'Deleted user' : null;
  const clearFilters = () => { setQuery(''); setPerson(null); };

  const rail = (
    <PeopleRail
      people={loads}
      total={loads.reduce((n, p) => n + p.open, 0)}
      selected={person}
      onSelect={setPerson}
    />
  );

  return (
    <>
      <PageActions>
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          onPress={() => void onRefresh()}
          isDisabled={refreshing || loading}
          aria-label="Refresh tasks"
        >
          <RefreshCw className={cn('size-4', refreshing && 'animate-spin motion-reduce:animate-none')} aria-hidden />
        </Button>
        <Button variant="primary" size="sm" onPress={() => setOpenId('new')} isDisabled={loading}>
          <Plus className="size-4" aria-hidden /> {newLabel}
        </Button>
      </PageActions>

      <div className={cn('grid items-start gap-8', showRail && 'lg:grid-cols-[15rem_minmax(0,1fr)]')}>
        {showRail && <aside aria-label="People" className="hidden lg:sticky lg:top-0 lg:block">{rail}</aside>}

        <div id="task-list" tabIndex={-1} className="flex min-w-0 max-w-5xl flex-col gap-6 outline-none">
          <p className="text-sm text-muted">
            {actor.isAdmin
              ? 'Who is working on what. Assign work and set what is asked at clock-out.'
              : 'What needs you, by status. Recurring work comes first.'}
          </p>
          <p role="status" className="sr-only">{announcement}</p>

          {!loading && !error && all.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <SearchField value={query} onChange={setQuery} aria-label="Search tasks by title or details" className="min-w-56 flex-1">
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input ref={searchRef} placeholder="Search tasks" />
                  <SearchField.ClearButton />
                  {!query && (
                    <Kbd className="mr-2 hidden sm:inline-flex" aria-hidden>
                      <Kbd.Content>/</Kbd.Content>
                    </Kbd>
                  )}
                </SearchField.Group>
              </SearchField>
              {showRail && (
                <Popover>
                  <Button variant={person ? 'secondary' : 'tertiary'} className="min-w-0 max-w-48 lg:hidden">
                    <Users className="size-4" aria-hidden /> <span className="truncate">{personName ?? 'Everyone'}</span>
                  </Button>
                  <Popover.Content placement="bottom end" className="max-h-[70vh] w-72 overflow-y-auto p-2">
                    <Popover.Dialog aria-label="Filter by person">{rail}</Popover.Dialog>
                  </Popover.Content>
                </Popover>
              )}
              {closed.length > 0 && (
                <Button
                  variant={showClosed ? 'secondary' : 'tertiary'}
                  aria-pressed={showClosed}
                  onPress={() => setShowClosed(v => !v)}
                >
                  {showClosed ? 'Hide' : 'Show'} completed ({closed.length})
                </Button>
              )}
            </div>
          )}

          {loading ? (
            <ListSkeleton />
          ) : error ? (
            <PageEmptyState
              tone="danger"
              icon={CircleAlert}
              title="Couldn't load tasks"
              description="Check your connection and try again."
              action={<Button variant="secondary" onPress={() => void onRefresh()}>Retry</Button>}
            />
          ) : all.length === 0 ? (
            <PageEmptyState
              icon={ListTodo}
              title={actor.isAdmin ? 'Nobody has any tasks yet' : 'You have no tasks'}
              description={actor.isAdmin
                ? 'Work you assign appears here, by person and status.'
                : 'Anything an admin assigns you appears here, and so does anything you add for yourself.'}
              action={
                <Button variant="primary" onPress={() => setOpenId('new')}>
                  <Plus className="size-4" aria-hidden /> {actor.isAdmin ? 'Assign the first one' : 'Add a task'}
                </Button>
              }
            />
          ) : openCount === 0 ? (
            q || person ? (
              <PageEmptyState
                icon={SearchX}
                title={q ? 'No open tasks match that search' : `${personName} has nothing outstanding`}
                description="Filters are hiding the rest."
                action={<Button variant="secondary" onPress={clearFilters}>Clear filters</Button>}
              />
            ) : (
              <PageEmptyState icon={ListTodo} title="Nothing outstanding" description="Everything open is done." />
            )
          ) : (
            <TaskList tasks={visible} today={today} isAdmin={actor.isAdmin} renderRow={renderRow} />
          )}

          {!loading && !error && showClosed && closed.length > 0 && (
            <section aria-labelledby="tasks-completed" className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 border-b border-separator px-3 pb-2">
                <h2 id="tasks-completed" className="text-sm font-semibold">Completed</h2>
                <span className="text-xs tabular-nums text-muted">{closed.length}</span>
              </div>
              <ul className="flex flex-col">{closed.slice(0, CLOSED_CAP).map(renderRow)}</ul>
              {closed.length > CLOSED_CAP && (
                <p className="px-3 text-xs text-muted">Showing the {CLOSED_CAP} most recent. Search to find older ones.</p>
              )}
            </section>
          )}
        </div>
      </div>

      {openId && (openId === 'new' || openTask) && (
        <TaskDrawer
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
    </>
  );
}
