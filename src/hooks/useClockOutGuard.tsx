'use client';

import { useCallback, useRef, useState } from 'react';
import { ListTodo, Repeat } from 'lucide-react';
import { AlertDialog, Button, Link } from '@heroui/react';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useTimeTrackingContext } from '@/contexts/TimeTrackingContext';
import { formatDue } from '@/lib/taskAccess';
import type { BlockingTask } from '@/types/task';

const TASKS_HREF = '/applications/apps-tasks';
/** Long enough for a slow link, short enough that it never feels like the button hung. */
const CHECK_TIMEOUT_MS = 2500;

/**
 * Puts a question between the Clock Out button and the clock-out itself when an
 * admin has marked a task of the user's as blocking and it is still outstanding
 * (a recurring one: only on its chosen days — the server decides). Cancel, Clock Out Anyway, or Go to Tasks (the default).
 *
 * **A nudge, not a lock.** Every failure — offline, a slow answer, a 500 —
 * clocks the user out as normal; a person must never be unable to end their
 * shift because the Tasks service hiccuped. That is also why this lives at the
 * button and not inside `stopTracking`: the soft clock-outs (app close, sign-out,
 * the pre-update install) end a session with nobody at the keyboard to answer a
 * dialog, and must stay unconditional (time-tracking.md).
 *
 * Who is exempt (admins) is decided by `/api/tasks/blocking`, not here.
 * Returns the handler for the button and the `dialog` node to render once.
 */
export function useClockOutGuard() {
  const authFetch = useAuthFetch();
  const { stopTracking } = useTimeTrackingContext();
  const [checking, setChecking] = useState(false);
  const [blocking, setBlocking] = useState<BlockingTask[]>([]);
  const [open, setOpen] = useState(false);
  const inFlight = useRef(false);

  const requestClockOut = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    let outstanding: BlockingTask[] = [];
    try {
      outstanding = (
        await authFetch('/api/tasks/blocking', { cache: 'no-store', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
      ).tasks ?? [];
    } catch {
      // Fail open — see the note above.
    } finally {
      setChecking(false);
      inFlight.current = false;
    }
    if (outstanding.length === 0) {
      await stopTracking();
      return;
    }
    setBlocking(outstanding);
    setOpen(true);
  }, [authFetch, stopTracking]);

  const clockOutAnyway = useCallback(() => {
    setOpen(false);
    void stopTracking();
  }, [stopTracking]);

  const count = blocking.length;
  const dialog = (
    <AlertDialog>
      <AlertDialog.Backdrop isOpen={open} onOpenChange={setOpen}>
        <AlertDialog.Container size="sm">
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>Before you clock out</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="flex flex-col gap-3">
              <p>Your admin asked for {count === 1 ? 'this' : `these ${count} tasks`} to be dealt with first.</p>
              <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto" aria-label="Outstanding tasks">
                {blocking.map(t => (
                  <li key={t.id} className="flex items-center gap-2.5 rounded-lg bg-fill px-3 py-2 text-sm">
                    {t.kind === 'role' ? (
                      <Repeat className="size-4 shrink-0 text-muted" aria-label="Recurring" />
                    ) : (
                      <ListTodo className="size-4 shrink-0 text-muted" aria-label="Once-off" />
                    )}
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">{t.title}</span>
                    <span className="shrink-0 text-xs text-muted">
                      {t.dueDate ? `Due ${formatDue(t.dueDate)} · ` : ''}
                      {t.kind === 'role' ? 'Recurring' : t.status}
                    </span>
                  </li>
                ))}
              </ul>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="tertiary" onPress={() => setOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger-soft" onPress={clockOutAnyway}>
                Clock Out Anyway
              </Button>
              {/* The default action, so it takes focus. A HeroUI Link navigates
                  through RouterProvider, which arms NavigationWatchdog. */}
              <Link autoFocus href={TASKS_HREF} className="button button--md button--primary no-underline">
                Go to Tasks
              </Link>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );

  return { requestClockOut, checking, dialog };
}
