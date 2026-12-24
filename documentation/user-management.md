# User Management & Data Lifecycle

> Five tightly-coupled concerns: **registration** (how an account comes to exist), **archiving** (soft, non-destructive), **deleting** (hard cascade), **name resolution** (incl. deleted users), and **profile pictures**. Archive vs delete is the primary distinction — one keeps all data, the other erases it.

---

## 0. Registering Users (the only way an account is created)

`POST /api/admin/users`, from the **Add person** button on the user-management page header. Pick the account type first: an **employee** needs full name, nickname (`displayName`), **login email** and a group; a **freelancer** needs only a login email — see [Freelancers](#0c-freelancers).

The group **defaults to the org's default group** (`AdminGroup.isDefault`), not to `unassigned`. Assigning a group is half of what the action exists for, and a `Select` reading "Unassigned — decide later" presents as a deliberate choice rather than a skipped step — which quietly shipped hires who signed in to an empty sidebar. `unassigned` is still selectable; it is just not the default.

Since the personal-email migration, **login is an allowlist check against the docs this creates** ([auth.md](auth.md#the-allowlist-the-authorisation-gate)) — nothing else provisions accounts. Someone not registered here cannot sign in at all.

**Registering emails the new user** a welcome at the login email, with a button to `/download` and the setup steps (`staffWelcomeEmail` in [`templates.ts`](../src/lib/email/templates.ts)). It is best-effort and sent after the response, so a Resend failure never fails the registration; **Resend Welcome Email** in the record's Actions menu sends it again (§0d). Freelancers get a shorter one (`freelancerWelcomeEmail`). The organization manager gets a separate "New user added" email.

- **Authorisation: tier 2** (`user-management` page permission), consistent with the PUT/DELETE handlers on the same page. This is a deliberate widening — anyone with that page can now mint a login. Two exceptions need the admin claim: giving a new freelancer any page, and **registering into the `admin` group**, or the page permission would chain straight into control of the auth graph (same guard as `/api/admin/groups/[groupId]/members`).
- **The email is load-bearing.** A typo means the new hire is turned away with "your account is not in the system". The dialog says so.
- **Uniqueness** is enforced by the `auth-emails` index inside a transaction, so two admins registering the same address cannot both win.
- **The organization manager is emailed** on every registration (and on every archive, access revocation and delete) — see [creator-onboarding.md](creator-onboarding.md#every-automated-email).
- **Collisions:** an orphaned Auth account (no Firestore doc) is *adopted* under its existing uid; an address belonging to a **creator** is refused. Creator registration refuses employee addresses symmetrically. Never merge the two — one uid owning both a `users` and a `creators` doc means one identity in two auth contexts.
### "Invited" — registered but not yet set up

`isInvitedUser` ([`userAccess.ts`](../src/lib/userAccess.ts)) is the single definition, used by GoLogin's Members panel and here by the row mark, the Status facet and the promoted section:

```ts
!user.lastLoginAt || user.hasCompletedOnboarding === false
```

**The span runs to the end of onboarding, not to first login.** A user who signs in once and abandons the flow has submitted nothing — their run is kept and resumes where they left it ([onboarding.md](onboarding.md#onboarding-resumes-where-it-was-left)), but no personal details are stored until the final step. Calling them "Active" would show a complete-looking employee record that is actually empty.

**RULE — the second test must be `=== false`, never a falsy check.** Users created before the onboarding flow shipped have no `hasCompletedOnboarding` field at all, so it arrives as `undefined`; a falsy test would relabel every long-standing employee as "Invited".

`isInvitedUser` feeds `userStage()` in the same file — the derived, closed four-value vocabulary (`invited` / `active` / `no-access` / `archived`) the whole page reads. Three raw fields (`isArchived`, `isActive`, and the two onboarding signals) collapse into one answer to "where is this person?", and each stage has one status colour (`STAGE_COLOR` in [`userStatus.ts`](../src/components/admin/user-management/userStatus.ts)). Precedence is `archived` → past their end date (`no-access`) → `invited` → `no-access` → `active`: archived wins outright, an ended freelancer is not worth chasing, and "not set up" beats "no access" because a record that was never completed is the more useful fact about it.

Surfaced in three places, all from that one definition:
- The **`NOT SET UP` section** at the top of the index — the chase queue is promoted into the list rather than living behind a tab, so "what needs my attention" is answered without a click. A second meta line (`invitedStageLabel`) says whether they never signed in or stalled during onboarding, which is what decides between chasing the person and checking the email for a typo.
- The **Status filter**, with a faceted count.
- The row's **stage chip**.

Invitations do not expire; the promoted section is the chase mechanism.

## 0a. "Last seen" vs "last sign in"

They are two different facts, and the registry used to conflate them. The row meta read `seen 4mo ago` off **`lastLoginAt`**, which is written in exactly one place — `recordSuccessfulLogin`, at sign-in. The Electron shell never reloads itself and staff do not quit it (rule 9c), so for most of the fleet that value is months old. The page was reporting *how long ago someone last signed in* as though it were *how long ago they were last here*, and a room full of daily users rendered as abandoned accounts.

| Field | Written by | Means |
|---|---|---|
| `lastLoginAt` | `recordSuccessfulLogin` ([`userService.ts`](../src/lib/services/userService.ts)) | The last **sign-in**. Still what `isInvitedUser` keys off — `null` is "never signed in", and that meaning is unchanged. |
| `lastActiveAt` | `POST /api/user/presence`, from [`PresenceReporter`](../src/components/PresenceReporter.tsx) | The real **last seen**: the last time the app was open. |

**What counts as online: having the app open in any capacity.** Not "clocked in", and not "interacting".

- `PresenceReporter` is mounted (through `lib/presence/MachineReporters`) in both authenticated layouts — `(main)` and `/gologin` — because each of those windows being open is the app being open. Duplicate pings from someone running more than one are collapsed server-side.
- In `(main)` it sits **outside `LazyProviders`**, deliberately: presence is true before those providers load and stays true while clocked out, so it must not sit behind anything that reads clock state.
- It does **not** gate on `document.visibilityState` — a minimised window is still open, and `backgroundThrottling` is off on every Electron window so the interval holds its cadence. A sleeping machine handles itself: timers do not fire, so nothing is stamped.
- **`active_sessions` cannot substitute for this.** That doc exists only while the user is clocked in and is deleted at clock-out, and the time-tracking heartbeat only runs in the `working` state. Being clocked out is not being away.

**Cost (rule 9).** One ping per window per 10 minutes (one per **machine** for anyone whose `presence` switch is on, because the desktop shell's service host sends it; then pings no longer count open windows), floored at 9 minutes client-side and collapsed to one persisted write per user per 5 minutes per server instance. `POST /api/user/presence` is **read-free** — it never fetches the doc to compare, because a value rendered as "seen 3d ago" does not justify a read per ping. It calls `invalidateUserCache` (rule 2) but deliberately **not** `invalidateAdminUsersCache`: that cache's TTL is 30s and this field's resolution is ~10 minutes, so invalidating would force a full `users` re-read several times a minute for nothing. `lastActiveAt` is **exempt from single-field indexing** — if a "who is online right now" query is ever wanted, the exemption has to be removed and the index rebuilt first ([data-layer.md](data-layer.md#single-field-index-exemptions)).

**RULE — label the fact you are showing.** `lastActiveAt` is absent for anyone who has not opened the app since presence reporting shipped, so both surfaces fall back to the sign-in date *relabelled*, never dressed up as a sighting: the index row says `signed in 4mo ago` (with a tooltip saying why there is no last-seen yet), and the record panel shows **Last Sign In** and **Last Seen** as two separate rows, the latter reading "Not yet recorded".

---

## 0b. Timezone — detected, not declared

A user's timezone drives every time the product renders: shift times, salary day boundaries, sale timestamps, deadlines. It used to be derived from the **address** typed into Settings → Personal Information, through a hand-maintained country → zone map in `timezoneData.ts`. Three things were wrong with that, and all three are now gone:

- **Most users never had one.** The map only ran when somebody opened that form and filled in a country. Everyone else sat on the `timezone: ''` that `ensureUserExists` seeds, and silently read the entire product in UTC — two hours out in SAST, eight in Manila. `TimezoneNotice` exists because of this failure mode.
- **A whole country resolved to one zone.** Every US employee became `America/New_York`.
- **The map was a validation gate on an unrelated field.** A country it did not know made the *address* invalid.

**What happens now.** Vercel's Edge Network tags every request with `x-vercel-ip-timezone`, a real IANA zone, for free — no geocoding call, no external API, no extra round trip.

| Field | Written by | Means |
|---|---|---|
| `timezone` / `timezoneOffset` | `POST /api/user/timezone` (auto) or `POST /api/user/update` from App settings (manual) | The zone every surface renders in. Read through [`useViewerTimezone()`](../src/hooks/useViewerTimezone.ts) / `safeTimezone()` — never raw (rule 9g). |
| `timezoneSource` | Same two paths — `'auto'` server-side only, `'manual'` only from App settings | Which of them owns the field. |
| `timezoneDetectedAt` | `POST /api/user/timezone` | When detection last wrote. Diagnostic; nothing queries it. |

- [`TimezoneReporter`](../src/components/TimezoneReporter.tsx) (mounted on the `(main)` layout, outside `LazyProviders`) pings on mount, on focus/`online`, and on a 6-hour interval. The interval is the point: the shell never reloads (rule 9c), so a sign-in hook would reach most of the fleet roughly never — and this is what makes a relocation, or a DST shift in the stored offset label, land within a working day.
- **RULE — a manual choice is final.** Saving in App settings stamps `timezoneSource: 'manual'` and detection then refuses to touch the zone, forever. This is the answer to the VPN case, which is detection's known false positive: an `'auto'` zone is one click away from being permanent, whereas what it replaced was UTC for everyone who never went looking.
- **RULE — a client may declare a zone *chosen*, never *detected*.** `/api/user/update` 400s any `timezoneSource` other than `'manual'`; `'auto'` is written only by `/api/user/timezone`, from the request's own IP. Accepting it on the update route would let a client clear the manual latch behind the user's back. That route also now rejects a `timezone` or `additionalTimezones` entry that is not a real IANA zone.
- Detection is **best-effort**: the header is absent off-platform (local `next dev`), where the route falls back to the device's own `Intl` zone sent in the body — client input, so it is validated and only ever consulted when the header is missing. Nothing may assume a user has a timezone; `''` is still a normal state and rule 9g still applies in full.

**Cost (rules 9 and 9i).** One small request per window per six hours, and **none at all** once a user has chosen manually. The route's read is the 60s-cached `getUserById`, collapsed further by a 30-minute per-uid throttle per server instance, and it **writes only when the zone or the offset label actually changed** — steady state for the whole fleet is a cached read and no write. Both new fields are exempt from single-field indexing ([data-layer.md](data-layer.md#single-field-index-exemptions)).

---

## 0b. The page shape

`/admin-portal/user-management` is **one filtered index of people** (the Index pattern, [REDESIGN.md](../REDESIGN.md) §4.4), built on HeroUI. It replaced a four-tab layout in which three tabs rendered the same component with booleans that collapsed to predicates already available as filters inside it.

| Piece | File | Note |
|---|---|---|
| Page shell, filtering, faceted counts, URL state | [`page.tsx`](../src/app/(main)/(app)/admin-portal/user-management/page.tsx) | Filters live in the query string (`stage`, `account`, `group`, `type`, `q`) via [`urlParams.ts`](../src/lib/urlParams.ts) |
| Filter bar (search, Status / Account / Group / Employment) | `UserFilterBar.tsx` + `components/filters/FacetMenu.tsx` | Counts are computed with that one facet cleared, so a count is what clicking will produce. `/` focuses search |
| Sectioned two-line index + bulk selection | `EmployeeIndex.tsx` | Sections are the `userStage` vocabulary |
| Group picker (record field + bulk add) | `GroupSelect.tsx` | The shared `TokenPicker` |
| Registration dialog | `NewUserDialog.tsx` | The page's primary action, in the header (`PageActions`) |
| Freelancer controls | `FreelancerFields.tsx`, `FreelancerDialogs.tsx` | End date (presets: No end date, 1 week, 1 month, 3 months, or a calendar) and the page list (an accordion per teamspace with "N of M" counts), shared by both dialogs and the record; end-date and convert dialogs |
| Access history | `AccessHistory.tsx` | Rendered, and so fetched, only while its section is open |
| Record panel | `UserDetailDrawer.tsx` → `UserDetailContent.tsx` | Right-hand `Drawer` with a dirty-state guard |

The Time Tracking switch writes the whole `time-tracking` permission map back, so it stays disabled until that map has been read.

**RULES for this surface:**
- **Archived is opt-in, never implicit.** An empty `stage` filter means every stage *except* archived. Nothing may surface archived users without the facet being selected.
- **Group membership is edited on the person**, from the record's Access & Permissions block — it writes immediately and toasts with an Undo. There is no separate group-membership screen; "who is in Ops?" is the Group facet. Bulk assignment is row selection in the index plus **Add to group**.
- **Group names are greyscale attribute chips.** The old `groupColors.ts` hashed the name into ten saturated hues; DESIGN.md §6 bans that by name. Deleted — do not reintroduce it.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/hooks/useBasicUsers.ts` | `/api/users/display-names` — all users incl. archived |
| `src/hooks/useUserName.ts` | `uid → displayName` map (built on `useBasicUsers`) |
| `src/hooks/useAdminUsers.ts` | `/api/admin/users` — user management (incl. archived) |
| `src/hooks/useDisputesData.ts` | `/api/disputes/users` — filters archived server-side |
| `src/components/DeletedUser.tsx` | Renders italic *Deleted User* + `resolveUserName(uid, names)` |
| `src/components/people/UserAvatar.tsx` | The avatar renderer for finished pages (rule 7) |
| `src/components/pickers/TokenPicker.tsx` | The one picker for people, creators, groups and labels (`DESIGN.md`, Token Picker). Hands its choice over once, on close |
| `src/components/people/PersonPicker.tsx` | `TokenPicker` with faces; searches name and email |
| `src/components/people/UserAvatarStack.tsx` | Several people as overlapping avatars with a `+N` (Sharing → Individuals) |
| `src/components/PresenceReporter.tsx` | Stamps `lastActiveAt` — the real "last seen". Mounted in all three authenticated layouts |
| API: `/api/user/presence/route.ts` | The read-free write half of presence |
| `src/components/TimezoneReporter.tsx` | Triggers IP timezone detection. `(main)` layout only |
| API: `/api/user/timezone/route.ts` | Detects the zone from `x-vercel-ip-timezone`; never overrides a manual choice |
| API: `/api/admin/users/[uid]/route.ts` | Profile edits, revoke/archive, DELETE cascade |
| `src/lib/userAccess.ts` | Account type and "may this person come in?" — the one definition |
| `src/lib/services/userLifecycleService.ts`, `accessLogService.ts` | Every access change and its history |
| API: `/api/users/display-names/route.ts` | Basic user list |
| API: `/api/shifts/week/route.ts` | `userMap` excludes archived |
| API: `/api/disputes/route.ts` | Resolves creator/participant photoURLs + names |

---

## 0c. Freelancers

Someone let in for a while, without the staff paperwork. `users/{uid}.accountType: 'freelancer'` — **absent means employee**, so nobody was backfilled. It decides behaviour; the older `employmentType` ("Contractor") is an HR label and decides nothing. The rules live in one client-safe file, [`userAccess.ts`](../src/lib/userAccess.ts), read by both the server and the renderer.

| | Employee | Freelancer |
|---|---|---|
| Registered with | Name, nickname, email, group | Email; optionally an end date, clock-in and pages |
| Onboarding | Six steps | One field: display name (plus the permission steps if they clock in) — [onboarding.md](onboarding.md#freelancers) |
| Gets pages from | Groups and direct grants | **Direct grants only** (`setDirectPageGrants`) |
| Always has | Home, Tasks, Resources, Settings | Home, Tasks, Settings |
| Access ends | When someone revokes it | Same, or by itself on the end date |

- **RULE — a freelancer joins no group** (`groups: []`), and `POST /api/admin/groups/[groupId]/members` refuses them. Membership means more than pages: `CA` alone puts someone on the salary roster, in the overtime alerts and behind the compulsory Telegram dialog.
- **RULE — `user-management` and `sharing` cannot be granted to one** (`FREELANCER_UNGRANTABLE_PAGES`), enforced in `pageService` so the Sharing page cannot get round it.
- **What they can fetch is limited on the server**, by `withAuth`'s `freelancers` option — see [auth.md](auth.md#freelancers-on-tier-1-routes). A granted page that needs colleagues' names gets them without emails, job titles or group member lists.
- **Clock-in is the `time-tracking` page**, off by default. It has its own switch because it also brings the screen-recording and notification steps.
- Announcements, `welcomeToTeam` and `adminNewUserAlert` are not sent to them: all three are about joining the staff.

### End date

`accessExpiresAt`, optional, freelancers only. The admin picks a day; access lasts to the **end of that day in the admin's timezone**, which the dialog names (`endOfCalendarDayMs`).

- **Refused from the exact moment** by `isAccessBlocked` — in `withAuth`, both login paths, the device lookup and `firestore.rules`' `hasPagePermission()`. An open window signs itself out on a timer in `AuthWrapper`.
- **`GET /api/cron/access-expiry` tidies up hourly**: it sets `isActive: false` and runs the same offboarding as a manual revoke. Nothing about being refused waits for it.
- Restoring someone whose date has passed goes through the end-date dialog, because it needs a new date or none. `PUT /api/admin/users/[uid]` answers 409 otherwise.
- If they are clocked in at that moment, the nightly stale-session job closes the session, as with a manual revoke.

### Converting to an employee

Record → Actions → **Convert to Employee** asks for first name, last name and group, because employee onboarding never collects them. It clears the end date, keeps their pages and sets `hasCompletedOnboarding: false`, so full onboarding starts — once they are clocked out, never mid-shift.

## 0d. Who may change access

**The admin claim is required** to revoke, restore, archive, delete, set an end date, convert, or choose a freelancer's pages, and nobody can revoke or archive themselves. Holding the `user-management` page lets someone register people, edit profile fields, resend the welcome email and read the history. Before 2026-12 that page alone could revoke or delete an admin.

| Route | Does | Tier |
|---|---|---|
| `POST /api/admin/users/[uid]/access` | `set-end-date` (returns an `access` patch), `set-pages`, `convert` | Admin claim |
| `PUT /api/admin/users/[uid]` | Profile fields; `isActive` / `isArchived` | Page; **admin claim** for the last two |
| `DELETE /api/admin/users/[uid]` | The cascade (§2) | Admin claim |
| `POST /api/admin/users/[uid]/welcome-email` | Sends the welcome again. Only to someone not set up yet, at most every 5 minutes | Page |
| `GET /api/admin/users/[uid]/access-log` | Access history | Page |

**RULE — every change to someone's access goes through [`userLifecycleService.ts`](../src/lib/services/userLifecycleService.ts).** It owns the side effects that must happen together: session rotation, `offboardedAt`, the Auth account, device sessions, the GoLogin seat, the manager's email and the log entry. The routes and the cron call it; never write `isActive` or `isArchived` directly.

**Access history** is `user-access-log`, server-only, one doc per change with the actor's name copied in so it survives their deletion. It is queried by `uid` and sorted in memory (no composite index), shown at the bottom of the record, and starts from December 2026. It covers registration, end dates, conversion, revoke/expire/archive/restore, group changes and freelancers' pages — **not** pages changed on the Sharing page (Known Issue 7 in [CLAUDE.md](../CLAUDE.md)).

---

## 1. Archived Users (soft — nothing deleted)

`users/{uid}.isArchived === true` → user is **removed from the system but their data is NOT deleted** from Firestore.

**Archiving (like deactivating) is dated** — `offboardedAt` is stamped on the transition (a second offboarding write keeps the first date) and deleted on a full restore. The OnlyMonster pay derivation credits nobody for a sale after it, and their leftover shifts stop counting from it; see [onlymonster.md](onlymonster.md).

**Archiving (like deactivating) also ends access server-side** — the Firebase Auth account is disabled and its refresh tokens revoked, and `withAuth` refuses any uid whose doc is archived or inactive. See [auth.md](auth.md#device-identity--session-enforcement).

**THE RULE:** Filter archived users out of any list/dropdown where you **select or act on a user**, but keep them wherever their **existing data must still resolve or display**.

### The four user-list sources

| Source (hook) | Archived handling | Why |
|---|---|---|
| `/api/users/display-names` (`useBasicUsers`) | Returns `isArchived` on each `BasicUser`; does **NOT** filter server-side | Some pages (`creators/custom-requests`, `ca-portal/campaigns`) resolve historical editor names by UID via `useUserName`, including archived users. **Filter at the consumer** when building a picker (see `AdminTimesheets`, `CreateNotificationDialog`) |
| `/api/disputes/users` (`useDisputesData`) | **Filters archived server-side** | Only feeds CA assignee/filter pickers; dispute display names resolved separately in `/api/disputes`, so historical display is unaffected |
| `/api/shifts/week` | Excludes archived from its `userMap` | Removes them from the shift grid + shift-assignment picker |
| `/api/analytics/chatters` (Chatter Analytics) | Excludes archived from the sales board (every viewer) and the flag list, via `userLabelsFor` (same single `getAll` as the name lookup) | Their sales still count in the **team total** — it is the team's money, not the board's sum — and `/ca-portal/chatter-analytics/[uid]` still opens an archived agent's report by link; their data must still resolve |
| `/api/admin/users` (`useAdminUsers`) | Returns archived **intact** | User-management is the surface that manages them (the index's **Archived** status facet). Filter archived only in action lists drawing from it (`AdminLeave`) |

### Intentional exceptions (keep archived users)
- **Screenshots** (`AdminScreenshots`, now inside the Shift Management person drawer) — archived users' screenshots still exist in storage and must remain viewable/deletable. The Overview excludes archived users, so the route in is **Settings → Screenshot storage → Open a person's screenshots**, a picker that deliberately lists archived people (marked *Archived*).

**RULE:** When adding a new page/component that lists users **for selection**, filter `isArchived` out of the rendered list.

---

## 2. Deleting Users (hard — destructive cascade)

`DELETE /api/admin/users/[uid]` (from the record panel's Actions menu) is the **destructive counterpart to archiving** — permanently removes the user **and all their personal data**. (The Delete dialog says so; the Archive dialog explicitly states data is *not* deleted.)

### Removed by the handler
- **Their GoLogin seat**, first, while the user doc still exists (`releaseGoLoginSeat`): the provider seat, `gologin-accounts/{uid}` (with its encrypted token) and their direct GoLogin page grants. Best-effort — a failure returns `gologinSeat: 'failed'` and is toasted, never stops the cascade. **Revoking access (`isActive: false`) and archiving release it too**, via the PUT handler; restoring does not re-grant it. See [gologin.md](gologin.md#members).
- `users/{uid}`, group membership (`groups/*.members`), page-permission entries (`page-permissions/*.users.{uid}`), `active_sessions/{uid}`, `prompt-library-favourites/{uid}`, `caption-library-favourites/{uid}`.
- **The login allowlist entry** `auth-emails/{normalisedEmail}` (`releaseEmailClaim`). The email is read off the doc *before* it is deleted. Leaving the claim behind would keep the address pointing at a dead uid: re-registering that person would fail with "email already taken", and a login attempt would resolve to a doc that no longer exists.
- Every doc **owned** by the user (`userId`/`uid` field) in: `time_entries`, legacy `time-entries`, `screenshots`, `shifts`, `leave_requests`, `leave-ledger`, `user-access-log` (by `uid`), `notifications`, `bugs` (legacy — the bug reporter and `/api/bugs` were removed 2026-10-19; the cascade still clears old reports).
- Storage: `screenshots/{uid}/` prefix (full-size + thumbnails) and `profile-photos/{uid}/`.
- The **Firebase Auth account** (`adminAuth.deleteUser(uid)`, tolerant of `auth/user-not-found`). **Why it matters:** deleting only the Firestore doc leaves an orphaned login — the user could sign in again, get the *same* uid back, and silently recreate their doc ("resurrection"). Deleting the Auth account closes that. The mirror failure (Auth account deleted but doc left behind) is what produces **duplicate** `users` docs for one email — see [auth.md](auth.md#login-identity--duplicate-account-prevention).

### Intentionally KEPT
Shared business records that reference the user only as a **participant/audit field** — these belong to creators/other employees:
- `disputes` (`createdBy` / `assignedTo`)
- `campaign-tracking` & `content-planning` (`createdBy` / `lastEditedBy`)
- `admin_notification_batches` (`sentBy`)

The deleted UID renders as *"Deleted User"* (see §3).

### Mechanics
- **Not** a single atomic transaction (too many ops) — runs **chunked 500-op batches per collection**, then deletes Storage prefixes.
- **Idempotent** — re-running delete on the same UID is safe.
- **RULE:** When you add a new collection storing **per-user** data, add it to this cascade.

---

## 3. User Name Resolution

Internal names live on `users/{uid}` as `displayName` (+ `firstName` / `lastName`).

**Resolution chain:** `displayName` → `firstName lastName` → **"Deleted User"**.

| Context | How |
|---|---|
| **Client (uid → name)** | `useUserName()` (`src/hooks/useUserName.ts`); `names` map sourced from `useBasicUsers`. Don't roll your own `/api/users/display-names` fetch |
| **Rendering a possibly-deleted user** | `resolveUserName(uid, names)` / `<DeletedUser />` (`src/components/DeletedUser.tsx`) — shows italic *Deleted User* when the UID no longer resolves (deleted users are gone from `users`, so a shared record holding their UID would otherwise show the raw UID) |
| **Server (uid → name)** | `getUserById` (single, cached) or `adminDb.getAll(...)` over `users` refs (batch). Return an **empty string** for an unresolved (deleted) user — that empty value is the signal the client renders as *Deleted User*. See `/api/disputes`, `/api/shifts/week`, `/api/admin/notifications/[batchId]/recipients` |

- **Creator names** (`stageName`) are a **separate** path via `useCreators` / `creatorMap`; that fallback still shows the **raw creator ID**, not "Deleted User".
- **Intentional inconsistency:** name-composition precedence differs in a couple places (the registry row: `firstName lastName || displayName`; `AdminTimesheets`: `displayName || firstName lastName`) — deliberate presentation choices, **not** a bug to unify. The **avatar seed** is not part of that latitude: every surface seeds from `displayName` alone (DESIGN.md §5, the Avatar Seed Rule), so one identity hashes to one colour everywhere.

---

## 4. Profile Pictures

- **RULE:** Render a person through `src/components/people/UserAvatar.tsx` (HeroUI `Avatar`) in finished code; a page not yet redesigned keeps `src/components/ui/avatar.tsx` (`Avatar`, `AvatarImage`, `AvatarFallback`) until its v2.0 phase. **Never** a plain `<img>` for avatars.
- Creator `photoURL` **and `photoThumb`** are included in `useCreators` and `/api/creators` output. `photoThumb` is a 64px WebP `data:` URI and is what avatars actually render — `photoURL` is the 256px fallback. See [ca-salary.md §11b](ca-salary.md#11b-creator-avatars-format-caching-and-render-cost).
- `DisputeDocument` carries `creatorPhotoURL`, `createdByPhotoURL`, `assignedToPhotoURL` — all resolved server-side in `/api/disputes/route.ts`.

## 5. Birthday notification

`GET /api/cron/birthday-notifications` (Vercel Cron, 08:00 UTC, `CRON_SECRET`-gated) calls `sendBirthdayNotifications` in `lib/services/birthdayNotifications.ts`. It reads `users` once (projected to `DOB`, `isActive`, `isArchived`, `displayName`) and notifies every **active, unarchived** user whose `DOB` month/day equals today's **UTC** month/day — `DOB` is stored as UTC midnight of the picked date, so UTC is the only zone that does not shift it. 29 Feb birthdays fire on 28 Feb in non-leap years. It is an automated notification — in the app and on Telegram — and nothing else: copy is `notifications.staffBirthday()` in `notificationContent.ts`, and it is catalogued under **Team** in `automatedNotifications.ts`. The notification doc id is deterministic (`birthday-<uid>-<year>`), so a cron retry overwrites rather than duplicates.


### Freelancer surfaces: behaviour notes

- The registry patches a row in place after `set-pages` and `set-end-date` (state and query cache). Only `convert` refetches the whole registry.
- The Account facet in the rail only appears once a freelancer exists or an account filter is active.
- A row's end date shows orange when access ends within 7 days (`endDateInfo` in `accessFormat.ts`).
- Access history is a hairline timeline; revoked and expired entries use the red status dot, archived is grey.
- The name step shows a live avatar and name preview, seeded from the typed name.
