# CLAUDE.md

This file guides Claude Code (claude.ai/code) when working in this repository. It is the **hub** of a hub-and-spoke documentation model: this file holds the high-level system map; deep-dive detail for each subsystem lives in [`documentation/`](documentation/). **When working on a subsystem, open its spoke file first — do not rely on this hub alone.**

## Context

- Internal management platform for **Bluu Rock MGMT**.
- **RULE:** The Next.js project root is `src/`, not the repo root — it holds its own `package.json`/`node_modules`/`tsconfig.json`. Run `npm`/`tsc`/etc. from inside `src/`, not from the repo root (which has no `package.json`).
- **RULE:** Always notify the user if changes are made to **Firestore rules** or **Firestore indexes**.
- **RULE (v2.0 build, until Phase 10):** UI is mid-migration from shadcn to **HeroUI 3.2.9** ([`REDESIGN.md`](REDESIGN.md) §3, plan in [`final-redesign.md`](final-redesign.md)). A **finished** page (listed in the `FINISHED` globs in `src/eslint.config.mjs`) uses only `@heroui/react` (plus `react-aria-components` where HeroUI has no export). An unfinished page keeps `src/components/ui`. **No file imports both.** (Full UI stack in [architecture-overview.md](documentation/architecture-overview.md#6-ui-stack-strict-constraints).)
- **RULE:** Icons — `lucide-react` only in new or finished code; `@tabler/icons-react` is being removed page by page (gone in Phase 10).
- **RULE:** [`DESIGN.md`](DESIGN.md) is **SUSPENDED** for v2.0 work (REDESIGN.md Rule 3) — do not read, follow or update it. [`REDESIGN.md`](REDESIGN.md) §3–§4 plus the binding reference `Screenshot 2026-12-22 at 11.37.04.png` are the design record.
- If the user mentions "clocked in", "clocked out", "clock in", "clock out", they are referring to the time tracking subsystem.

## System at a Glance

```
                    ┌───────────────────────────────────────────────┐
 Electron desktop ─►│  Internal portals /admin-portal /ca-portal ..│─► AuthProvider + withAuth
 (employees only)   └───────────────────────────────────────────────┘
                    ┌───────────────────────────────────────────────┐
 Telegram Mini App ►│  Creator portal    /creator                   │─► initData → custom token →
 (creators, phone)  └───────────────────────────────────────────────┘   CreatorAuthProvider + withCreatorAuth
                                                                        TELEGRAM IS THE ONLY WAY IN — there
                                                                        is no /creator/login and no PWA
                                                                        install; mobile nav is a bottom tab
                                                                        bar — see DESIGN.md §7. AI CREATORS
                                                                        (isAiCreator) never sign in at all —
                                                                        sales-import-only accounts; see
                                                                        ca-salary.md
                    ┌───────────────────────────────────────────────┐
 System browser  ─►│  Model application /model-submissions         │─► UNAUTHENTICATED (session token
 (public)           └───────────────────────────────────────────────┘   + rate limit + sharp validation)
                    ┌───────────────────────────────────────────────┐
 System browser  ─►│  Creator onboarding /join/[token]             │─► UNAUTHENTICATED (the 160-bit link
 (approved           └───────────────────────────────────────────────┘   secret IS the credential; only its
  applicant)                                                             hash is stored; autosaves per field)
                                                                        — see creator-onboarding.md
                    ┌───────────────────────────────────────────────┐
 System browser  ─►│  Shared prompt     /p/[shareId]               │─► UNAUTHENTICATED (160-bit share
 (public)           └───────────────────────────────────────────────┘   token IS the access control;
                                                                        read-only projection, no names)
                    ┌───────────────────────────────────────────────┐
 System browser  ─►│  Shared snip       /s/[shareId]               │─► UNAUTHENTICATED (same posture;
 (public)           └───────────────────────────────────────────────┘   the doc id IS the token, so a
                                                                        snip id is a secret. An image OR
                                                                        a recording; /image and /video
                                                                        both 302 to a signed Storage URL
                                                                        — the bytes never cross Vercel)
                    ┌───────────────────────────────────────────────┐
 System browser  ─►│  Training          /training                  │─► UNAUTHENTICATED front, THIRD identity
 (candidates on a   └───────────────────────────────────────────────┘   system: email → emailed 6-digit code →
  trial, by link)                                                       signed httpOnly cookie (no Firebase
                                                                        Auth). A MODULE is a switch the admin
                                                                        turns on/off; it holds TESTS opened one
                                                                        at a time, each candidate on their own
                                                                        server clock. Materials come from the
                                                                        shared Google Drive (synced to Storage
                                                                        at Open); results are mirrored back.
                                                                        Every attempt is SCREEN-RECORDED
                                                                        (browser getDisplayMedia, ~10s segments
                                                                        PUT direct to Storage); admins watch
                                                                        live — see training.md

                    ┌───────────────────────────────────────────────┐
 Second Electron ─►│  GoLogin           /gologin                   │─► own window, own layout
 window (spawned)   │                                               │   (NO TimeTrackingProvider)
                    └───────────────────────────────────────────────┘   satellite prefixes in main.js
                    ┌───────────────────────────────────────────────┐
 Main window     ─►  Embed bar (no route)                        ─► build 1.2.0+: back, forward, reload,
 (main.js only)                                                        tabs (one, until step 9), version. A
                                                                        local view above the page, which is now
                                                                        a view too: `mainWindow` has no
                                                                        webContents — see electron.md
 Hidden window   ─►│  Service host      /shell/host                │─► one per machine, build 1.1.0+, OFF
 (main.js only)     └───────────────────────────────────────────────┘   until shellServicesConfig.ts names
                                                                        someone. Runs time tracking for every
                                                                        page; the shell's broker decides page
                                                                        or host — see electron.md
                    ┌───────────────────────────────────────────────┐
 Native surface  ─►│  Session timer widget (no route)              │─► mac: tray title
 (main.js only)     └───────────────────────────────────────────────┘   win: docked HUD
                    ┌───────────────────────────────────────────────┐
 Native surface  ─►│  Snipping Tool selection (no route)          │─► global shortcut + a SECOND tray
 (main.js only)     └───────────────────────────────────────────────┘   item. The surface is TRANSPARENT —
                                                                        live desktop, crosshair, a box, no
                                                                        scrim; the screen is photographed
                                                                        AFTER the box is drawn. Main crops,
                                                                        renderer uploads. A bottom bar
                                                                        picks Image (default) or Video
                                                                        — see snipping-tool.md
 Native surface  ─►  Snip recorder + control bar (no route)      ─► its OWN local window, opened once
 (main.js only)                                                        the surfaces are DESTROYED. Holds
                                                                        the MediaRecorder; content-
                                                                        protected so it is not in the
                                                                        recording it controls. Chunks
                                                                        stream to a TEMP FILE and MAIN
                                                                        PUTs it — the one place main
                                                                        uploads. A second, CLICK-THROUGH
                                                                        window outlines the recorded
                                                                        region — see snipping-tool.md

 hello@bluurock.com → Gmail auto-forward → Resend receiving → /api/email/inbound
              (rules-only triage; genuine enquiries get the form link, the rest
              are logged on Creator Portal → Onboarding → Inbox). Approval on
              Model Submissions offers the "Welcome to BLUU ROCK 🎉" email with
              the /join link — see creator-onboarding.md
 src/middleware.ts  → rewrites all non-Electron, non-allowlisted page traffic to /desktop-only
                      (the public front door: creator → @BluuRockBot, applicant →
                      /model-submissions, staff → /download, else → bluurock.com
                      — DESIGN.md §10)
 Telegram bot @BluuRockBot → one bot, two audiences: employee alerts + the creator
              Mini App. Webhook at /api/telegram/webhook — see telegram.md
 CA salary → sales synced from OnlyMonster (read-only API) → ca-sales, each
              CREDITED TO THE AGENT ON SHIFT on that account (shift schedule;
              nobody / several on shift → unassigned); every figure DERIVED on
              read (engine: src/lib/salary) — see ca-salary.md and
              onlymonster.md. Infloww (≤ 4 Oct 2026) and BuddyX (≤ 6 Nov 2026,
              RETIRED — buddyx.md) rows stay as frozen pay history. An
              approved dispute — tip OR PPV — or an admin reassignment
              (CA Admin → Sales) MOVES the sale here (Bluu is the source of
              truth for who holds a sale; a sync never undoes one, and every
              row says when it differs from its source and why). Leave approval releases
              creator accounts to an overtime board that creates the shifts that pay.
              Leave pays on read too: no sales count inside a leave shift, and
              paid leave pays 8h on the previous day's accounts (src/lib/salary/leavePay.ts).
              Leave balances are DERIVED too: allowance + adjustment − requests
              charged to the period (unpaid: the month it was REQUESTED in, never
              the shift's month; paid: the shift's year;
              src/lib/leave/leaveBalance.ts). Nothing resets — finalising a
              month no longer touches leave. Requests: this month or next only.
 Firestore + Storage (Firebase Admin SDK) ← services (src/lib/services) ← API routes (src/app/api)
 Client hooks (src/hooks) ← contexts (src/contexts) ← React 19 / Next 16 App Router UI
 functions/ → generateThumbnail (Storage trigger) + daily stale-session cleanup
              + daily page-permissions sync + nightly analytics rollup
 Vercel Cron (src/vercel.json) → nightly Apify follower scrape (Growth Tracking, 00:00 UTC)
              + tracked-X-post refresh every 6h (growth-posts — growth-tracking.md)
              + CA notification tick every 5 min (coalesced overtime alerts
                + coalesced dispute decisions + the day-before chasers for
                overtime still unassigned (approver) and still
                unclaimed (every agent) + the monthly payday reminder)
                — see ca-salary.md §11
              + OnlyMonster sync 05:01 / 13:01 / 21:01 UTC (replaced BuddyX,
                retired 2026-11-13 — onlymonster-migration.md): mapping, the
                account ledger (of-transaction-days), rollups, the pay ledger
                (ca-sales-shadow until onlymonster-meta/config.salesWriteEnabled,
                then ca-sales), fan names from tracking/trial link users (the
                API's only fan names — fan-base.md), reconciliation and
                balances on the 21:01 run;
                + a continuation tick every 10 min (resumes / backfills, idle =
                one read); both skip silently until ONLYMONSTER_API_KEY is set
                — see onlymonster.md
              + daily snip retention sweep (04:15 UTC): expired snips + their
                Storage objects (media AND a recording's poster), plus upload
                slots that were never finalised
                — see snipping-tool.md
              + hourly freelancer access expiry: revokes accounts past their end
                date (they are already refused from the exact moment)
                — see user-management.md (no notification)
              + daily staff birthday notification (08:00 UTC, in-app + Telegram;
                users.DOB, UTC month/day; active + unarchived only)
                — see user-management.md
              + daily Training Drive-mirror retry (03:30 UTC): copies that are
                still pending/failed, and the task record of ended attempts
                — see training.md (no notification)
              (scheduled work that must send a notification lives HERE, not in
               functions/ — copy lives only in notificationContent.ts; work
               needing src/lib services or types belongs here too)
```

- **Monorepo:** `src/` (Next.js 16 web app, primary), `electron/` (desktop wrapper), `src/app/creator/` (creator interface), `functions/` (Cloud Functions).
- **Two domains, one Vercel deployment:** **`app.bluurock.com` is the official domain** — `PUBLIC_APP_ORIGIN` in [`src/lib/publicOrigin.ts`](src/lib/publicOrigin.ts), and the Electron shell's `BASE_URL` from build 0.16.0. `bluu-backend.vercel.app` is **legacy, being phased out, and must keep serving**: shells older than 0.16.0 are pinned to it, and `src/middleware.ts` 308s browser page traffic on it to the official domain (except Electron UAs, `/auth`, `/creator`; `/api` is never touched). Build every user-facing link from `PUBLIC_APP_ORIGIN` — **never `window.location.origin`**, which is the legacy host inside an old shell. See [electron.md](documentation/electron.md#two-domains-one-deployment).
- **Sessions are per-DEVICE, not per user.** `users/{uid}.sessions[deviceId]` plus the `device-sessions/{deviceId} → uid` index replaced the single `sessionToken`. A desktop login still evicts other **desktop** sessions (nobody is clocked in on two machines); web sessions run concurrently. The legacy `sessionToken` is still written on desktop logins and is still the fallback comparison — **a web login must never rotate it** (rule 9c). This is the groundwork for web access; no surface exercises it yet. See [auth.md](documentation/auth.md#device-identity--session-enforcement).
- **Three identity systems, deliberately separate.** Employees sign in with Google OAuth against the `users` allowlist (below). **Creators sign in with Telegram** — the portal is a Mini App, `initData` is the credential, and `/creator/login` no longer exists. **Training candidates have no Firebase Auth account at all** — an admin-added email proves itself with an emailed code and carries a signed httpOnly cookie ([training.md](documentation/training.md)). None of the three may share a uid; see [telegram.md](documentation/telegram.md) and [auth.md](documentation/auth.md).
- **Two account types: employee and freelancer** (`users.accountType`; absent = employee). A freelancer has temporary access: one-field onboarding, **no groups**, directly granted pages only, an optional server-enforced end date. [`userAccess.ts`](src/lib/userAccess.ts) is the one definition of who may come in. **A new `withAuth` route that returns other people's data must set its `freelancers` option.** See [user-management.md](documentation/user-management.md#0c-freelancers).
- **Auth:** Google OAuth only, with **personal** Google accounts — there is no company-domain restriction. **Google authenticates; Firestore authorises:** an admin must register someone in the Employee Registry before they can log in, and `/api/auth/exchange-code` refuses any address without a `users` doc. It **never creates one**. **Updating the terms signs the org out:** bump `TERMS_VERSION` in [`src/lib/terms.ts`](src/lib/terms.ts) and [`TermsUpdateSignOut`](src/components/TermsUpdateSignOut.tsx) ends stale sessions — clocked-out users only, after 20 min of inactivity in the window — see [onboarding.md](documentation/onboarding.md#updating-the-terms-signs-the-organisation-out). Admin status is a JWT custom claim (`token.admin`), not a Firestore read. **A valid Firebase token is not an employee** — creators, any Google account (via the browser login's `signInWithPopup`) and offboarded staff all hold one — so `withAuth` also requires an active, unarchived `users` doc, and no Firestore rule may gate a read on `isSignedIn()` alone. Deactivating/archiving disables the Auth account and revokes its refresh tokens. See [auth.md](documentation/auth.md#api-route-auth-middleware).
- Full repo layout, commands, and env vars: [architecture-overview.md](documentation/architecture-overview.md).

## Temporary Instrumentation (remove after data collection)

- **Screenshot analytics** — a once-off, throwaway capture. Grabs the user's screen (via the Electron native `captureScreenshot()`) with a 3s delay per trigger, and uploads to Storage under `temp-analytics/{uid}/` (filename prefixed with the page key). Gated **per page, per user** by a `localStorage` marker so each page fires **once per user, ever**. No Firestore docs/rules/indexes involved.
  - **Only one page is instrumented: `home`** (`src/app/(main)/(app)/page.tsx`, page open only), and it is **allowlisted** — `useTempAnalyticsScreenshot(pageKey, { onlyUids })` restricts collection to specific uids via `TEMP_ANALYTICS_HOME_UIDS` (currently one user). Non-listed users are skipped before storage or the capturer is touched. Omitting `onlyUids` would collect from everyone who opens the page.
  - **Decommissioned:** the three CA-portal pages (`disputes`, `custom-requests`, `campaigns`) were previously instrumented and no longer capture anything — call sites removed. Screenshots already collected from them remain in Storage.
  - Hook: `src/lib/temp-analytics/useTempAnalyticsScreenshot.ts` (`useTempAnalyticsScreenshot(pageKey, options?)`) · Route: `src/app/api/temp-analytics/screenshot/route.ts` · Call site: the home page (search `TEMP ANALYTICS`).
  - **To remove:** delete `src/lib/temp-analytics/` + `src/app/api/temp-analytics/`, then strip the `TEMP ANALYTICS`-tagged lines in each instrumented page. Storage folder `temp-analytics/` can be cleared once the data is pulled.

## Temporary: personal-email migration (remove once the fleet is migrated)

- **What/why:** staff are moving off `@bluurock.com` addresses onto their own Google accounts. The permanent half of that change (allowlist auth, admin registration) is **not** temporary and stays. This section covers only the one-time migration of *existing* users.
- **The gate is [`src/lib/emailMigrationConfig.ts`](src/lib/emailMigrationConfig.ts)** — the single thing deciding who is prompted, modelled on `appUpdateConfig.ts`. `enabled: false` = nobody, and is the kill switch. Arm cohorts by `uids`, `groups`, or `allUsers`, each in its own commit.
- **Currently DISARMED (2026-08-26).** All three gates — `EMAIL_MIGRATION`, `EMAIL_MIGRATION_REVERSAL`, `EMAIL_MIGRATION_CORRECTION` — are `enabled: false`, so nothing prompts. The cohort/uid entries are kept in place on purpose as the record of what ran; the machinery is intact and re-arming is a one-line commit. **Do not delete the subsystem yet** — see "To remove" below for when that becomes appropriate.
- **Mechanism:** [`EmailMigrationDialog`](src/components/migration/EmailMigrationDialog.tsx) (mounted in `(main)/layout.tsx`) shows a non-dismissible card → opens the system browser at `/auth/google?mode=migrate` via `window.open` (`setWindowOpenHandler` → `shell.openExternal`) → the existing `bluu://callback` deep link returns the code → posts it to [`/api/auth/migrate-email`](src/app/api/auth/migrate-email/route.ts).
  - **No Electron build is needed** — nothing under `electron/` changed, so rule 14's two-push dance does not apply. This ships as a plain Vercel deploy.
  - **Self-clearing:** the gate tests `workEmail` for the company domain, so a migrated user stops matching. No "already done" flag to keep in sync.
  - **Never interrupts a shift:** the dialog only arms while `displayState === 'clocked-out'`, re-checked for the whole app session (not latched once at boot) — so a user who leaves the app running across shifts is still caught the moment they clock out, instead of needing to fully quit and relaunch while already clocked out. `UpdateAvailableBanner` now follows the same pattern.
  - **Enforcement is soft** (a renderer dialog). Deliberate — this is a cooperative rollout.
  - **Reversal (undo) — same machinery, pointed backwards.** A user swept into a cohort by mistake (wrong group membership) is moved *back* onto `@bluurock.com` by listing their uid in `EMAIL_MIGRATION_REVERSAL` in the same config file. uid-only by design — no groups, no `allUsers`. It is **the same dialog with a `direction`**, not a second component, because two components would both listen on the `oauth-callback` channel and `removeOAuthListeners` is `removeAllListeners`. The two gates are mutually exclusive: `shouldPromptEmailMigration` returns false for any uid in the reversal list, which is what stops revert → CA cohort → migrate → revert ping-ponging. Server side, `POST /api/auth/migrate-email` takes `mode: 'revert'`, **403s any uid not in the reversal list**, inverts the domain gate (the new address must now be `@bluurock.com`), and swaps `emailMigratedAt` for `emailRevertedAt`. Fix the underlying group membership separately — the reversal only corrects the address.
  - **Correction (redo) — the third direction, personal → a different personal.** For a user who migrated while signed into the wrong personal Google account. Same dialog, same route, `direction: 'correct'`. Armed by adding `{ uid, wrongEmail }` to `EMAIL_MIGRATION_CORRECTION` in the same config file. **The pairing is the once-off guarantee, not the uid**: `getEmailCorrectionEntry(uid, workEmail)` only matches while the user still holds the named wrong address, and `POST /api/auth/migrate-email` re-checks it against the **server's** `workEmail` before honouring `mode: 'correct'` — so the flow fires exactly once and a second attempt 403s. A uid on its own would be a standing licence to re-point a login. The destination is not pinned (OAuth proves ownership; a typo here would strand the user) — it need only be a non-company address that isn't the one they already hold. Writes `emailCorrectedAt` and **leaves `emailMigratedAt` untouched** — the user is still migrated; only the account changed. `wrongEmail: ''` is disarmed, so the entry ships inert. Mutually exclusive with the other two gates by construction.
  - The dialog listens on the **same** `oauth-callback` IPC channel as `Login`. Safe only because the two never coexist (Login renders without a session, the card only with one); `removeOAuthListeners` is `removeAllListeners`, so overlapping them would tear out each other's handlers.
- **To remove** (once no `users` doc has an `@bluurock.com` `workEmail`): delete `src/lib/emailMigrationConfig.ts`, `src/components/migration/`, `src/app/api/auth/migrate-email/`, the mount in `(main)/layout.tsx`, the `mode=migrate` branch in `src/app/(main)/auth/google/page.tsx`, and `isLegacyWorkEmail`/`LEGACY_WORK_EMAIL_DOMAIN` in `src/lib/authEmail.ts`. Keep `normalizeEmail` — that is permanent. Details in [auth.md](documentation/auth.md).

## Temporary: screenshot TCC repair (remove after fleet migrates off pre-signing builds)

- **What/why:** builds before the app was Developer ID signed left a macOS **ScreenCapture (Screen Recording) TCC record keyed to the old code identity**. After signing+notarization, macOS sees a different identity for `com.bluu.app` and re-prompts on every screenshot even though the toggle shows "on" — flipping it off/on doesn't help; only a `tccutil reset` does. This is a **one-time migration for existing users only**; new users are born correct.
- **Mechanism (renderer decides, native executes):**
  - Flag `screenshotBugFixed` on the user doc — set `true` at creation in [`ensureUserExists`](src/lib/services/userService.ts); **absent (falsy) on pre-existing users**, who are the ones needing the fix. Read for free off the `useUserData()` snapshot. Also **latched `true` whenever a reset fires** ([`markScreenshotBugFixed.ts`](src/lib/markScreenshotBugFixed.ts) → `/api/user/update`, server-validated one-way). **This latch is the once-ever cap on the automatic reset — remove it and macOS re-prompts affected users on every app start.**
  - **Three trigger sites**, all calling `electronAPI.permissions.resetScreenCapture()` (feature-detected):
    - **Onboarding (new users)** — [`onboarding/permission/screen/page.tsx`](src/app/(main)/onboarding/permission/screen/page.tsx) resets **on macOS only, at most once per machine** (a localStorage claim in `onboarding/resume.ts`), so the grant the user sets in that step registers against the signed identity. No-op on a clean machine. **Never let it fire per mount** — the grant needs a relaunch that lands the user back on that step, so a per-mount reset wipes the grant it just made and loops forever.
    - **Existing users** — [`time-tracking/engine.ts`](src/contexts/time-tracking/engine.ts) (the engine behind `TimeTrackingContext`): on the **first `capture-failed`** (not network) screenshot failure, if `screenshotBugFixed` is falsy, resets once per session. Firing on failure #1 lands the reset **before** the "enable it in OS settings" nudge, so the next prompt actually sticks. (Already-onboarded users never see the onboarding step, so they need this path.)
    - **Manual (Settings)** — [`AppSettingsForm.tsx`](src/components/settings/AppSettingsForm.tsx): a macOS-only "Reset screenshot permissions" row in the **Desktop app** section at the bottom of **App settings**, with a "Reset OS permissions" button, for users the automatic paths did not fix. Re-runnable — it never consults `screenshotBugFixed`, it only latches it.
  - `permissions:resetScreenCapture` in [`electron/main.js`](electron/main.js): darwin-only `tccutil reset ScreenCapture com.bluu.app`. **No once-per-machine marker** — the old `.screencapture-tcc-reset-done` guard was removed so the Settings button can actually re-run for users whose automatic reset already fired. Exposed via [`preload.js`](electron/preload.js), typed optional in [`electron.d.ts`](src/types/electron.d.ts).
- **To remove** (once effectively all users are on a signed build and have been fixed): delete the `permissions:resetScreenCapture` handler in `main.js`, its `preload.js`/`electron.d.ts` entries, the reset in `onboarding/permission/screen/page.tsx` plus its once-per-machine claim (`claimOnboardingTccReset` / `TCC_RESET_DONE_KEY` in `onboarding/resume.ts`), the `tccResetAttemptedRef` block in `contexts/time-tracking/engine.ts`, the Settings field in `AppSettingsForm.tsx`, `src/lib/markScreenshotBugFixed.ts` + its `/api/user/update` allowlist entry, and the `screenshotBugFixed` field (type + `ensureUserExists`). All lines are tagged `TEMPORARY`. Details in [electron.md](documentation/electron.md#screen-capture-permission-repair-macos-tcc-temporary).

## Known Issues: Sharing & Permissions (`/admin-portal/sharing`) — deferred work

The Sharing page's own three files were reworked on 2026-08-14 (real `<table>` semantics, shadcn `Popover`+`Command` pickers, toasts with Undo, AA-legal text colours, skeleton/empty/error states). The findings below were **deliberately left**, because every one of them lives in [`useAdminData.ts`](src/hooks/useAdminData.ts) or the permissions API route — both shared with other admin surfaces, and both out of scope for that pass. Fix them there, not by patching the Sharing page around them.

| # | Issue | Where | Fix |
|---|---|---|---|
| 1 | **A write can report success having written nothing.** `updatePermission` opens with `if (!user) return;`, which resolves the promise without a request. The caller's `try` sees no error, so the UI toasts success. | [`useAdminData.ts:112`](src/hooks/useAdminData.ts) | `throw new Error('Not signed in')` instead of returning. Pure bug; no behaviour anyone depends on. |
| 2 | **The real HTTP status can be masked by a parse error.** `await res.json()` runs inside the `!res.ok` branch, so a non-JSON error body (HTML 500, proxy timeout, empty 502) throws a `SyntaxError` that replaces the actual status. | [`useAdminData.ts:125`](src/hooks/useAdminData.ts) | Wrap the parse in try/catch and fall back to `\`Request failed: ${res.status}\``. |
| 3 | **Every checkbox toggle refetches the entire admin payload** — pages, teamspaces, pagePermissions, groups *and* users. A row of five group boxes is five full-dataset reads. Runs against cross-cutting rule 9. | [`useAdminData.ts:130`](src/hooks/useAdminData.ts) | Apply the server's response to local state instead of refetching, or refetch only `pagePermissions`. Needs an optimistic path in the hook so the page can stop disabling rows mid-write. |
| 4 | **Concurrent admins silently overwrite each other.** The write is read-modify-write over a snapshot up to **5 minutes** stale (`CACHE_TTL_MS`), PUT as the whole `{groups, users}` object. No version, no etag, no conflict signal — last write wins and nothing surfaces it. | [`useAdminData.ts:105-132`](src/hooks/useAdminData.ts) + `PUT /api/admin/pages/[pageId]/permissions` | Send a delta (`{ add: {...}, remove: {...} }`) and merge server-side, or version the doc and return 409 on mismatch so the client can toast "someone else changed this — reload". **Changes the API contract.** |
| 5 | **Out-of-order responses can write stale data into state.** `fetchAdminData` has no `AbortController` and no sequence guard, so overlapping refetches (see #3) can land in the wrong order — and that stale state then feeds the next read-modify-write in #4. | [`useAdminData.ts:57-100`](src/hooks/useAdminData.ts) | Abort the in-flight request on re-entry, or stamp each fetch and ignore responses older than the latest. |
| 6 | **Self-lockout is possible.** An admin can revoke their own group's access to the admin teamspace; the route only checks the *caller's* admin claim, never the *result*. | `PUT /api/admin/pages/[pageId]/permissions` | Reject (or warn on) a write that would remove the acting admin's own access to an admin-teamspace page. Server-side — a client-side guard is not a real one. |
| 7 | **No audit trail.** Nothing records who changed a page's permissions or when, on the surface that controls access to the whole app. (`user-access-log` now covers a person's account and group changes, not this page.) | permissions API + a new collection | Write an audit entry per permission change; surface a "recent changes" strip on the page. Would also serve as the missing confirmation and history. |
| 8 | ✅ **Dead payload — fixed 2026-09-18.** `members: string[]` and `photoURL` were fetched and typed on every request but never rendered. `/api/admin/pages` now projects both collections instead of forwarding the Firestore docs whole (rule 9i), and the hook's types follow. **The blast-radius confirm is still open** — if a revoke ever needs "12 people will lose this page", add `memberCount: number` server-side rather than restoring the uid array. | [`useAdminData.ts`](src/hooks/useAdminData.ts) + [`admin/pages/route.ts`](src/app/api/admin/pages/route.ts) | Done. |

Two related notes on the page itself, both **intentional** rather than outstanding:
- **Revoke is one click with an Undo toast, not a confirm dialog.** A deliberate choice — granting and revoking stay symmetric and fast, and the Undo re-PUTs the exact permission map that was replaced. If revocation ever needs a confirm, item 8's `members` count is the thing to show in it.
- ✅ **Checked checkboxes rendered near-white, not blue — fixed globally 2026-12-22.** v2.0 Phase 0 aliases shadcn's `--primary` to HeroUI's `--accent` (blue), so they now render in the accent colour.

## Known Issues: sidebar navigation hangs / app-shell re-render — deferred work

**Symptom.** Clicking a page in the sidebar does nothing — no URL change, no skeleton — while the page already open stays fully interactive (tabs, buttons and dialogs all work). Reported as "the app freezes", but nothing is frozen: a `<Link>` click runs inside `startTransition`, and React keeps the old tree mounted and responsive while it renders the new one. The transition never commits.

**That specific hang is not the network.** A capture during a live occurrence showed every `?_rsc=` request returning 200/304 in 46–186 ms, with the *same* route payload arriving repeatedly while nothing rendered. The data lands; the commit does not. Don't re-investigate the transport *for that failure*.

**But "the page didn't change" has more than one cause, and they are not all bugs.** A slow connection produces the identical symptom — a click, then nothing — because a `<Link>` transition keeps the current page mounted and interactive until the next one is ready, and an Electron window has no tab spinner to hint otherwise. Two things follow, both now implemented: the app must *say* it is loading ([`NavigationProgress`](src/components/NavigationProgress.tsx)), and the watchdog must not treat slow as stuck — force-reloading mid-fetch discards the in-flight payload and is strictly slower than waiting. The watchdog tells them apart by whether an RSC request is still on the wire; see its header comment.

**Two causes. One is fixed:**

- ✅ **`staleTimes.dynamic` defaulted to `0`** — a fetched RSC payload was stale on arrival and never reusable, so an interrupted transition's retry issued a *fresh* request and re-suspended on a new promise, restarting the cycle forever. Set to `30` in [`next.config.ts`](src/next.config.ts).
- ✅ **The app shell re-rendered on every navigation — fixed (v2.0 Phase 1).** The frame is now mounted once by [`(main)/(app)/layout.tsx`](src/app/(main)/(app)/layout.tsx) ([`AppFrame`](src/components/frame/AppFrame.tsx)); a navigation swaps only the page body. Issue 1 below is kept as the record. **Not yet re-measured** — confirm the navigation hang and the Fast Origin Transfer drop in the usage chart before calling the symptom gone.

| # | Issue | Where | Fix |
|---|---|---|---|
| 1 | ✅ **Fixed (Phase 1).** ~~**`AppLayout` is mounted per-page, not in the layout.** Every navigation renders a complete fresh `SidebarProvider` + `Sidebar` + `TopBar` + `usePermissions` tree *on top of* the destination page (600–1400 lines each). That is what makes the transition render long enough to lose the race against an interrupting urgent update. | [`AppLayout.tsx`](src/components/AppLayout.tsx), imported by ~every page under `(main)/` | Hoist it into [`(main)/layout.tsx`](src/app/(main)/layout.tsx) so a navigation swaps only the page body. Also removes the module-scope `savedScrollTop` hack at [`Sidebar.tsx:41`](src/components/Sidebar.tsx#L41), which exists purely to paper over the remount. Touches every page file — mechanical but wide.~~ Done: `AppLayout`, `TopBar`, the old `Sidebar` and `savedScrollTop` are deleted. |
| 2 | **`TimeTrackingContext` changes value identity every second.** `setElapsedSeconds` runs on a 1000 ms interval and `elapsedSeconds` sits in the provider's `useMemo` deps, so every consumer re-renders at urgent priority once a second — including `NavUser` *inside the sidebar*, `TimerPill`, `AuthWrapper`, and the home page body. React interrupts pending transitions per-root, so this preempts navigation no matter where it sits in the tree. | [`time-tracking/engine.ts`](src/contexts/time-tracking/engine.ts) (the `elapsedSeconds` tick and the returned `useMemo`) | **Partly prepared (2026-12-22, v2.0 tracking step 1):** the context now also exposes `anchor` (`{ state, mode, baseSeconds, anchorMs }`, set only on transitions), so a clock can tick from it in a ref without reading `elapsedSeconds` — the Phase 1 header timer does this, and the frame consumes [`useTimerStatus`](src/contexts/time-tracking/view.tsx) (anchor + `clockOutAndFlush` only), so **nothing in the frame re-renders at 1 Hz any more** — a frame component must never read the full context. The 1 Hz `elapsedSeconds` stays for the remaining consumers (`AuthWrapper`, the home page, the Time Tracking page) until they move. Splitting it into a smaller context only makes each interruption *cheaper*, not less frequent — it does not fix this. To remove the interrupt you must take the 1 Hz update out of React: hold elapsed time in a ref and write it to the DOM from the interval (`el.current.textContent = …`). Only ticks while clocked in or on break. |

**Issue 1 had a second, larger justification: cost.** The per-page `AppLayout` mount re-issued the sidebar's entire `<Link>` prefetch burst on every navigation, which is the main driver of the Fast Origin Transfer bill — see the section below. The hoist fixes the hang *and* the spend.

**The clocked-out test.** Free and decisive: if navigation is reliable while clocked out and only wedges while clocked in or on break, issue 2's tick is confirmed as the driver. If it wedges clocked out too, that model is wrong — profile a stuck click in the Performance tab rather than reasoning further.

**[`NavigationWatchdog`](src/components/NavigationWatchdog.tsx) is the safety net, not a fix.** Mounted in `(main)/layout.tsx`. At 4s it *classifies* the stall rather than reloading on the spot — RSC request still in flight → slow, extend (≈28s cap); payload returned but uncommitted → stuck, rescue; RSC request **failed** → a stale client whose deployment is gone, reload immediately; offline or window hidden → hold. Every rescue reports to Sentry (`area: navigation`, tagged with `source` and `reason`).

Three things about it are load-bearing and were each a real failure:
- **The rescue is verified, not fire-and-forget.** It used to latch a `rescuing` flag and never clear it, so a forced navigation that itself failed left the watchdog permanently dead for that renderer — every later click silently ignored. It now escalates `assign(href)` → `reload()` → a visible Reload button, and never latches.
- **It is evaluated on clicks, focus, `visibilitychange` and `online`** — not only a timer. A wedged render loop starves `setTimeout`, so clicking again must be the escape hatch rather than a no-op. (Timer *throttling* is not a factor — `backgroundThrottling: false` is set on every window.)
- **Its click listener only sees anchors**, so imperative navigations must arm it via the exported `watchNavigation(to, source)`. Notification `actionUrl`s are that whole category today; all three surfaces (tray, home widget, OS toast) go through [`navigateToNotificationAction`](src/lib/notificationNavigation.ts) — see [notifications.md](documentation/notifications.md) RULE 3.

**It is also the only cover for "clocked in when a deploy lands."** `DeploymentRefresher` deliberately refuses to reload outside `clocked-out`, so that user stays stale on purpose; when their pinned assets stop resolving, this is what stands between them and a dead sidebar. Keep it regardless of the above — it is the only thing that rescues an already-stuck user, and unlike `DeploymentRefresher` it reloads mid-shift on purpose (being unable to navigate is a failure state; the session survives a reload). **Those Sentry events are the signal for whether the underlying cause is actually gone.**

**Related but separate: Skew Protection is set to 12 hours** while this renderer routinely stays open for weeks (rule 9c). Past that window a stale client's pinned assets stop resolving, and `DeploymentRefresher` only rescues users while clocked out. Raise the window; the watchdog covers the rest.

## Known Issues: Vercel Fast Origin Transfer — the prefetch storm

**Fast Origin Transfer (FOT) is this project's most expensive Vercel metric**, and it is not caused by the app being busy. It is caused by the app asking for the same three routes, forever, while nobody touches it.

**Status (2026-12-22).** Shipped 2026-09-18: `prefetch={false}` on the sidebar, middleware skipping RSC requests, the announcements latch, cacheability on the hot routes, the dead admin payload trimmed. Shipped 2026-10-09: signed-URL screenshots. Hoisting the frame shipped in v2.0 Phase 1 (2026-12-22, not yet re-measured). **Still open: raising `staleTimes.dynamic` from 30, and re-evaluating `cacheComponents`** — sequenced, with the reasoning, in [OPTIMIZATION.md](OPTIMIZATION.md). **The figures below are the pre-fix baseline and have not been re-measured** — re-read the usage chart before quoting them as current.

**The measurement (production, 24h window, 2026-09-18 — the pre-fix baseline).** Runtime logs by `source`: **middleware 60,922 · cache 61,354 · function 4,924**. By `statusCode`: **304 × 50,585 · 200 × 15,669**. By `requestPath`, the top three are *pages*, not APIs — `/applications/time-tracking` 13,235 · `/applications/apps-resources` 11,577 · `/` 11,357. Cross-referencing `/api/user/presence` (1,112 pings/day at one per window per 10 min) puts roughly **8 windows open on average** — so the fleet is generating about **7,600 page requests per open window per day, ~5 every minute, continuously**. An internal tool for a few dozen staff has no business issuing 61k origin requests a day.

**Why FOT and not just Edge Requests.** Three of Vercel's billed surfaces are on that path at once, and a single sidebar prefetch touches all three:
1. **Middleware** ran on every one of those requests (`src/middleware.ts` matched all non-`_next`, non-`api` paths, RSC requests included). Since 2026-09-18 its matcher carries `missing: [{ type: 'header', key: 'RSC' }]`, so it runs on document requests only — safe because it is a UX gate, not an authorization boundary (rule 10). Vercel's own docs call this out: middleware can accrue FOT *twice* for one request.
2. **The Data Cache** (`cacheComponents: true` writes every prerendered segment there) is read on each request — and Data Cache transfer is billed as FOT, not as CDN traffic. That is what the 61,354 `cache` events are.
3. **Functions** for the actual misses and for the API routes.
A `304 cache=HIT` is cheap in *Fast Data* Transfer and is **not** cheap here — the middleware invocation and the cache read happen regardless of whether a body comes back.

**Root cause — the three compounded.** Each is survivable; together they were a treadmill:
- ✅ **Nothing set `prefetch={false}` — fixed 2026-09-18.** [`AppSidebar.tsx`](src/components/frame/AppSidebar.tsx) (the old `Sidebar.tsx`) renders every accessible page as a `<Link>`, all of them in the viewport, so Next prefetched the lot on mount — up to ~25 routes in one burst. Every sidebar link now opts out (rule 9i), as do the in-page lists added since.
- ✅ **The shell remounted on every navigation — fixed (Phase 1).** The frame now sits in a layout (see the section above, issue 1), so neither the prefetch burst nor the full shell render recurs per navigation.
- ❌ **`staleTimes.dynamic: 30`** (still 30) expires each prefetched entry after 30 seconds, and Next re-prefetches links still in the viewport — the idle drip. With the sidebar no longer prefetching there are far fewer such links, so expect a smaller win from raising it than the original audit implied. **Never lower it below 30** — that is what caused the navigation hang.

The frame hoist was the single largest remaining FOT reduction; **re-read the usage chart to see what it bought.**

**Second driver: screenshots were relayed through a function — ✅ fixed 2026-10-09.** `POST /api/time-tracking/screenshots/upload` ran **874×/day** with *N* full-resolution PNGs as base64 in each body. Captures now go `upload-url` → direct PUT to the bucket → `finalize` ([`screenshotUpload.ts`](src/lib/screenshotUpload.ts)), the signed-slot pattern. The base64 route remains as the fallback when a signed PUT fails and for renderers loaded before the change (rule 9c), so it will not drop to zero overnight — watch it fall in the runtime logs. See [time-tracking.md §4](documentation/time-tracking.md).

**Third driver: snapshot-identity fetch amplification — ✅ fixed 2026-09-18.** `/api/announcements` ran **1,165×/day** — almost exactly the presence-ping count — although its own header comment says it "only fetches on mount and on a clock-out". [`AnnouncementCard`](src/components/announcements/AnnouncementCard.tsx) keyed its load effect on `[userData]`, and `POST /api/user/presence` writes `lastActiveAt` to `users/{uid}` every 10 minutes, so the `onSnapshot` handed down a fresh object and the effect refired: a presence heartbeat had silently become an API poll. The load is now latched per uid (`loadedForUidRef`); the clock-out re-arm still calls `load()` directly. The pattern to copy for any new effect is [`usePermissions`](src/hooks/usePermissions.ts#L154) — it content-compares (`JSON.stringify` of the sorted ids) and returns early when nothing it cares about changed.

**Fourth driver: most API routes send no `Cache-Control` — partly addressed.** The 2026-09-18 baseline was 147 of 155 routes with none. There are now ~240 routes and roughly 50 set the header (a grep count, 2026-12-22 — not a tally of correct ones), so the majority are still a guaranteed origin round-trip, including responses identical for a whole cohort for a whole deployment. Three hot routes were decided on 2026-09-18: `permissions/pages` is `private, max-age=60` + `Vary: Authorization`; `app-update` and `announcements` are deliberately `no-store` (a kill switch / update gate must be live, rule 9c — **do not add a cache header to either**). The rest is the opportunistic sweep: a route touched for any other reason gets a header or a comment saying why not (rule 9i).

**One correction to the obvious fix, learned the hard way on the first three routes:** `private, s-maxage=…` is self-defeating, and it is the header people reach for on a `withAuth` route. `private` is precisely the directive that forbids a shared cache from storing the response, so it makes `s-maxage` inert — there is no CDN hit to win. On a per-user route the only cache available is the **browser's**, via `private, max-age=…` + `Vary: Authorization` (the `Vary` matters: the browser keys on URL alone, so without it a second user signing in on the same machine is served the first one's response). Vercel's own documented pattern for authenticated content is the same shape. A route that must also be *live* — a kill switch, an update gate — gets `no-store` and a comment saying why, not a short `s-maxage`.

## Documentation Index (spokes)

| Spoke | Read it when you are touching… |
|---|---|
| [DESIGN.md](DESIGN.md) | **SUSPENDED for v2.0 work** (REDESIGN.md Rule 3) — the design record is [REDESIGN.md](REDESIGN.md) §3–§4 plus the binding reference screenshot |
| [architecture-overview.md](documentation/architecture-overview.md) | Repo layout, commands, env vars, portal topology, UI stack |
| [auth.md](documentation/auth.md) | Browser middleware, OAuth login, `withAuth`/`withCreatorAuth`, the 3 authorization tiers |
| [onboarding.md](documentation/onboarding.md) | First-run flow: download → login → terms → OS permissions → personal details, the `AuthWrapper` guard, `hasAcceptedTerms`/`hasCompletedOnboarding`, `/terms` |
| [permissions.md](documentation/permissions.md) | Page definitions, `page-permissions`, `permittedPageIds`, `checkPageAccess`, **`UNIVERSAL_PAGES`** (org-wide pages with no permission) |
| [data-layer.md](documentation/data-layer.md) | Server services, client hooks, Firestore collections, read-optimization rules, session token |
| [time-tracking.md](documentation/time-tracking.md) | Event-log sessions, `sessionCloseMs`, crash robustness, **working time needs evidence** (`excludeUnverifiedSpans` — §3h), activity percent, the **signed-URL screenshot upload**, **integrity signals** (input quality, unchanged screens — §4b), **analytics rollups** |
| [notifications.md](documentation/notifications.md) | `notificationContent.ts`, `addNotificationToBatch`, event → factory table |
| [telegram.md](documentation/telegram.md) | **Telegram** — account linking + the one-time link tokens, the bot webhook, the creator portal Mini App sign-in, employee alerts, and the in-app **announcement card** module |
| [smm-portal.md](documentation/smm-portal.md) | **SMM Portal** — Twitter/X accounts, the content schedule, the bonus rounds/submissions engine, Viral Accounts + page suggestions |
| [growth-tracking.md](documentation/growth-tracking.md) | **Growth Tracking** — nightly Apify follower scrape, `growth-accounts` + its year-keyed series, the Apify cost rules. **Unrelated to `twitterx-accounts` by design** |
| [ca-salary.md](documentation/ca-salary.md) | **Chat-agent salary & coverage** — the commission/wage engine, the `.xlsx` sales import, month close, creator assignment on shifts, the leave → overtime marketplace, the eight CA notifications, and the **Shift Calendar** (`/ca-portal/shift-calendar`, §14 — the schedule by creator, with coverage gaps) |
| [buddyx.md](documentation/buddyx.md) | **BuddyX (retired 2026-11-13)** and the **sales-ledger rules it introduced** — what was removed and what stays (frozen `bx-*` pay rows, archived collections still read, compatibility stubs), the 13 Nov empty-response incident, disputes v2 transfers (tips and PPVs), admin reassignment, the CA Admin → Sales ledger and its anomaly band, and the Chatter Analytics integrity flags |
| [onlymonster.md](documentation/onlymonster.md) | **OnlyMonster** — the OnlyFans data source ([`onlymonster-migration.md`](onlymonster-migration.md) is the plan of record). The GET-only allowlisted client, the scheduled sync + continuation/backfill, identity mapping (OnlyFans accounts only against `platform: 'onlyfans'` Bluu accounts), the per-account-day ledger and `account-days`, the strict-shift pay derivation (live since 2026-11-13), the sales-page refresh, OnlyFans / Chatter / Fan Analytics (with the BuddyX archive), page-header freshness, read-only payout balances |
| [fan-base.md](documentation/fan-base.md) | **Fan base** — one fan across creators, per platform (OnlyFans ids/`h_` handles; `fansly_` / `jff_` customs-only fans): the fan registry (`fans`; moved from `buddyx-fan-names` 2026-12-01), name resolution (manual → customs → synced) and its write-through to sales, the `/ca-portal/fan-analytics/[fanKey]` report, the All fans directory, and the wizard `FanPicker` that guarantees every new fan a name |
| [campaign-tracking.md](documentation/campaign-tracking.md) | Custom requests vs campaigns, the two archive mechanisms, transfer, and **which account an entry is for** (`creatorID` = parent, `accountId` = creator or sub-account; the fan is on that account's platform) |
| [tasks.md](documentation/tasks.md) | **Tasks** — `/applications/apps-tasks` (universal page): once-off and **recurring** tasks per person (`kind: 'role'` = recurring), the assignee and admin boards, admins assign to others but never themselves, the assignee-vs-admin access rules, the statuses, the assignment notification, and the **clock-out prompt** (`blocksClockOut` → `useClockOutGuard`; any new Clock Out button must use it) |
| [resources.md](documentation/resources.md) | `apps-resources` page (reading **and** managing — there is no separate admin page), `app-resources` collection, the group-based read/write access matrix |
| [snipping-tool.md](documentation/snipping-tool.md) | **Snipping Tool** — the native region capture (global shortcut + menu-bar/tray item), the transparent selection surface, **screen recording with mic/system audio**, the public `/s/[shareId]` link, and the auto-delete retention sweep |
| [prompt-library.md](documentation/prompt-library.md) | **Prompt Library** — `prompt-library` collection, **org-owned prompts shared per person/group (view/edit; admins own all)**, per-prompt version history + diffing, the client-side search engine, the public share link, the LLM logo pipeline |
| [gologin.md](documentation/gologin.md) | **GoLogin** — the browser-profile satellite window, per-operator accounts, profile create/edit/delete (fingerprint read-only — **never `PUT /browser/{id}/custom`**), folders, live folder sharing, the four grantable capabilities, the cross-machine session lock, the Orbita downloader, and the rate limit that shapes it all (a 429 revokes the API token permanently) |
| [creator-onboarding.md](documentation/creator-onboarding.md) | **Recruiting after the application** — hello@ inbound triage (Resend receiving + the rules-only spam filter), the approval → welcome email, the personal `/join/[token]` onboarding form (question model, autosave, tracks), and Creator Portal → Onboarding |
| [training.md](documentation/training.md) | **Training** — the public `/training` surface for candidates on a trial (emailed-code sign-in, the signed cookie), **modules** (an admin switch) holding **tests** opened one at a time on each candidate's own server clock, the **Google Drive** materials sync and results mirror, direct-to-Storage uploads, **the compulsory screen recording** and its live admin player, the `admin-portal/training` page, and the code-defined modules/tests |
| [model-submissions.md](documentation/model-submissions.md) | The **public** application form `/model-submissions` (an unauthenticated write path — `/training`'s code request is the other), its abuse model, and the `apps-model-submissions` review queue |
| [boot-loading-screen.md](documentation/boot-loading-screen.md) | `BootLoaderProvider`, `useBootPhase`, home-widget gating |
| [user-management.md](documentation/user-management.md) | Registering people, **freelancers** (end date, pages, convert), who may change access, access history, archiving vs deleting, name resolution, profile pictures |
| [electron.md](documentation/electron.md) | `electron/` shell, `window.electronAPI` IPC surface, **the service host** (hidden window, broker, rollout switch), deep-link OAuth, crash/offline recovery, clock-out flush, power events, version nudge, build/release |

## Cross-Cutting Rules (do not violate)

1. **Firestore rules/indexes** — notify the user on any change. Display the command needed to deploy.
2. **User doc writes** — call `invalidateUserCache(uid)` in the same handler (`getUserById` has a 60s cache). See [data-layer.md](documentation/data-layer.md#firestore-read-optimization-rules).
3. **Authorization tier choice** — new admin-action routes affecting the auth graph or account state require the **admin claim**, not page permission. See [auth.md](documentation/auth.md#authorization-tiers-least--most-privileged).
3b. **Login is an allowlist** — `/api/auth/exchange-code` must never create a `users` doc or an Auth account for an unknown address, and must resolve the uid from the `users` doc (not `adminAuth.getUserByEmail` alone). Accounts are created only by `POST /api/admin/users`. Every refusal returns the same generic 403, so staff cannot be enumerated. See [auth.md](documentation/auth.md#the-allowlist-the-authorisation-gate).
4. **Elapsed time from buffers** — always close with `sessionCloseMs` before `parseBuffer`; never `parseBuffer(events, Date.now())` over a buffer set. See [time-tracking.md](documentation/time-tracking.md#2-session-close-time--sessionclosems-single-source-of-truth).
5. **Notification copy** — only edit `src/lib/notificationContent.ts`; write via `addNotificationToBatch`. **Every new automated notification must also be added to [`src/lib/automatedNotifications.ts`](src/lib/automatedNotifications.ts) in the same change** — see rule 15.
6. **Archive ≠ delete** — filter `isArchived` from user pickers; add new per-user collections to the delete cascade. See [user-management.md](documentation/user-management.md).
7. **Avatars** — render a person through the shared [`UserAvatar`](src/components/people/UserAvatar.tsx) (HeroUI `Avatar`, since v2.0 Phase 2) in finished code; an unfinished page keeps `src/components/ui/avatar.tsx` until its phase. Never `<img>`. Always seed the fallback from **`displayName`** (`getAvatarColor`/`getInitials`); the colour is a hash of that string, so any other seed renders the same person differently across screens. **Creators render through [`CreatorAvatar`/`CreatorChip`](src/components/creators/CreatorChip.tsx)** — never a hand-rolled `Avatar` + `AvatarFallback`, and never `stageName.charAt(0)`. Creator photos are stored as **256px WebP** by [`creatorPhotoService`](src/lib/services/creatorPhotoService.ts), which is the only thing that writes one. The Telegram Mini App's own header is the single sanctioned exception (its own palette, its own auth).
8. **Home-page widgets** — async widgets must gate boot via `useBootPhase('home-<name>', isLoading)`.
9. **Minimise Firestore I/O** — always minimise Firestore reads and writes where possible: prefer cached reads (`getUserById`, the sessionStorage hooks), batch with `adminDb.getAll(...)` / batched writes, and lean on JWT claims (`token.admin`) over reads. Never add an N+1 read or a redundant write. **A new field that nothing queries — free text, HTML, an array of maps, a TTL timestamp — must be exempted from indexing** in `firestore.indexes.json` (`"indexes": []`); bulk deletes use `bulkWriter()`, not chunked batches. See [data-layer.md](documentation/data-layer.md#firestore-write-optimization-rules).
9b. **Retired 2026-12-21** — it forbade calling the OnlyFans provider API (`app.onlyfansapi.com`) by hand, and that provider went with the OF Manager. The id stays so existing references resolve. The principle — **never call a billed or revocable third-party API to explore a payload; use its docs or ask the user** — lives on in 9d (Apify), 9e (GoLogin) and 9l (OnlyMonster).

9d. **NEVER call the Apify API yourself, and treat its inputs as billing decisions.** A billed API: every actor run is billed per result. Do not `curl` `api.apify.com` to explore a payload or check a field name — use the actor pages, or ask the user. Growth Tracking runs **three** actors, and their hazards are not the same:
    - **Profile actors** (`apidojo/twitter-user-scraper`, `apify/facebook-pages-scraper`): `getFollowers`/`getFollowing`/`getRetweeters` are the **$0.016-per-query** paths and are pinned `false` as assertions, `maxItems` **is** the hard ceiling, and there is **one run per platform per night**. ~$2.35/month.
    - **Tweet actor** (`kaitoeasyapi/twitter-x-data-tweet-scraper-…-cheapest`, post analytics): **`maxItems` is a FLOOR of 20, not a ceiling** — the opposite assumption, and carrying the profile actors' one across is how this overspends. The bill is capped by input size plus three breakers (roster, per-run, and a rolling **monthly spend ledger**). **A zero-result run returns mock data and is still billed**, so every returned item must be reconciled against what was requested or the system stores invented engagement numbers.
    **What the API actually billed is tracked in code**, by [`apifyUsageService.ts`](src/lib/services/apifyUsageService.ts), and surfaced at Manage accounts → **Usage**. It reads only free metadata (`/actor-runs`, `/users/me/usage/monthly`, `/acts/{id}`) and **never starts a run** — which is why it may run from a cron and from a dialog without a cooldown. It is not an exception to the rule above: do not `curl` the API by hand, and do not add a run-starting call to that module.
    See [growth-tracking.md](documentation/growth-tracking.md).

9g. **Never hand a raw user timezone to `Intl`.** The zone is **detected from the request IP** — `x-vercel-ip-timezone` → [`POST /api/user/timezone`](src/app/api/user/timezone/route.ts), triggered by [`TimezoneReporter`](src/components/TimezoneReporter.tsx) — and a choice made in App settings stamps `timezoneSource: 'manual'`, after which detection never touches it again. Nothing derives a timezone from the user's address any more. Detection is still best-effort (it is absent off-platform and a VPN lies), so `ensureUserExists` seeds `timezone: ''` and an unset timezone is an **empty string, not null** — `?? 'UTC'` does not catch it and `Intl.DateTimeFormat` throws `RangeError: Invalid time zone specified:`. Client surfaces read [`useViewerTimezone()`](src/hooks/useViewerTimezone.ts); everything else calls `safeTimezone()` from [`lib/utils/timezone.ts`](src/lib/utils/timezone.ts), **including every leaf formatter**, so no caller can crash one. [`TimezoneNotice`](src/components/TimezoneNotice.tsx) is mounted app-wide in [`AppFrame`](src/components/frame/AppFrame.tsx) because a user without a timezone silently reads every time in the product in UTC.

9h. **A creator's sub-accounts are assignable peers, not children.** `creator-subaccounts/{id}` holds the other accounts a creator runs ("Cole (Fansly)"). One agent can be assigned the parent and another a sub-account, and **each counts as one account** toward the assignee's wage tier. The mechanism is that a sub-account is simply another id in `shifts.creatorIds` — creator ids are auth uids, sub-account ids are Firestore auto-ids, the spaces are disjoint — so the salary engine and the claimant load count needed no change and must not gain one: never weight a sub-account as a fraction, and never group ids under a parent before counting. `isSubAccount` is display only. A sub-account is deliberately **not** a `creators` doc (that id is an auth uid; a sub-account has no login). Validate assignment ids with `normaliseAccountIds`, never against `creators` alone. See [ca-salary.md](documentation/ca-salary.md).

9j. **BuddyX is retired; its rows are frozen pay history.** Nothing may call BuddyX or write a `buddyx-*` collection again (the fan registry moved to `fans` on 2026-12-01; `buddyx-fan-names` is archive). `ca-sales` rows with `source: 'buddyx'` (4 Oct – 6 Nov 2026) count like any other and move only by dispute or admin reassignment — **never delete or soft-remove one in code** (a later chargeback is a separate negative `om-cb-*` row, D17), no reader may take a BuddyX archive row after `BUDDYX_LAST_DAY` (its retired sync wrote zeros after the cutover), and never remove `salesSourceFor` / `ONLYMONSTER_CUTOVER_AT`, which stop OnlyMonster double-paying those sales. The ledger invariants BuddyX introduced bind every source: **a sale's document id never changes; a sync never clears a transfer** (a later re-attribution is flagged `attributionConflict`); **nothing is soft-removed on an incomplete or suspiciously empty answer** — an empty-but-complete pull from a switched-off source removed every November BuddyX row on 13 Nov 2026 (restored); **nobody archived or deactivated is credited after `offboardedAt`**; every holder change goes through `disputeTransfer.ts` and appends to `assignmentLog`. See [buddyx.md](documentation/buddyx.md).

9l. **OnlyMonster is read only through `src/lib/onlymonster/client.ts`, only from a sync, GET only — and never a chat endpoint.** The client has no non-GET request and a path allowlist; keep it that way (write endpoints are real, non-idempotent actions on creators' accounts and belong to a separate module and key — plan §12). **Reading a chat through the API marks it read on OnlyFans**, exactly as if the creator opened it, so no sync may ever read one. Pages read Firestore. Don't `curl` the API to explore: use [`OnlyMonsterAPI.md`](OnlyMonsterAPI.md), the plan's §11 findings, or `scripts/onlymonster-probe.js` (GET-only, budgeted). **Attribution is the shift schedule**; OnlyMonster's per-member revenue (`/users/metrics`) is display-only and admin-only and never reaches pay. OnlyFans accounts map **only to Bluu accounts with `platform: 'onlyfans'`**. See [onlymonster.md](documentation/onlymonster.md).

9k. **Integrity signals are display only, and admin only.** Input quality (machine-regular rhythm, modifier-only input) and unchanged screens surface on Chatter Analytics as leads for a CA admin — they never change idle state, the time ledger or pay, and no salary path may read them. They live in server-only collections (`integrity-*`, `buddyx-team-hours`) precisely because an agent can read their own `screenshots` / `active_sessions` docs; never write a flag where the client SDK can reach it. The Chatter Analytics **sales board** goes to every agent with colleagues named, so its row type (`SalesBoardRow`) must never carry any of these — or any activity figure. Collection is gated by the `inputMonitoring` time-tracking setting. See [time-tracking.md §4b](documentation/time-tracking.md).

9f. **Chat-agent salary is DERIVED, never stored.** Every figure on the CA salary surfaces is recomputed on read from sales + shifts + the time ledger + admin overrides + the rate config, by the pure engine in [`salaryEngine.ts`](src/lib/salary/salaryEngine.ts). Do not materialise a daily row, and do not patch a figure client-side — an override can re-tier every *later* day in the month via the commission ratchet, which no optimistic update can reproduce (the override endpoints return the recomputed month for exactly this reason). The one sanctioned snapshot is `ca-salary-months`, written by finalisation to freeze what was paid. The salary day boundary is **`Africa/Harare` for every agent**, and `salaryDate.ts`'s fixed-offset arithmetic is only correct because that zone has no DST — never reuse those helpers for a zone that does. See [ca-salary.md](documentation/ca-salary.md).

9e. **NEVER call the GoLogin API yourself, and never poll it.** Same prohibition, different hazard: GoLogin **permanently revokes the API token on a 429** (300 req/min free/trial, 1200 paid), so an overrun is not a throttle you wait out — the key is dead until someone reissues it. Do not `curl` `api.gologin.com` to check a field name; use [the API reference](https://gologin.com/docs/api-reference) or ask the user. In code, the profile walk is sequential, page-capped, memoised **per operator** and floor-limited on refresh — each of those lines is what keeps a token alive. Live "who has this profile open" comes from **Firestore**, never from polling the provider's `isRunning` flag. Operators' personal API keys live encrypted in `gologin-accounts/{uid}` and must **never** be written to `users/{uid}`, which is streamed to the renderer. **Admins operate on the master `GL_API_TOKEN`; every other employee brings their own key** — which is why the master token must be rotated when an admin leaves. See [gologin.md](documentation/gologin.md).

9i. **Minimise Vercel origin traffic — Fast Origin Transfer is this project's most expensive metric.** Rule 9 governs Firestore; this one governs the wire between the CDN and our functions, and it is billed on **both** the request and the response. The fleet was issuing ~61k origin requests a day for a few dozen staff (2026-09-18 baseline, before the prefetch and middleware fixes) — see the Fast Origin Transfer section above for the measurement and what is still open. Six standing constraints:
    - **A signed-URL upload needs the bucket's CORS policy, and it is not in code.** `PUT` is never a simple CORS request, so the browser preflights `storage.googleapis.com` every time; a bucket with no policy fails that preflight and the renderer sees a bare `TypeError: Failed to fetch`. The policy is [`storage-cors.json`](storage-cors.json) at the repo root, applied with `cd src && node scripts/set-storage-cors.js` (**not** `gcloud` — the Cloud SDK is not installed on these machines) — **adding a domain to the app means adding it there too.** Both browser-side signed-upload paths (snip **stills** and time-tracking **screenshots**) depend on it — a snip **recording** is PUT from the main process over Node's `https`, which has no origin and no preflight, so a failed recording upload is never this. Applied 2026-09-19; the bucket had no policy at all before that. See [snipping-tool.md](documentation/snipping-tool.md).
    - **Never route bulk bytes through a function.** Uploads and downloads of images, video, screenshots, exports or archives go **direct to Cloud Storage over a signed URL**, the way [`/api/time-tracking/screenshots/upload-url`](src/app/api/time-tracking/screenshots/upload-url/route.ts) does — the function signs the slot, the renderer moves the bytes. Never accept a file as a base64 JSON field; base64 is a 33% tax on a payload that should not be crossing Vercel at all. `POST /api/time-tracking/screenshots/upload` is a **legacy fallback**, not the precedent — use the `/upload-url` route above.
    - **`prefetch={false}` on every navigational `<Link>` in a persistent chrome** — sidebar, top bar, tab strips, any list long enough to fill a viewport. Next prefetches every in-viewport link by default, re-prefetches on the `staleTimes.dynamic` expiry, and an Electron window that is open for weeks turns that into a permanent background poll. Prefetch is for a link a user is about to click, not for a menu.
    - **Every new API route declares its cacheability.** If a response is identical for a cohort for the life of a deployment (config gates, page definitions, LLM logos, static rosters), it carries a `Cache-Control` with `s-maxage` + `stale-while-revalidate` so the CDN answers instead of the function. **A per-user response cannot use that pair** — `private` cancels `s-maxage`; the only lever is the browser cache, `private, max-age=…` + `Vary: Authorization`. If it genuinely cannot be cached, say so in the route's header comment. Silence is how 147 of 155 routes had ended up on an unconditional origin round-trip by 2026-09-18.
    - **Return only what the caller renders.** Rule 9's "no N+1 reads" has a wire-side twin: a field that is fetched, typed and never rendered is billed twice a day forever (the Sharing page's dead `members`/`photoURL` payload is the worked example). Project the response; do not forward a Firestore doc wholesale.
    - **Never key a fetch effect on a Firestore snapshot object.** `users/{uid}` is written by presence, app-version and time-tracking, so `[userData]` fires roughly every ten minutes whether or not anything the component cares about changed — that is how `/api/announcements` became a poll. Depend on the specific field, or content-compare and return early, as [`usePermissions`](src/hooks/usePermissions.ts) does.

9c. **The renderer a user is running may be weeks old.** The Electron shell never reloads the page on its own — sleep/wake, clock-out and idling are all built to survive without a page load — so a user who never quits the app executes the bundle they launched with. Any new **kill switch, gate or policy flag must be read over HTTP** (like `fetchAppUpdateConfig()` → `/api/app-update`), never from a compiled-in constant, or it cannot reach that user. [`DeploymentRefresher`](src/components/DeploymentRefresher.tsx) force-reloads a stale client — a newer deployment, or a session that slept or sat hidden (the macOS X button only hides the window) — preferably in the background while the window is unfocused, but **only while clocked out**; mid-shift it falls back to `router.refresh()` on return — so it shortens the window rather than closing it. See [electron.md](documentation/electron.md#renderer-staleness-the-app-that-is-never-closed).
10. **Security first** — security principles must always be followed and prioritised. No vulnerability may linger after implementing a change: validate/authorize every request at the correct tier, never trust client input, never leak server-only secrets to the client, and never widen access as a shortcut.
11. **Keep docs current** — always update the documentation repository ([`documentation/`](documentation/) + this hub) when a change makes a spoke or a cross-cutting rule inaccurate. Treat docs as part of the change, not a follow-up.
12. **Read docs before changing a component** — always read the relevant spoke in [`documentation/`](documentation/) (via the index above) before making any change to that component. Understand its rules, dependencies, and gotchas first — never edit a subsystem from the hub alone.
13. **HeroUI skills before HeroUI code** — invoke `/heroui-react`, `/heroui-theming` or `/heroui-migration` (run their scripts from `src/`) before writing HeroUI components, tokens or theme CSS; never write a token, class or prop from memory. A sub-agent doing HeroUI work is told to invoke them. Unfinished pages still use `src/components/ui` (shadcn) until their phase, and no file mixes the two (see the v2.0 RULE in Context).
14. **Electron changes → a new build, released in TWO pushes** — any change under `electron/` (or that otherwise requires users to reinstall the app) means a new build must be shipped. **[`src/lib/appUpdateConfig.ts`](src/lib/appUpdateConfig.ts) is the single gate for every *pushed* update prompt on both platforms** — forced (`compulsory`) and persistent dismissible: it is per-platform (`mac` / `win`), a `null` entry means that OS is never prompted, and `compulsory: true` blocks clients at start-up. **It is not the answer to "is there a newer version?"** — a `null` entry means "nobody is being nudged", never "nothing newer exists". The user-initiated **Check for Update** item in the user menu reads the **GitHub releases feed** (`/api/app-update/latest` → [`CheckForUpdateDialog`](src/components/CheckForUpdateDialog.tsx)) instead, so it is truthful on both platforms whatever this config says. Never answer a manual check from this file. Each entry (including `releaseNote`) is **also per-cohort** — `allUsers` / `uids` / `groups`, same match as `announcementConfig.ts` — so a release can be staged at one user or one group first; the match runs server-side in `/api/app-update`. A cohort narrows who is prompted and **does not** relax the two-push rule below. macOS (v0.8.0+) and Windows (v1.0.0+, Azure Artifact Signing) install in-app; a Windows shell older than 1.0.0 has no updater and is sent to `downloadUrl` to reinstall by hand — once. Always bump `electron/package.json` `version` — **electron-builder names the release from that file, not from the tag**.

    **NEVER arm the config in the same push as the code.** Vercel deploys in seconds; the GitHub Actions build takes ~10–30 min (Apple notarization is the long pole). Arming first blocks every user against a release that does not exist yet — and on a compulsory update they cannot use the app while they wait. Prompt the user through this order, and never skip step 3:

    ```bash
    # 1. Push the code with the platform entry still `null`.
    #    Vercel deploys instantly — harmless, because null prompts nobody.
    git add -A && git commit -m "App Enhancements" && git push origin main

    # 2. Tag THE COMMIT YOU JUST PUSHED. Actions runs the workflow from the
    #    tagged commit, so a tag on an earlier commit silently rebuilds the old
    #    version and publishes it to the old release. Tag after committing.
    git tag v0.8.0 && git push origin v0.8.0

    # 3. WAIT for BOTH runs to finish, then verify the release before arming:
    #    mac: latest-mac.yml + both .dmg + both .zip (arm64 AND x64).
    #    win: latest.yml + the signed .exe + .blockmap, and the Windows job's
    #         "Verify installer signature" step green.
    #    A missing zip/manifest = auto-update silently dead.
    gh release view v0.8.0

    # 4. Nothing to do for /download — its buttons 302 to the newest
    #    release that carries each platform's file (/api/download/[platform]),
    #    so they pick the new installers up on their own within ~5 min.

    # 5. ONLY NOW arm the config (set the `mac`/`win` entry) and push again.
    git add -A && git commit -m "Announce v0.8.0" && git push origin main
    ```

    Leave a platform `null` if the release does not affect it (e.g. a mac-only fix must not make Windows reinstall). See [electron.md](documentation/electron.md).

15. **New automated notification → update the Automated Notifications catalogue** — the **Automated** tab of `/admin-portal/notifications` is the admin-facing record of everything the system sends on its own, and it renders entirely from `AUTOMATED_NOTIFICATIONS` in [`src/lib/automatedNotifications.ts`](src/lib/automatedNotifications.ts). Any change that adds, removes, or re-targets an automated notification is **incomplete** until that array matches. In the **same** change:
    - Add/update/remove the entry (`id` = factory name, plus `category`, `event`, `trigger`, `recipients`, `sources`).
    - **Call the real factory** with `{token}` placeholders for interpolated values — never retype a title or message here (rule 5: copy lives only in `notificationContent.ts`).
    - A new category also needs adding to `AutomatedNotificationCategory` **and** `AUTOMATED_NOTIFICATION_CATEGORIES` (the second is what the UI iterates — miss it and the section renders nowhere).
    - Add the matching row to the event → factory table in [notifications.md](documentation/notifications.md#notification-events--factory-functions).

    This applies to admin broadcasts only in reverse: manual sends belong on the **Sent** tab and must **not** be added here.

    **One sanctioned exception: `notifications.releaseNote()`.** The "what's new" note gated on `APP_UPDATE.releaseNote` ([appUpdateConfig.ts](src/lib/appUpdateConfig.ts)) is once-off and self-disarming, so cataloguing it would advertise standing behaviour the system does not have. The carve-out is written into `automatedNotifications.ts` at the point someone would add it — don't "fix" it. See [notifications.md](documentation/notifications.md#release-notes-whats-new--gated-on-the-installed-build).

15b. **Automated email and automated notifications are two separate subsystems — never associate, confuse or link them.** Automated **email** goes out via **Resend** (`src/lib/email/` — template in `layout.ts`, copy in `templates.ts`; automated mail is from the no-reply `backend@bluurock.com`, staff-lifecycle mail goes to the organization manager in `src/lib/organization.ts`; the full list is in [creator-onboarding.md](documentation/creator-onboarding.md#every-automated-email)). Automated **notifications** go out via **the app and/or Telegram** (`notificationContent.ts` → `addNotificationToBatch` / `sendTelegramNotification`; see [notifications.md](documentation/notifications.md)). An event is one or the other, chosen deliberately: no event sends both, neither subsystem imports, calls or references the other, an email never goes in the Automated Notifications catalogue, and a notification never goes through Resend. Don't model one on the other in code or docs either.

16. **Impeccable workflows may spawn sub-agents** — standing authorisation. When running any `/impeccable` command (`critique`, `audit`, `polish`, `craft`, …), spawn the isolated sub-agents its reference file requires **without asking first**. This overrides the general "don't spawn sub-agents unless the user requested it" default: invoking an `/impeccable` command **is** the request. `critique` in particular mandates two independent, parallel agents (Assessment A: design review · Assessment B: detector + browser evidence) that must not see each other's output — running them inline in one context is a **degraded** run and must be banner-flagged as such, so don't do it here. Applies to `/impeccable` only; it does not widen sub-agent use for ordinary work.

17. **Run Simplify after implementing a big subsystem**.

## Maintaining This Documentation

- This hub stays **high-level**: system map, spoke index, cross-cutting rules. Granular detail belongs in a spoke.
- When a subsystem's behavior changes, update its **spoke file**; only update this hub if the system map, the index, or a cross-cutting rule changes.
- New subsystem → add a spoke in `documentation/` and one row to the index above.
