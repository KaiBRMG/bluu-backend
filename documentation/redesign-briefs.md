# v2.0 page briefs and behaviour inventories (Phase 3 onward)

One section per page (REDESIGN.md §3.8 steps 1 and 4). The inventory is the
list a reviewer walks with the page open: every line must still work, and
anything removed is listed under **Removed, by decision**.

---

## Home — Today pattern (first page of the pattern; APPROVED 2026-12-22)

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
| 12 | Pinned resources: pin order, max 10, dropped when no longer shared, hidden for freelancers, a pin with no usable link says "No link" instead of being a dead button, `normaliseResourceUrl(url ?? notionPageUrl)`, opens with `noopener`, copy link toast | `PinnedResourcesCard` |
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

## Time Tracking — Today pattern (built after Home's approval)

- **Spoke:** time-tracking.md §8. **Purpose:** know whether the clock is
  running and act on it. **Main action:** the state's one button (Clock In,
  Resume, End Break). **Users:** everyone with the page.
- **Shape:** unchanged (its own earlier brief): the ring and clock with the
  actions and what is left beside it → Today's sessions, History, Screenshots.

### Inventory

| # | Behaviour | Where now |
|---|---|---|
| 1 | Body remounts on day rollover or a long absence, clocked out only | `useStaleRefreshKey`, unchanged |
| 2 | Clock In / Pause / Break / Resume / End Break / Clock Out per state; idle offers nothing | `TimeInstrument` |
| 3 | Focus moves to the replacing button after a transition | `TimeInstrument` |
| 4 | Blocked Break: reason by hover and keyboard, and on the shift line | `TimeInstrument` |
| 5 | State announced; the clock stays outside the live region | `TimeInstrument` |
| 6 | Ring: day's span, tracked spans, dashed shift, now mark, hover detail, one-sentence label, no per-second redraw | `ShiftRing` |
| 7 | Today's sessions from this and other devices | `TodaySessions`, `useTodayModel` |
| 8 | History: seven days up to a picked date, yesterday at latest, jump by year | `UserTimesheet`, `DayPicker` |
| 9 | Screenshots by date, today at latest; viewer walks every screen with buttons and arrows; Escape closes | `UserScreenshots`, `ScreenshotViewer` |
| 10 | No activity or integrity score shown to the employee (rule 9k) | unchanged |

### Changed, by decision

- The "Track your time and attendance" line is gone.
- History and Screenshots show a failed load as an error with Retry, not as an
  empty week or "No screenshots".

The session walkthrough stays on shadcn until Phase 4: it opens inside Shift
Management's Radix sheet, where a HeroUI modal could not take clicks.

---

## Tasks — Index pattern

- **Spoke:** tasks.md. **Purpose:** what is on my plate (assignee); who is
  carrying what (admin). **Main action:** move a task's status; an admin's is
  Assign task. **Users:** every employee (universal page).
- **Shape:** header actions (Refresh, New/Assign task) → filter bar (search,
  person on narrow windows, Show completed) → Recurring cards → three columns of
  cards (by status for an admin, by due date for an assignee) → Completed (on request). Admins: people list beside it. A task
  opens in a drawer.

### Inventory

| # | Behaviour | Where now |
|---|---|---|
| 1 | Assignee sees own tasks; admin sees everyone's (server decides) | `useTasks`, unchanged |
| 2 | Admin list waits for the user directory; its failure is the list's | `page.tsx` |
| 3 | Search title + details, deferred | `page.tsx`, now in the URL |
| 4 | People list: open count, late count, counted against search, selection never vanishes, re-pick clears; pre-fills Assign task | `PeopleRail` (HeroUI ListBox), `defaultAssignee` |
| 5 | Recurring first: today, no-day (admin), next occurrence, paused last; admin cap 6 never hiding today's; Show all | `TaskBoard` |
| 6 | Status chip is a menu of the kind's statuses, acts in place | `TaskCard` `StatusMenu` |
| 7 | Done / Ended: toast with Undo; focus returns to the moved card or the board; screen-reader announcement | `page.tsx` `changeStatus` / `moveCard` |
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

- The first build turned the cards into rows grouped by status. Reversed on
  2026-12-24: cards are back, with an assignee's columns by *when* (Due now /
  Next 7 days / Later) and an admin's by status.
- The task opens in a drawer instead of a dialog.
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

## Onboarding — Form pattern, stepped (mockup APPROVED 2026-12-22)

- **Spoke:** onboarding.md. **Purpose:** take a newly registered person from
  first sign-in to a working app: accept the terms, grant the two OS
  permissions, give their personnel details. **Main action:** the step's
  Next. **Users:** every new employee once; a freelancer gets one step (name),
  plus the permission steps if they clock in.
- **Shape:** the same flat Midnight ground as the login (`AuthScreen`), so signing in and
  setting up read as one surface. One card: header (logo, Sign out at the
  right, "Step 2 of 6 · Screen capture" with a HeroUI ProgressBar, replacing
  the custom dot rail), body, footer (Back, Next). The details step is the
  wide card with a scrolling body.
- **Key decision (approved):** the details step reuses the **approved
  Settings → Personal information sections** (Profile, Contact, About you,
  Payment, Comments) instead of its own 899-line copy of the same fields,
  with onboarding's required-field rules and read-through gate passed in.
  One set of fields, so Settings and onboarding can no longer drift apart.
  Telegram stays its own skippable block below the form.

### Mockup

```
 ┌───────────────────────────── blurred backdrop ─────────────────────────────┐
 │        ┌─────────────────────────────────────────────────────────┐         │
 │        │                    bluu (logo)                [Sign out] │         │
 │        │  Step 2 of 6 · Screen capture          (Avatar) Ann Lee │         │
 │        │  ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬ │         │
 │        │                                                         │         │
 │        │  Allow screen capture                       (heading)   │         │
 │        │  One line on why.                           (muted)     │         │
 │        │  ┌ Alert (default) ──────────────────────────────────┐ │         │
 │        │  │ Only while clocked in · only to check work ·      │ │         │
 │        │  │ nothing else collected · Terms Part B ↗           │ │         │
 │        │  └───────────────────────────────────────────────────┘ │         │
 │        │  [ Prompt screen capture ]   (secondary)               │         │
 │        │                                                         │         │
 │        │  Having issues? Skip this step     (small link)         │         │
 │        │ ─────────────────────────────────────────────────────── │         │
 │        │  [ Back ]                                    [ Next → ] │         │
 │        └─────────────────────────────────────────────────────────┘         │
 └────────────────────────────────────────────────────────────────────────────┘

 Details step (wide card, body scrolls; header and footer pinned):
 ┌───────────────────────────────────────────────────────────────────────────┐
 │ bluu                          Step 5 of 6 · Your details      [Sign out]  │
 │ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬ │
 │ Your details                                                              │
 │ We keep personnel records for payroll, tax and compliance.   (one line)   │
 │ ┊ Profile      photo · nickname · login email (read-only)                ┊ │
 │ ┊ Contact      phone · alternative email · emergency contact             ┊ │
 │ ┊ About you    date of birth · gender · address                          ┊ │
 │ ┊ Payment      method · details                                          ┊ │
 │ ┊ Comments                                                               ┊ │
 │ ┊ Telegram     [ Link Telegram ]  Skip for now                           ┊ │
 │ ┊   (the same sections as Settings → Personal information)               ┊ │
 │ ───────────────────────────────────────────────────────────────────────── │
 │ Scroll to the end to continue (until read through)  [ Back ] [ Submit ] │
 └───────────────────────────────────────────────────────────────────────────┘
```

### Inventory (what must survive)

| # | Behaviour | Where now |
|---|---|---|
| 1 | Flow from `getOnboardingFlow` (employee six steps; freelancer name, plus tracking steps if they clock in); adding a step is one entry | `steps.ts` |
| 2 | Resume where it was left (keyed by uid, kept across sign-out) | `resume.ts` |
| 3 | `AuthWrapper` guard: redirect into the flow until complete; completion flag only after the details are stored | `AuthWrapper`, `profile` |
| 4 | Sign out on every step, an escape hatch: time-boxed clock-out flush, local state cleared first, full document load | `OnboardingCard` |
| 5 | Page never scrolls (`fixed inset-0`, `LockPageScroll`, flex card); the details body scrolls inside | `OnboardingCard`, `LockPageScroll` |
| 6 | Identity: full name for display, avatar seeded from `useAvatarSeed`; skeleton until the doc arrives | `OnboardingCard` |
| 7 | Terms step: avatar heading, `/terms` opens in the system browser, writes `hasAcceptedTerms` | `welcome` |
| 8 | Screen step: disclosure true to clause 11; macOS TCC reset at most once per machine, claimed before it runs; real capture then `requestScreenAccess`; prompting unlocks Next, remembered per machine; "Having issues?" skip | `permission/screen`, `resume.ts` |
| 9 | Notifications step: real silent notification triggers the prompt; prompting unlocks Next | `permission/notifications` |
| 10 | Details: every Settings field; required set (nickname, phone, DOB, address, emergency name + email; corrected at build to match the code); DOB range bound to the picker; login email read-only; alternative email optional | `profile`, `validateOnboardingProfile` |
| 11 | Read-through gate: Submit locked until scrolled to the end (one-way latch, ignores unlaid-out measurements, Enter re-checked); sr-only reason | `profile` |
| 12 | Telegram link block, skippable, never gates Submit; `telegramPromptedAtOnboarding` set with completion | `profile` |
| 13 | Done: two variants (team assigned / still unassigned, "Admin review" in progress); the one celebratory motion, reduced-motion safe | `done` |
| 14 | Freelancer name step | `name` |

---

## Prompt Library — Index pattern (mockup APPROVED 2026-12-22)

> **Changed 2026-12-24 (brief approved, BUILT; built page awaits approval):** the grouped list below became cards with
> one-press Copy, categories became tabs, and Favourites and Quick copy were added.
> Approved changes 1 and 5 and inventory rows 9 and 10 describe the old list; the
> drawer and every other row still hold. Current behaviour: prompt-library.md.

- **Spoke:** prompt-library.md. **Purpose:** find a prompt, read or copy it,
  and improve it without losing what it was. **Main action:** open a prompt;
  the header's is New prompt. **Users:** everyone with the page permission;
  viewers read and copy, editors edit and share, admins own every prompt.
- **Shape:** header action (New prompt) → one filter bar (search, whose
  prompts, model, More filters) → one list grouped by category, the most
  recently updated category first → a prompt opens in a wide right-hand drawer.
- **Approved changes:**
  1. **The board becomes a grouped list.** REDESIGN.md §3.6 makes a list the
     first choice over a board. One reading order, longer titles, and room for
     the models, version and date in columns. The order stays the same: newest
     category first, newest prompt first inside it.
  2. **The model tiles become the Model filter.** The tiles take the top of the
     page to offer one choice. The filter lists the same models with their
     marks and counts, and ends with "Add a model". `/[llm]` stays as a URL and
     opens this same page with that model already chosen, so there is one page
     instead of two.
  3. **The Public links rail becomes a filter with its count always shown**,
     zero included ("Public links 0"), so "what have we put on the internet?"
     still has an answer without a click. Rows gain Copy link while it is on.
  4. **The prompt opens in a drawer, not a centred dialog**, like Tasks and
     Resources: 72rem at most, full height, so the text gets more room.
  5. **Search results replace the list in place** instead of appearing above
     it. Same engine, same ranking.

### Mockup

```
 Prompt Library                                              [ + New prompt ]
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ [⌕ Search prompts…            / ]  [All 42|Created by me 9|Shared 33]    │
 │ [Model: All ▾]  [Public links 3]  [Archived 5]            Clear filters  │
 └──────────────────────────────────────────────────────────────────────────┘

 Fan replies  12
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ Re-engage a quiet fan                    ◍ ◍ +2    v7   2 hours ago      │
 │ Tip follow-up, warm tone     👥 can edit  ◍        v3   yesterday        │
 │ Upsell after a custom        🌐 public    ◍ ◍      v12  4 Dec            │
 └──────────────────────────────────────────────────────────────────────────┘
 Captions  8
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ …                                                                        │

 Searching ("quiet fan"):   6 prompts match · Enter to open
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ Re-engage a [quiet fan]   Fan replies    ◍ ◍ +2    v7   2 hours ago      │
 │   …when a [quiet] [fan] has not replied in a week…    matched in title,  │
 │                                                       prompt text        │
 │ ── In other models ──   (only while a Model filter is on)                │

 The drawer (right, up to 72rem):
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ Re-engage a quiet fan           [Copy] [Share 👥4] [⋯]              [×] │
 │ Fan replies · ◍ ChatGPT ◍ Claude · (Public link on)                      │
 │ #retention #warm   Created 3 Nov by Ann · Updated 2 hours ago by Ben     │
 │ ──────────────────────────────────────────────────────────────────────── │
 │ ‹ v7 of 7 ›  Latest · Edited from v6   [B I U …]   312 words [Show changes]│
 │ ┌ Edit note · v7 ─────────────────────────────────────────────────────┐ │
 │ │ Softer opening; the old one read as a complaint.                    │ │
 │ └─────────────────────────────────────────────────────────────────────┘ │
 │  You are writing to a fan who has gone quiet…                            │
 │  (the editor; fills the height, scrolls inside)                          │
 │ ──────────────── only while there is something to save ──────────────── │
 │ ● Unsaved changes — the prompt text                                      │
 │ Edit note (optional) [ What changed, and why?        ]  (0/limit)        │
 │                              [Revert] [Save to v7] [Save as v8]          │
 └──────────────────────────────────────────────────────────────────────────┘
```

New prompt, Edit details, Add a model and Share stay as modals. Share opens
over the drawer.

### Inventory (what must survive)

| # | Behaviour | Where now |
|---|---|---|
| 1 | One provider for the whole segment; session cache; mutations patch state in place, no re-read; histories fetched on first open and kept for the session | `PromptLibraryContext`, unchanged |
| 2 | Whose prompts: All / Created by me / Shared with me, with counts; re-pressing the active one never clears it; an empty one says which filter hid the rest and offers Show all | `page.tsx` |
| 3 | Models with mark, name and prompt count (a prompt counts under each of its models); add a model (name only, duplicate and empty-id checks) | `LlmTile`, `AddModelDialog` |
| 4 | `/[llm]` for one model: page title is the model's name; an unregistered model says so and still lists its prompts; New prompt pre-picks the model; prompts and categories counted | `LlmPromptsView` |
| 5 | Archived prompts hidden until asked for, with their count (today only on a model page) | `LlmPromptsView` |
| 6 | Route params read on the server under Suspense, never `useParams`; the fallback keeps the frame | `[llm]/page.tsx`, `LlmPromptsFallback` |
| 7 | `?prompt=` opens the prompt, then is stripped with `replaceState` so the same link works twice; `/[llm]/[id]` still opens it | `usePromptDeepLinkParam`, `[llm]/[id]/page.tsx` |
| 8 | A prompt that is gone or not shared says so, with Reload and Close | `PromptDetailBody` |
| 9 | Order: categories by their newest prompt, prompts newest first; "Uncategorised" for none | `PromptKanban` |
| 10 | Row shows title, version, last edited, model marks trailing with +n; how it reached you (can edit / view only / admin access), said in text as well as by icon | `PromptCard`, `provenance` |
| 11 | Search: always the whole library, archived excluded; every word must match; quoted phrases; typos forgiven except in the body; people, dates and all models; at most 40, saying so; matches marked, snippet and "matched in"; other models' hits flagged and after | `promptSearch.ts`, `PromptSearch` |
| 12 | Search keyboard: arrows wrap, Enter opens, Escape clears; combobox and listbox semantics; result count announced from a region that is always mounted | `PromptSearch` |
| 13 | Public links: every live prompt with a link, shown even at zero; archived ones left out (their links already 404); Copy link makes no request | `PublicPrompts` |
| 14 | One guard for every way out (Escape, outside press, Close): unsaved edits ask first; the browser warns on unload | `registerGuard`, `PromptDetailBody` |
| 15 | Versions: older, newer, jump to latest, "Edited from vN" / "First version"; moving with unsaved edits asks first | `goToVersion` |
| 16 | `switchTo` advances `viewingRef` before pushing the body; the editor's first echo is the baseline | `switchTo`, `handleEditorChange` |
| 17 | Two saves: a new version, or over the current one; only the save pressed says Saving…; a changed note alone offers only the second; Revert | `handleSave`, `handleSaveCurrent` |
| 18 | Edit note pre-filled once with that version's note, follows the version, length limit shown | `noteSeeded` |
| 19 | Cmd/Ctrl+S: a new version if the text changed, otherwise the note; blocked while a dialog covers the editor | key handler |
| 20 | Show changes against the version it came from: case-sensitive, on plain text, with a legend; unavailable with unsaved edits, with a reachable reason; a very large rewrite falls back to a message | `DiffView`, `promptDiff.ts` |
| 21 | Plain prompts stay plain: `textHtml` is sent only when a mark is applied | both saves, `NewPromptDialog` |
| 22 | Unsaved state announced from a region that is always mounted | `PromptDetailBody` |
| 23 | Copy takes the text on screen, edits included; a viewer gets Copy link only when a public link exists | `copy`, `copyLink` |
| 24 | Viewers have no edit controls at all; View only, Admin access, Archived and public-link states are on the card's face | `canEdit` |
| 25 | Edit details (models, title, category, tags) makes no version; Archive and Restore; Delete is admin only and its confirm counts the versions | `EditMetaDialog`, menu |
| 26 | Create: every problem marked, the first focused, Submit never disabled for a missing field; the created prompt opens | `NewPromptDialog` |
| 27 | Category and tag pickers choose or create in one control; a model limit per prompt | `LabelPicker`, `ModelPicker` |
| 28 | Share (editors only): people and groups in one picker, a role for those added, saved at once with Undo; admins' row locked; a deactivated person has Remove only; `admin` and `unassigned` groups never offered | `SharePromptDialog` |
| 29 | A change that costs you edit access asks first, worked out from direct and group grants; losing it closes the prompt; admins are never asked | `roleAfter`, `onLostAccess` |
| 30 | Public link switch: made on demand, turning it off kills that link for good; URL from `PUBLIC_APP_ORIGIN`, never the window's origin | `togglePublic`, `promptShareUrl` |
| 31 | The staff directory is read only when Share opens; the button shows a count, not faces | `AccessCount` |

The public page `/p/[shareId]` is not part of this brief. It has its own
audience and stays as it is until its phase.

### To fix while building

- `viewingRef.current = viewing` runs during render (the page's one standing
  lint error).
- Cmd/Ctrl+S is not blocked while Share is open, so it can save behind it.
  Inventory row 19 becomes true for Share too.

---

## Shift Management — Schedule pattern (mockup APPROVED 2026-12-23; BUILT, built page awaits approval)

- **Spoke:** time-tracking.md, ca-salary.md. **Purpose:** see who is working, fix
  what is wrong, and plan who works next. **Main action:** open the person or
  shift that needs it. **Users:** admins with the page permission.
- **Shape:** the four views stay as tabs in the URL (`?view=`), and one person
  opens in a right-hand drawer (`?person=&section=`). Schedule is the first
  Schedule page: range and filters → grid → gaps in words.
- **Proposed changes** (everything else moves across as it is):
  1. **The schedule grid stays a custom component** (registered), built from
     HeroUI tokens. Each shift is a button, so the grid works by keyboard.
  2. **One toolbar row:** ‹ week › (date picker) Today · Group · Show
     unscheduled · Refresh. "New shift" moves to the page header.
  3. **Gaps are written under the grid** ("Tue: nobody 02:00–09:00"), not only
     drawn, for the group being shown.
  4. **Settings becomes a Form:** organisation, group, user and screenshot
     storage as sections, each saving on its own as now.

```
 Shift Management                                               [ + New shift ]
 [ Overview | Schedule | Analytics | Settings ]
 ‹  Week of 21 Dec ▾  ›  [Today]   [Group: All ▾]  (•) Show unscheduled      [⟳]
 ┌──────────┬───────┬───────┬───────┬───────┬───────┬───────┬───────┐
 │ Person   │ Mon 21│ Tue 22│ Wed 23│ Thu 24│ Fri 25│ Sat 26│ Sun 27│
 │ ◍ Ann    │ 09–17 │ 09–17 │ Leave │ 09–17 │   +   │       │       │
 │ ◍ Bo     │ 17–01 │   +   │ 17–01 │ 17–01 │ 17–01 │       │       │
 └──────────┴───────┴───────┴───────┴───────┴───────┴───────┴───────┘
 Gaps: Tue 01:00–09:00 · Fri 01:00–09:00
```

### Inventory (what must survive)

| # | Behaviour | Where now |
|---|---|---|
| 1 | View, person, section and date live in the query string, written with `replaceState` (no RSC request) | `page.tsx` |
| 2 | One `active_sessions` listener for the page and the drawer | `page.tsx` |
| 3 | Overview: state counts, scheduled today, still to start, as-of time, Refresh | `ShiftOverview` |
| 4 | Needs attention queue, Today timeline with legend, last 7 days, team timesheets; a name opens that person | `overview/*` |
| 5 | Schedule: week paging and picker, Today, group filter, show unscheduled, Refresh; create, edit (this / future), delete (this / future / series); recurring shifts; creator and sub-account assignment | `AdminShifts`, `ShiftModal`, `CreatorAssignmentField` |
| 6 | Analytics: range picker, filters, KPIs, charts, coverage heatmap, comparison table | `analytics/*` |
| 7 | Settings: organisation defaults and timezone, breaks policy, group and person overrides, per-person tracking, screenshot batch delete | `OrganizationSettings`, `SettingsView` |
| 8 | Person drawer: timeline, screenshots (delete, batch delete), shifts, analytics, leave (allowances), settings | `PersonSheet`, `Person*`, `AdminScreenshots`, `AdminLeave` |
| 9 | Minute clock only, never a 1 Hz React update | `ShiftOverview` |

**Changed while building, beyond the proposal:** a screenshot with no activity
reading says so instead of showing 100%; a failed count in the bulk delete is
shown instead of reading as zero; a save reloads the grid in place instead of
flashing the skeleton; the leave text in Settings now says which month a request
comes out of (it said the shift's month, which is wrong for unpaid leave); "New
shift" opens with nobody chosen.

---

## Growth Tracking — Report pattern (mockup APPROVED 2026-12-23, BUILT, page awaiting approval)

- **Spoke:** growth-tracking.md. **Purpose:** see how follower counts are moving
  and what moved them. **Main action:** open an account. **Users:** everyone
  with the page permission.
- **Shape:** one period control for the page → key figures → Signals → accounts
  as cards → an account opens in a right-hand drawer.
- **Proposed changes:**
  1. **Period moves to the top** and drives the figures, Signals and cards.
  2. **Tracked posts and Manage accounts become tabs** (Overview · Posts ·
     Accounts) instead of sub-views reached by header buttons, so the way back
     is always visible.
  3. **Every figure says its basis and age** ("as read 22 Dec, 00:00").
  4. Cards stay, one scale per account (accounts differ by two orders of
     magnitude, so no shared chart).

```
 Growth Tracking                                              [ Usage ] [ + Add ]
 [ Overview | Posts 12 | Accounts ]
 [ 7d | 30d | 90d | All ]                               Read 22 Dec, 00:00
 ┌ Followers ─────┐ ┌ Change ────────┐ ┌ Accounts ─────┐ ┌ Fastest ──────┐
 │ 1.2m           │ │ +8,431         │ │ 14 tracked    │ │ @cole +4.2%   │
 └────────────────┘ └────────────────┘ └───────────────┘ └───────────────┘
 Signals (threshold ——○——)   @cole +12% on 20 Dec · @mia stopped reading
 [All] [X] [Facebook] [Category…] [Stopped 1]                    [⌕ Search /]
 ┌ ★ @cole  X ──────┐ ┌ @mia  Facebook ──┐ ┌ …
 │ 684,120  +2.1%   │ │ 13,004  −0.3%    │ │
 │ ╱╲╱‾‾ sparkline  │ │ ‾‾╲_ sparkline   │ │
 └──────────────────┘ └──────────────────┘ └
```

### Inventory (what must survive)

| # | Behaviour | Where now |
|---|---|---|
| 1 | Page state, not routes: switching views costs no read; heading takes focus on a view change | `page.tsx` |
| 2 | `?account=` opens that account once, then leaves the URL | `page.tsx` |
| 3 | Overview shows active accounts only; Accounts lists all, with Stopped | `page.tsx`, `ManageAccountsTab` |
| 4 | Filter chips (platform, category, stopped), search (cards only), pins, spike threshold with deferred grid | `page.tsx`, `SignalsStrip` |
| 5 | Stale banner when the whole roster's newest read is old | `page.tsx` |
| 6 | Account drawer: history, posts, refresh, tracking on/off, category, delete; a post drills in the same drawer | `AccountSheet`, `AccountPanel`, `PostDetailSheet` |
| 7 | Posts: track by link, sync, stop/resume, delete, full history, spend | `PostsTab`, `PostsTable`, `TrackPostBar` |
| 8 | Accounts: add, track, track posts, category (create), delete; usage and cost dialog | `ManageAccountsTab`, `UsageDialog` |
| 9 | **No new way to start an Apify run**; cooldowns and breakers untouched (rule 9d) | services, `UsageDialog` |

**Changed while building.** Signals follow the page's period instead of a fixed
seven days, as the mockup shows. The 1d and 3d windows are only in the account
drawer. The "largest account" figure is gone. View, period, filter and search are
in the address. Focus stays on the chosen tab instead of moving to the heading.
Stop tracking now asks first from the Accounts table too. The drawer counted
stopped posts among those Refresh now would read; it no longer does.

---

## Users — Index pattern (Resources approved)

Spoke: `documentation/user-management.md`. Purpose: find a person and change their record or access. Main action: **Add person**. Users: admins and holders of the Users page.

Inventory (kept unless noted):

1. Sections Not set up / Active / No access / Archived; archived only when its filter is chosen.
2. Filters Status, Account, Group, Employment with counts that each ignore their own facet; search by name or email; all in the address (`stage, account, group, type, q`). **Changed:** the side rail is now the filter bar Resources uses.
3. Row: name, avatar, stage, Telegram warning, groups, email, job title, end date, onboarding progress or last seen, app version, copy email.
4. Select rows, add them all to a group. **Changed:** the tick box is always visible.
5. Add person: employee or freelancer (end date, clock in, pages for admins).
6. Record panel: access switch, freelancer end date, clock-in and pages, groups with Undo, time tracking switch, every record field, access history (read only when opened), resend welcome, convert, archive, restore, delete by typing the name, unsaved-changes guard, one Save for the fields, failed save opens and focuses the first bad field.
7. States: skeleton, nobody yet, nothing matches with Clear filters, failed load with Retry.

## SMM — Dashboard, Viral Accounts, Admin

Converted one to one: same pages, same flows, same requests. Only the parts REDESIGN §4.4 names change shape.

**Shape.** Dashboard is Today: week calendar, account board as a table (was a card column beside the calendar), bonus section, stacked. Viral Accounts is a read-only index grouped by network. Admin keeps its three tabs; the tab headings go because the header names the page.

**Behaviour inventory**
1. Dashboard shows only the signed-in user's active accounts; a row opens the account (information and content tabs, content editable).
2. Scheduling from a day: viral-copy question first, then the post form; Back keeps what was typed; the account comes from the link.
3. A post can be viewed, edited, deleted and (on Dashboard, Bonus accounts only) submitted for bonus; an untouched date is never re-sent.
4. Show all posts is paged, with view/edit/delete/bonus.
5. Viral Accounts: grouped by network, suggester shown, submit a suggestion, check a link without writing anything.
6. Admin database: each network loads only when opened or searched; inline edits are staged and written only by Save; leaving with unsaved edits asks first; status and delete are confirmed.
7. Admin schedule: every user's posts by week, poster shown; no scheduling from here.
8. Admin bonus: round picker with the current one marked, submissions grouped by person, approve/reject, payout override, start a round, previous rounds, page suggestions (approve may offer to create the account).

## Creator Management — Index pattern (Resources approved; BUILT)

Spokes: `documentation/ca-salary.md`, `documentation/telegram.md`. Purpose: keep creators' portal accounts, the other accounts they run, and how each signs in. Main action: **Add creator**. Users: holders of the Creator Management page.

Inventory (kept unless noted):

1. Table of creators with sub-accounts indented beneath, expanded by default. **Changed:** the handle sits under the name.
2. **New:** search (name, handle, Telegram name, sub-account) and filters Status, Platform, Telegram with counts, all in the address (`status, platform, telegram, q`). Archived creators show only when that filter is chosen, as before behind a toggle.
3. Telegram state per row; not connected and no platform are warnings.
4. Add creator: photo, stage name, handle, platform (OnlyFans to start), Drive link, AI creator (only when adding). Ends on the Telegram link. A failed photo warns and does not read as a failed add.
5. **Changed:** one record drawer replaces the edit dialog and the sub-accounts dialog: details, Telegram link, detected timezone (read only), sub-accounts, account actions, unsaved-changes guard.
6. Sub-accounts: add with a preview of the name, change platform in place, archive, restore, delete (refused by the server once used on a shift).
7. Copy (new) Telegram link, disconnect Telegram, deactivate, reactivate, archive, restore, delete with "Archive instead". Telegram and access actions are absent for an AI creator. Restoring does not give access back.
8. An archive reports what it did to the schedule, including shifts left with no account.
9. Every write refreshes the shared creator store.
10. States: skeleton, none yet, nothing matches with Clear filters, failed load with Retry.

## Onboarding (Creator Portal) — Index pattern (Resources approved; BUILT)

Spoke: `documentation/creator-onboarding.md`. Purpose: see who has finished their onboarding form and message them. Main action: **Message @handle**. Users: holders of the Onboarding page.

Inventory (kept unless noted):

1. Tabs Applicants and Inbox; the Inbox loads only when opened and its tab counts what needs a look. **New:** tab, stage, mail filter and search are in the address (`view, stage, mail, q`).
2. Applicants by stage with counts (Completed first, In progress, Stalled, Not opened, All). **Changed:** a table. **New:** search by name, stage name, handle or email.
3. Row: name, stage name, track, stage, progress while part-way, when, when and how often the link was sent, by whom. A name opens the answers.
4. Action by stage: message on Telegram and copy the handle, WhatsApp when there is no handle, or send a new link (the old one stops working).
5. Answers: contact first, draft notice, You, Limits as Will make / Won't make with notes, Persona; every label from the question model. **Changed:** a drawer.
6. Inbox: Needs a look, Replied, Filtered out, All with counts; sender, outcome, time, website form, who replied, subject, message with working links, reasons, send error, Send reply.
7. States: skeleton, an empty text per filter, nothing matches with Clear filters, failed load with Retry. **Fixed:** a failed read of the answers left the drawer loading for ever.

## Content Planning — Index pattern (Resources approved; BUILT)

Spokes: `documentation/campaign-tracking.md` (due dates), `documentation/telegram.md`. Purpose: ask creators for content, see what is late, and clear what they finished. Main action: **New request**. Users: holders of the Content Planning page.

Inventory (kept unless noted):

1. **Changed:** one page instead of a creator menu that swapped it. Finished requests to review, then everything outstanding, both across all creators; one creator's full list below, creator first (REDESIGN §4.4). Creator and Show completed are in the address (`creator, completed`).
2. Finished: open, Dismiss, Dismiss all (asks first). **Changed:** a table, five rows until Show all; the section is absent when there is nothing to review.
3. Outstanding grouped by creator, overdue judged in the creator's own timezone. **Changed:** creators with something overdue come first, and the due date still shows beside Overdue.
4. Requests of archived creators are left out of every section and count.
5. Full list: one creator at a time, 20 to a page, Show completed. Nothing is read until a creator is chosen.
6. New request: creator, summary, type, due date, lines of quantity and content, comment, then a check before sending. **Changed:** the check says the creator is told on Telegram; it used to ask staff to do it, which the server already does.
7. Record: every field, created and completed dates, Mark as complete (the creator is not told), Delete (asks first), unsaved-changes guard. **Changed:** a drawer; only edited fields are sent.
8. **Fixed:** the record offered a creator menu whose change the server ignores while the page said Saved. The creator is now shown, not editable.
9. States: skeleton, nothing outstanding, no creator chosen, none for this creator, failed read with Retry (**new**: a refused read used to load for ever).

## Custom Requests (Creator Portal) — Queue pattern (mockup approved 2026-12-23; BUILT)

- **Spoke:** campaign-tracking.md, fan-base.md, notifications.md. **Purpose:** decide on each custom request before it reaches the creator, then follow it until it is made and paid. **Main action:** Approve or Reject. **Users:** holders of the Custom Requests page in the Creator Portal.
- **First Queue page.** Model Submissions, CA Admin's Coverage tab and the CA Dashboard's disputes wait for it.
- **Shape:** what needs a decision comes first, across all creators; then what is under way, unpaid, finished or archived; then the full list for one creator **or** one chat agent.

```
 Custom Requests                                              [ + New request ]
 ┌ Awaiting approval ┐ ┌ In progress ┐ ┌ Unpaid        ┐ ┌ Older than 30 days ┐
 │ 4                 │ │ 11          │ │ $1,240        │ │ 3                  │
 └───────────────────┘ └─────────────┘ └───────────────┘ └────────────────────┘

 To decide  4                                                    oldest first
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ CR-0412 · Custom Request  ◍ Creator A    Fan: sample_fan   waiting 3 days │
 │ "Two-minute clip, red dress, says the name twice"                         │
 │ Length 2 min · Due 27 Dec · Paid $50 of $120 · by Agent B                 │
 │ Priority [None ▾]                      [Open]   [Reject]   [ Approve ]    │
 │ ── after Reject, in place ─────────────────────────────────────────────── │
 │ Reason (the agent sees this)  [ Which name should be said?            ]   │
 │                                              [Cancel]  [ Send back ]      │
 ├──────────────────────────────────────────────────────────────────────────┤
 │ CR-0415 · Call …                                                          │
 └──────────────────────────────────────────────────────────────────────────┘

 [ Under way 14 | Unpaid 9 | Finished 6 | Archived 2 ]           [Dismiss all]
 ┌──────────┬───────────┬────────────┬──────────┬────────────┬──────────────┐
 │ Request  │ Creator   │ Status     │ Due      │ Paid       │              │
 └──────────┴───────────┴────────────┴──────────┴────────────┴──────────────┘

 All requests    [Creator ▾]  or  [Chat agent ▾]
 [⌕ Search code, fan, link, person   /]  [Type ▾]  [Show ▾]
 ┌──────────┬──────┬────────┬──────────┬─────┬─────┬──────┬───────┬────────┬─┐
 │ Request  │ Type │ Status │ Priority │ Due │ Fan │ Paid │ Total │ By     │⋯│
 └──────────┴──────┴────────┴──────────┴─────┴─────┴──────┴───────┴────────┴─┘

 The drawer: heading CR-0412, creator, type, status · Approve / Reject at the
 top while undecided · every field · Actions ⋯ and Save changes at the foot.
```

**Proposed changes** (everything else moves across as it is):

1. **Approve and Reject are on the row**, with the evidence needed to decide. Today they are only inside the record.
2. **The reason for a rejection is typed in the row.** A failed save keeps it.
3. **The two donuts become numbers.** Unpaid by creator and by agent moves to the Unpaid tab, which can be grouped by either; age is on every row of the queue. The number of requests waiting per creator is on the creator filter.
4. **The four boards become one table with tabs.** Rejected requests stay under Under way.
5. The full list still reads one creator or one agent at a time.

**Decided by the user (2026-12-23).** Mark as complete has one behaviour, the table's: a finished request stays under Finished until somebody dismisses it.

**Added while building.** Edits still in the record go with an approval or a rejection (they used to be dropped without a word). Delete is still only here. Marking a dismissed request as incomplete brings it back into the queue.

### Inventory (what must survive)

| # | Behaviour |
|---|---|
| 1 | Counts awaiting and in progress by creator; unpaid total by creator and by agent; age of open requests in four bands with the over-30-days count |
| 2 | Finished and archived requests: open, Dismiss, Dismiss all. Outstanding: awaiting, in progress, rejected. Unpaid: any request paid less than its total |
| 3 | Requests of archived creators are left out everywhere; campaigns never appear |
| 4 | One creator's list, or one chat agent's (active members of CA), never both. Search spans archived; type filter; Archived only; Show completed |
| 5 | Record: every field by type (length, address, call type, social platform and username, call time), fan name and link, money, due date and its timezone, priority, manager comment, who created and last edited it |
| 6 | Approve (with the priority), Reject with a required reason, Approve after a rejection, Mark as complete, Mark as incomplete, Transfer, Archive (the total drops to what was paid), Unarchive, Delete |
| 7 | New request: type, creator, account when there is a choice, fan from the fan base, details, then a check before sending. The due-date timezone starts as the creator's |
| 8 | Archive writes `isArchived: false` explicitly (campaign-tracking.md). Transfer goes through its own route |

### Fixed while building

- Dismiss, Dismiss all, Mark as complete or incomplete, Archive, Unarchive and Delete in the tables say they worked even when the server refused.
- A refused read shows a skeleton or "No custom requests found" for ever.
- The badges used as filters are not real controls.
- The full list says "none found" while it is still loading.

## Campaigns — Index pattern (Resources approved; BUILT)

Spokes: `documentation/campaign-tracking.md`, `documentation/fan-base.md`. Purpose: keep track of what fans on a BF Experience, Hubby or VIP plan have paid. Main action: **New campaign**. Users: holders of the Campaigns page.

Inventory (kept unless noted):

1. **Changed:** one page instead of a creator menu that swapped it. The viewer's own unpaid campaigns across all creators, then one creator's full list, creator first (REDESIGN §4.4).
2. Own unpaid campaigns grouped by creator with the amount each fan has paid. **Changed:** cards, most unpaid first, replace the donut and its hover breakdown; the advice to follow up, archive or transfer is visible text, not a tooltip. Campaigns of archived creators are left out.
3. Full list: one creator at a time, 20 to a page, AI creators included, Show archived. **New:** search by fan, link or person, newest first; creator, type, search and archived are in the address (`creator, type, q, archived`).
4. Record: every field, creator, type, who created and last edited it. **Changed:** a drawer with an unsaved-changes guard; only edited fields are sent, and an amount that is not a number is refused.
5. Transfer (active CA members, never the current owner), Archive (counts as paid in full), Unarchive. **Changed:** Archive says how much stops counting and that the old amounts do not come back.
6. New campaign: type, creator, account when there is a choice, fan from the fan base, details, then a check before adding. **Changed:** two steps, not three; Next is always pressable and shows what is missing.
7. States: skeleton, nothing unpaid, no creator chosen, none for this creator, nothing matches with Clear filters, failed read with Retry (**new**: loading and refused reads both used to look like an empty list).

## Custom Requests (CA Portal) — Index pattern (Resources approved; BUILT)

Spokes: `documentation/campaign-tracking.md`, `documentation/fan-base.md`. Purpose: a chat agent raises requests, answers what a manager sent back, and follows them until they are made and paid. Main action: **New request**. Users: holders of the CA Custom Requests page.

Inventory (kept unless noted):

1. **Changed:** one page instead of a creator menu that swapped it: Needs info, the viewer's own requests across all creators, then one creator's full list (REDESIGN §4.4).
2. Needs info: the viewer's rejected requests with the manager's comment. **Changed:** a list; the carousel is gone (F3).
3. Own requests grouped by creator: awaiting, in progress, and completed but unpaid, with status, code and amounts. **Changed:** whole creators show, not nine to a page; most unpaid first. **New:** overdue, judged in the zone the date was quoted in, else the creator's. The donut is the amount beside each creator and one total, which still includes requests that need info.
4. Requests of archived creators are left out of 2 and 3; campaigns never appear.
5. Full list: one creator at a time, 20 to a page, by status. Search by code, fan, link or person reaches archived requests; Type; Show completed; Archived only. **Changed:** the filters are real controls and in the address (`creator, type, q, completed, archived`); type also narrows a search and the archived list.
6. Record: every field by type, manager comment, priority, who created and last edited it. **Changed:** a drawer with an unsaved-changes guard; only edited fields are sent; the call type is shown.
7. Resubmitting: the agent's own rejected request goes back to Awaiting Approval with `*Resubmitted*` added to the comment. **Changed:** from the full list too, not only from Needs info. A colleague's rejected request is only saved, as before.
8. Transfer, Archive (the total drops to what was paid, `isArchived: false` written explicitly), Unarchive (back to In Progress, asks first).
9. New request: type, creator, account when there is a choice, fan, details by type, due date in the creator's timezone to start, then a check that says the account manager approves it first.
10. States: skeleton, nothing under way, no creator chosen, none, nothing archived, nothing matches with Clear filters, failed read with Retry (**new**: loading and refused reads both used to look like an empty list).

## GoLogin window — Index pattern (BUILT)

Spoke: `documentation/gologin.md`. Purpose: open the right browser profile without colliding with a colleague. Main action: **Launch** on a row. Users: everyone with a GoLogin seat; members, profiles, folders and sharing are granted one by one. It keeps its own frame (window at least 900×600) until step 9 makes it a tab.

Inventory (kept unless noted):

1. Gates in order: checking the seat, seat check failed, no seat, setup (Orbita, sign in, API token), token rejected, first load. **Changed:** the note on where to find the token sits with the token field's step.
2. Header: Refresh, Members, Sharing, New profile, each only for someone who may use it.
3. Search (`/`), folders with counts, Pinned as the default when there are pins, eight folders then "+N more", Edit folders. Pressing the chosen folder again returns to All.
4. Count line with the list's age, the truncated-workspace notice and the offline notice. **Changed:** a failed read no longer says "0 profiles".
5. Saving banner; Orbita-not-installed notice with Install.
6. Open on this machine: always present, outside search and folders; an open profile is listed once. **Changed:** in a window too short for both, the page scrolls so the list never falls under its minimum height.
7. Rows: status, Open / In use with the holder / No proxy / Proxy failed with Edit proxy or "Ask a manager", OS mark, proxy, last activity, notes, two folders and "+N", short id for managers, Launch / Retry / In use / Stop / Starting / Saving, admin Release. `j` and `k` walk the actions.
8. Options: Pin, Edit profile, Add to folder, Share profile, Delete (refused while open, Undo for 10 seconds). Someone with no management permission gets a pin toggle.
9. Launching a profile GoLogin reports as open outside Bluu asks first; releasing someone's lock asks first.
10. New profile (a half-filled form survives closing), Edit profile (drawer, unsaved-changes guard, read-only fingerprint). Dates in the viewer's timezone (**changed**).
11. Folders, Sharing (people first, or one profile), Members. **Changed:** their actions are always visible, not on hover; leftover seats are explained in visible text; failed reads have Retry.
12. Close guard and Orbita download cover everything, including an open dialog, and cannot be dismissed. **Changed:** never both at once; the close guard wins.
13. The session lock, the pre-0.12.0 refusal and every server check are untouched.

## Public pages, first set (BUILT): front door, download, shared prompt, shared snip, terms, raffle

Spokes: `documentation/auth.md`, `electron.md`, `prompt-library.md`, `snipping-tool.md`, `onboarding.md`. Each page keeps its own frame (no app shell) and must work on a phone and in any browser. One mark for all of them: `components/public/BrandLogo`.

Inventory (kept unless noted):

1. `/desktop-only`: four ways on (creator, applicant, staff, everyone else), each to its own destination.
2. `/download`: the visitor's platform is picked for them, one direct download with its version, the after-download step, how to tell which Mac, support links. **Changed:** the three platforms are radio cards, not tabs; the Rosetta note says plainly what happens.
3. `/p/[shareId]`: title, model, marks and highlights, Copy, Open in Bluu Backend, and the gone page. No names. **Changed:** says so when the browser refuses the copy.
4. `/s/[shareId]`: image or recording, title, description, Copy, Download, the gone page; the switch to the redirect URL when a signature expires; the duration-resolving seek; the keys. **Changed:** the sliders speak seconds and percent; the speed menu opens inside the player in full screen, where it could not be seen before.
5. `/terms`: wording untouched, `TERMS_VERSION` untouched; only the markup and the table's look.
6. `/raffle`: participants, tickets, prizes and their order, spin, winner, automatic next spin. **Changed:** Reset asks first; no confetti under reduced motion; a participant keeps the colour they were given; the button after a win says what comes next.
7. No route, token, middleware rule or API changed.

## Model application `/model-submissions` (BUILT)

Spoke: `documentation/model-submissions.md`. Purpose: a stranger applies, on a phone, in about three minutes. Main action: **Continue**, then **Submit application**.

Inventory (kept unless noted):

1. Steps: you, more about you, OnlyFans (only for someone who has an account), photos. The step index can never point past the end.
2. Every field, its keyboard and autofill hints, the number and age filters, the username prefixes, Telegram or WhatsApp with one shared message, the dial code guessed from the time zone. **Changed:** Country and City have their own labels and errors.
3. Continue checks the step. **Changed:** it moves to the first problem; the "at least 3" message leaves once there are three.
4. Photos upload when picked, by button or drop, with Retry, Remove (which frees the slot), a live count and each reason once. **Fixed:** two photos finishing at the same moment could lose one's result.
5. The sample earnings screenshot; the notice with the terms on the last step.
6. Draft in memory only, recovered after a crash with its session; the crash page; the trap field; the time taken.
7. Submitting, a refused submit, errors mapped to fields, the thank-you screen.
8. Payload, endpoints, schema and limits unchanged.

## Creator onboarding `/join/[token]` (BUILT)

Spoke: `documentation/creator-onboarding.md`. Purpose: an approved applicant gives us what we need, without it feeling long. Main action: **Begin / Pick up where you left off**, then **Continue**, then **Send to Bluu Rock**.

Inventory (kept unless noted):

1. Welcome: the pass with their name, the three sets with minutes, "welcome back" with progress. **Changed:** a long name shrinks to fit the pass.
2. The set strip: progress per set, and the way back to a set already reached.
3. Questions by kind (text, long text, handle, date, number, money, one choice, several), hints, "From your application", optional marks, questions that appear by an earlier answer. Continue moves to the first problem.
4. Limits deck: 25 cards, Yes and No, `Y` `N` `←` `→`, moving on by itself, notes, the tally that jumps to a card, "Anything we missed?". **Changed:** the "choose yes or no" message sits by the buttons, where a phone shows it.
5. Set breaks with the punched pass; the live persona card (a strip on a phone).
6. Review: one row per screen with what is still needed; sending names how many answers are missing and goes to the first.
7. Saved / Saving / Offline / Retrying / Link replaced; the three autosave layers, the resume point and the 409 and 404 answers are untouched.
8. Done with the stamped pass and one burst; quiet on a later visit; the dead-link page; the crash page.
9. Token, endpoints, question model and prefill unchanged.

## Training `/training` (BUILT)

Spoke: `documentation/training.md`. Purpose: a candidate on a trial signs in, reads the rules and sits timed, recorded tests. Main action: **Continue / Sign in**, then **Start**, then the uploads or answers.

Inventory (kept unless noted):

1. Sign-in: email, then the emailed 6-digit code in six boxes (`InputOTP`), a new code after 45 s and a spam question first, a different email, the trap field, the time taken; the same words whether or not an address was approved. **Changed:** a message about a wrong code leaves once the code is edited.
2. Name, once. Home: one row per module, skipped when there is only one. **Changed:** a loading state is drawn.
3. Module: the result of the last test with focus on it, the explainer, the seven tests with one action each, the briefing (no images), the 15 s watch, the tab title.
4. Screen check: share, preview, the still that must arrive, the confirmation, share another screen; Start says what is missing; a device that cannot share can only read.
5. Room for T1 to T6: the clock and its phases, progress, recording line, brief that folds, datasets, explainer drawer, one slot per image with Retry and Replace, T4's identity picks that swap, T5's corrections, T6's grid and viewing-only inspiration, working files, the task record. **Changed:** a refused identity pick is explained on its own row; hiding the brief leaves keyboard focus on the control that shows it again.
6. Room for T7: one image at a time, all shown images stay, `Ctrl` or `⌘` with `Enter` for the next, each answer's save state.
7. The lock while the screen is not shared; the offline and recording warnings; finish early; time up; ended by the team; training stopped; the crash page.
8. Datasets: a tab per identity, single downloads, Download all built in the browser, failed files named with Retry. **Changed:** images that did not load can be tried again.
9. The cookie, endpoints, clock, recorder, upload rules and the briefs' wording unchanged.

## Register of approved custom components (REDESIGN.md §3.6)

Kept here until it is copied into REDESIGN.md §3.6, which is the user's file.

| Component | Reason |
|---|---|
| `components/rich-text/RichPromptEditor.tsx` | HeroUI has no rich-text editor. A `contentEditable` body with a toolbar whose buttons must never take focus (the selection would collapse before the mark applies), so they are plain buttons; the colour picker is an in-place panel so it stays inside whatever modal holds the editor |
| `app/(main)/(app)/applications/snipping-tool/_components/ShortcutRecorder.tsx` | A key-capture field. It must own every keystroke while recording (Enter and Space included), which a React Aria button's own press handling would act on first, so it is a plain button with HeroUI's `button` classes |
| `components/time-tracking/ShiftRing.tsx` | An SVG gauge of the day; no HeroUI part draws it |
| `components/timesheet/DayTimeline.tsx` | Session evidence timeline: percentage-positioned segments with a roving tab stop (raw `<button>`, reasoned lint disable) |
| `components/tables/PlainTable.tsx` | Rows that hold their own controls (the Sharing matrix, the training roster). HeroUI's `Table` is an arrow-key grid, which would take those controls out of the Tab order; a real `<table>` with HeroUI's table classes keeps them Tab stops with row and column headers |
| Shift Management's schedule grid (`AdminShifts`, on `PlainTable`) and `ShiftCard` | People by day, with several controls in a cell; HeroUI's calendars pick dates and hold no content. A shift is a React Aria button, its leave status a second one |
| `components/growth/Sparkline.tsx` | A hand-drawn SVG trend, one per card and table row; a recharts instance each would load the library on every visit |
| Growth Tracking's `AccountCard`, and the sortable headings in `PostsTable` (on `PlainTable`) | HeroUI's `Card` is not pressable, so the card holds a React Aria button under its content. HeroUI's `Table` cannot group rows by author |
| `components/charts/Chart.tsx` | HeroUI has no charts. The shared recharts frame, axis, tooltip and legend on theme tokens |
| `components/brand/PlatformMark.tsx` | Windows and Apple marks as inline SVG. Lucide ships no brand icons and Tabler is being removed |
| `components/smm/dashboard/WeekCalendar.tsx` | A seven-day schedule of posts; HeroUI's calendars pick dates and hold no content. A post card and the empty part of a day column are plain buttons (reasoned lint disables) |
| `components/public/BrandLogo.tsx` | The logo lockup on public pages, a plain `<img>` of a static file |
| `app/s/_components/SnipVideo.tsx` | HeroUI has no video player, and the browser's own controls show a recording without a length as a live stream. The controls are HeroUI Buttons and Sliders |
| The wheel in `app/raffle/page.tsx` | A drawn, spinning wheel; no HeroUI part draws it |
| `app/join/_components/Pass.tsx` | The onboarding pass, a drawn object handed over on arrival; no HeroUI part is a credential |
| The tally in `app/join/_components/LimitsDeck.tsx`, and the set strip in `OnboardingApp` | Progress that is also navigation; HeroUI's ProgressBar and Meter cannot be pressed |
| `app/training/_components/Countdown.tsx` | The test clock, the largest thing on the page, with its own phases; no HeroUI part counts down |

---

## Shift Calendar — Schedule pattern (follows the approved Shift Management; BUILT 2026-12-23)

- **Spoke:** ca-salary.md §14. **Purpose:** see who is on each creator, and fill
  the hours nobody is. **Main action:** open a shift, or add one in a gap.
  **Users:** agents (read), `shift-management` holders (edit).

| # | Behaviour | Now |
|---|---|---|
| 1 | Week paging, picker, Today | `components/filters/WeekNav` (shared with Schedule) |
| 2 | Hide fully covered, and the band's *Show them* | One switch, *Only accounts with gaps*; they were the same control twice |
| 3 | Accounts with uncovered hours, and the total, from now on | Summary line above the grid |
| 4 | Sub-accounts as their own indented rows; an archived account only while it holds a shift | Kept |
| 5 | Agent, hours, OT, "You", coverage strip, gap in words; past gaps neutral | Kept; the exact gap times are on hover |
| 6 | Editors add (creator filled in, no employee chosen), edit, delete | The shared `ShiftEditor` |
| 7 | Readers see no attendance, leave or time worked | Unchanged; the API decides |

**Changed while building:** every shift in a cell is listed (a fourth was hidden
behind "+1 more" with no way to open it); a failed load of the shifts or of the
creators says so instead of showing every account as uncovered; adding is a
button in the cell, not a click anywhere in it, so it works by keyboard.

---

## Creator Earnings — Report pattern (follows the approved Growth Tracking; BUILT 2026-12-23)

- **Spoke:** onlymonster.md (*Analytics*). **Purpose:** see where each creator's
  money comes from, and which links pay. **Main action:** choose a creator.
  **Users:** staff with the page permission.

| # | Behaviour | Now |
|---|---|---|
| 1 | Six period presets and a custom range | A list and one date range, kept in the address with the creator and basis |
| 2 | Gross / net, opening on net; every figure says which | Kept; the sentence beside the switch says what it means |
| 3 | Four figures across every creator, against the previous period | Kept |
| 4 | A card per creator: earnings, change, trend, source mix; archived and unplaced accounts marked | Kept; a chosen card scopes the rest |
| 5 | Earnings by source, breaks for missing days, the OnlyMonster cutover | Kept |
| 6 | Subscribers: new / returning / free trial, and earlier totals | Kept |
| 7 | Messaging facts, rev share when set | Kept |
| 8 | Links (top 60) and creators compared | Kept; twelve links show first |
| 9 | When the data was synced | Kept |

**Changed while building:** choosing a creator no longer blanks the whole page,
only the part that changes; a slow answer for an old choice can no longer replace
the current one (`useAnalytics`).

---

## Chatter Analytics and the agent report — Report pattern (BUILT 2026-12-23)

- **Spoke:** onlymonster.md (*Analytics*), time-tracking.md §4b. **Purpose:** who
  sold what, and what needs a look. **Main action:** open an agent.
  **Users:** agents (the board and their own figures), `ca-admin` (reports, flags).

| # | Behaviour | Now |
|---|---|---|
| 1 | Seven presets and a custom range; a preset's days come from the server | `useChatterPeriod`, kept in the address on both pages |
| 2 | Team sales with change, split and days | Kept |
| 3 | One named board ranked by gross on one scale; "You" marked; per-hour rates up to 3 months; unlinked archive rows without a place | Kept. **The row type still carries sales only** (rule 9k) |
| 4 | Your place, PPV, tips, unlock rate, days, messaging; the note when activity starts later | Kept |
| 5 | Flags and links to reports for admins only | Kept, last on the page |
| 6 | Report: five figures, OnlyMonster's own figure, days, accounts, monitoring note, flags | Kept |
| 7 | Shifts opening to a minute timeline: state, BuddyX hours, typing, flags, captures, screenshots folded into runs | Kept; the BuddyX key shows only when there are such hours |

**Changed while building:** going back from a report keeps the period (the link
carried it, the page ignored it).

---

## Fan Analytics, All fans and the fan report — Report with an Index tab (BUILT 2026-12-23)

- **Spoke:** fan-base.md, onlymonster.md (*Analytics*). **Purpose:** who to message,
  and what one fan is worth. **Main action:** open a fan.
  **Users:** agents (creators they are rostered on), `ca-admin` (all, plus links).

| # | Behaviour | Now |
|---|---|---|
| 1 | Insights / All fans, creator picker, four periods | Kept, now in the address with the search, filter and sort |
| 2 | Four figures; Worth a message; Top spenders by period or lifetime | Kept. Both lists show 10, then *Show more* up to the same 25 |
| 3 | Spend distribution, new subscribers, links (admin only) | Kept |
| 4 | All fans: search by name, id, handle or link; five filters with counts; four sorts; 50 a page | Kept, on the shared `FilterBar`; a page change returns to the top |
| 5 | Rename, revert, where the name came from | Kept |
| 6 | Handle-only fan: link to an id (admin) and move to the new address | Kept |
| 7 | Report: figures, months, per creator, customs with money, purchases, names, earned by, acquired through, subscriptions | Kept |
| 8 | Fan not found; not rostered; failed with Retry | Kept |

---

## My Salary and the shared salary parts — Report pattern (BUILT 2026-12-23)

- **Spoke:** ca-salary.md. **Purpose:** what am I paid, and why. **Main action:**
  read one month. **Users:** agents; CA Admin → Payroll reuses the same parts.

| # | Behaviour | Now |
|---|---|---|
| 1 | Month in the address; no month opens the one payroll still owes; future months fall back | Kept |
| 2 | Finalised notice with who finalised it | Kept, as an Alert |
| 3 | Overview: salary, commission + hourly, ladder, gross, net, hours, days, sales, best day | Kept; the figures sit beside the headline |
| 4 | How this was calculated | Kept, one Disclosure |
| 5 | Daily breakdown: edited, note, missing shift, overtime and leave marks; shifts under a day; totals | Kept |
| 6 | A date opens that day's sales and focus follows | Kept |
| 7 | Sales: four figures, by day, by creator, by type, ledger with search and filters, 150 rows then the rest, reversals, leave, moved away | Kept. Creator and Type now show counts; two date pickers became one range |
| 8 | Payroll only: edit a figure with a reason, revert, remove an Infloww sale | Kept |

**Pay check:** the same made-up month, open and finalised, was read off the old and
the new build: every figure in every row is identical.

**Changed while building:** a refresh that fails now says so above the earlier
figures (it used to fail silently); "Your commission rate is follows" is corrected.

---

## CA Dashboard — Today pattern (schedule and time off BUILT 2026-12-23; disputes column waits)

- **Spoke:** ca-salary.md §§6–7. **Purpose:** what am I earning, how much time off is
  left, when do I work. **Main action:** request time off or claim cover on a day.
  **Users:** agents.

| # | Behaviour | Now |
|---|---|---|
| 1 | Salary card on the month still owed; last payout for a few days | Kept |
| 2 | Time off left (unpaid by month, paid by year), pending count, decisions until dismissed | Kept; a decision is a row, not a pill |
| 3 | Week as rows, month as a grid in Full schedule | Kept; the week can also be picked from a calendar |
| 4 | Request leave on a shift, withdraw a pending one, balances and notice in the dialog | Kept |
| 5 | Overtime in the day: claim, withdraw, past days still claimable; what waits next week | Kept |
| 6 | Pay rules for cover and overtime said outright in the week | Kept |
| 7 | Each part fails on its own, with Retry | Kept; a leave list that fails now offers Retry in the schedule too |
| 8 | Sale disputes | **Not rebuilt.** A Queue region: waits for the first Queue page to be approved |

---

## CA Admin — Rates (Form pattern) and the page shell (BUILT 2026-12-23)

- **Spoke:** ca-salary.md. **Purpose:** the tables every salary figure comes from.
  **Main action:** review the impact, then save. **Users:** `ca-admin` reads, an
  administrator edits.

| # | Behaviour | Now |
|---|---|---|
| 1 | Five tabs, `?tab=` and `?agent=` in the address without a navigation, old `payroll` / `disputes` links | Kept |
| 2 | Commission tiers, hourly rates, the two-shift rule, deduction, grace, default length | Kept |
| 3 | Problems named while typing; nothing saved live | Kept, beside the Save button |
| 4 | Review prices the open months, then a confirm shows payroll before and after | Kept |
| 5 | Worked example from the draft | Kept; hidden while the draft has a problem |

**Changed while building:** clearing a number to retype it no longer turns it into 0;
an empty box is named as a problem.

---

## CA Admin — Payroll (List and Detail patterns) (BUILT 2026-12-23)

- **Spoke:** ca-salary.md §10. **Purpose:** check every agent's month, fix what is wrong,
  close it. **Main action:** Finalise N ready agents. **Users:** `ca-admin`.

| # | Behaviour | Now |
|---|---|---|
| 1 | Roster sorted by any column; figures descend first, names ascend first | Kept |
| 2 | Per-agent flags: rate, finalised, edited days, days with sales but no shift | Kept as chips; now read out by a screen reader too |
| 3 | Close the month in one dialog: untick, held back and why, note, one agent at a time, failures named | Kept |
| 4 | One agent: previous / next in roster order, figures, rate ladder, editable days, sales report | Kept |
| 5 | Finalise / reopen one month, with the consequence stated | Kept |

**Changed while building:** a failed agent month has Retry; Next agent keeps keyboard focus;
a slow answer for one month can no longer replace the month now on screen; a dialog cannot
be dismissed while it is saving.

---

## CA Admin — Overview (Analytics pattern) (BUILT 2026-12-23)

- **Spoke:** ca-salary.md, "The Overview tab". **Purpose:** which creators the month's money
  came from, whether any of it rests on one person, and what it cost.
  **Main action:** open an agent on Payroll. **Users:** `ca-admin`.

| # | Behaviour | Now |
|---|---|---|
| 1 | Six month figures: revenue and its change, payroll cost, share, profit, hours, agents earning | Kept, as tiles |
| 2 | Things to check, each naming its rows; says so when there is nothing | Kept; the names come first, then why it matters |
| 3 | Agent × creator grid on one shared scale, ten creators then the rest folded | Kept |
| 4 | Profitability by agent, ranked, with a total | Kept; "Wage" now reads "Hourly pay", as on Payroll |
| 5 | Creators by revenue, with sellers and cover as two columns, and "Sole cover" | Kept |
| 6 | Any agent name opens them on Payroll | Kept |

**Changed while building:** the wide grid scrolls inside its own frame instead of widening the page.
Column explanations open on keyboard focus as well as on hover.

## CA Admin — Sales (List pattern) (BUILT 2026-12-23)

- **Spokes:** buddyx.md §5b, onlymonster.md §mapping. **Purpose:** every sale in a period, who holds
  it, and whether that is right. **Main action:** move a sale to the right agent. **Users:** `ca-admin`;
  mapping changes need the admin claim.

| # | Behaviour | Now |
|---|---|---|
| 1 | Period by month or dates, last sync, refresh | Kept; a failed refresh says so above the earlier figures |
| 2 | Moved by dispute, with Overturn | Unchanged, still the old look (waits for the Queue pattern) |
| 3 | Attention lines, each leading to its rows or its ruling | Kept; five show, the rest fold |
| 4 | Views with counts (All, Unassigned, Off schedule, Disputed, Removed), All / Tips / PPV | Kept |
| 5 | Search, holder, creator, dispute outcome | Kept, as menus with counts; the creator list is the creators with sales in the period |
| 6 | Ledger with holder note, who was on shift, source, flags, gross and net | Kept; gross over net, early in the row |
| 7 | One-click move onto the schedule, with Undo | Kept, as "Move here" beside the name it means |
| 8 | Reassign with a reason; bulk move to schedule, an agent or nobody | Kept; refused rows stay selected |
| 9 | Open a claim from its outcome | Kept (the dialog still has the old look) |
| 10 | OnlyMonster mapping: migration, balances, accounts, members, manual links | Kept, folded at the bottom |

**Changed while building:** a sale held by an open claim says "Open dispute" instead of showing a
disabled button. The actions column stays in view when the table scrolls sideways.
