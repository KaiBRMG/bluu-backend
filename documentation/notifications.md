# Notification System

> All notification **content** is centralized in one file; all **writes** go through one batch helper. Follow both rules — copy edits and new events have exactly one correct place each.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/lib/notificationContent.ts` | **ONLY** place notification copy (titles, messages, types, actionUrls) lives. Named factory functions returning `NotificationContent`. |
| `src/lib/middleware/apiHelpers.ts` | `addNotificationToBatch(batch, userId, content)` — writes to Firestore with boilerplate fields |
| `src/hooks/useNotifications.tsx` | The page's notifications: runs the stream here, or reads it from the desktop shell's service host |
| `src/lib/notifications/` | The stream itself (listener, desktop banner, sound) and the host service. See [electron.md](electron.md#the-service-host) |
| `src/components/frame/NotificationsButton.tsx` | UI surface: the bell in the page header and its HeroUI Popover (the old `NotificationTray`, rebuilt in v2.0 Phase 1). The type/read dot, the bell strike and the badge keep their behaviour. |
| `src/hooks/useAdminNotifications.ts` | Admin broadcast/announcement management |
| `src/lib/automatedNotifications.ts` | **Display-only catalogue** of every *automated* notification (trigger, recipients, source route). Derives its copy by calling the real factories with `{token}` placeholders — it never retypes a title or message. |
| `src/lib/services/opsAlerts.ts` | `sendOpsAlertOnce` / `clearOpsAlert` + the single-maintainer recipient uid, for operational diagnostics (today: the OnlyMonster sync alert) |
| `src/lib/notificationTypeBadge.ts` | Two maps, one per ground. `notificationTypeBadge(type)` — chip label/colour (a HeroUI `Chip` colour, rendered by `TypeChip`) for the **admin** surfaces. `notificationTypeDot(type)` — the `-400` semantic hue for the **tray's** leading dot on the near-black panel. Import the one that matches the surface; never re-map a type to a hex inline. |
| `src/components/admin/notifications/AutomatedNotificationsList.tsx` | Renders the catalogue on the **Automated** tab of `/admin-portal/notifications` |
| `src/components/admin/notifications/NotificationLogsList.tsx` + `src/hooks/useNotificationLogs.ts` | The **Logs** tab — the delivery log, one row per `notifications` doc. See "The admin notifications page" below. |
| `src/lib/services/telegramService.ts` | **Server-only** Telegram Bot API delivery + recipient resolution. Owns formatting, never copy. See "Telegram alerts" below. |
| `src/lib/notificationActionUrl.ts` | Pure classifier: is an `actionUrl` an app route or an external link? Shared by the client helper below **and** the server (which normalises before storing). See RULE 3. |
| `src/lib/notificationNavigation.ts` | `navigateToNotificationAction(router, actionUrl)` — the **only** place an `actionUrl` is followed. External vs internal branch + arms `NavigationWatchdog`. See RULE 3. |
| API: `src/app/api/notifications/*` | `create`, `dismiss`, `mark-read` |
| API: `src/app/api/admin/notifications/*` | admin send + `[batchId]/recipients` (GET) + `[batchId]` (DELETE = "unsend": removes every per-user notification doc for the batch + the batch record) + `logs` (GET — the delivery log behind the Logs tab) |

## Firestore

- `notifications/{docId}` — per-user notification records.
- `notifications-batches/{batchId}` — admin broadcast batches.

---

## RULE 1 — Content lives in ONE file

All notification content is centralized in `src/lib/notificationContent.ts`. Each notification is a **named factory function** returning a `NotificationContent` object. **When adding or editing notification copy, only edit this file.**

## RULE 2 — Write via `addNotificationToBatch`

`addNotificationToBatch` (from `apiHelpers.ts`) handles boilerplate fields: `read`, `dismissedByUser`, `createdAt`, `announcement`, `announcementExpiry`.

```ts
import { addNotificationToBatch } from '@/lib/middleware/apiHelpers';
import { notifications } from '@/lib/notificationContent';

const batch = adminDb.batch();
addNotificationToBatch(batch, userId, notifications.crCompleted(cr, stageName));
await batch.commit();
```

## RULE 3 — Following an `actionUrl` goes through `navigateToNotificationAction`

`src/lib/notificationNavigation.ts` is the only place a notification's `actionUrl` is acted on. All three surfaces call it — the tray (`NotificationsButton`), Home's notifications card (`components/home/NotificationsCard.tsx`), and a click on the OS toast (`useNotifications`, from `notification:navigate` or, when the host runs notifications, its `open` notice):

```ts
import { navigateToNotificationAction } from '@/lib/notificationNavigation';
navigateToNotificationAction(router, notification.actionUrl); // no-ops on null/undefined
```

It settles two things that must not be allowed to drift apart between surfaces:

- **An external action URL opens in the system browser**, never `router.push` — pushing an external URL navigates the Electron window itself off the app. `window.open` is correct inside Electron: `setWindowOpenHandler` turns it into `shell.openExternal` and denies the popup.
- **What counts as external is decided by `classifyNotificationAction`** in [`notificationActionUrl.ts`](../src/lib/notificationActionUrl.ts), **not** a `startsWith('http')` check. That check was the original implementation and it was wrong: an admin who typed `www.example.com` into the create dialog's external-URL field stored exactly that, the check missed it, and every surface `router.push`ed it — navigating the Electron window to a nonexistent route that 404s instead of opening the browser. The rule is now *an internal route is a path starting with `/`*; a scheme-less host (`example.com/x`) is external and gets `https://` prepended, `//host` is external, and an unsafe scheme (`javascript:`, `file:`, `data:`) resolves to **no action at all** rather than being pushed or handed to the shell.
- **The same classifier normalises on write.** `POST /api/admin/notifications` stores the canonical form, so a value in Firestore is unambiguous regardless of which surface later reads it, and the create dialog uses it to preview and validate the field (an unusable external URL blocks submit). Defence in depth — the read-side classification stands on its own, which is what fixes notifications that were *already* stored badly.
- **A relative one goes through [`openPage`](../src/lib/openPage.ts)**, which uses the page's own tab where the desktop shell allows several.
- **A relative one arms [`NavigationWatchdog`](../src/components/NavigationWatchdog.tsx)** via its exported `watchNavigation(to, source)`. The watchdog's own listener only sees anchor clicks; a `router.push` gives it nothing to observe, so without this call an action URL is the one navigation it cannot rescue — and the worst one to lose, because clicking the notification is also what dismisses it. Rescues from this path are tagged `source: notification-action` in Sentry. `watchNavigation` only schedules a check (4s) and no-ops when there is no transition to watch, so calling it is never a navigation of its own.

Any new surface that renders notifications must use this helper rather than re-implementing the branch.

---

## Notification Events → Factory Functions

Every row below is **automated** — fired by a handler on an event, never sent by hand. `Recipients` is the authority on fan-out.

| Event | Factory | Recipients | Sent by |
|---|---|---|---|
| Staff birthday (daily cron, 08:00 UTC) | `notifications.staffBirthday(firstName)` | the employee whose birthday it is (+ Telegram) | `cron/birthday-notifications` → `services/birthdayNotifications.ts` |
| Task (once-off or recurring) assigned by an admin | `notifications.taskAssigned(title, kind, assignerName)` | the assignee (+ Telegram) | `api/tasks` (POST, PUT), via `notifyUsers` |
| New user — welcome message | `notifications.welcomeToTeam(firstName)` | the new user | `services/userService.ts` |
| New user — admin alert | `notifications.adminNewUserAlert()` | **every uid in `groups/admin.members`** (do not hardcode an admin uid) | `services/userService.ts` |
| CR submitted | `notifications.crCreated(creatorName, stageName)` | every uid in `groups/OFAM.members` | `campaign-tracking/create` |
| CR rejected | `notifications.crRejected(editorName, cr, stageName)` | the entry's `createdBy` | `campaign-tracking/[id]` |
| CR completed | `notifications.crCompleted(cr, stageName)` | `groups/OFAM.members` | `campaign-tracking/[id]` **and** `campaign-tracking/[id]/creator-complete` |
| CR/campaign transferred **by its owner** | `notifications.crTransferred(transferrerName, creatorName, actionUrl)` | the receiving uid | `campaign-tracking/[id]/transfer` |
| CR/campaign transferred **by someone else** (manager) | `notifications.crTransferredOnBehalf(previousOwnerName, creatorName, actionUrl)` | the receiving uid | `campaign-tracking/[id]/transfer` |
| Leave approved | `notifications.leaveApproved(leaveLabel, dateStr)` | the requesting user | `shifts/leave/[leaveId]/approve` |
| Leave denied | `notifications.leaveDenied(leaveLabel, dateStr)` | the requesting user | `shifts/leave/[leaveId]/approve` |
| Leave requested | `notifications.leaveRequested(requesterName, leaveLabel, dateStr, reason?)` | **one named approver** — `CA_LEAVE_ALERT_RECIPIENT_UID` | `shifts/leave` (POST) |
| Approved leave withdrawn | `notifications.leaveWithdrawn(requesterName, leaveLabel, dateStr, revertedLabel)` | **one named approver** — `CA_LEAVE_ALERT_RECIPIENT_UID` | `shifts/leave/[leaveId]` (DELETE) |
| Overtime assigned | `notifications.overtimeAssigned(creatorList, dateStr)` | the assigned agent — **coalesced**, one message per agent per day | `ca-coverage/assign` (POST) **and** `shifts` (POST) / `shifts/[shiftId]` (PUT) queue · `cron/ca-notifications` sends |
| Overtime cancelled | `notifications.overtimeCancelled(creatorList, dateStr)` | each agent who was covering — **coalesced** the same way | `shifts/leave/[leaveId]` (DELETE) queues · `cron/ca-notifications` sends |
| Overtime still unassigned | `notifications.overtimeUnassigned(creatorList, dateStr)` | **one named approver** — `CA_LEAVE_ALERT_RECIPIENT_UID` | `cron/ca-notifications` — the day before, from 09:00 salary-local |
| Overtime still available | `notifications.overtimeUnclaimed(creatorList, dateStr)` | every chat agent **except the absentee** — grouped so each message names only accounts that recipient may claim | `cron/ca-notifications` — the day before, from 09:00 salary-local; unclaimed offers only |
| Overtime claimed | `notifications.overtimeClaimed(agentName, creatorList, dateStr)` | **one named approver** — `CA_LEAVE_ALERT_RECIPIENT_UID` — **coalesced**, one message per claimant per day; a claim withdrawn inside the quiet period is taken back out | `ca-coverage/claim` (POST) queues, (DELETE) dequeues · `cron/ca-notifications` sends |
| Payday in 3 days | `notifications.paydayApproaching(monthLabel)` | every chat agent | `cron/ca-notifications` |
| Salary finalised | `notifications.salaryFinalized(monthLabel)` | the agent whose month was frozen | `ca-salary/finalize` |
| Commission tier reached | `notifications.commissionTierUp(percent, monthLabel)` | the agent who crossed the band | the OnlyMonster pay derivation (`onlymonsterPayService`), `disputes/[disputeId]/ca-approval`, `disputes/[disputeId]/admin-approval`, `ca-sales/[saleId]/transfer` (PUT and DELETE), `ca-sales/transfer-bulk` **and** `ca-salary/override` — all through `tierNotices.announceTierCrossings` |
| Dispute assigned | `notifications.disputeAssigned(createdByName)` | each current holder of a claimed tip — one claim splits into one dispute per holder (skipped for `'No One'`) | `disputes` (POST) via `disputeTransfer.fileDisputes` |
| Dispute — CA approved | `notifications.disputeCaApproved(assignedToName, count)` | the dispute's `createdBy` — **coalesced**, one message per filer | `disputes/[disputeId]/ca-approval` queues — the holder's approval is final, so the copy says the sale **has moved** · `cron/ca-notifications` sends |
| Dispute — CA rejected | `notifications.disputeCaRejected(assignedToName, reasons, count)` | the dispute's `createdBy` — **coalesced** the same way | `disputes/[disputeId]/ca-approval` queues · `cron/ca-notifications` sends |
| Dispute — admin approved | `notifications.disputeAdminApproved(count)` | the dispute's `createdBy` — **coalesced** | `disputes/[disputeId]/admin-approval` queues (an unassigned claim, or ruling in a holder's place) · `cron/ca-notifications` sends |
| Dispute — admin rejected | `notifications.disputeAdminRejected(reasons, count)` | the dispute's `createdBy` — **coalesced** | `disputes/[disputeId]/admin-approval` queues (an unassigned claim, or an overturn) · `cron/ca-notifications` sends |
| Content request completed | `notifications.contentPlanCompleted(stageName, contentSummary)` | `groups/OFAM.members` | `content-planning/[id]/creator-complete` |
| Model application received | `notifications.modelSubmissionReceived(applicantName, location)` | every user whose `permittedPageIds` contains `apps-model-submissions` | `model-submissions/submit` |
| Creator onboarding completed | `notifications.creatorOnboardingCompleted(name, stageName)` | every user whose `permittedPageIds` contains `creators-onboarding` (+ Telegram) | `join/[token]/complete` |
| Desktop app updated | `notifications.releaseNote(version)` | each user as they reach `APP_UPDATE.releaseNote.version` | `user/app-version` |
| OnlyMonster sync failing | `notifications.onlymonsterSyncFailing(reason)` | **one named maintainer** (`OPS_ALERT_RECIPIENT_UID`) — **once per incident**; never while `ONLYMONSTER_API_KEY` is unset | `cron/onlymonster-sync` via `onlymonsterSyncService` — see [onlymonster.md](onlymonster.md#alerting) |

### Operational alerts — one recipient, once ever (or once per incident)

The OnlyMonster sync alert is an operational diagnostic, not a workflow event, and it breaks the "iterate `groups/admin.members`, never hardcode a uid" rule on purpose. That rule exists to stop a notification **meant for all admins** silently reaching only the one whose id someone typed. This is the opposite: it names a key and a job, and it is addressed to the person who maintains that integration. Broadcasting it would be noise for everyone who cannot act.

The uid is a single named constant, `OPS_ALERT_RECIPIENT_UID` in [`src/lib/services/opsAlerts.ts`](../src/lib/services/opsAlerts.ts), with exactly one definition. **Change it there when ownership moves** — nothing else refers to it.

`sendOpsAlertOnce(key, content)` is what makes an alert once-ever, with two guards that fail differently:

- a **latch document** (`onlyfans-meta/ops-alerts`, denied to every client by the Firestore rule) survives lambdas, deploys, and the recipient dismissing the notification. **The collection name is a historical accident** — this module began as the OF Manager's alerting (removed 2026-12-21) — and it is kept so the live `onlymonster-sync-failing` latch is not dropped;
- a **deterministic doc id** (`{uid}__ops-{key}`) means two instances reading the latch in the same instant write one document rather than two.

`clearOpsAlert(key)` re-arms a latch for a condition that recovers on its own, which makes that alert once-per-*incident* rather than once-ever (the OnlyMonster sync alert does this). It is catalogued on the Automated tab — an admin should be able to see that it exists.

### Chat-agent coverage & salary — the two mechanisms worth knowing

Eight of the rows above belong to the CA subsystem, restored after the deliberate silence documented in [ca-salary.md](ca-salary.md#11-notifications). Two things about them are not like any other notification in the app.

**The two leave alerts — and the overtime-claimed alert — go to one named uid**, `CA_LEAVE_ALERT_RECIPIENT_UID` in [`services/caNotifications.ts`](../src/lib/services/caNotifications.ts) — the same carve-out as the operational alerts above, and for the same reason. "Never hardcode a uid" exists so a notification *meant for all admins* cannot silently reach one person; leave approval is genuinely one person's queue, and fanning it out would be noise for every admin who does not approve leave. One definition, changed there when the responsibility moves.

**The two coverage alerts are coalesced, not sent inline.** One absence releases *every* creator the agent was covering, and an admin assigns them one at a time down the board — so sending per assignment would message the same person four times in a minute. `POST /api/ca-coverage/assign` therefore **queues** into `ca-coverage-notices`, one document per `(kind, agent, day)`, merging creator names with `arrayUnion` as they arrive. `/api/cron/ca-notifications` (every 5 minutes) sends each queue once it has been quiet for 3 minutes and deletes it; there is no "sent" flag, so a notice either exists (owed) or does not (delivered). Withdrawing approved leave queues the mirror-image `cancelled` notice through the same path.

The delay cannot live inside the request: a serverless function cannot be trusted to still exist in three minutes' time, and a notification that silently never arrives is worse than one that arrives eight minutes late.

**`commissionTierUp` needs stored memory.** Salary is derived on read (ca-salary.md §1), so recomputing a month tells you what band an agent is on and never what band they were last *told* about. `ca-salary-tier-notices/{uid}_{month}` is that memory, and the first sight of an agent-month writes a baseline rather than announcing one — otherwise the 1st of every month would greet everyone with "you are now earning 2.5%". Only an increase notifies; a tier that falls (a large reversal dated mid-month) lowers the stored mark silently, so re-crossing the band notifies again.

### Release notes ("what's new") — gated on the installed build

The one notification whose recipient list is decided by **what version of the desktop app someone is running**, not by an action they took. It exists so a release can announce itself only to people who can actually use it.

**It is deliberately absent from the Automated tab** — the single sanctioned exception to cross-cutting rule 15. That tab records what the system sends *on an ongoing basis*; a release note is once-off and self-disarming, so listing it would describe standing behaviour that does not exist. The exception is noted in `automatedNotifications.ts` itself so nobody "fixes" it.

- **The gate is `APP_UPDATE.releaseNote` in [`src/lib/appUpdateConfig.ts`](../src/lib/appUpdateConfig.ts)** — `{ version }`, or `null` (the default between releases, meaning nobody is notified). It sits in the update config on purpose: that file is already the per-release gate of record, and this is its mirror image — `mac`/`win` target people who have **not** updated, `releaseNote` targets people who **have**.
- **Not per-platform.** The update *prompt* is, because it asks people to do work; a note just says what changed. Where a release lands differently on the two platforms, the copy says so — the current one covers the timer widget as a single feature with two surfaces (menu bar on Mac, HUD on Windows).
- **The copy is `notifications.releaseNote(version)`** and, unlike every other factory, it is **rewritten per release** — it describes one specific build. Bumping `releaseNote.version` without rewriting the message ships the previous release's copy, which is the only real failure mode here. Same commit, always.
- **Delivered once per user, ever.** `users/{uid}.releaseNoteNotifiedVersion` records what they have been told about; the notification also uses a deterministic doc id (`{uid}__release-{version}`) so two app starts racing cannot produce two.
- **Trigger: `POST /api/user/app-version`**, driven by [`AppVersionReporter`](../src/components/AppVersionReporter.tsx) on app start. That component posts for **two** reasons — the reported build changed, *or* a note is owed for the build already reported. The second is not redundant: a user who updated **before** the note was armed has already reported that version, so a change-only trigger would never fire for them again.
- **Users still in first-run onboarding are skipped.** A brand-new user has no "before" to compare the release against — the whole app is new to them — and the note would land in their tray while they are still granting OS permissions. `POST /api/user/app-version` checks `hasCompletedOnboarding` off the snapshot it already reads and, when it is not `true`, **stamps `releaseNoteNotifiedVersion` without sending**. Marking rather than skipping is the point: the note must not arrive late the moment they finish onboarding. It suppresses only the note armed at that moment — the next release reaches them normally.
- **The client's opinion is never trusted.** `releaseNoteAppliesTo()` is re-evaluated server-side against the version that request just reported, so nobody can ask for a note about a build they are not on.
- **Safe to arm in the same push as the code**, unlike `latestVersion` — cross-cutting rule 14's two-push order does not apply to this field. It can only fire for a build that already reports the target version, and nobody is on that build before the release exists.

## The admin notifications page

`/admin-portal/notifications` has three tabs:

- **One-Time Notifications** — history of manual admin broadcasts (`notifications-batches`), click a row for per-recipient read/dismiss state and to unsend. Batches that were also pushed to Telegram carry a "Telegram" chip next to the title.
- **Automated** — a **read-only** catalogue of the table above, grouped by category, from `src/lib/automatedNotifications.ts`. Expanding an entry shows the message template (interpolated values render as `{token}` chips), what fires it, who receives it, the `actionUrl`, and the source route. An entry with `telegramEnabled: true` carries the same "Telegram" chip as the One-Time Notifications tab. Nothing on this tab is sendable, editable or unsendable — it exists so admins can see what the system sends on its own.

  **A separate Creators section sits below the categories**, from `AUTOMATED_CREATOR_NOTIFICATIONS` — see [Creator notifications](#creator-notifications-telegram-only) below.

- **Logs** — the **delivery log**: one row per `notifications` document, i.e. one notification as it landed on one person, across **both** paths (manual broadcasts and automated events). The other two tabs answer "what does the system send" and "what did we send"; this one answers "what actually reached whom, and did they look at it".

### The Logs tab

Backed by `GET /api/admin/notifications/logs` (`admin-notifications` page permission, same tier as the rest of the page) and [`useNotificationLogs`](../src/hooks/useNotificationLogs.ts).

- **The server does one thing: a window, newest first.** The query is `orderBy('createdAt','desc')` with an optional `createdAt >=` bound and a 250-doc page — a **range and an order on the same field**, which is a single-field index Firestore already provides. **Every filter and every sort is client-side, over the fetched page, on purpose:** each server-side facet (type, read, recipient) combined with that order would need its own composite index and the combinations multiply, while the page limit — not the filter — is what caps the read count either way (rule 9).
- **Paging is by document id, not by timestamp.** Every notification in one broadcast shares a `createdAt` to the millisecond, so a timestamp cursor would drop or duplicate a run of them. A cursor pointing at a since-unsent document reports the page as exhausted rather than silently restarting from the top.
- **Two batched, field-masked lookups per page** resolve the names: recipient `displayName` off `users`, and `sentByName` off `admin_notification_batches`. One `getAll` each, one field each.
- **Provenance is read from `batchId`, never from the sender's name.** A batch doc that no longer exists (an unsend) or predates the field leaves `sentByName` null; a row with a `batchId` is still a manual send.
- **Only the first page is cached** (sessionStorage, 2 min) — a deep "load more" stack is unbounded and the cheapest thing to refetch.
- **Facet counts are taken with that facet cleared**, per [DESIGN.md](../DESIGN.md#5-components) — the number beside an option is what selecting it will actually produce.
- **Two things are deliberately not in this log, and the UI says so rather than implying completeness:**
  - **Creators never appear.** They have no in-app tray and therefore no `notifications` document at all — their sends exist only as Telegram messages. The footer line states this.
  - **An unsent batch vanishes entirely.** `DELETE /api/admin/notifications/[batchId]` removes every per-user document, which is the whole point of an unsend; the log is a record of what is *deliverable*, not an append-only audit trail. If an immutable trail is ever needed it has to be written separately at send time — this surface cannot be made into one.

## Creator notifications (Telegram only)

Creators have no in-app notification surface — no `notifications/{docId}` documents, no tray. Four automated events notify them anyway, entirely over Telegram:

| Event | Factory (`telegramMessages.*`) | Recipient | Sent by |
|---|---|---|---|
| Custom request approved (Awaiting Approval → In Progress, `type: 'CR'`) | `creatorNewCustomRequest(fanName, totalAmount)` | The creator | `campaign-tracking/[id]` (PATCH) |
| Item request approved (same transition, `type: 'Item'`) | `creatorNewItemRequest(fanName, totalAmount)` | The creator | `campaign-tracking/[id]` (PATCH) |
| Call approved (same transition, `type: 'Call'`) | `creatorNewScheduledCall(callType, fanName, date, totalAmount)` | The creator | `campaign-tracking/[id]` (PATCH) |
| Content request created | `creatorNewContentRequest()` | The creator | `content-planning` (POST) |

- **Guarded to the genuine approval transition.** The three campaign-tracking events fire only when `prevStatus === 'Awaiting Approval' && newStatus === 'In Progress'` **and** the entry's `type` is `CR`/`Item`/`Call` — never on the BFE/Hubby/VIP campaign types (created directly `In Progress` as a sentinel, never "approved") and never on the unarchive action (also a move into `In Progress`, but not a new request the creator hasn't seen).
- **Delivery is one recipient at a time**, via `sendTelegramToCreator(creatorUid, html)` in `telegramService.ts` — `resolveCreatorChatId` reads `creators/{uid}.telegram.chatId` directly. This is deliberately **not** `resolveChatIds`/`sendTelegramNotification`, which resolve against the `users` collection only (see [telegram.md](telegram.md)).
- **Never throws**, same as every other Telegram send here — a creator who has not linked Telegram (or any Telegram outage) must not fail the staff action that triggered the message.
- **Catalogued despite RULE 1's "bot copy is not catalogued"** — see [telegram.md](telegram.md#rule-1--bot-copy-lives-in-notificationcontentts) for why this is a deliberate, narrow carve-out.

## Telegram alerts

A second delivery channel, **additive to the in-app notification, never a replacement** — two paths use it.

**Manual admin sends.** The Create Notification dialog has an "Also send as a Telegram alert" checkbox; unchecked, the send behaves exactly as it always did **for employee recipients**. Creator recipients are unaffected by the checkbox — see below.

- **Delivery lives in [`src/lib/services/telegramService.ts`](../src/lib/services/telegramService.ts)** and is **server-only**: `TELEGRAM_BOT_TOKEN` must never reach the client. Nothing in `src/components` or `src/hooks` may import it.
- **Order matters.** `POST /api/admin/notifications` commits the Firestore batch **first**, then attempts Telegram. `sendTelegramNotification` never throws — it returns `{ sent, failed, skipped, error }`, the route echoes it as `telegram` on the response, and the dialog toasts a *warning* on a partial failure. A Telegram outage must never lose an in-app notification that is already written.
- **Copy is still the caller's.** The service formats (`<b>Title</b>`, blank line, message) and escapes `& < >` for HTML parse mode. It does not author text — rule 1 is unchanged.
- **`sentViaTelegram: boolean` is written on the batch doc** (`admin_notification_batches`) and shown as a chip on the One-Time Notifications tab. It is `true` whenever the checkbox was checked **or** any creator was a recipient — Telegram genuinely gets used either way. Nothing queries it, so it is exempted from indexing in `firestore.indexes.json` (rule 9).

### Creator recipients in a manual send

The Create Notification dialog's recipient picker also lists every creator individually, plus an "All Creators" pseudo-group (not a real `groups/{id}` doc — expanded server-side from the `creators` collection, filtering archived, the same way a real group expands from `members`). Creator uids never enter `allRecipientUids` (the set that drives `notifications` doc writes) — they go through the separate `creatorIds`/`allCreators` body fields, get no in-app notification, and are sent via `sendTelegramNotificationToCreators` **unconditionally**, regardless of the "Also send as a Telegram alert" checkbox: Telegram is not an *additional* channel for a creator, it is their only one. The route merges the employee-Telegram result and the creator-Telegram result into one `telegram` object before responding, so the client shows a single outcome. See [telegram.md](telegram.md) for the delivery mechanics and [creator notifications](#creator-notifications-telegram-only) above for the parallel automated case.

The recipient list is a narrow, `admin-notifications`-gated projection (`GET /api/admin/notifications/creators`, `uid` + `stageName` only) — deliberately not `/api/admin/creators`, which requires the separate `admin-creator-management` permission and returns far more than a recipient picker needs.

The One-Time Notifications tab's recipients dialog only ever reads `notifications` docs (in-app only), so a creator recipient never appears in its per-row read/dismiss table; it shows the gap as "+N creators notified via Telegram" instead, computed from `batch.recipientCount` minus the fetched row count.

**Automated notifications.** Every event in the table above **except Onboarding** also calls `sendTelegramNotification` with the same recipients and the same `NotificationContent`, right after the in-app batch commits — same order-matters rule, same never-throws contract. The Automated tab marks each wired entry with a Telegram chip (`AutomatedNotification.telegramEnabled`). Onboarding is excluded because a user who has never used the app has nothing to have linked yet; OF Manager's two alerts are excluded because they already have one named recipient and no fan-out to widen.

**`actionUrl` handling is shared by both paths**, in `resolveActionLine()` inside `telegramService.ts`:
- An **external** URL (per `classifyNotificationAction`, [`notificationActionUrl.ts`](../src/lib/notificationActionUrl.ts)) is linked directly: `<a href="…">Open link</a>`.
- An **internal** app route is *not* linked — `src/middleware.ts` rewrites non-Electron page traffic to `/desktop-only`, so a link to an in-app page opened from a phone is a dead end — but it is not silently dropped either. It is resolved against `PAGES` in [`definitions.ts`](../src/lib/definitions.ts) and **named as its full path through the sidebar**: `View on Bluu Backend > CA Portal > Dashboard`.
  - **The teamspace is part of the name, not decoration.** Page titles are only unique *within* a teamspace — "Admin", "Dashboard", "Notifications" and "Disputes" each appear under more than one portal — so the bare title (`> Dashboard`, which is what this used to print) names a page the reader cannot find, and at worst names the wrong one.
  - **A sub-route resolves to its parent page.** Not every `actionUrl` is a `PageDef` href: `/ca-portal/dashboard/salary` is a real destination whose permission is held one segment up. An exact href wins; failing that, the **longest** page href that is a path-boundary prefix of the target does — longest, so a nested page beats its own parent. A `PageDef` with a null `href` (a section header) is never a candidate. Only a target matching nothing at all resolves to no line — never to a breadcrumb naming somewhere the reader was not being sent.

### Recipient resolution

`resolveChatIds(uids)` maps recipient uids onto the chat ids on their user docs, in a single batched `getAll` with a field mask — one read per recipient, no N+1, and only `telegram.chatId` comes back (cross-cutting rule 9). Users who have not linked Telegram simply drop out; **that is the opt-out**, and it is why "Disconnect" in App settings genuinely stops delivery rather than just hiding a badge.

There is deliberately **no `TG_BOT_TEST_ID` fallback any more.** It existed while nobody had linked an account, and it sent every Telegram-flagged broadcast to one test chat. Keeping it after real linking would mean a send whose recipients happen to be unlinked lands in that chat instead of nowhere — misdelivery dressed up as success. An unresolvable send returns `skipped`, and the in-app notification still goes out.

Env vars (server-only, no `NEXT_PUBLIC_` prefix): `TELEGRAM_BOT_TOKEN`, plus `TELEGRAM_WEBHOOK_SECRET` for the bot webhook. Missing the token → the send is `skipped`.

Account linking, the bot webhook and the creator Mini App are all documented in [telegram.md](telegram.md). **Bot copy (`telegramMessages.*`) also lives in `notificationContent.ts`** — rule 1 is about copy, not storage — but it is **not** catalogued in `automatedNotifications.ts`: rule 15 governs in-app notifications, and a bot message on the Automated tab would misdescribe what that tab is.

## Adding a new notification event

1. Add a factory function to `src/lib/notificationContent.ts`.
2. Call `addNotificationToBatch(batch, uid, notifications.yourNew(...))` in the relevant handler; `await batch.commit()`.
3. For admin fan-out, iterate `groups/admin.members` — **never hardcode a uid**.
4. Immediately after the commit, call `await sendTelegramNotification(uids, content)` with the same recipients and the same content object — unless the event is Onboarding or an operational diagnostic, which stay in-app only (see "Automated notifications" under Telegram alerts, above).
5. Add an entry to `AUTOMATED_NOTIFICATIONS` in `src/lib/automatedNotifications.ts` (call your factory with `{token}` placeholders — **never retype the copy** — and set `telegramEnabled: true` if you did step 4) and a row to the table above, so the Automated tab and these docs stay complete.

A creator-facing event (no in-app tray) is different: add the copy to `telegramMessages.*` instead, send with `sendTelegramToCreator`, and add the entry to `AUTOMATED_CREATOR_NOTIFICATIONS` — see [Creator notifications](#creator-notifications-telegram-only) above.
