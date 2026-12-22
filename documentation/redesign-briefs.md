# v2.0 page briefs and behaviour inventories (Phase 3 onward)

One section per page (REDESIGN.md §3.8 steps 1 and 4). The inventory is the
list a reviewer walks with the page open: every line must still work, and
anything removed is listed under **Removed, by decision**.

---

## Home — Today pattern (first page of the pattern; gates Time Tracking)

- **Spokes:** boot-loading-screen.md, tasks.md (home widget, clock-out prompt),
  notifications.md (RULE 3), resources.md (link rule), growth-tracking.md (home
  widget), onboarding.md (unassigned wait).
- **Purpose:** what needs me now. **Main action:** clock in or out, then clear
  a task. **Users:** every employee and freelancer.
- **Shape:** announcements → "not in a group" notice (only when unassigned) →
  main column: shift, tasks, unread notifications → side column: local time,
  pinned resources, growth. No greeting; the header names the page.

### Inventory

| # | Behaviour | Where now |
|---|---|---|
| 1 | Boot phases `home-timetracking` (isHydrating), `home-notifications`, `home-resources`, `home-tasks`, `home-growth` (first load only) | `ShiftCard`, `NotificationsCard`, `PinnedResourcesCard`, `TasksHomeWidget`, `GrowthHomeWidget` |
| 2 | `TEMP ANALYTICS` screenshot call, allowlisted | `page.tsx`, tag comments kept |
| 3 | Shift card only with the `time-tracking` page | `page.tsx` |
| 4 | Clock In / Break / End Break / Clock Out; busy labels | `ShiftCard` |
| 5 | Clock Out goes through `useClockOutGuard` (blocking-tasks prompt, fails open, Go to Tasks is the default) | `ClockOutButton` + `useClockOutGuard`, now HeroUI |
| 6 | Break blocked: reason reachable by hover and keyboard | `Tooltip.Trigger` with the reason as its label |
| 7 | On break the clock counts down the break | `ShiftCard` (now also says "break time left") |
| 8 | Announcements: filter (not dismissed, not expired), mark read on first display, dismiss past expiry, each posted once a session | `HomeAnnouncements` |
| 9 | Unread notifications (not announcements); open = mark read, then `navigateToNotificationAction`; no `actionUrl` = not a control | `NotificationsCard` |
| 10 | Full notification message reachable | Shown in full (was clamped + hover card) |
| 11 | Local time: primary zone, defaults vs cleared extra zones, same-offset zones dropped, "Time zone not configured", 10 s tick | `LocalTimeCard` |
| 12 | Pinned resources: pin order, max 10, dropped when no longer shared, hidden for freelancers, `normaliseResourceUrl(url ?? notionPageUrl)`, opens with `noopener`, copy link toast | `PinnedResourcesCard` |
| 13 | Tasks: own once-off open tasks (due order, max 5, +N more), recurring-today chips, check-off with Undo toast, row opens Tasks | `TasksHomeWidget`, now HeroUI toast |
| 14 | Growth: only for growth pages, pin order, 30-day window, retry on failure, partial-failure line, row opens the account | `GrowthHomeWidget`, now HeroUI |
| 15 | Group shown to the user | User menu (since Phase 1) |
| 16 | Feedback link | User menu → **Give feedback** (new item) |
| 17 | Unassigned (non-freelancer) state | Warning notice on Home |

### Removed, by decision (REDESIGN.md §4.4)

- The "Welcome, {name}" heading (Today: no welcome text).
- The Group card (group → user menu) and the Welcome card (feedback → user menu).
- The state-coloured tint behind the shift card; state is the icon and word.
- The "About pinned resources" tooltip with a link inside it (interactive
  content in a tooltip); the card has a **Manage** link instead.

---

## Tasks — Index pattern

- **Spoke:** tasks.md. **Purpose:** what is on my plate (assignee); who is
  carrying what (admin). **Main action:** move a task's status; an admin's is
  Assign task. **Users:** every employee (universal page).
- **Shape:** header actions (Refresh, New/Assign task) → filter bar (search,
  person on narrow windows, Show completed) → Recurring, To do, In progress,
  Blocked → Completed (on request). Admins: people list beside it. A task
  opens in a drawer.

### Inventory

| # | Behaviour | Where now |
|---|---|---|
| 1 | Assignee sees own tasks; admin sees everyone's (server decides) | `useTasks`, unchanged |
| 2 | Admin list waits for the user directory; its failure is the list's | `page.tsx` |
| 3 | Search title + details, deferred | `page.tsx`, now in the URL |
| 4 | People list: open count, late count, counted against search, selection never vanishes, re-pick clears; pre-fills Assign task | `PeopleRail` (HeroUI ListBox), `defaultAssignee` |
| 5 | Recurring first: today, no-day (admin), next occurrence, paused last; admin cap 6 never hiding today's; Show all | `TaskList` |
| 6 | Status chip is a menu of the kind's statuses, acts in place | `TaskRow` `StatusMenu` |
| 7 | Done / Ended: toast with Undo; focus returns to the moved row or the list; screen-reader announcement | `page.tsx` `changeStatus` / `moveRow` |
| 8 | Show completed, newest first, cap 24 with the "search to find older" note | `page.tsx`, now in the URL |
| 9 | Refresh (and re-fetch the directory if it failed) with toasts | Header action |
| 10 | Open read-only; Edit only where `canEditTask`; locked tasks say who assigned them; status live while reading | `TaskDrawer` |
| 11 | Create / edit: title, kind (status remaps), status, due date, assignee (admins, assignable only, not self unless already theirs), recurrence, blocks-clock-out (admins), rich body; validation marks every problem and focuses the first | `TaskDrawer`, `RecurrenceFields` |
| 12 | Dirty check uses the editor's first echo as the baseline; discard confirm on close and on cancel-edit | `TaskDrawer` |
| 13 | Admin-only keys never sent by a non-admin | `TaskDrawer.save` |
| 14 | Delete confirm names the task and who loses it; no Undo (by design) | `TaskDrawer` |
| 15 | Cmd/Ctrl+S saves | `TaskDrawer` |
| 16 | Empty states: none yet (with the create action), filtered to nothing (Clear filters), failed (Retry) | `page.tsx` on `PageEmptyState` |

### Changed, by decision

- An assignee's tasks were columns by *when* (Due now / Next 7 days /
  Later); they are now grouped by status (REDESIGN.md §4.4, "Grouped by
  status"), soonest due first inside each group.
- Cards became rows; the task opens in a drawer instead of a dialog.
- The rich-text editor's colour picker is an in-place panel, not a portalled
  popover (it must work inside React Aria modals).

---

## Snipping Tool — Index pattern

- **Spoke:** snipping-tool.md. **Purpose:** the library of what the native
  capture produced: find a snip, copy its link, name it, delete it. Capture
  itself happens outside the page (shortcut, tray). **Main action:** copy a
  link; the header's is New Snip. **Users:** holders of `apps-snipping-tool`.
- **Shape:** header actions (New Snip, Import, Settings) → one description
  line, plus at most one version line → recordings not yet uploaded (only
  when there are any) → date filter → grid of previews → count and Load more.
  The grid stays a grid: a screenshot has no name, so the picture is the row's
  identity (the Index pattern's list form would hide the one thing that tells
  rows apart).

### Inventory

| # | Behaviour | Where now |
|---|---|---|
| 1 | Version floor 0.13.0 checked on the page (deep links bypass the sidebar); waits for `resolved` so it never flashes; "update required" names both versions | `page.tsx` `UpdateRequired` |
| 2 | Second floor (video, 0.14.0) and third (narration, 0.14.2) are one line each, mutually exclusive, never a lock-out | `page.tsx` |
| 3 | Shortcut shown in the description, formatted for the platform (seeded from the user agent, then IPC) | `page.tsx` |
| 4 | New Snip: busy while starting; "recording already running" and "busy" handled; no bridge = update toast | `page.tsx` `startCapture` |
| 5 | Library pages 24 at a time; observer 600px early on the same element as Load more; next page stands down, reload preempts (sequence stamp); total stops an exactly-divisible library cleanly | `page.tsx` `loadPage` |
| 6 | A capture or import lands at the top live (`bluu:snip-created`), deduped, only if inside the date range | `page.tsx` |
| 7 | Date filter server-side; days in the viewer's zone; calendar edits a draft, Apply commits; presets apply at once; one click = one day; nothing after today; clear without opening | `SnipDateRangeFilter` (HeroUI RangeCalendar) |
| 8 | Changing the filter restarts the list (skeleton) | `page.tsx` `changeRange` |
| 9 | Card: preview opens the public page (never the signed URL); signed URL first, redirect on failure, then "Preview unavailable"; video play badge and duration; Imported badge (announced in the link name); title, date and time in the viewer's zone, size, bytes, expiry as a duration | `SnipCard` |
| 10 | Copy link always visible, copies whatever auto-copy says, toast names the expiry and never the URL | `page.tsx` `copyLink` |
| 11 | Details: title and description, said to be public; counters near the cap; Save only when the normalised value changed; server row applied | `SnipDetailsDialog` |
| 12 | Delete: confirmed (no Undo: the link dies for everyone); held open while in flight | `page.tsx` delete confirm |
| 13 | Import: many files, validated up front (types, size, length, decodes), uploaded one at a time with progress; quota stops the batch; failures listed inline; whole dialog is the drop target; one toast and one clipboard write per batch | `SnipImportDialog` |
| 14 | Settings save on change with an optimistic draft reconciled on a content fingerprint; only the saving control is disabled; retention change toasts its consequence and states it on the card | `SnipSettingsPopover` |
| 15 | Shortcut recorder: physical keys, modifiers required, ⌘/Ctrl folded, rejection said, Escape cancels, bare Tab leaves, window blur ends recording | `ShortcutRecorder` |
| 16 | Microphone status row: only on ≥0.14.2 with the bridge; action chosen from the status; re-read on focus | `SnipMicrophoneField` |
| 17 | Recordings not uploaded: counted per state; warning tone only when one failed; Retry asks `SnipController`; Save a copy; Delete confirmed (last copy); progress per row; listeners removed on unmount | `PendingUploads` |
| 18 | Empty states: none yet (names the shortcut or New Snip), filtered to nothing (Clear filter), failed first page (Retry), failed next page (inline Try again, rows kept) | `page.tsx` on `PageEmptyState` |
| 19 | Count line: live region wraps the count only; retention named | `page.tsx` |

### Changed, by decision

- The delete confirmation is one dialog on the page instead of one per card.
- The pending-uploads panel uses HeroUI's warning tone (the old orange), not
  danger: nothing is lost.
- One day in the date filter is the same day pressed twice (React Aria's
  range calendar reports nothing until both ends are chosen); the calendar
  says so under the grid. Weekday headers are narrow (M T W).
- Fixed on the way: the shortcut recorder lost focus while its value saved
  (a `disabled` button drops focus), taking the settings popover's Escape
  with it. It is `aria-disabled` now, and Reset hands focus to it.

---

## Register of approved custom components (REDESIGN.md §3.6)

Kept here until it is copied into REDESIGN.md §3.6, which is the user's file.

| Component | Reason |
|---|---|
| `components/rich-text/RichPromptEditor.tsx` | HeroUI has no rich-text editor. A `contentEditable` body with a toolbar whose buttons must never take focus (the selection would collapse before the mark applies), so they are plain buttons; the colour picker is an in-place panel so it stays inside whatever modal holds the editor |
| `app/(main)/(app)/applications/snipping-tool/_components/ShortcutRecorder.tsx` | A key-capture field. It must own every keystroke while recording (Enter and Space included), which a React Aria button's own press handling would act on first, so it is a plain button with HeroUI's `button` classes |
