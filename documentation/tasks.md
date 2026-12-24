# Tasks (`tasks` collection)

> `/applications/apps-tasks` — every employee's own to-do list and recurring work, and the board admins manage everyone's from. A **universal page** (org-wide, no page permission, no Sharing row, sits directly under Resources in the sidebar), so the data layer is the whole authorization story.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/types/task.ts` | Shared client-safe types, the two status vocabularies, length limits |
| **`src/lib/taskAccess.ts`** | **The access rules and status vocabulary — single source of truth, imported by the API and the UI.** The UI copy is cosmetic; the server is the gate |
| **`src/lib/taskRecurrence.ts`** | **When a recurring task falls due** (`occursOn`, `nextOccurrence`, `parseRecurrence`, `describeRecurrence`) — pure calendar-date arithmetic, imported by the server and the UI |
| `src/lib/services/taskService.ts` | Server-only reads/writes (update and delete are transactions), `parseTaskWrite` validation, `getBlockingTasks`, `attachCreators` (name + photo) |
| `src/app/api/tasks/route.ts` | GET (own, or all for an admin) · POST |
| `src/app/api/tasks/[id]/route.ts` | PUT · DELETE |
| `src/app/api/tasks/blocking/route.ts` | GET — the caller's outstanding clock-out-blocking tasks |
| `src/hooks/useTasks.ts` | Client state: sessionStorage cache (60 s, **keyed by uid**), a `refresh()` for the error state's Retry, optimistic status, patches state from each write's response |
| `src/hooks/useClockOutGuard.tsx` | The clock-out prompt — see below |
| `src/app/(main)/(app)/applications/apps-tasks/` | The page (HeroUI, v2.0 Phase 3): `TaskCard`, `TaskBoard`, `PeopleRail`, `TaskDrawer`, `RecurrenceFields` |
| `src/components/rich-text/RichPromptEditor.tsx` | The body editor, **shared with the Prompt Library** (moved here from its route folder). A registered custom component: its toolbar buttons are plain buttons and its colour picker is an in-place panel, so a press never takes focus (and the selection) from the editor, and nothing renders outside the dialog that holds it |

## Firestore

- **Collection:** `tasks`. Admin SDK only; rule `allow read, write: if false`.
- Every field except `assigneeUid` and `blocksClockOut` (the two queried) is **exempt from indexing** (`firestore.indexes.json`, rule 9). Non-admin reads are a single-field `where('assigneeUid','==',uid)` with no `orderBy` (sorted in memory), so **no composite index** — and the clock-out check adds a second equality filter (`blocksClockOut`), which needs none either.
- **Delete cascade:** deleting a user removes the tasks assigned *to* them. Tasks they *assigned to others* survive; the creator then renders as a deleted user.

| Field | Notes |
|---|---|
| `title` ≤200 · `text` ≤20,000 · `textHtml` | `text` is **derived server-side** from sanitised `textHtml` (`htmlToPlainText`) — a client-sent `text` is never read. `textHtml` is null for a plain body |
| `kind` | `once-off` or `role`. **`role` is the recurring kind** — renamed to *Recurring* wherever a person reads it (`KIND_LABEL`), but the stored value stays: existing documents hold it and a stale renderer still sends it (rule 9c) |
| `recurrence` | Recurring only: `{every:'week', weekdays}` · `{every:'2-weeks', weekdays, weekOf}` · `{every:'month', monthDay}`. Weekdays are ISO (1 = Monday); `weekOf` is the Monday of an ON week; a `monthDay` the month lacks means its last day. **Null = no day set** (it predates recurrence, or an old client made it): never due, never asks at clock-out, shown as *No day set* and sorted first for admins. The form requires a day; the API accepts null so old clients are not refused |
| `status` | once-off: To do / In progress / Blocked / Done · recurring: Active / Paused / Ended. A kind change remaps the status (`remapStatus`) |
| `assigneeUid` / `createdBy` | One assignee. `createdBy !== assigneeUid` ⇒ **admin-assigned** |
| `dueDate` | `YYYY-MM-DD` string, once-off only (a calendar date, not an instant). Overdue is computed in the viewer's zone |
| `blocksClockOut` | Admin-set flag — see below |
| `completedAt` | Stamped on entering Done, cleared on leaving |

## Access

```
                          admin        assignee           anyone else
see                       every task   their own          — (404)
create                    for others   for themselves     —
edit own task             yes          yes                —
edit an ASSIGNED task     yes          status only        —
delete own task           yes          yes                —
delete an ASSIGNED task   yes          no                 —
reassign / blocksClockOut yes          no                 —
```

- The rules are `authorizeTaskUpdate` / `authorizeTaskDelete` in `taskAccess.ts`, run on the **live stored document inside the write's own transaction**. An assignee who sends any key besides `status` for an admin-assigned task gets a **403**, not a silent strip. A non-admin sending `assigneeUid` or `blocksClockOut` gets a 403.
- **Admins don't keep a list of their own.** POST refuses an admin who names nobody or themselves (400), and an admin cannot move a task onto themselves (403). One already theirs can still be saved, and another admin can still give them one.
- A task the caller cannot read answers **404**, so ids cannot be probed.
- An admin may only assign to an **active, unarchived** user (`isAssignable`).
- **No Cache-Control caching on the list** (`no-store`): the page patches its own state after each write, and a browser-cached list would hand a refetch the pre-write copy.
- The body is sanitised on write and again on read (`promptHtml.ts`). Highlights are the Prompt Library's palette (DESIGN §2).

## The page: a board of cards

The Index pattern (REDESIGN.md §4.4). A filter bar — search (`/` focuses it), the person filter on narrow windows, and *Show completed* — sits over the board, and a task opens in a drawer. Search, person and *Show completed* are kept in the URL (`?q=`, `?person=`, `?completed=1`). **New task** / **Assign task** is in the page header.

- **Recurring** always comes first, as a grid of cards — due today, then (admins) no day set, then by next occurrence, paused last; a task that is on today sits one surface step higher. Left out when there is none. An admin's shows six (never hiding one due today), then *Show all*.
- **Once-off work is three columns**, each always drawn, with a line of text when empty. An **assignee's** are *when*: **Due now** (overdue leads), **Next 7 days**, **Later** (undated last), by date and then status. An **admin's** are *status*: **To do**, **In progress**, **Blocked**, soonest due first.
- **Column counts follow the board's own width** (`@container`), not the window's: three, then two, then one.
- **A card** is the kind, the **status chip, which is a menu** — the most frequent action, done in place without opening the task — the title (two lines), one date line (overdue in danger, no day set in warning), the clock-out marker, the assignee (admins) and the creator's avatar. Pressing it anywhere else opens the task.
- **People (admins).** A list of everyone with open work, their count and how many are late, beside the tasks on wide windows and behind a *Everyone* button on narrow ones. Picking a person narrows the board and pre-fills **Assign task**; picking them again goes back to everyone. Counted against the search.
- Done and Ended leave the list (toast with **Undo**) and sit under *Show completed*, capped at 24.
- **History:** v2.0 first shipped this page as rows grouped by status for everyone; the cards and the assignee's *when* columns came back on 2026-12-24.

## Opening a task

A task opens in a **drawer** from the right. An existing task **always opens read-only**. **Edit** appears only where `canEditTask` allows (an admin, or the assignee of a task they made themselves); an admin-assigned task never offers it to its assignee. Creating opens straight into the form. While reading, the status select is live and saves as it changes, so moving a task along never needs Edit. Cancel leaves edit mode (with a discard confirm if dirty); Escape, the backdrop and the X close the drawer through the same guard. Cmd/Ctrl+S saves.

## The clock-out prompt (`blocksClockOut`)

An admin can mark a task **"Ask before they clock out"**. While it is due an answer (`asksAtClockOut`) — a once-off until it is Done, a **recurring one only on its chosen days**, while Active — pressing **Clock Out** shows the assignee the outstanding items with **Cancel · Clock Out Anyway · Go to Tasks** (Go to Tasks is the focused default).

- **A nudge, never a lock.** Clock Out Anyway is always there, and every failure of the check (offline, 4s timeout, 500) **clocks the user out as normal** — a person must never be unable to end a shift because Tasks hiccuped.
- **It lives at the button, not in `stopTracking`.** The soft clock-outs (app close, sign-out, the pre-update install) end a session with nobody at the keyboard and must stay unconditional ([time-tracking.md](time-tracking.md)). Both Clock Out buttons — Home's widget and the Time Tracking page — go through `useClockOutGuard`; any new Clock Out button must too.
- `GET /api/tasks/blocking` is `no-store` and returns **nothing for admins**; that exemption lives only there.
- **The day is the one the shift STARTED on**, in the assignee's own timezone — read from `active_sessions` in `/api/tasks/blocking`, falling back to today — matching how time tracking attributes a session. A Monday night shift is asked about Monday's task when it ends on Tuesday. Decided server-side, so stale renderers follow it too.
- There is no per-occurrence "done": a flagged recurring task prompts at every clock-out on its day, finished or not.
- Rule 9c: it is read over HTTP, so a long-running renderer gains the prompt on its next reload.

## Notification

`notifications.taskAssigned` — only when an admin creates a task for, or reassigns one to, **someone else**. Not for a user's own tasks, not for edits. Catalogued under **Tasks** in `automatedNotifications.ts`.

## Deliberate omissions

No version history (saving overwrites). Delete asks for confirmation rather than offering Undo — re-creating an assigned task would change its id and creator. No reordering, comments or sub-tasks.
