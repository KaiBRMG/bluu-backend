# Data Layer

> Server services, client data hooks, Firestore collections, and read-optimization rules. This is the shared substrate every feature spoke builds on.

## Dependencies / Interacting Files

| Layer | Location |
|---|---|
| Server services | `src/lib/services/*.ts` |
| Client hooks | `src/hooks/*.ts(x)` |
| Firebase Admin | `src/lib/firebase-admin.ts` (`adminDb`, `adminAuth`) |
| Permission cache | `src/lib/permissionsCache.ts` |
| Query cache util | `src/lib/queryCache.ts` |

---

## Server-Side Services (`src/lib/services/`)

| Service | Responsibility | Key rule |
|---|---|---|
| `userService.ts` | User doc reads (`getUserById`) | **60s in-process cache** — call `invalidateUserCache(uid)` after **any** user doc write in the same handler |
| `pageService.ts` | Page permission resolution | see [permissions.md](permissions.md) |
| `permissionResolver.ts` | Resolves groups/users → `permittedPageIds` | denormalizes onto user docs |
| `groupService.ts` | Group membership | admin claim refresh on membership change |
| `activeSessionService.ts` | `active_sessions/{userId}` presence docs | see [time-tracking.md](time-tracking.md) |
| `timeEntryService.ts` | `time_entries` ledger | written at clock-out |
| `screenshotService.ts` | Screenshot metadata + Storage paths | |
| `shiftService.ts` | Shift definitions | |
| `campaignTrackingService.ts` | `campaign-tracking` reads/writes | see [campaign-tracking.md](campaign-tracking.md) |
| `resourceService.ts` | `app-resources` reads/writes | see [resources.md](resources.md) |
| `promptLibraryService.ts` | `prompt-library` reads/writes + version transactions | 60s cache; see [prompt-library.md](prompt-library.md) |
| `teamspaceService.ts` | Teamspace data | |
| `smmService.ts` | SMM access gates, current round, link-usage lookup, serializers | see [smm-portal.md](smm-portal.md) |

---

## Client-Side Data Hooks (`src/hooks/`)

| Hook | Source | Cache | Notes |
|---|---|---|---|
| `useUserData` | live `onSnapshot` on user doc | IndexedDB (Firestore) on reload | Source of truth for `enableScreenshots`, groups, `sessionToken`. **`loading` is false while a signed-in user's first snapshot is still arriving** — check `failed` (the listener errored) before showing a load failure, never `!loading && !userData` |
| `useTimesheetData` | timesheet API | sessionStorage, 5 min TTL | Call `invalidateTimesheetCache(uid)` after clock-in/out |
| `useDisputesData` | all disputes API routes | sessionStorage, 5 min (creator/CA lists) | see [disputes] |
| `useCreators` | `/api/creators` | sessionStorage, 5 min, key `bluu_creators_v2` | **Canonical** source of creator names + `photoURL`. Do **not** fetch `/api/creators` directly. |
| `useBasicUsers` | `/api/users/display-names` | sessionStorage, 5 min | Full employee list **incl. archived** — for pickers and UID→name maps |
| `useUserName` | built on `useBasicUsers` | — | Canonical client-side `uid → displayName`. Do **not** roll your own `/api/users/display-names` fetch. See [user-management.md](user-management.md#user-name-resolution) |
| `usePermissions` | permission map | localStorage (no TTL) via `permissionsCache.ts` | |
| `useSmmAccounts` / `useSmmBonus` / `useSmmUsers` | SMM API routes | sessionStorage, 5 min | see [smm-portal.md](smm-portal.md#client-hooks--caching) |
| `useSmmPosts` | SMM posts API | in-memory per-week only (high churn) | cleared on any post mutation |
| `useAuthFetch` | — | — | Shared bearer-token fetch helper (extracted from `useDisputesData`) |
| `usePromptLibrary` | `/api/prompt-library` via `PromptLibraryProvider` | sessionStorage, 5 min, key `bluu_prompt_library_v4` (captions: `bluu_caption_library_v1`) | One provider per library subtree; mutations patch state + cache in place (never re-read). Version histories fetched per prompt, memoised for the session. see [prompt-library.md](prompt-library.md) |

**Caching pattern (sessionStorage hooks):** versioned key + 5-min TTL, mirrored across `useCreators` / `useResources` / `useBasicUsers`. Reuse this pattern for new reference-data hooks rather than fetching in components.

**Reload is the refresh.** Pages carry no refresh button: Reload in the desktop shell's bar is the only one. `sessionStorage` survives a reload, so `getCache` / `getCacheEntry` treat anything cached before one as expired. A new cached hook must go through `queryCache` to get this, and must not also let the browser cache the response, or Reload shows old figures. Three kinds of button stay: **Retry** on a failed load, a button that makes the server fetch from a provider (OnlyMonster sync, Growth Tracking's *Refresh now*), and the GoLogin window's Refresh, because that window has no bar.

---

## Firestore Collections

| Collection | Purpose | Type |
|---|---|---|
| `users/{uid}` | Internal employee documents | `UserDocument` |
| `user-access-log/{id}` | Who changed whose access, and when (server-only) | `AccessLogEntry`, see [user-management.md](user-management.md#0d-who-may-change-access) |
| `creators/{uid}` | External creator accounts | `CreatorFullDocument` |
| `active_sessions/{userId}` | Lightweight presence doc; **deleted on clock-out** | `ActiveSessionDocument` |
| `time_entries/{sessionId}` | Permanent ledger, written at clock-out | `TimeEntryLedgerDocument` |
| `page-permissions/{pageId}` | Which groups/users can access each page | |
| `screenshots/{docId}` | Screenshot metadata; Storage paths (full-size + thumbnails) | |
| `shifts/{shiftId}` | Recurring/one-off shift definitions | |
| `disputes/{disputeId}` | Dispute records (CA portal) | `DisputeDocument` |
| `campaign-tracking/{id}` | Custom requests **and** campaigns | see [campaign-tracking.md](campaign-tracking.md) |
| `content-planning/{id}` | Content planning entries | |
| `groups/{groupId}` | Group membership (`.members`) incl. `groups/admin` | |
| `leave_requests/{id}` | Leave requests | |
| `leave-ledger/{id}` | Balance changes made by leave requests (Coverage → History) | see [ca-salary.md](ca-salary.md) §6 |
| `notifications/{docId}`, `notifications-batches/{batchId}` | Notification system | see [notifications.md](notifications.md) |
| `bugs/{id}` | Bug reports | |
| `twitterx-accounts/{id}` | SMM Twitter/X accounts | see [smm-portal.md](smm-portal.md) |
| `twitterx-content-schedule/{accountId}/posts/{postId}` | SMM scheduled posts (**subcollection**) | see [smm-portal.md](smm-portal.md) |
| `twitterx-bonus/{roundId}/submissions/{id}` | SMM bonus rounds + submissions (**subcollection**) | see [smm-portal.md](smm-portal.md) |
| `onlyfans-meta/ops-alerts` | The once-per-incident **latch** behind the one-time operator alerts ([`opsAlerts.ts`](../src/lib/services/opsAlerts.ts), used by the OnlyMonster sync). Server-only; denied to every client. **The collection name is historical** (it began as the OF Manager's) — it is kept so the live latch is not dropped | see [notifications.md](notifications.md) |
| `prompt-library/{id}` (+ `/versions/{n}` **subcollection**) | Prompt heads (current text + metadata) and their edit history | see [prompt-library.md](prompt-library.md) |
| `prompt-library-favourites/{uid}` | Each person's starred prompt ids. Server-only | see [prompt-library.md](prompt-library.md) |
| `prompt-library-meta/taxonomy` | Managed category/tag lists for the Prompt Library | see [prompt-library.md](prompt-library.md) |
| `caption-library`, `caption-library-meta`, `caption-library-favourites` | The Visual Caption Library: same shapes as the three above, plus `image` on the head | see [prompt-library.md](prompt-library.md#the-visual-caption-library) |
| `snips/{shareId}` | Snipping Tool captures. **The doc id IS the public share token**, so a snip id is a secret — never log one or return one to a caller you have not authorised as the owner | see [snipping-tool.md](snipping-tool.md) |

**Subcollections + collection-group indexes:** the `twitterx-*` collections are the first in the repo to use subcollections and `COLLECTION_GROUP` indexes / `fieldOverrides` in `firestore.indexes.json`. See [smm-portal.md](smm-portal.md#indexes-firestoreindexesjson).

**Deprecation:** `TimeEntryDocument` is `@deprecated`. New sessions use `ActiveSessionDocument` + `TimeEntryLedgerDocument`.

---

## Firestore Read Optimization (rules)

- **`getUserById` 60s TTL cache** — any route that writes a user doc **must** call `invalidateUserCache(uid)` in the same handler.
- **Batch reads** use `adminDb.getAll(...refs)` to avoid N+1 reads.
- **`enableScreenshots`** is read from the client-side `useUserData` snapshot, **not** from the time-tracking status API. So are `enableIdleTimeout` and `idleTimeoutMinutes`. All three are **resolved** values (org → group → user) written by `recomputeTimeTrackingSettings` — edit the overrides via `/api/admin/time-tracking-settings`, never the fields. See [time-tracking.md §3f](time-tracking.md#3f-time-tracking-settings-organization--group--user).
- **`isAdmin()`** security rule uses the `request.auth.token.admin` JWT claim → **zero Firestore reads** (see [auth.md](auth.md)).

---

## Firestore Write Optimization (rules)

### Single-field index exemptions

Firestore indexes **every** field of **every** document by default — ascending, descending, and array-contains. For a large string, a long array, or a nested map that nothing ever queries, that is pure write latency, index storage, and pressure on the per-document index-entry caps.

The `fieldOverrides` block in [`firestore.indexes.json`](../firestore.indexes.json) carries two kinds of entry, and they look similar — read the `indexes` array:

- **`"indexes": [...]`** — *additive*. Widens a field's indexing (e.g. giving `posts.postDate` `COLLECTION_GROUP` scope). The `posts` / `submissions` entries are these.
- **`"indexes": []`** — an **exemption**. Removes the field's single-field indexes entirely.

Currently exempted (all write-only payload — nothing filters or orders on them):

| Collection | Fields |
|---|---|
| `time_entries` | `eventLog`, `modifications`, `originalData` |
| `prompt-library` + `versions` | `text`, `textHtml` |
| `prompt-library-favourites` | `promptIds` |
| `caption-library` | `access`, `image`, `share`, `text`, `textHtml` |
| `caption-library-favourites` | `promptIds` |
| `analytics_daily` | `segments`, `sessionBounds`, `hourBuckets`, `sessionIds`, `groupsSnapshot` |
| `model-submission-sessions`, `model-submission-rate` | `expiresAt` (TTL fields — the TTL policy maintains its own index) |
| `users` | `lastActiveAt` (presence stamp — the highest-frequency write on the user doc, and nothing queries it; see [user-management.md](user-management.md#last-seen-vs-last-sign-in)) |
| `users` | `timezoneSource`, `timezoneDetectedAt` (IP timezone detection — read off the doc, never queried; see [user-management.md](user-management.md#0b-timezone--detected-not-declared)) |
| `users` | `welcomeEmailSentAt` (resend cooldown). `accessExpiresAt` stays **indexed**: the hourly expiry cron queries it |
| `user-access-log` | everything except `uid`, the only field queried |

**When adding a field, exempt it if nothing queries it** — particularly free text, HTML, arrays of maps, and any timestamp driving a TTL policy.

**An exemption is not free to reverse.** It *deletes* the field's single-field indexes, so a later query that filters or orders on an exempted field fails until the exemption is removed and the index rebuilt (a backfill over the whole collection). Check the read path before exempting.

### Bulk deletes

Use `bulkWriter()`, not chunked `batch()`, for any delete larger than a handful of documents — `deleteScreenshots` ([screenshotService.ts](../src/lib/services/screenshotService.ts)) and the `analytics_dirty` drain ([functions/index.js](../functions/index.js)) are the two examples. Both delete over a contiguous key range, which is the contention case Firestore calls out; BulkWriter paces itself and retries individual documents where one bad document fails a whole batch.

---

## Session Token (single active session)

`users/{uid}.sessionToken` is a UUID rotated on every login. Client stores it locally; `onSnapshot` on the user doc detects a mismatch and forces sign-out. Detail duplicated in [auth.md](auth.md#single-active-session) — the write path is login; the enforcement path is the client snapshot.
