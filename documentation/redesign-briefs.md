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
