# final-redesign.md — Bluu v2.0 implementation plan

**What this is.** The execution plan for [`REDESIGN.md`](REDESIGN.md). It checks every claim in the spec against the code as it stands on 2026-12-22, then sets out the build step by step, so an agent can run each step without first rediscovering the architecture.

**Status.** Build in progress; see *Where the build stands* in §9. **The order is the Release plan in §9:** architecture and desktop first, remaining redesigns after the release.

**How to read the labels.**

| Label | Meaning |
|---|---|
| **[Spec]** | Stated in `REDESIGN.md`. Section numbers like §2.4 refer to it. |
| **[Code]** | Checked in the repository, with a file and line where useful. |
| **[Assumption]** | A reasonable inference that nobody has confirmed. Confirm it before relying on it. |
| **[Q-n]** | An open question, listed in §7. |

**How this plan relates to the spec.** `REDESIGN.md` stays the requirement of record. This plan does not change it. Where the code contradicts it, the contradiction is listed in §5 with a proposed resolution. Where the spec contradicts itself, the later and more specific rule wins, and the conflict is recorded. The spec's own **Rule 3** applies: `DESIGN.md` is not read, followed or updated for any of this work. It was not read while writing this plan.

**User decisions that override the spec (2026-12-22).** The font is Google Sans, self-hosted through `next/font` (commit `35ffbb0`), not §3.4's Inter; Phase 10 does not delete it. The field radius is HeroUI's default 12px, so §3.4's `--field-radius: 0.5rem` is omitted (Q-3).

### Build-time exceptions to `CLAUDE.md` (decided by the user, 2026-12-22)

These `CLAUDE.md` rules may be set aside temporarily, while the v2.0 build is in progress, for work under this plan. Each lapses when Phase 10 (step 13) is done, and does not apply to unrelated work.

| Exception | Normally | During the build |
|---|---|---|
| **Sub-agents may be spawned** | Only when the user asks, or for `/impeccable` (rule 16) | Allowed for any step in this plan, without asking first |
| **Playwright, Puppeteer or other visual screening tools may be used** | Never used to verify UI in this repo | Allowed for checking layout, states and the match to the reference screenshots. Installing them as dev dependencies is allowed |

**Guardrails that still apply:**
- **Sub-agents:**
  - A sub-agent doing HeroUI work is told to invoke the HeroUI skills (Rule 4); skills do not carry over to it.
  - It is told to read the relevant spoke and work from the page's behaviour inventory (Rules 1 and 2).
  - Its output is reviewed before it is committed. A sub-agent never tags or releases a shell build (rule 14) and never arms `appUpdateConfig.ts`.
- **Visual tools:**
  - Run them against local or preview builds with test accounts, never against production data or write paths.
  - Screenshots that show real staff, creators, fans or pay figures are not committed.
  - They add to the approvals this plan asks of the user (pilot pages, the first page of each pattern, the bar against its reference). They do not replace them.

**Interpretation, to confirm.** `REDESIGN.md` makes the same no-headless-browser rule in §0.1 ("the pass does not use a headless browser"), §3.8 step 4 and Rule 5. This plan treats the exception as covering those lines too, since they restate the `CLAUDE.md` preference.

---

## 1. Executive Summary

v2.0 is five requirements on one shared timeline:

1. **§1 Embed bar.** A native Electron tab bar (back, forward, reload, tabs, version) above the web app.
2. **§2 Shell-owned time tracking.** The tracker moves out of the page into a hidden window that the shell supervises.
3. **§3 HeroUI replaces shadcn.** Every page is redesigned (not re-skinned) on HeroUI 3.2.9, dark theme only.
4. **§4 One app frame and six page patterns.** `AppLayout` is hoisted into a shared layout; the top bar becomes a 48px page header; *Go to* is added.
5. **§5 A service host.** Notifications, snips, presence, the session checks, routing and the prompt decisions run once per machine in the same hidden window, not once per tab.

**The spec is sound and largely accurate.** Most of its technical claims reproduce in the code: the HeroUI versions and exports, every contrast ratio, the z-index stack, the 9 unused shadcn files, `appendEvent`'s race, the `mainWindow`-only channels, the crash-restart limit, and the flush timeouts.

**It needs corrections in four places before it is executed:**

- **Counts and placement are off in a few spots (§5.1).** 36 files import `AppLayout`, not 41 or 45. The carousel goes in Phase 6, not Phase 5. HeroUI is already committed, not "uncommitted".
- **The frame hoist has hazards the spec does not list (§5.2):**
  - `(main)/loading.tsx` draws its own sidebar.
  - A second minimum-version gate exists (Snipping Tool needs shell 0.13.0).
  - `AuthWrapper` resizes the window and redirects to onboarding, which several tabs would each do at once.
  - Record sub-routes such as *My Salary* need their own route-list entries.
- **Build A needs more native changes than §5.7 lists (§5.3):**
  - Six inbound handlers refuse any sender other than `mainWindow`.
  - Three loops broadcast to every window.
  - `notifications:show` defaults its target to whichever window called it.
  - Per-window state is keyed by window, not by tab.
  - The event-log race also affects `markBufferFlushed`, `clearBuffer`, `initBuffer` and the shared session index.
- **The spec contradicts itself and the binding visual reference in three places (§5.4):**
  - `DESIGN.md` is suspended, yet the spec still tells you to rewrite it.
  - §3.4 lowers HeroUI's field radius to 8px, while the binding screenshot shows the default 12px.
  - D21's grey field ring visibly changes every field away from that screenshot.

**Priority changed by the user, 2026-12-23:** architecture and desktop work first, remaining page redesigns after the release. §9's Release plan replaces the build order below.

**Recommended approach.** Follow the spec's build order (§0.3). Start with three low-risk web steps that unblock everything else:

1. Phase 0, Foundation.
2. Tracking step 1, the engine and view split plus the event-log transaction fix.
3. Phase 1, the frame hoist. This also fixes the documented navigation hang and the largest remaining Fast Origin Transfer cost.

**The highest-risk work is shell build A** (the hidden host plus the broker). It touches pay-relevant tracking and needs a new native release. It is gated on pre-build verifications (§6.1), and then enabled one cohort at a time.

---

## 2. Existing Application Architecture

Everything in this section was checked in the code unless it says otherwise. **This section describes the code before step 1.** Parts of it have changed since (see *Where the build stands* in §9), so check a path, line number or version here before relying on it.

### 2.1 Repository and runtime

| Area | Reality |
|---|---|
| Next.js app | `src/` is its own project root (`package.json`, `tsconfig.json`, `node_modules`). Next 16.4, React 19.2.0, Tailwind 4. `cacheComponents: true`, `staleTimes.dynamic: 30` ([`src/next.config.ts`](src/next.config.ts)) |
| Electron shell | `electron/`, version **1.0.3**, Electron **^39.2.6**. [`main.js`](electron/main.js) is 5,840 lines and [`preload.js`](electron/preload.js) 439. Local pages: `loading.html`, `offline.html`, `widget.html` (the Windows HUD), `snip*.html` |
| Cloud Functions | `functions/`: thumbnails, stale-session cleanup, permissions sync, analytics rollup |
| Tests | Jest suites in [`tests/salary-engine`](tests/salary-engine) (21 files, including `unverifiedSpans`, `daySegments`, `timezone`) and [`tests/firestore-rules`](tests/firestore-rules). **There are no component, `localBuffer`/IndexedDB, Electron or end-to-end tests.** |
| UI stack today | shadcn (49 files in [`src/components/ui`](src/components/ui)), Radix, cmdk, vaul, sonner, react-day-picker, embla, `@tabler/icons-react` (44 files) and lucide-react. Google Sans comes from the Google Fonts CDN ([`src/app/layout.tsx`](src/app/layout.tsx)). `next-themes` is set to `defaultTheme="dark"` with `enableSystem={false}` |
| HeroUI | `@heroui/react` and `@heroui/styles` **3.2.9** are in `package.json`, **committed** (commit `b725405`). `npm ls` resolves `react-aria-components@1.23.0` and `@internationalized/date@3.12.4`, one copy each. **Nothing imports HeroUI yet**, and `globals.css` does not import `@heroui/styles` |
| HeroUI skills | `.claude/skills/heroui-react`, `heroui-theming` and `heroui-migration` exist. The installed docs are at `src/node_modules/@heroui/react/docs` (`llms.txt`) |

### 2.2 Routing and layouts

```
app/layout.tsx                 html/body, Google Sans <link>, next-themes ThemeProvider, sonner <Toaster/>
├─ (main)/layout.tsx           AuthProvider → NetworkStatus → UserData → [app-wide mounts, see 2.3] → LazyProviders → BootLoader → AuthWrapper → page
│  ├─ loading.tsx              ⚠ draws a full SIDEBAR skeleton plus content (written for a per-page AppLayout)
│  ├─ page.tsx                 Home
│  ├─ admin-portal/ (loading.tsx), applications/ (apps-prompt-library/layout.tsx = PromptLibraryProvider; time-tracking/loading.tsx),
│  │  ca-portal/, creator-portal/, smm-portal/
│  ├─ auth/{callback,displaced,google,revoked,terms-updated}   no frame
│  └─ onboarding/* (layout.tsx = LockPageScroll + blurred ground)  no frame
├─ creator/       Telegram Mini App (own auth, own theme.ts)
├─ gologin/       satellite window, own layout (no TimeTrackingProvider)
├─ join, model-submissions, training, download, desktop-only, p, s, terms, raffle   public
└─ dashboard/     dead shadcn demo (page.tsx + data.json)
```

- **49 `page.tsx` files sit under `(main)`.**
  - **34 import `AppLayout` themselves.** The two `[llm]` prompt-library pages get the frame through `LlmPromptsView` and `LlmPromptsFallback`, which brings the total to **36 files**.
  - **Unframed:** 5 `auth/*` pages, 7 `onboarding/*` pages, and `ca-portal/disputes` (a `router.replace` redirect, kept for old notification links).
- **Only one import is tied to a `(main)` file path** (`@/app/(main)/onboarding/resume`, from `AuthWrapper`). Nested route groups are therefore cheap to introduce.
- **Middleware** ([`src/middleware.ts`](src/middleware.ts)) lets any Electron user agent through. A new `/shell/host` route would be reachable from the shell without changing the middleware.

### 2.3 What `(main)/layout.tsx` mounts today

These run in every main window and every satellite that shares the layout, in this order:

| Mount | Kind | Relevant to |
|---|---|---|
| `AuthProvider`, `NetworkStatusProvider`, `UserDataProvider` (a `users/{uid}` `onSnapshot`, which also detects **displacement**) | Context | §5 session |
| `AppVersionReporter`, `PresenceReporter`, `TimezoneReporter` | Reporters | §5 presence |
| `NavigationWatchdog`, `NavigationProgress` (in Suspense) | Per tab | Stay per tab |
| `DeepLinkRouter` | Routing | §5 routing |
| `CreatorRosterPrefetch` (in Suspense) | Data | **Missing from §4.8 and §5.2.** It fetches once per tab |
| `SnipController` (614 lines) | Snips | §5 snips |
| `LazyProviders` = `NotificationsProvider` (150 lines; `onSnapshot`, OS toast, sound) → `TimeTrackingProvider` (1,699 lines) | Services | §2 and §5 |
| `BootLoaderProvider` → `AuthWrapper` (217 lines) → page | Gates | `AuthWrapper` holds the **window-size policy**, the **onboarding redirect**, the **revoked sign-out** and the **displaced clock-out then sign-out** |
| `UpdateAvailableBanner`, `EmailMigrationDialog`, `InputMonitoringPrompt`, `AnnouncementCard`, `DeploymentRefresher`, `TermsUpdateSignOut`, `SpeedInsights`, `Analytics` | Prompts and per tab | §5 prompts |

### 2.4 The frame today

- **[`AppLayout.tsx`](src/components/AppLayout.tsx) (98 lines) is mounted per page,** so it remounts on every navigation. It does four things besides drawing:
  1. It holds the **`app-data` boot phase**, plus one extra commit (`gatesSettled`).
  2. It **redirects a page the user cannot open back to `/`**. `ALWAYS_ACCESSIBLE` is `/` and `/applications/settings`; the universal pages are exempt; `/auth/*` is skipped; and an empty permission set is skipped except for freelancers.
  3. It builds `userData` for the sidebar: name, then group name or "Freelancer", then photo.
  4. It mounts **`TimezoneNotice`**.
- It wraps the page in shadcn `SidebarProvider`, then [`Sidebar.tsx`](src/components/Sidebar.tsx) (389 lines), then `SidebarInset`, then [`TopBar.tsx`](src/components/TopBar.tsx) (**17 lines**: `TimerPill` plus `NotificationTray`, sticky, `z-50`), then `<main className="p-8">`.
- **`Sidebar.tsx`** has four mechanisms that matter here:
  - Module-scope `savedScrollTop` (line 41).
  - **`SATELLITE_PAGES`**: GoLogin opens a window and needs shell 0.12.0.
  - **`MIN_VERSION_PAGES`**: Snipping Tool needs shell 0.13.0, checked on click.
  - Teamspace open state in `localStorage` (`sidebar_teamspace_open`).
  
  All its links already use `prefetch={false}`. The user menu ([`NavUser.tsx`](src/components/sidebar/NavUser.tsx)) holds the group name, **Settings** (a link) and **Check for Update** (`CheckForUpdateDialog`), and manual sign-out, which runs `clockOutAndFlush` before `signOut`.
- **Timer.** [`TimerPill.tsx`](src/components/TimerPill.tsx) reads `elapsedSeconds` from the context, which ticks every second at `TimeTrackingContext.tsx:271`. Every context consumer therefore re-renders at 1 Hz. This is known issue 2 in `CLAUDE.md`.
- **Page definitions** ([`src/lib/definitions.ts`](src/lib/definitions.ts)):
  - 5 teamspaces: Admin Portal (`ShieldUser`), CA Portal (`MessageSquareQuote`), SMM Portal (`MessageSquareQuote`), Creator Portal (`ShieldUser`), **Apps** (`PanelLeft`).
  - `PAGES`: 25 entries, 4 of them GoLogin sub-items with no `href`.
  - `UNIVERSAL_PAGES`: Resources (employees only) and Tasks.
  - Settings is in neither list. It is reached from `NavUser` and exempted by `ALWAYS_ACCESSIBLE`.
- **Short names used twice:** "Admin" (CA, SMM), "Dashboard" (CA, SMM), "Custom Requests" (CA, Creator Portal), plus "Notifications" (an admin page, and the tray).

### 2.5 Time tracking today

- **[`TimeTrackingContext.tsx`](src/contexts/TimeTrackingContext.tsx)** (1,699 lines) exposes 15 members (type at line 99). Fourteen files consume them, most of them app-wide gates (AuthWrapper, the banners, `NavUser`, `useClockOutGuard`).
- **Page-scoped mechanisms the engine depends on:**
  - `online` listener (line 383) to replay transitions.
  - **`pagehide` reload stamp in `sessionStorage`** (line 737; `lib/sessionReloadStamp.ts`). This is what lets a reload resume a session even when its last heartbeat is 15 minutes or more old.
  - `onAppClosing` (line 744).
  - `power.onEvent` (line 995).
  - **`visibilitychange`/`focus` self-heal**, which returns early unless the page is visible (lines 1211–1224).
  - `setPowerSaveBlocker` (1234) and `captureScreenshot` (1252).
  - `window.dispatchEvent('bluu:clocked-out')` (1544).
  - The **timer-widget anchor push** (`buildTimerWidgetPayload`). `time-tracking.md` requires it to stay inside the provider.
- **[`localBuffer.ts`](src/lib/localBuffer.ts)** (IndexedDB, **per origin**):
  - `appendEvent` (129) reads in one transaction and writes in another. Its clock-out branch writes the buffer and the index separately.
  - **`markBufferFlushed` (172) and `clearBuffer` (195) also read, modify and write the same buffer record in separate transactions.** Either can overwrite an event appended in between.
  - `initBuffer` (105) and every function that touches the index read-modify-write one shared session-index record.
- **Invariants in `time-tracking.md` that the move must keep:**
  - §3c: no transition waits on the network.
  - §3e: idle returns within 5s, and `backgroundThrottling: false` is load-bearing.
  - §3: transparent resume requires *this device's* buffer.
  - §3b: reserve the session, never delete it.
  - §3h: excluding unverified spans.
  - Every sign-out path awaits `clockOutAndFlush`.
  - Push the timer-widget **anchor**, never a number.

### 2.6 Electron shell today

- **One `BrowserWindow` is both the login window and the app window** (`main.js:5250`). It opens at 1430×870 with `resizable:false`. The **renderer** then resizes it after sign-in (`AuthWrapper` and `windowSize.ts`, through `window:set-size` and `setResizable`). The renderer owns the sizing *policy*; main owns clamping.
- **Every webContents loads `loading.html` first** (it is the main window's splash), then `loadAppUrl`. `attachWindowBehaviour` gives each window: navigation policy, offline screen with backoff, crash reload (**3 per 60s**, line 4059), focus and resize reporting, the **0.9 zoom** (lines 3760 and 3884), and the context menu. This per-window state lives in **`winRecords`, keyed by `win.id`**.
- **Sender-scoped handlers:** 34 call sites use `senderWindow(event)`, which is `BrowserWindow.fromWebContents`.
- **`mainWindow`-only routing:**
  - `sendToRenderer` (5438) sends to `mainWindow` only. It is used for `power:event` (5534) and `updater:*`.
  - `app-closing` goes to `mainWindow.webContents` (5330).
  - Every `snip:*` channel and `deeplink:route` is sent to `mainWindow`.
  - `notification:*` and `notifications:play-sound` go to `resolveTargetWindow(event, target)` (3372). **The default target is the calling window**; `'main'` means the main window; a satellite key means that window.
- **Six inbound guards** refuse any sender other than `mainWindow`: `main.js` lines 3090, 3181, 3188, 3204, 3287 and 3342, all snip handlers. Line 3287 is `snip:configure`.
- **Three `BrowserWindow.getAllWindows()` loops** (4572, 4716, 5147): GoLogin session broadcasts, Orbita, and resolving a pending close.
- **Quit flush:** `QUIT_FLUSH_TIMEOUT_MS` 4000 (4063) and `INSTALL_FLUSH_TIMEOUT_MS` 10000 (5415). On macOS, X hides the window and only a real quit flushes.
- **The preload uses `removeAllListeners` 30 times.** Each channel tolerates exactly one subscriber.
- **Dead code, marked in `electron.md` for "the next native release":** the `/of-manager` entry in `SATELLITE_PREFIXES` (4337), the `onlyfans:open-window` handler (4472), and the `onlyfans` preload bridge.

### 2.7 Data, auth and state

- **Firestore** uses `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` ([`src/firebase-config.js`](src/firebase-config.js)). Firebase Auth state is shared across same-origin windows.
- **Three identity systems:** employees (Google OAuth against the allowlist), creators (Telegram `initData`), and training candidates (signed cookie). The redesign changes none of them.
- **Permissions:**
  - `usePermissions` reads `page-permissions` and caches the result.
  - `AppLayout` enforces access on the client.
  - Every API route enforces it again on the server (`withAuth`).

### 2.8 Styling today ([`src/app/globals.css`](src/app/globals.css), 870 lines)

- **Imports:** `tailwindcss`, `tw-animate-css` and `shadcn/tailwind.css`, plus `@custom-variant dark (&:is(.dark *))`.
- **Unlayered `:root` and `.dark` blocks** hold the shadcn values (`--radius: 0.625rem`, `--accent` and `--muted` as greys) and the app tokens. Among the app tokens: `--z-overlay: 50`, `--z-banner: 60`, and `--z-toast: 70` (unused).
- **`@theme inline`** maps `--font-sans` and `--font-mono` to Google Sans, and defines the radius scale.
- **Two unlayered transition rules:** `.transition-colors` (line 182) and the global `button, a, [role="button"], …` rule (line 188).
- **Twelve components read `var(--z-…)`:**
  - `--z-banner`: `NavigationProgress`, `UpdateAvailableBanner`, `AnnouncementCard`, `InputMonitoringPrompt`, `InvitePromptCard`, and the user-management page.
  - `--z-overlay`: `NotificationTray`, `GroupPicker`, the user-management page, `DayTimeline`, and GoLogin's `CloseGuard` and `OrbitaGate`.
  
  Radix overlays mostly use Tailwind's `z-50` class rather than the variable.
- **Styling debt, re-measured with my own regex (roughly in line with §3.2):** about 2,940 palette classes in 246 files, 226 raw `<button>`, 23 raw `<table>`, and 916 `onClick`.

---

## 3. Specification Breakdown

Each requirement below is reduced to its deliverables, including the smaller ones that are easy to miss.

### 3.1 §0 Cross-cutting rules (apply to every step)

- **Build order** is §0.3, steps 1–13 plus 5a. Web steps can continue while a shell release waits.
- **A simplify pass ends every critical iteration** (§0.1):
  - It is its own commit and changes no behaviour.
  - It re-runs type-check, lint and the iteration's "Done when" check.
  - For pay or hours, it compares the figures before and after.
  - Electron code is simplified **before the tag**.
  - The delivery log records what the pass removed.
- **Rule 1.** Read the spoke before touching code. If the code and the spoke disagree, fix the spoke in the same change.
- **Rule 2.** Write a **behaviour inventory** per page, before and after. No silent removals; no API, rule, index, pay or permission changes.
- **Rule 3.** Read `DESIGN.md` for the look as built; `REDESIGN.md` §3–§4 and the binding screenshot win (suspension lifted 2026-12-23, which also settles C1 and Q-1).
- **Rule 4.** Invoke `/heroui-react`, `/heroui-theming` or `/heroui-migration` first, and run their scripts from `src/`. A subagent must be told to invoke them. Never write a token, class or prop from memory.
- **Rule 5.**
  - [`documentation/design/component-reference.png`](documentation/design/component-reference.png) is **binding** for how every component looks.
  - The three dashboard screenshots are inspiration only.
  - **Pass test, the same-app test:** put screenshots of each redesigned page (and the frame) beside all four references. A viewer must be convinced that all of them come from the same app. Matching components one by one is not enough; the page as a whole must look like the same product. Bluu's own content, data and patterns stay.
  - A person approves the match from screenshots, and the same-app verdict. Visual screening tools may assist during the build (see *Build-time exceptions* above).
  - If the plan and a screenshot disagree on *what* to build, the plan wins. If they disagree on *how it looks*, the screenshot wins.
- **Rule 6.** Run **`/impeccable polish` on the surfaces** of each set of redesigned pages: a phase, a batch within a large phase, or the first page of a pattern (§4.8).
  - It runs after the per-page steps and **before** the phase's simplify pass, in its own commit or commits.
  - A fix that would change behaviour, an API, a rule or index, pay, a permission, or the match to `component-reference.png` is not applied. It is logged as *Left* for the user.
  - It may spawn its sub-agents without asking (`CLAUDE.md` rule 16). Those sub-agents are told to invoke the HeroUI skills (Rule 4).
  - The delivery log gets one line per pass, as for Settings and Resources: what was fixed, what was left, and the checks that ran.
- **Standing constraints:** rule 14's two-push release, rule 9c's switches read over HTTP, exactly one tracking engine per machine, and no file that imports both HeroUI and `components/ui`.
- **Open decisions D1–D22.** The ones marked **User** (D2, D18, D21) must be settled before their step starts. The others are built to their default, and the delivery notes say so.

### 3.2 §1 Embed bar (shell build B, step 7)

- **Layout:**
  - A native local page (`shell-bar.html`) in its own view above the app view.
  - One `WebContentsView` per tab (D1).
  - About 44px tall, measured from `documentation/redesign/embed-bar-reference.png`.
- **Zones:**
  - Traffic lights in the bar (macOS `titleBarStyle: 'hidden'`; Windows `titleBarOverlay`, D2).
  - Back, forward and reload. Back and forward are dimmed at the ends of history; reload is always at full strength.
  - Tabs: equal width; Bluu icon plus full or shortened name; ellipsis truncation; the active tab gets `--surface-secondary` plus a 1px outline at 58% lightness; inactive tabs get `--surface`; the close button shows on hover; `+` after the last tab.
  - The shell version in muted text (`app.getVersion()`), then an empty utility slot (D16).
- **Behaviour:**
  - Shortcuts: `Cmd/Ctrl+[`, `]`, `R`, `T`, `W` (D9).
  - Reload never ends a session.
  - The bar survives the splash, offline and crash screens.
  - A sidebar click calls `shellTabs.open(pageId)`, which opens the page or switches to its tab. "Already open" is matched on the route-list entry. Links inside a page navigate their own tab.
  - Tabs overflow by shrinking, then scrolling (D8). At most ten; an eleventh replaces the one longest out of use (D17). Tabs are not restored on relaunch (D5).
  - Closing the last tab replaces it with Home (D6).
  - The login screen has no bar. During onboarding the bar shows a single tab and no `+` (D7).
  - `+` and `Cmd/Ctrl+T` open *Go to* (D15).
- **Constraints:**
  - **A single tab until step 9.**
  - The bar uses the bundled `@heroui/styles` plus the theme, with `class="dark"`, no CDN, and exact `oklch` values (§3.9).
  - The zoom applies to the app view only.
  - Window sizes are outer sizes.
  - The bar is a drag region except for its controls.
  - Every API is feature-detected, and old shells behave as today.
- **GoLogin becomes a tab, but only after step 9 (§1.7 Q7):**
  - The close guard applies to tab close, last-tab close and quit.
  - The 0.12.0 gate moves to its route-list entry.
  - Whether to keep the satellite mechanism is decided at that build.

- **Later addition (user, 2026-12-23):** the sidebar moves into the shell too, so Reload refreshes only the page. See step 7a.

### 3.3 §2 Shell-owned tracking (steps 3, 4, 5, 9, 12)

- **Option B:** a hidden engine window (`/shell/tracker`, which becomes `/shell/host`) that the shell supervises.
- **Broker in main:**
  - It, not the page, decides which engine runs, and holds that decision until clock-out.
  - It caches the last state.
  - It accepts state only from the engine window, and commands only from app tabs. Satellites are read-only.
  - It relays power, lock and focus events, buffering them with their timestamps while the engine restarts.
  - It feeds the tray and HUD.
- **Views:**
  - `useTimeTrackingContext()` keeps its shape.
  - Each view derives its own clock from a published anchor.
  - Engine notices become toasts in the active tab.
  - Each view repeats the window-local effects itself: the timesheet cache clear and `bluu:clocked-out`.
  - Screenshot notifications target `'main'`.
- **Interface:** `tracker.start/getState/onState/command/onNotice` and `trackerHost.*`, carried as the tracking service's use of §5's generic channels. Commands run one at a time and are safe to repeat.
- **Lifecycle (§2.6):**
  - The engine restarts with its session id.
  - After 3 crashes in 60s, tabs show "tracking stopped" with Retry.
  - It reloads only while clocked out.
  - Quit waits for the **engine's** flush (4s and 10s).
  - Displacement and sign-out: soft clock-out **before** sign-out.
  - On Windows, the hidden window is destroyed after the flush and kept out of the satellite count and broadcasts.
- **Rollout:**
  1. Split, plus the `appendEvent` fix.
  2. Shell build (inert until called).
  3. Enable by cohort with a switch read over HTTP; turning it off takes effect at the next clock-out.
  4. A second tab.
  5. Remove the in-page engine once no older shell remains.
  
  The rollback rule: turn the switch off and let users clock out before rolling the web app back past step 1. As a backstop, while its engine runs the shell refuses screenshot capture to any other window.
- **Pre-build checks (§2.10):**
  1. Timers run at full speed in a window that was **never shown**, on both platforms, overnight.
  2. Memory and CPU on the lowest-spec machine.
  3. A sign-out reaches the engine promptly, and the engine keeps its token fresh for a full shift.

### 3.4 §3 HeroUI migration (Phases 0–10)

- **Theme (§3.4):**
  - `@layer theme`: a shared block, light on `:root`, and dark.
  - `@layer components`: danger-as-text goes to `--danger-soft-foreground`.
  - Dark `--danger` at 58.5%, `--field-shadow` ring at 58% (D21), `--tooltip-delay` 500ms (D14), `--scrollbar-thumb` from `--scrollbar`, Google Sans through `next/font` as `--font-google-sans` (user decision, replaces the spec's Inter).
  - `class="dark"` is required on every surface.
- **Coexistence (§3.5):**
  - Rename the colliding classes in one mechanical commit: `bg-accent`/`bg-muted` → `bg-default`, `text-accent-foreground` → `text-default-foreground`, `text-muted-foreground` → `text-muted`.
  - Alias the shadcn-only variables to HeroUI tokens.
  - Remove only what collides, following the §3.5 table.
  - Remove the global transition rule.
  - Keep `shadcn/tailwind.css` and `tw-animate-css` until Phase 10.
  - Sonner and HeroUI Toast run side by side until Phase 10.
  - Overlay test: `Cmd+K` over a Radix Dialog, a Radix Dialog opened from a HeroUI Dropdown, and `Esc` closing only the top layer.
- **Rules (§3.3 and §3.7):**
  - One `primary` action per context.
  - Compound parts, no compatibility wrappers.
  - `onPress` with per-row re-testing; `asChild` becomes `buttonVariants`/`linkVariants` on `next/link`, or the `render` prop.
  - Z-stack: `--z-banner` 100010, `NoConnectionModal` above it, delete `--z-toast`, leave Sonner alone, keep `--z-overlay` at 50 until Phase 10.
  - Pin `react-aria-components` 1.23.0 and `@internationalized/date` 3.12.4 as direct dependencies.
  - `RouterProvider` routes through Next and arms the watchdog.
  - `I18nProvider` with a fixed locale. Zones come from `useViewerTimezone`/`safeTimezone`. Salary uses `Africa/Harare`.
  - Status colours map to HeroUI's five, and named tokens cover the rest.
  - The avatars are rebuilt once on HeroUI's `Avatar`, keeping the `displayName` seed.
- **Component mapping and register (§3.6).** The register starts empty; its expected entries are listed in §3.6.
- **Phases 0–10 (§3.8)**, each with "Done when", the five steps per page, `/impeccable polish` per set of redesigned pages (Rule 6), and a simplify pass per phase.
- **Mini App (§3.8a):**
  - Keeps the time axis, shape plus colour, "Done" with undo, one primary action per screen, 44px controls, field text of at least 16px, `min-h-dvh`, Retry on a failed listener, no service worker, four destinations, and optional haptics.
  - Tested in Telegram on iOS and Android.
- **Acceptance (§3.10)**, including the `npm ls` single-copy check and AA in dark mode.
- **Lucide only.** No HeroUI Pro. Dark mode only.

### 3.5 §4 Frame and patterns (built inside Phases 0 and 1, then every phase)

- **Frame:**
  - **Sidebar:** the same order as today; every portal gets its own icon; full-name tooltips when collapsed; Password Manager hidden; GoLogin marked "opens a window"; `prefetch={false}`.
  - **48px header:**
    - Left: the `<h1>` title from the route list, or Breadcrumbs on a record page.
    - Middle: page actions (one primary, then secondary, then a Dropdown).
    - Right: *Go to*, timer, bell.
    - The loading line sits on the header's bottom edge.
    - The page description goes.
    - Overflow collapses in a fixed order.
  - **Timer:** icon, word and time. It is a link, hidden without the Time Tracking page, and its 1 Hz update stays inside it.
  - ***Go to*:** a Modal holding a SearchField and ListBox, wired with RAC `Autocomplete`, opened with `Cmd/Ctrl+K`. It lists pages only, recent first, with no network request.
- **Route list (§4.3):** built from `definitions.ts` plus the universal and record pages, with a short name and a full name.
- **Six patterns (§4.4)**, a page-to-pattern table, and "creator is a filter".
- **Sizes (§4.5):** content starts within 72px of the top; HeroUI's default sizes throughout (45px table rows).
- **States (§4.6):** loading, empty, filtered-empty, failed with Retry (never shown as empty), saving per row, Undo toast, AlertDialog for anything irreversible, stale, no access, shell too old.
- **Interaction (§4.7):** `Cmd+K`, `/`, `Cmd+B`, `Esc`; click a row to open it; Drawer, Modal or AlertDialog; tabs and filters in the URL; reduced motion; narrow windows.
- **Delivery (§4.8):**
  - The frame goes in a **nested route group**.
  - Each page's own title is removed in Phase 1.
  - Growth Tracking's heading focus keeps working.
  - `AppLayout`'s guard, boot phase and `TimezoneNotice` move with it.
  - Every `(main)` mount stays.
  - `savedScrollTop` is deleted.

### 3.6 §5 Service host (build A and step 5a)

- **Three layers.** Main holds native capability, routing and supervision. The host holds the services and their rules. Tabs hold the interface.
- **Services:**
  - Tracking.
  - Notifications: listener, unread count, sound, toast decision. The tray reads the host's published state (D20).
  - Snips: shortcut configuration, capture, upload, finalise, copy link, the "copied" notice.
  - Presence, version and timezone reporting.
  - Session: displacement, the terms sign-out, and the ordering *clock-out, then sign-out*.
  - Routing: deep links, notification actions, snip links.
  - Prompts: decide in the host, draw in the active tab.
  
  Each has its own HTTP-read switch and cohort rollout.
- **Interface:**
  - `services.status/getState/onState/command/onNotice` (tabs).
  - `host.claim/publish/onCommand/native.*` (host only, its own preload, checked by sender).
  - One subscriber per host channel.
  - Capability negotiation in both directions (the `supportsRecording` pattern).
  - Old shells keep the in-page services.
- **Reroutes (§5.7)** are conditional on a claim.
- **Pre-build checks (§5.11):**
  1. A hidden window can play a sound without a gesture.
  2. The Firestore primary client and read cost with ten tabs.
  3. Host memory.
- **Presence becomes one ping per machine.** The cost method in `CLAUDE.md` changes in the same commit.
- **Not moved:** each tab's own `users/{uid}` listener.

---

## 4. Existing vs. Proposed Functionality

| Area | Today [Code] | v2.0 [Spec] | Kind of change |
|---|---|---|---|
| Window chrome | Native title bar; one webContents; login and app in one window | Native bar view plus one `WebContentsView` per tab; traffic lights in the bar | **New** (shell) |
| Navigation | Sidebar `<Link>` in one renderer | Sidebar → `shellTabs.open` → open or switch tab (after step 9); before then, unchanged | **Modified** |
| Frame | `AppLayout` per page (remounts); 56px TopBar plus per-page title and description block; `p-8` | Hoisted HeroUI frame in a nested route group; 48px header with title, actions, *Go to*, timer and bell; 24px padding | **Replaced** |
| Page names | Sidebar reads `definitions.ts`; each page hard-codes its own title | One route list (short and full names, record titles, minimum versions) | **New** |
| Command palette | None | *Go to* (`Cmd/Ctrl+K`), pages only | **New** |
| Time tracking | In-page `TimeTrackingProvider` | Hidden engine in the host; views read anchors; in-page path kept for old shells until step 12 | **Moved** (rules unchanged) |
| Notifications, snips, presence, session, deep links, prompts | Per main window | Once per machine in the host; tabs draw | **Moved** |
| UI library | shadcn and Radix, sonner, Tabler plus Lucide, Google Sans | HeroUI 3.2.9, HeroUI Toast, Lucide, Google Sans (user decision) | **Replaced** page by page |
| Theme | shadcn greys; near-white primary; unlayered CSS | §3.4 layered HeroUI theme; blue primary; visible field edges (D21) | **Replaced** |
| Page layouts | Ad hoc per page | Six patterns with fixed region order and §4.6 states | **Redesigned** per page |
| Home | Group and Welcome cards | Group moves to the user menu; feedback becomes a menu item; widgets lead | **Modified** (needs a brief) |
| Password Manager | In the sidebar (placeholder page) | Hidden from the sidebar; the page stays | **Modified** |
| GoLogin | Satellite window (0.12.0 gate) | Window, redesigned in Phase 7; a tab after step 9 | **Modified** |
| Creator Mini App | shadcn (6 components) plus its own theme | HeroUI with its §3.8a rules kept | **Redesigned** (Phase 9) |
| Public pages | Separate looks | Same theme; phone and browser support | **Redesigned** (Phase 8) |
| APIs, Firestore rules and indexes, pay, permissions | — | **Unchanged**, except the new pieces in §5.5 | **Preserved** |

**Reusable as is:**
- `usePermissions`, `definitions.ts` (as the route list's input), and `NavigationWatchdog` (including `watchNavigation`).
- `NavigationProgress`, `navigateToNotificationAction`, `useViewerTimezone`/`safeTimezone`, and `buildTimerWidgetPayload`.
- The anchor-based tray and HUD, `resolveTargetWindow`'s `target: 'main'`, `attachWindowBehaviour`, and the satellite path validation (as the model for `shellTabs.open`).
- The snip bridge's capability flags, `appUpdateConfig`'s cohort matcher (as the model for service switches), and `AppVersionReporter` (to measure fleet versions for step 12).

**Must be refactored:**
- `AppLayout`, `Sidebar`, `TopBar`, `TimerPill`, `NotificationTray`, `NavUser` and `(main)/loading.tsx`.
- `TimeTrackingContext`, which is split into an engine and a view.
- `localBuffer.ts`.
- `AuthWrapper`'s window-size and redirect duties, which need a single owner per window.
- In `main.js`: the window construction, `sendToRenderer`, the snip guards and `winRecords`.

**Deleted:**
- In Phase 0: `/dashboard`, `data-table.tsx` and the 8 demo components, the 9 unused shadcn files, `@tanstack/react-table` and `@dnd-kit`.
- In Phase 10: everything else in `components/ui`, plus Radix, cmdk, vaul, sonner, react-day-picker, tw-animate, embla, Tabler, `next-themes`, and the aliases. Google Sans stays.

---

## 5. Architectural Discrepancies (spec vs code)

### 5.1 Facts in the spec that are wrong or out of date

| # | Spec says | Code shows | Resolution |
|---|---|---|---|
| F1 | §3.8 Phase 1: "41 page files import `AppLayout` (45 files in all)" | **36 files: 34 pages plus `LlmPromptsView` and `LlmPromptsFallback`** | Use 36 as the Phase 1 checklist. `CLAUDE.md` already says 36 |
| F2 | §3.2: HeroUI 3.2.9 is in `package.json` "(uncommitted)" | Committed (`b725405`) | None. Note it in the delivery log |
| F3 | §3.8 Phase 10: "`embla-carousel-react` (its one user, custom requests, loses its carousel in **Phase 5**)" | The one user is **`ca-portal/custom-requests`** (CA portal, **Phase 6**) | Remove the carousel in Phase 6; embla can go then. Phase 5's 2,331-line page (Creator Portal Custom Requests) is correct |
| F4 | §3.8 Phase 10 removes `vaul` | `components/ui/drawer.tsx` (vaul) is imported only by the `/dashboard` demo | vaul can be uninstalled in **Phase 0** with the demo. Optional; harmless to leave until Phase 10 |
| F5 | §3.5 names one global transition rule | Two unlayered rules: `.transition-colors` (line 182, which redefines a Tailwind utility) and the global element rule (188) | Remove both in Phase 0. The first one overrides Tailwind's `transition-colors` everywhere |
| F6 | §4.2/§4.7 sidebar: "Home, Resources and Tasks, then the portals" | A fifth group, **Apps** (Time Tracking, Prompt Library, Snipping Tool, GoLogin, Password Manager), exists. Settings is reached only from the user menu | Keep Apps as a group with its own new icon. The route list gets a Settings entry with no permission |
| F7 | §1.7 Q7 and §4.2 name one shell-version gate (GoLogin 0.12.0) | **Two:** `SATELLITE_PAGES` (GoLogin 0.12.0) and **`MIN_VERSION_PAGES` (Snipping Tool, `SNIPPING_TOOL_MIN_APP_VERSION`, 0.13.0)** | The route-list entry carries `minShellVersion` for both. The "shell too old" state (§4.6) covers both pages |
| F8 | §4.8 lists the `(main)/layout.tsx` mounts | It omits **`CreatorRosterPrefetch`**, `SpeedInsights`, `Analytics`, `BootLoaderProvider` and `AuthWrapper` | Keep all of them. Add `CreatorRosterPrefetch` to the multi-tab cost review (one roster fetch per tab) |
| F9 | §5.2's per-tab duplication table | Missing: **`AuthWrapper`'s window-size policy** (`setResizable` and size on sign-in and sign-out), its **onboarding redirect**, and its **revoked sign-out**, which signs out **without** `clockOutAndFlush` | See §5.3 H6 |
| F10 | §1.3: "the shell accepts only a page id that resolves to an app path" | The shell cannot resolve page ids. The route list lives in the renderer and changes with each deploy (rule 9c), so a compiled-in map in main would go stale | `shellTabs.open({ pageId, path })`. Main validates `path` exactly as `openSatellite` validates paths (same origin, no `..`, no `\`, no protocol-relative host) and uses `pageId` only as the open-or-switch key. Each tab reports its current `{ pageId, title }` on navigation |

### 5.2 Hazards of the frame hoist (Phase 1) that the spec does not list

| # | Hazard | Evidence | Mitigation |
|---|---|---|---|
| H1 | **A second sidebar during loading.** `(main)/loading.tsx` renders a sidebar skeleton next to the content skeleton. Inside a hoisted frame, it draws a sidebar within the content area. It also currently covers `auth/*` and `onboarding/*` | `(main)/loading.tsx` | **Two files.** New `(main)/(app)/loading.tsx`: a content-only skeleton inside the frame. **Rewrite** `(main)/loading.tsx` as a neutral full-screen placeholder with no sidebar, for `auth/*` and `onboarding/*`. Review `admin-portal/loading.tsx` and `applications/time-tracking/loading.tsx` the same way |
| H2 | Record sub-routes have their own names and patterns but inherit their parent's permission | `/ca-portal/dashboard/salary` (*My Salary*, a Report) under `ca-dashboard`; `chatter-analytics/[uid]`, `fan-analytics/[fanKey]`, `admin-portal/training/[moduleId]`, `apps-prompt-library/[llm]` and `[llm]/[id]` | The route list has entries with `parentPageId` (permission) and their own `match` and name. "Already open" (D3) matches the most specific entry. **[Q-7]** Is *My Salary* its own tab, or part of the CA Dashboard tab? |
| H3 | Page titles | 47 files contain `<h1>` | Remove only the page-title heading in each of the 34 framed pages. Keep headings inside dialogs and cards |
| H4 | Growth Tracking moves focus to its heading on a view change | `smm-portal/growth-tracking/page.tsx:224` (temporary `tabIndex={-1}`) | The frame exposes `usePageHeading().focus()` (a ref to the header `<h1>`). The page calls it instead of focusing its own heading |
| H5 | Record titles and breadcrumbs must come from the page after data loads | §4.3 | A small `PageTitleContext`: the page calls `usePageTitle({ record })`, and the header renders Breadcrumbs |
| H6 | `TimezoneNotice` sits inside `<main>` above the content | `AppLayout.tsx` | It moves into the frame's content region, keeping its rule 9g behaviour |
| H7 | The `NotificationTray` panel uses `--z-overlay` (50). Once HeroUI overlays exist it would draw under them | `NotificationTray.tsx` | It is rebuilt on HeroUI Popover/Drawer in Phase 1 anyway |

### 5.3 What build A needs that §5.7 does not list (Electron)

| # | Issue | Evidence | Needed in build A |
|---|---|---|---|
| H8 | **Inbound guards.** Six snip handlers refuse any sender other than `mainWindow` | `main.js` 3090, 3181, 3188, 3204, 3287, 3342 | Accept the host window **while the host holds the `snips` claim**, and refuse `mainWindow` at that point (exactly one subscriber) |
| H9 | **Broadcast loops** reach every window | `main.js` 4572, 4716, 5147 | Exclude the host window, or deliver only what it claims. §2.6 already asks for exclusion from "messages sent to every window" |
| H10 | **`notifications:show` defaults to the calling window.** A host-raised toast would focus the hidden host on click | `resolveTargetWindow` (3372) | The host always passes `target: 'main'`, or a tab once routing exists. Main **refuses** a host-originated show that targets the host |
| H11 | **Per-window state keyed by `win.id`** (zoom, crash counters, offline backoff) | `winRecords` (110), `attachWindowBehaviour` | Key it per webContents: one record per tab view. Window geometry floors stay per window. Build A only needs a host record that is **excluded** from the crash-to-offline-screen path (the host gets the §2.6 restart path instead). Build B does the per-tab split |
| H12 | **Sender lookup with tab views.** All 34 sender-scoped call sites use `BrowserWindow.fromWebContents` | **Checked in the Electron 39.8.10 typings:** `BaseWindow` has **no** `fromWebContents` (only `fromId`, `getAllWindows`, `getFocusedWindow`). `BrowserWindow.fromWebContents` is typed to return a `BrowserWindow`. **[Assumption]** From that return type, it cannot resolve a view inside a `BaseWindow`; the typings do not state the runtime behaviour. Whether it resolves a child `WebContentsView` inside a `BrowserWindow` is not stated, and a runtime probe was blocked because the Electron binary is not installed correctly (V5) | **Do not depend on it.** Build B adds an app-owned registry, `viewRegistry: Map<webContents.id, { window, kind: 'tab'\|'bar'\|'host'\|'satellite', record }>`, filled on view creation and cleared on `destroyed`. A single `resolveSender(event)` replaces `senderWindow` at all 34 call sites. Build A can introduce the helper early, for the host, so build B only adds entries |
| H13 | **The login window is the main window.** D7 ("no bar at login") means hiding and showing the bar view in one window, and switching between a single fixed-size login view and the tab layout | `main.js` 5250 (`resizable:false`) and renderer sizing in `AuthWrapper` | The shell decides bar visibility from a renderer report of `{ signedIn, onboarding }` through a new, feature-detected `shellTabs.setMode`. The login keeps today's outer size |
| H14 | **IndexedDB is per origin.** The engine must load **exactly** the tabs' origin (`BASE_ORIGIN`), or it will not see the event log | `time-tracking.md` §3 | The host URL is `${BASE_URL}/shell/host`. Shells older than 0.16.0, pinned to the legacy domain, never have build A |
| H15 | **The reload stamp is in `sessionStorage` (per window, cleared by a crash).** An engine restarted after a crash would hit the 15-minute freshness rule | `contexts/time-tracking/engine.ts:725`, `time-tracking.md` §3 | The broker passes `resumeSessionId` on restart, and hydration treats it like a reload stamp. **It still requires this device's local buffer**: never adopt a session without one, never `initBuffer` an adopted session |
| H16 | **The engine never becomes visible.** The `visibilitychange`/`focus` self-heal returns early unless `document.visibilityState === 'visible'` | `contexts/time-tracking/engine.ts:1211–1226` | The shell forwards "app window focused" to the engine, and the engine runs the same recompute and `checkSleepGap` on it (§2.4 says this; here is where) |
| H17 | **Dead code.** `/of-manager`, `onlyfans:open-window` and the `onlyfans` preload bridge are marked for removal "in the next native release" | `electron.md` multi-window section | Remove them in build A (the first native release), including the noted `normaliz…` follow-up in `electron.md` |
| H18 | **The event-log race is wider than `appendEvent`.** `markBufferFlushed` and `clearBuffer` read, modify and write the buffer across transactions. The shared session index is read-modified-written by `initBuffer`, `appendEvent` (clock-out), `markBufferFlushed`, `clearBuffer` and `pruneOldSessions` | `localBuffer.ts` 105–230 | Tracking step 1 makes **every** read-modify-write a single `readwrite` transaction across the buffer and index stores. IndexedDB serialises overlapping `readwrite` transactions across connections, so this also protects the host-plus-in-page overlap during rollback |
| H19 | **The quit flush targets `mainWindow.webContents`** (`app-closing`) and waits for its ack | `main.js` 5320–5340 | Once the engine is in the host, `app-closing` goes to the host and the close waits for the **host's** ack. Tabs still receive it where they listen today (§5.7). Windows: destroy the host after the flush so `window-all-closed` can fire |

### 5.4 Contradictions inside the spec, and with the binding reference

| # | Conflict | Resolution proposed |
|---|---|---|
| C1 | **Rule 3 (ignore `DESIGN.md`) against** §0.3 step 6 ("`DESIGN.md` rewritten"), §1.6 and §1.8 (update it with the bar), §3.8 Phase 2 "Done when", and §3.9 | Rule 3 wins (it says so itself). No step writes `DESIGN.md`. Phase 2's "Done when" becomes "both pages approved as the new reference". **[Q-1]** Who owns the eventual replacement for `DESIGN.md`, and is `REDESIGN.md` §3–§4 the design record until then? |
| C2 | **`CLAUDE.md` rules against the plan:** "only `src/components/ui`", rule 13 ("ONLY shadcn"), "Tabler and Lucide", "always read `DESIGN.md` before UI", and rule 7 (avatars from `ui/avatar.tsx`) | The spec changes these in Phase 0 (§3.9). Phase 0 already imports HeroUI's `I18nProvider` and `RouterProvider` and builds the overlay harness from HeroUI overlays, so **the `CLAUDE.md` edit lands first in Phase 0**, before any HeroUI import. **Editing `CLAUDE.md` is a project-instruction change; the user approves the exact wording [Q-2]** |
| C3 | **Field radius.** §3.4 sets `--field-radius: 0.5rem` (8px). HeroUI 3.2.9's default is `calc(var(--radius) * 1.5)` (12px, in `themes/default/variables.css:34`). The **binding** `component-reference.png` shows the rounder default fields | Rule 5: the reference wins on look. **[Q-3]** Either drop `--field-radius` from §3.4 (keeping 12px), or keep 8px and accept that fields will not match the reference |
| C4 | **D21 against Rule 5.** D21's 58% grey ring (`--field-shadow`) visibly outlines every field, checkbox, radio and switch thumb. The binding reference shows HeroUI's faint default (a 14% white ring) | A real accessibility-versus-reference trade-off. **[Q-4]** is the D21 decision itself; the spec already marks it **User** |
| C5 | **§1.3 and D6/D9 against macOS habit.** `Cmd+W` closes a tab, and on the last tab replaces it with Home, so `Cmd+W` no longer hides the window as it does today | Default: `Cmd+W` closes a tab; the red traffic light still hides the window (macOS) or quits and flushes (Windows). **[Q-5]** to confirm |
| C6 | **§3.8 "No theme switch" against `class="dark"` being "always" on `<html>` (§3.4).** Today `next-themes` adds `.dark` with a script. HeroUI's light values sit on `:root`, so any moment before that script runs paints light | Phase 0 sets `className="dark"` on `<html>` statically in `app/layout.tsx`, and keeps `next-themes` (still needed by `ui/sonner.tsx`) until Phase 10 |
| C7 | **"No API changes through a redesign" (§0.2, §3.7) against the new switches.** Rule 9c requires the tracking and service switches to be read over HTTP, but the spec names no endpoint | A **new** read-only route is needed. It adds a route and changes no existing contract. Default: `GET /api/shell/config` with per-cohort switches, `Cache-Control: no-store` (a live kill switch, rule 9i), and a matcher in the style of `appUpdateConfig.ts`. **[Q-6]** to confirm this is in scope |
| C8 | §4.2 says the timer "stays a link to Time Tracking because the watchdog only sees links", while §2.12 says its 1 Hz update must not re-render the header | Both hold. The timer is a `next/link` styled with `linkVariants`. Its digits are written through a ref, from the anchor, inside the timer component only |

---

## 6. Potential Risks and Technical Challenges

### 6.1 Verify before building (gates)

| ID | Check | Gate for | How |
|---|---|---|---|
| V1 | §2.10.1: timers run at full speed in a **never-shown** window, macOS and Windows, overnight | Build A | A throwaway Electron build that logs `Date.now()` drift every 5s in a `show:false` window with `backgroundThrottling:false` |
| V2 | §2.10.2 and §5.11.3: host memory and CPU on the lowest-spec machine | Build A | Process metrics (`app.getAppMetrics()`) with every service running |
| V3 | §2.10.3: a sign-out in one tab reaches the engine promptly; the engine's token stays fresh for 10+ hours | Build A | `onAuthStateChanged` latency across windows; let `getIdToken` refresh run through a full shift |
| V4 | §5.11.1: a hidden window can play the notification sound without a gesture | Build A (notifications in 5a) | `autoplayPolicy: 'no-user-gesture-required'` on the host's `webPreferences` |
| V5 | **New, partly resolved:** sender lookup for `WebContentsView`s (H12). The typings answer the `BaseWindow` case (no lookup exists, so the app-owned registry is required). Still open: whether `BrowserWindow.fromWebContents` resolves a child view inside a `BrowserWindow`. That only matters if the registry is skipped, which this plan does not recommend | Build B | Run the probe in Appendix B. It needs a working Electron binary: the `electron/node_modules/electron` install is incomplete ("Electron failed to install correctly"), and reinstalling it is left to the user |
| V6 | §5.11.2: `persistentMultipleTabManager` with the host plus ten tabs (primary lease, read cost) | Step 5a | Count reads in the Firestore usage dashboard with a test account |
| V7 | **New:** `webContents.navigationHistory` records Next.js `pushState` entries, so back and forward match in-app history. The API (`canGoBack`, `goBack`, `getAllEntries`) exists in 39.8.10's typings; whether `pushState` entries are included needs the runtime probe | Build B | The probe in Appendix B |

### 6.2 Risk register

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| **Two engines run at once** (pay or hours corrupted) | Low / **severe** | The broker is the only authority, and its decision is held until clock-out. The page asks the broker first, whatever the switch says. The shell refuses `captureScreenshot` to other windows while its engine runs. The rollback rule (§2.8) is written into the runbook |
| An event is lost in the IndexedDB race | Medium today / high | H18: single-transaction read-modify-writes in step 1, **before** any second writer exists |
| The engine stalls in a hidden window (timer throttling, no focus self-heal) | Medium / high | V1, plus the shell-forwarded focus event (H16) |
| Sign-out races the clock-out (shared auth) | Medium / high | The session service orders it: host `clockOutAndFlush`, then sign-out in every tab, then host teardown. Until the session service moves, tabs keep today's order and the host engine receives the command first |
| Build A ships a native regression the whole fleet has to install | Medium / high | Build A is inert until called. Two-push release. Simplify before the tag. Keep `null` config entries until the release is verified |
| Partial migration breaks focus or dismissal between Radix and React Aria | High / medium | Phase 0 overlay test. Overlays on one page move together. The frame's overlays wait for a Radix overlay to close if a pairing fails |
| The token rename changes old pages visibly | Medium / low | Before-and-after screenshots per surface, by a person. The Mini App is compared screen by screen, including portalled overlays |
| `onPress` does not bubble (row click versus button) | High / medium | Re-test each clickable row by hand; it is in the inventory |
| Multi-tab cost (each tab's `users/{uid}` listener, `CreatorRosterPrefetch`, Speed Insights) | Medium / medium | D17: measure with ten tabs before step 9 |
| A pay figure drifts during the CA portal redesign | Low / **severe** | Phase 6 "Done when": the figures match the old page for the same month. Salary stays derived (rule 9f); no client patching |
| Contrast margin lost through rounding (`--danger` at 4.53:1) | Low / medium | Never convert to hex. The bundled shell CSS copies `oklch()` exactly |
| Locale drift in dates | Medium / low | A fixed `I18nProvider` locale **[Q-8]**. Zones only from `useViewerTimezone`/`safeTimezone` |
| A HeroUI upgrade silently breaks the overrides | Medium / medium | The §3.4 re-check commands go in the upgrade checklist. React Aria dependency versions are bumped in the same commit |

---

## 7. Missing Information and Clarification Questions

The proposed default in each row is what gets built if the question is still open when its step starts, and the default is recorded in the delivery notes. Items marked **User** block their step until answered.

**State on 2026-12-22** (see the Delivery log). Answered or built to default: Q-2, Q-3, Q-4, Q-7, Q-8, Q-9, Q-10, Q-11. Deferred to build A: Q-6. Design record (Q-1) is settled in `CLAUDE.md`; approval of the two pilot pages is not recorded. Added 2026-12-23 and open: Q-15, Q-16. Still open: Q-5, Q-12, Q-13 (proposed, awaiting approval), and Q-14's D2 and D18 (its D21 is settled by Q-4).

| # | Question | Proposed default | Blocks |
|---|---|---|---|
| Q-1 | With `DESIGN.md` suspended (C1), what is the design record after Phase 2? | `REDESIGN.md` §3–§4 plus the approved Settings and Resources pages. Any rule that turns out to be missing is raised as a new §0.4 decision | Phase 2 "Done when" |
| Q-2 **User** | Approve the exact `CLAUDE.md` edits for Phase 0: the UI rule, rules 7 and 13, the icon rule, the `DESIGN.md` rule, plus `architecture-overview.md` | A draft wording is shown for approval at the start of Phase 0 | Phase 0 |
| Q-3 **User** | Field radius: HeroUI's default 12px (matches the binding reference) or §3.4's 8px? | **12px** (drop `--field-radius` from the theme), because Rule 5 says the reference wins on look | Phase 0 |
| Q-4 **User** | D21: a 58% field ring (AA 1.4.11, but visibly unlike the reference), or record a §3.10 exception? | The spec's default: the ring | Phase 0 |
| Q-5 | `Cmd+W` on the last tab: replace it with Home (D6), and never hide the window? | Yes. The red traffic light keeps today's hide (macOS) or quit-and-flush (Windows) | Build B |
| Q-6 | Is the new `GET /api/shell/config` route (C7) in scope? | Yes: one `no-store` route with cohort matching, modelled on `appUpdateConfig.ts` | Build A |
| Q-7 | Record sub-routes (H2): does *My Salary* get its own tab and name, or count as CA Dashboard? | Its own route-list entry ("CA Portal · My Salary") with CA Dashboard's permission | Phase 0 route list |
| Q-8 | Which fixed locale does `I18nProvider` use (`en-GB` or `en-US`)? | Whatever the existing `date-fns`/`Intl` calls use. Check the formatters in Phase 0 and keep that | Phase 0 |
| Q-9 | Phase 0's overlay test needs HeroUI overlays before any page uses them. Is a temporary, dev-only harness route acceptable (deleted in Phase 2)? | Yes: `src/app/(main)/dev-overlay-test/page.tsx`, rendered only when `NODE_ENV !== 'production'`, deleted in Phase 2 | Phase 0 |
| Q-10 | Password Manager: hide it from the sidebar and *Go to* only, keeping its `PAGES` entry and Sharing row (removing it would orphan `page-permissions` and revoke silently)? | Yes: a `hidden: true` flag on its route-list entry | Phase 1 |
| Q-11 | Home's structural changes (Group card into the user menu, Welcome card removed, feedback as a menu item). Where does "feedback" go today? | Inventoried in Phase 3's Home brief. Nothing is removed without approval (Rule 2) | Phase 3 |
| Q-12 | Should the satellite mechanism (`SATELLITE_PREFIXES`, `openSatellite`) be kept once GoLogin is a tab? | Keep it, dormant, until the GoLogin tab has shipped fleet-wide. Remove it in a later native build | Step 10 |
| Q-13 | Should the 6 new portal icons follow a stated mapping? | Proposed in the Phase 1 brief for approval | Phase 1 |
| Q-14 | Do D2, D18 and D21 (marked **User** in the spec) keep their defaults? | Windows custom frame with `titleBarOverlay`; one host; the D21 ring (see Q-4) | Steps 1, 4, 7 |
| Q-15 **User** | Step 7a: does "nav bar" mean the left sidebar only, or also the header's timer and bell? | The sidebar only. The header's title and buttons belong to the page, so the timer and bell would need a new place, such as the embed bar's empty slot (D16) | Step 7a |
| Q-16 **User** | One desktop build for the host, the bar and the sidebar, or separate builds as the spec asks? | **One build.** One round of two-platform checks and one update for staff. The host and sidebar have switches, so each is still turned on alone. Separate builds would put the bar in people's hands sooner and make a fault in it easier to trace. Revised 2026-12-23 for the faster release | The Release 2 tag |

---

## 8. Recommended Technical Approach

The spec's choices hold up against the code: native bar option A, engine option B, service host option B, theme-first coexistence, and page-by-page redesign. This plan adds concrete designs only where the spec leaves them open.

### 8.1 Route list (Phase 0)

Create `src/lib/routes.ts`, a pure module with no React. It is derived, not hand-copied:

```ts
type RouteEntry = {
  id: string;                    // pageId, or a synthetic id for Home, Settings and record routes
  match: string;                 // path prefix; the most specific match wins
  href: string;
  shortName: string;             // "Dashboard"
  fullName: string;              // "CA Portal · Dashboard"
  tabName: string;               // "CA · Dashboard"
  permission: { kind: 'always' } | { kind: 'universal'; employeesOnly?: boolean } | { kind: 'page'; pageId: string };
  pattern?: 'today' | 'report' | 'index' | 'queue' | 'schedule' | 'form';
  minShellVersion?: string;      // GoLogin 0.12.0, Snipping Tool SNIPPING_TOOL_MIN_APP_VERSION
  opensWindow?: boolean;         // GoLogin, until step 9
  hidden?: boolean;              // Password Manager
  parentId?: string;             // record routes
};
```

Build it from `TEAMSPACES`, `PAGES` (skipping sub-items with `parentPageId`), `UNIVERSAL_PAGES`, and an explicit list of Home, Settings and the record routes. Unit-test it in `tests/`:
- every full name is unique;
- every `PAGES` href is covered;
- no record route lacks a parent.

The sidebar, header, *Go to* and tab reports all read it. `AppLayout`'s guard is rewritten against `permission`, with exactly the same semantics as today.

### 8.2 Frame (Phase 1)

```
app/(main)/layout.tsx            unchanged mounts (2.3) — no frame
app/(main)/(app)/layout.tsx      NEW: <AppFrame> = guard + app-data boot phase + Sidebar + PageHeader + TimezoneNotice + content
app/(main)/(app)/loading.tsx     content-only skeleton (inside the frame)
app/(main)/loading.tsx           REWRITTEN: neutral full-screen placeholder, no sidebar (covers auth/* and onboarding/*)
app/(main)/(app)/{page.tsx, admin-portal, applications, ca-portal, creator-portal, smm-portal}   git mv
app/(main)/{auth, onboarding}    stay put → no frame
```

- **URLs do not change**, because route groups don't affect them. Check the 17 files with `../` imports after the move; they move together with their targets.
- **New pieces:**
  - `components/frame/`: `AppFrame`, `AppSidebar`, `PageHeader`, `GoTo`, `HeaderTimer`, `NotificationsButton`, `UserMenu`.
  - `PageTitleContext` (`usePageTitle`, `usePageHeading`).
  - A `PageActions` slot (a portal target in the header), used only once pages are redesigned.
- **The guard moves verbatim** into `AppFrame`: `ALWAYS_ACCESSIBLE`, the universal pages, the `/auth/` skip, and the freelancer empty-set rule.
- **`HeaderTimer`** subscribes to the anchor fields only and writes `textContent` from an interval. It does not use `elapsedSeconds`.
  - Until step 1 lands, the context still ticks `elapsedSeconds`. To get the speed-up, step 1 should also expose `anchor` (`{ mode, baseSeconds, anchorMs }`), with `elapsedSeconds` kept for compatibility.
  - That is why **tracking step 1 is scheduled before Phase 1 in practice** (allowed by §0.3, since step 3 needs nothing).
- **Deleted:** `savedScrollTop`, the `AppLayout` import in the 36 files, and each framed page's title block.

### 8.3 Tracking engine and view split (step 3)

- `contexts/time-tracking/engine.ts(x)` holds today's provider logic, unchanged.
  - It exposes a plain object: `getState()`, `subscribe()`, `command(name)`, and `anchor`.
  - Its notices go through an injected sink instead of calling `toast` directly. Today there are only 3 `toast.` calls.
- `TimeTrackingProvider` becomes a view that mounts the engine in-process (today's behaviour) and maps it onto the unchanged `TimeTrackingContextType`. Later it maps the broker's state instead.
- **Commands run one at a time** through a promise chain per engine, and are safe to repeat (`clockOutAndFlush` already early-returns).
- **The window-local effects stay in the view:** `bluu:clocked-out` and `invalidateTimesheetCache`.
- **The timer-widget push stays in the engine**, as `time-tracking.md` requires.
- **`localBuffer.ts`:** one `withTx(stores, 'readwrite', fn)` helper. Every read-modify-write (H18) runs inside a single transaction. Add a test with `fake-indexeddb` in `tests/` for concurrent `appendEvent` and `clearBuffer` calls.

### 8.4 Build A: host, broker, reroutes (step 4)

- **The host window:**
  - `new BrowserWindow({ show:false, backgroundThrottling:false, autoplayPolicy:'no-user-gesture-required' })`.
  - It has its own `host-preload.js`, exposing only `host.*`.
  - It loads `${BASE_URL}/shell/host`. The route is `app/shell/host/{layout,page}.tsx`, outside `(main)`, with a minimal `AuthProvider` and user snapshot and **no** frame, boot loader, `AuthWrapper` redirects or reporters.
- **The broker:** a pure state machine (`electron/broker.js`, unit-testable with Node) that holds:
  - the engine choice, held until clock-out;
  - the last published state for each service;
  - the claim table;
  - the power and focus event queue, with timestamps;
  - restart supervision (3 in 60s, then "stopped" with Retry);
  - quit ordering.
- **Generic channels (§5.6):**
  - `services.*` is added to the existing `preload.js`, optional and feature-detected.
  - `host.*` exists only in `host-preload.js`.
  - Main checks every `host.*` sender against `hostWindow.webContents`.
- **Reroutes:**
  - §5.7's list plus H8–H10 and H19, each conditional on a claim.
  - Fold in H17 (the dead OF code).
  - Exclude the host from satellite limits and broadcasts.
- **Web side, shipped before the tag:**
  - The host route.
  - The service runner (one error boundary per service).
  - The tracking service, which wraps 8.3's engine.
  - `GET /api/shell/config` (Q-6).
- **Engine choice from the page:**
  1. `services` is absent: in-page engine (old shell).
  2. Otherwise ask `services.status()`. If tracking is claimed, use the broker.
  3. Otherwise, if the switch is on, `services.command('tracking','start')`.
  4. Otherwise run in the page and tell the broker, so the shell's capture refusal does not apply.

### 8.5 Build B: embed bar (step 7)

- **Window structure:** a `BaseWindow` holding a `shellBarView` (local `shell-bar.html`, `shell-bar-preload.js`) and N `WebContentsView` tabs (one in build B). Because `BaseWindow` has no `fromWebContents` (H12), every sender lookup goes through the app-owned `viewRegistry`. Keeping a `BrowserWindow` and adding child views is the fallback only if the registry proves impractical.
- **`mainWindow.webContents` references** (7 direct, plus 64 `mainWindow` mentions) become "the active tab's webContents" or "the tab that owns this event". This is the largest refactor in the shell.
- **Bar CSS:** a copy of `@heroui/styles`' prebuilt CSS plus the §3.4 theme, bundled under `electron/` and listed in `build.files`. `<html class="dark">`.
- **Feature detection:** the tab channels (`shellTabs.open/report/setMode`) are optional in `electron.d.ts`. Without them, the sidebar uses `next/link` as today.
- **Multi-tab switch.** Put multi-tab support behind the same HTTP config (`maxTabs: 1`). Step 9 is then a config change, not a third shell build. This is recommended, and the spec allows it.

### 8.6 HeroUI coexistence (Phases 0–10)

- **Phase 0:** CSS and tokens only. No component imports.
- **Lint:** `eslint.config.mjs` gains a `FINISHED` glob list. Inside it:
  - `no-restricted-imports` for `@/components/ui/*`, `@tabler/icons-react`, `sonner`, `@radix-ui/*` and `radix-ui`;
  - `no-restricted-syntax` for JSX `button`, `input`, `select`, `textarea` and `table`;
  - a regex on `className` literals for palette classes, white/black overlay classes and hex colours.
  
  The list starts empty and grows by one folder per finished page (§3.8 step 5).
- **Shared compositions are extracted only at a phase's simplify pass**, once a second page needs them (principle 10). Expected: `StatCard`, the chart wrapper, `FilterBar`, the people/creator/fan pickers (`ComboBox`), and `PageEmptyState`.

---

## 9. Detailed Implementation Roadmap

**Changed by the user, 2026-12-23: release first, redesign later.** The architecture and desktop work ships as soon as it can. All remaining page redesign waits until after the release. Finished and unfinished pages can run side by side, so nothing already built has to be undone or held back.

### Release plan

| | What ships | State | What it waits for |
|---|---|---|---|
| **Release 1: web** | Everything on `redesignv2.0`: the shared frame (fixes the sidebar hang), the tracking split, the finished pages, GoLogin, the public pages. Works with the desktop app people have today | **Built** | The person's checks below, then the merge to `main` |
| **Release 2: desktop** | One build: the service host (step 4), the embed bar (step 7) and the shell sidebar (step 7a) | All three built, 7a behind its own switch | Release 1 live; signed-in checks on macOS and Windows; Q-16 |
| **Release 3: switches** | Time tracking in the host (step 5), then the other services (step 5a), the shell sidebar, then several tabs (step 9). No new desktop build | Step 5 is on for the `admin` group, which has no effect until Release 2 | Release 2 installed; a clean period at each widening |
| **After the release** | Remaining page redesigns (step 8), Mini App (step 11), GoLogin as a tab (step 10), removing the old tracker (step 12), final cleanup (step 13) | Postponed | Release 3 |

**Why one desktop build and not three.** The earlier plan shipped steps 4, 7 and 7a separately so that a fault points to one change. Each build needs its own signed-in test on two platforms and its own update for every employee, and that is the slowest part of the plan. The host and the sidebar each sit behind an HTTP switch, so with both off the build changes only the window and its bar. Turning them on one at a time gives the same separation. The cost: the embed bar has no switch, so a fault in it needs another build, and it reaches staff a little later than if it shipped alone. This departs from the spec's separate-release rule, so the user confirms it (Q-16) before the tag.

**Build order from here**

1. Merge `main` into the branch.
2. Step 5a, one service at a time, every switch off. Web only, so Release 1 does not wait for it.
3. Step 7a, behind its own switch.
4. The web half of step 9, with `maxTabs` staying at 1.
5. Simplify pass and documentation, then hand Release 2 over for its checks.

**What only a person can do**

*Release 1*
- Clock in on the new web version: idle, lock, sleep, break, reload mid-shift, clock out. Compare the `time_entries` total with the time worked (§10.2).
- Compare one closed month and the current month on Payroll and My Salary with the live site. Every figure must match.
- Click through the sidebar signed in as an admin and as an agent. Launch and close a GoLogin profile.
- Open the creator Mini App in Telegram and look for colours that changed.
- Merge to `main`. **Then**, not before, deploy the Firestore rules and indexes: the live site still has the OF Manager, which reads the collections those rules cover.

*Release 2*
- The host checks (§2.9) and bar checks (§1.9), signed in, on macOS and Windows, plus one overnight run on each. Memory on the slowest machine.
- Approve the bar and the sidebar against their screenshots. Confirm the Windows frame (D2).
- Tag, wait for both builds, verify the release, and only then turn on the update prompt (rule 14).

*Release 3*
- Widen each switch: one person, one group, everyone. Watch Sentry and `time_entries` between steps.

**If something goes wrong.** Before rolling the web app back past the tracking split, turn the tracking switch off and let people clock out (§2.8).

### Where the build stands

Snapshot, 2026-12-23; the Delivery log is the record.

| Step | State | Still open |
|---|---|---|
| 1 Phase 0 | Built | A person's before-and-after screenshots |
| 3 Tracking split | Built | The manual parity script and the `time_entries` comparison (§10.2) |
| 2 Phase 1 frame | Built | Checks that need a signed-in window (behaviour inventory, no-remount, clocked-out test, 72px, *Go to* network); Q-13 |
| 6 Phase 2 pilot | Built | No user approval of Settings and Resources is recorded; a real save against the API; the Resources group matrix |
| 8 Phases 3–6 | Phases 3 and 4 built and approved (2026-12-23). Phase 5: Creator Management, Onboarding, Content Planning, Custom Requests, Creator Earnings built. Phase 6: Campaigns, CA Custom Requests, Shift Calendar, Chatter Analytics, Fan Analytics, My Salary, CA Dashboard, CA Admin Rates, Payroll, Overview and Sales built | Custom Requests, the first Queue page, approved 2026-12-23. **The remaining pages are postponed until after the release**, except the disputes parts, built early at the user's request (2026-12-23) and not yet approved |
| 10 Phase 7 GoLogin | Built | A check in the real desktop window: launch, close guard, Orbita download |
| 11 Phases 8–9 | Phase 8 built | A real training attempt with a screen share. Phase 9 not started: §3.8a wants the overlays tested in Telegram on iOS and Android first |
| 4 Shell build A | Built. **Not tagged** | V1 overnight and on Windows, V2, V3; §2.9 signed in on both platforms; then the release (rule 14) |
| 7 Shell build B | Built, version 1.2.0 (includes step 4), one tab. **Not tagged**; ships together with step 4 (Q-16) | §1.9 signed in on macOS and Windows; approval of the bar against the reference screenshot; D2 (User) confirmed; then the release (rule 14) |
| 7a Sidebar in the shell | **Built 2026-12-23**, switch off (`SHELL_SIDEBAR`) | Side-by-side approval; signed-in checks; Q-15 |
| 5 Tracking switch | On for `admin` (`8700dbc`); no effect until Release 2 | Release 2 |
| 5a Other services | Built (`c99f930`), switches off | Release 2, then the rollout |
| 9 Tabs, web half | **Built 2026-12-23**, limit still 1 (`SHELL_TABS`) | Release 2, the switches for steps 5, 5a and 7a, then the ten-tab measurement (D17) |
| 12, 13 | Postponed | Release 3 |

The step numbers are §0.3's and have not changed; only the order has. Every step ends with:
- if it redesigned pages, `/impeccable polish` on those surfaces (Rule 6), before the simplify pass and in its own commit;
- its simplify pass (§0.1) in a separate commit;
- spoke updates (rule 11);
- a delivery-log line.

## 9.1 Built, ships in Release 1

### Step 1: Phase 0, Foundation (web)

**Objective.** HeroUI's CSS and theme are live, every old page still renders almost unchanged, and the guard rails are in place.

**Read first:** `architecture-overview.md`, `permissions.md`, and the `/heroui-theming` skill (run `list_tokens.mjs` and `list_component_classes.mjs` from `src/`).

**Work:**
0. **First:** the `CLAUDE.md` UI rules and the `architecture-overview.md` UI stack, with the wording approved under Q-2. **Notify the user** that these are project-instruction edits. This must land before any HeroUI import (C2).
1. `src/package.json`:
   - Add `react-aria-components@1.23.0` and `@internationalized/date@3.12.4` (exact versions). Confirm one copy of each with `npm ls`.
   - Remove `@tanstack/react-table` and `@dnd-kit/*`. Optionally `vaul` (F4).
2. `src/app/layout.tsx`:
   - `next/font` Google Sans as `--font-google-sans` on `<html>`; remove the Google Fonts `<link>`s.
   - Static `className="dark"` on `<html>` (C6). `next-themes` and Sonner stay.
   - **Providers.** `app/layout.tsx` and `(main)/layout.tsx` are server components, and `RouterProvider` needs `useRouter` and `watchNavigation`, which are client-only. So add one small `"use client"` component, `src/components/HeroProviders.tsx`. It renders `I18nProvider` with the fixed locale (Q-8) and `RouterProvider`, whose `navigate` calls `watchNavigation(to, …)` and then `router.push(to)`.
   - Mount `HeroProviders` in the root layout, so public pages and the Mini App get the locale too. The watchdog arming is a no-op where `NavigationWatchdog` is not mounted.
3. `src/app/globals.css`:
   - `@import "@heroui/styles"`.
   - The §3.4 `@layer theme` and `@layer components` blocks, verbatim, with the outcomes of Q-3 and Q-4.
   - The aliases (§3.5).
   - The removals and keeps from the §3.5 table.
   - Remove **both** transition rules (F5).
   - `--z-banner: 100010`; delete `--z-toast`.
4. Mechanical rename commit, including in `components/ui`: `bg-accent`/`bg-muted` → `bg-default`, `text-accent-foreground` → `text-default-foreground`, `text-muted-foreground` → `text-muted`. Check variants such as `hover:bg-accent` and `data-[state=open]:bg-accent`.
5. Give `NoConnectionModal` a z-index above `--z-banner`.
6. Route list `src/lib/routes.ts` plus its tests (8.1).
7. Lint rule scaffold (8.6), with an empty finished list.
8. Overlay test harness (Q-9). Record the results, plus the Switch-track measurement.
9. Delete: `app/dashboard/`, `components/{data-table,app-sidebar,nav-main,nav-documents,nav-secondary,nav-user,section-cards,site-header,chart-area-interactive}.tsx`, and the 9 unused `ui` files (aspect-ratio, breadcrumb, chart-pie-donut-text, context-menu, form, input-otp, menubar, navigation-menu, resizable). Confirm the 8 demo components by import graph before deleting.

**Depends on:** nothing. Q-2, Q-3, Q-4 and Q-8 must be answered.

**Challenges:**
- Unlayered leftovers beating the layered theme.
- Tailwind classes that disappear when `@theme` lines go: check `bg-card`, `bg-primary`, `ring-ring` and `sidebar-*` still generate.
- The Mini App's portalled overlays.

**Tests:** `tsc` and `npm run lint` from `src/`; the route-list unit tests; a person's before-and-after screenshots of every surface type (internal page, a dialog, a popover, the Mini App, a public page, GoLogin); the overlay pairings.

**Done when:**
- §3.8's Phase 0 "Done when" is met.
- `npm ls` shows a single copy of each React Aria package.
- The route-list tests pass.
- No page or shared component imports HeroUI yet. The only HeroUI imports are `HeroProviders` and the dev-only overlay harness.

### Step 3: Tracking step 1, engine and view split (web)

**Objective.** Make the tracker movable without changing its behaviour.

**Read first:** `time-tracking.md` (all of it), `electron.md` (timer widget, quit flush, power events), and `auth.md` (single active session).

**Files:**
- `src/lib/localBuffer.ts`: the single-transaction helper, applied to every read-modify-write (H18).
- `src/contexts/TimeTrackingContext.tsx`, split into `src/contexts/time-tracking/{engine.ts, view.tsx, types.ts}`. Re-export from the old path so the 14 consumers do not change.
- Expose an `anchor` alongside `elapsedSeconds`.

**Depends on:** nothing.

**Challenges:**
- Keep the refs that the power handler reads (`displayStateRef`, `entryStartTimeRef`) inside the engine.
- Keep `isTransitioningRef` semantics, `syncTransition` fire-and-forget, `reconcileLogState`, `checkSleepGap` call sites, the reload stamp and the hydration gate exactly as they are.

**Tests:**
- New `fake-indexeddb` tests for concurrent read-modify-writes.
- Existing `unverifiedSpans` and `daySegments` suites stay green.
- Manual script: clock in, idle, return within 5s, lock and unlock, sleep 25 min and wake, break start and end, reload mid-shift, quit flush (macOS Cmd+Q, Windows X), displaced sign-out, manual sign-out.
- Compare the `time_entries` totals from that script before and after on a test account.

**Done when:** no visible change; identical totals for the scripted session; §2.8 step 1 met; simplify pass done (critical).

### Step 2: Phase 1, App frame (web)

**Objective.** The frame renders once, holds the header, sidebar, *Go to*, timer, bell and user menu, and no longer remounts.

**Read first:** `architecture-overview.md`, `permissions.md`, `notifications.md` (RULE 3), `boot-loading-screen.md`, `user-management.md`, and the HeroUI skills.

**Files:**
- `git mv` the framed tree into `app/(main)/(app)/` (8.2).
- New `app/(main)/(app)/layout.tsx` and a content-only `loading.tsx` (H1).
- `components/frame/*`.
- `RouterProvider` needs no new mount: step 1's `HeroProviders` already provides it from the root layout.
- Edit the 36 `AppLayout` importers (remove the wrapper and the page title).
- Growth Tracking's heading focus (H4).
- Rebuild `NotificationTray`, `TimerPill` and `NavUser` on HeroUI. The tray still follows actions through `navigateToNotificationAction`; the user menu keeps Settings, Check for Update and sign-out with `clockOutAndFlush` first.
- Version gates from the route list (F7).
- New portal icons (Q-13). Password Manager hidden (Q-10).
- Delete `AppLayout.tsx`, `TopBar.tsx`, the old `Sidebar.tsx`, `components/sidebar/*` once unused, and `savedScrollTop`.

**Depends on:** step 1; step 3 recommended.

**Challenges:**
- **The frame is HeroUI, but the pages are still Radix.** The rule "no file mixes the two" applies to files, so the frame lives in its own files.
- *Go to* over a Radix Dialog (the overlay test results).
- `app-data` boot-phase timing (`gatesSettled`).
- Collapsed-sidebar tooltips need the 500ms delay.
- `Cmd/Ctrl+B` must not hijack bold inside rich-text editors.

**Behaviour inventory (the frame):**
- The redirect-to-`/` guard, with all its exemptions.
- The boot phase. `TimezoneNotice`.
- Teamspace open state persisted.
- GoLogin `openSatellite` with the 0.12.0 refusal, and the Snipping Tool 0.13.0 refusal.
- Freelancer group label; universal pages filtered for freelancers.
- Notification tray: unread count, mark read, actions.
- Check for Update, Settings link, sign-out flush.
- `prefetch={false}` everywhere. The timer is hidden without the Time Tracking page.
- Onboarding and `/auth/*` show no frame.

**Tests:** the inventory by hand; React DevTools Profiler shows the frame does not remount on navigation (a person checks; Playwright may capture the evidence); `CLAUDE.md`'s "clocked-out test" for the navigation hang.

**Done when:** §3.8's Phase 1 "Done when" is met; content starts within 72px; *Go to* makes no network request; no duplicate names; Fast Origin Transfer and the navigation known-issue sections in `CLAUDE.md` are updated (the `AppLayout` hoist is done).

### Step 6: Phase 2, Shared parts and pilot (web)

**Objective.** The shared HeroUI parts, proven on Settings (Form) and Resources (Index).

**Files:**
- `ToastProvider` beside Sonner's Toaster.
- Avatars, `CreatorAvatar`/`CreatorChip` on HeroUI `Avatar` (rule 7 seed kept).
- `PageEmptyState`, the loading skeletons.
- Status `Chip` mapping, people/creator/fan `ComboBox` pickers and a shared `FilterBar`: extracted once a second page needs each (§8.6).
- `applications/settings/*` and `applications/apps-resources/*` redesigned.
- Delete the overlay harness.

**Depends on:** step 2.

**Done when:**
- The user approves both pages as the reference (C1).
- Their behaviour inventories pass (Settings: every App Settings field, including the TEMPORARY "Reset Screenshot Permissions" and timer-widget toggle; Resources: the group read/write matrix from `resources.md`).
- Both folders are added to the lint list.

## 9.2 Release 2: the desktop build

### Step 4: Shell build A, host, broker, reroutes, tracking service (shell)

**Objective.** One supervised host per machine, inert until a page asks for it, with tracking as its first service.

**Read first:** `electron.md` (all), `time-tracking.md`, `auth.md`, `notifications.md`, `snipping-tool.md`, `user-management.md`, `telegram.md`.

**Gates:** V1–V4 pass and are recorded. D10, D18 and Q-6 settled.

**Files:**
- **Electron:** `electron/main.js` (host lifecycle, broker integration, H8–H11, H14–H17, H19, the §5.7 reroutes, the capture refusal); new `electron/broker.js`, `electron/host-preload.js`; `electron/preload.js` (`services.*`); remove the `onlyfans` bridge; `electron/package.json` version bump.
- **Web:** `src/types/electron.d.ts` (optional types); `src/app/shell/host/*`; `src/lib/services/runner.ts`; the tracking service; the view's broker mode; `GET /api/shell/config` plus its config file.

**Depends on:** step 3.

**Challenges:**
- Resume after a crash (H15) without breaking "never adopt a session without a local buffer".
- Ordering: soft clock-out before sign-out when the engine is the only open page.
- On Windows, the host must not keep the app alive.
- The quit wait now targets the host.

**Tests:**
- `broker.js` unit tests (Jest, Node): claims, holding the choice until clock-out, the event queue, the restart limit, refusing commands from satellites.
- Manual §2.9 acceptance on both platforms: kill the engine mid-shift and mid-break; turn the switch off and reload; quit, update-install, sign-out and displacement flushes; idle, sleep and activity parity with the in-page engine on a scripted day; tray time equals the tab time.

**Release:** rule 14, two pushes, `null` config until both release builds are verified. Simplify **before** the tag.

**Done when:** §2.9 passes with the switch on for a test user; an old web page on the new shell behaves as today; the `electron.md` IPC table and `electron.d.ts` are updated.

### Step 7: Shell build B, embed bar (shell)

**Objective.** The bar in a single tab, with back, forward, reload and version.

**Read first:** `electron.md`, `boot-loading-screen.md`.

**Gates:** V5 and V7. D2 and Q-5 settled.

**Files:** `electron/main.js` (window structure, views, per-tab records (H11), the login-mode bar (H13), shortcuts, `titleBarStyle`/`titleBarOverlay`, zoom on the app view only, the bar height subtracted from the content area while sizes stay outer); new `electron/shell-bar.{html,js}`, `shell-bar-preload.js`, bundled `heroui.min.css` plus the theme, all in `build.files`; `src/types/electron.d.ts`; web `shellTabs.report/setMode` calls from the frame.

**Depends on:** step 1 (theme). Independent of step 4, and it ships in the same build as step 4 (Q-16; the spec asked for separate releases).

**Challenges:**
- Every `mainWindow.webContents` use (8.5).
- The splash and offline screens now load in a tab view while the bar stays.
- Drag regions.
- Windows caption buttons over the bar.

**Tests:** §1.9 by hand on both platforms; a side-by-side screenshot check against `embed-bar-reference.png`, approved by a person (a visual tool may capture and diff it); reload mid-shift keeps the session; an old renderer on the new shell; a new renderer on an old shell.

**Done when:** §1.9 passes, apart from the multi-tab criteria.

### Step 7a: Sidebar in the shell (shell, then web)

**Asked for by the user, 2026-12-23. Built the same day, switch off.** "Nav bar" is read here as the left sidebar (Q-15).

**Checked** in the real shell with the real page frame, against a local stand-in server with made-up data: reload, a click during a reload, a crash, a dialog, sign-out order, an older page, the switch both ways, collapse, focus and zoom. The old and new sidebar measure the same, open and collapsed. **Not checked:** anything signed in, Windows, a screen reader, memory.

**Known difference.** The page is now its own, narrower view, so its wide layouts (`lg:`, `xl:`) need a window about 230px wider than before. On a 1440px-wide laptop at the default window size, some side-by-side sections stack.

**Objective.** The sidebar becomes part of the desktop shell, like the embed bar. Pressing Reload refreshes the page and nothing else: the sidebar does not blink, lose its scroll position or close its open groups. It also stays up while a page loads, crashes or is offline.

**Why now.** Today the sidebar is drawn by the page ([`AppSidebar`](src/components/frame/AppSidebar.tsx)), so a reload rebuilds it. With several tabs (step 9), every tab would also hold its own copy. One sidebar in the shell serves them all.

**How it works**

- **A third view.** `shell-sidebar.html`, a local page with its own small preload, sits below the bar and left of the page. `layoutViews` in `main.js` gives it 256px, or 56px collapsed, and the page gets the rest.
- **The page sends the data; the shell draws it.** The page works out the entries as it does now (`SIDEBAR_ROUTES`, `canOpenRoute`) and sends groups, names, icons, name, group and photo. A new page or a permission change then needs no desktop release. The shell keeps the last list in memory and shows it through a reload.
- **Icons travel as shape data**, checked by main against a strict format, because the shell cannot know the icon of a page added later. Names enter the document as text only, as in the bar.
- **Main owns** the collapsed state, the open groups and `Cmd/Ctrl+B`. The page passes on its saved `sidebar_collapsed` and `sidebar_teamspace_open` once, so nobody loses their layout.
- **The highlighted row** follows the active tab's `shellTabs.report`, which must also name the parent page for record pages.
- **The header stays in the page.** Its title and buttons belong to that page. The timer and bell stay with it.

**What must keep working**

| Behaviour today | In the shell |
|---|---|
| A click changes page, with the navigation watchdog armed | With tabs on, main opens or switches the tab. Otherwise main asks the active page to navigate. If that page is reloading or has crashed, main loads the address itself |
| GoLogin's own window, and minimum version refusals | Still run in the page (`useOpenRoute`), because they need its sign-in token and its toasts |
| A dialog's backdrop covers the sidebar, so nobody navigates away from a half-filled form | The page tells main when a dialog or drawer is open, and the sidebar dims and ignores clicks. Main clears this when the page reloads or crashes, so it can never stay locked |
| Prompts about unsaved changes | Navigation inside a tab still goes through the page, so they still run |
| The user menu opens over the page | A view cannot draw outside itself, so the shell draws the menu inside the sidebar's view, widened over the page while the sidebar is collapsed. *Check for Update* opens its dialog in the active page |
| Full names on hover when collapsed | Native tooltips, for the same reason. The 500ms delay (D14) is then the system's |
| Sign out clocks out first | Same order. If the page cannot answer, use the time-tracking host; never sign out without the clock-out |
| Access rules | Unchanged. The list is only what to show; the page guard and the server still decide. Paths go through `normalizeAppPath` |
| Login and onboarding have no sidebar | Hidden unless the mode is `full`. Signing out wipes the stored list, so the next person never sees it |
| 90% zoom | Applied to the sidebar too, so it keeps today's size |

**Old and new versions together.** The page draws its own sidebar unless the shell says it has one. It must know before its first paint, or a reload shows two sidebars or a gap. Browsers and older shells keep today's sidebar, so `AppSidebar` stays until no older shell is in use (step 12's gate). A switch read over HTTP turns the shell sidebar on by person or group, and off again without a release.

**Files:** new `electron/shell-sidebar.{html,js,css}` and `shell-sidebar-preload.js`, listed in `build.files`; `electron/main.js`, `tabs.js`, `preload.js`; `src/types/electron.d.ts`; `AppFrame`, `AppSidebar`, `UserMenu`, `useOpenRoute`; `documentation/electron.md`.

**Depends on:** step 7. It should land **before step 9**, which can then use one sidebar instead of one per tab.

**Release:** in the one desktop build with steps 4 and 7 (Q-16), behind its own switch, off at first. Rule 14 applies.

**Tests, by hand on macOS and Windows:**
- Reload, crash and offline each leave the sidebar in place, with scroll and open groups kept.
- A click during a reload still arrives.
- A dialog blocks the sidebar, and a reload with the dialog open frees it.
- Clock in, reload, sign out: the session closes first.
- Sign in as someone else: none of the last person's pages show.
- A permission change updates the list without a restart.
- Keyboard: Tab and `Cmd/Ctrl+B` work from the page and the sidebar, and a screen reader can reach both.
- An old page on the new shell, and a new page on an old shell: exactly one sidebar.
- Memory measured with the extra view on the slowest machine.

**Done when:** those pass, and side-by-side screenshots of the old and new sidebar are approved by a person.

## 9.3 Release 3: switches

### Step 5: Tracking step 3, enable by cohort (config)

Order: one user, then one group, then everyone, through `/api/shell/config`. Each widening waits for a clean period; watch Sentry `area: time-tracking` and compare `time_entries` totals. Turning it off takes effect at the next clock-out. **Depends on:** step 4 released.

### Step 5a: Move the other services to the host (web, then config)

**Built 2026-12-23, every switch off.** Notifications, snips and presence run in the host or the page, each with its own switch in `shellServicesConfig.ts`. Three parts of the plan turned out not to need the host:

- **Session.** Every tab keeps its own `users/{uid}` listener (REDESIGN.md §5.5), so each already handles displacement, and the clock-out before it is safe to repeat. The real fault was the terms sign-out: a tab left alone for 20 minutes would have signed out someone working in another one. Tabs now share recent input and unsaved typing.
- **Prompts.** A tab that is not in front cannot be seen, so no prompt shows twice. Tabs share what was dismissed.
- **Routing.** The shell already sends deep links and tray clicks to the front tab. Opening them in their own tab is part of step 9.

This differs from D19 (all seven services move).

**Rollout, after Release 2:** `presence`, then `notifications`, then `snips`, each to one person, a group, everyone. **Done when:** REDESIGN.md §5.10 holds with five tabs. Simulated checks pass (delivery log); the real check needs Release 2.

### Step 9: A second tab is allowed (config, or shell if not built into B)

**Gates:**
- Steps 5 and 5a are fleet-wide and clean.
- D17's ten-tab memory and Firestore-read measurement.
- D3 for notifications and deep links.

**Expected behaviour (user, 2026-12-23).** This replaces D5, D6 and Q-5 wherever they say otherwise.

1. **A click on any page in the sidebar opens it in a new tab.** If the page is already open, its tab is shown instead.
2. **Closing the window keeps the tabs, and they open again on startup.** (D5 said tabs are not restored.)
3. **When only one tab is open, it cannot be closed.** (D6 and Q-5 said closing it goes Home.)

**What this needs, against what build B (1.2.0) does today:**

| Rule | Already in 1.2.0 | Still to do |
|---|---|---|
| 1 | The shell opens a tab, or switches to an open one (`shellTabs.open`), capped by `maxTabs: 1` | With step 7a, the shell's sidebar opens tabs directly. Without it, web: the sidebar calls `shellTabs.open`, falling back to normal navigation when it answers `handled: false`; the page sends `maxTabs` |
| 2 | On macOS the red button only hides the window, so its tabs survive. Nothing is saved when the app quits, or when the window closes on Windows | **Shell:** save the open tabs and the active one, and reopen them at startup. Saved paths go through `normalizeAppPath` like any other |
| 3 | The close button shows on a single tab, and it and `Cmd/Ctrl+W` go Home | **Shell:** no close button on a single tab, and `Cmd/Ctrl+W` does nothing there. The `goHome` effect in `tabs.js` then goes |

- **Rules 2 and 3 are shell changes.** 1.2.0 is not tagged yet, so adding them before the tag avoids a third desktop release.
- **The gates above still apply.** Until step 5a, every tab would run its own notifications, snips and presence, and 1.2.0 opens a second tab only while the host runs time tracking (step 5).
- **To settle when built:** whether signing out clears the saved tabs (proposed: yes, since it already closes every other tab), and whether a restored tab loads at startup or when first shown (proposed: when first shown, because a tab out of sight runs at full speed).

**Built 2026-12-23, limit still 1.** Rules 1, 2 and 3 are all in place. Notifications, deep links and *Go to* follow rule 1 too (D3), and a notification about one item also moves the open tab to that item. The limit is `SHELL_TABS`, read over HTTP; it turns on the shell's sidebar and every hosted service for the same person. Checked in the real shell with made-up data.

**Before the limit is raised:** the ten-tab measurement. The update, announcement and deployment requests every tab made at a clock-out are now sent once per machine (`src/lib/tabRequests.ts`); count them to confirm it.

Then flip `maxTabs` (8.5). **Done when:** the three rules above and the multi-tab criteria in §1.9 and §2.9 pass.

## 9.4 After the release (postponed 2026-12-23)

Nothing here starts until Release 3 is done, unless the user says otherwise. Steps 8, 10 and 11 are partly built already; those parts ship in Release 1.

**Pages left to redesign:** none (2026-12-24). The old stack was removed with the last of them (step 13).

### Step 8: Phases 3–6, page redesigns (web)

The order is from §3.8 and §4.8. **The first page of each pattern is approved before the others of that pattern start:** Today = Home, Schedule = Shift Management, Queue = Creator Portal Custom Requests, Report = the first analytics page.

Every page follows the five steps in §3.8:
1. Brief with spoke, purpose, main action, users, pattern and **inventory**.
2. Mockup for approval on large pages.
3. Build with every §4.6 state.
4. Check the inventory.
5. Delete the old code and add the folder to the lint list.

| Phase | Pages | Specific must-keep items |
|---|---|---|
| 3 Everyday | Home (Today), Tasks, Time Tracking and timesheet, Snipping Tool, Prompt Library (and `[llm]` routes), login, onboarding | Home's `TEMP ANALYTICS` lines; home widgets' `useBootPhase`; `useClockOutGuard` on any Clock Out button; the onboarding TCC reset once per machine; prompt deep links (`?prompt=`); Snipping Tool's "shell too old" state |
| 4 Admin and SMM | Users, Sharing, Shifts, Notifications (Automated tab from `automatedNotifications.ts`), Training admin plus the live player; SMM accounts, growth, bonuses | Sharing's Undo-toast semantics (the known issues stay in `useAdminData`, not patched in the page); freelancer options; Apify and GoLogin rules untouched |
| 5 Creator Portal (staff) | Custom Requests (split the 2,331 lines), Content Planning, Creator Management, Model Submissions, Onboarding (with Inbox), Creator Earnings | "Creator is a filter": cross-creator overdue first, one creator loaded at a time |
| 6 CA Portal | Dashboard (with the disputes Queue), My Salary, Admin (5 tabs), Chatter/Fan Analytics, Custom Requests (**carousel removed**, F3), Campaigns, Shift Calendar | **Pay figures identical for the same month**, compared before and after, including after the simplify pass; `SalesBoardRow` carries no integrity fields (rule 9k) |

**Depends on:** step 6. **Done when:** each phase's §3.8 "Done when" is met, every set of its pages has had `/impeccable polish` (Rule 6), and its simplify pass is done.

### Step 10: Phase 7, GoLogin

Redesign it as a window, keeping `CloseGuard`, `OrbitaGate`, the session lock and the 0.12.0 refusal. Once step 9 is live it becomes a tab: the close guard covers tab close, last-tab close and quit; it moves under the frame; Q-12 is applied.

### Step 11: Phases 8–9, public pages and the Mini App

- **Phase 8:** works on a phone and in a browser; saved forms and tests still open; the `/join` token, the `/p` and `/s` share tokens and the training cookie flows are unchanged.
- **Phase 9:** every §3.8a rule; the overlay verification in the Telegram webview on iOS and Android first; `nav.ts` keeps its four destinations.

### Step 12: Tracking step 5, remove the in-page engine

**Gate:** `users.appVersion` (from `AppVersionReporter`) shows no active user below build A's version. Then remove the in-page engine mount and the old service copies. The simplify pass checks that nothing still refers to them.

### Step 13: Phase 10, Finish

The deletions listed in §3.8 Phase 10 (except Google Sans, which stays), plus `--z-overlay` and the aliases. Replace `next-themes` with a static `class="dark"` (already set in step 1). JetBrains Mono goes (D12). **Done when:** §3.10 is met and the `git grep` check is clean.

### Dependency summary

```
Release 1 (web: steps 1, 3, 2, 6 and the pages built so far)
   └─► Release 2 (one desktop build: 4 host + 7 bar + 7a sidebar)
          └─► 5 tracking switch ─► 5a service switches ─► 7a sidebar switch ─► 9 tabs
                                                                                └─► after the release:
                                                                                    8 pages, 10 GoLogin tab, 11 Mini App ─► 13 finish
                                                                                    12 remove the old tracker (once nobody is below 1.1.0)
Built meanwhile, switches off: 5a, 7a, the web half of 9
```

---

## 10. Testing and Quality Assurance Strategy

**Principles.**
- Fit the tooling that exists (Jest under `tests/`).
- **Visual tools are allowed during the build** (*Build-time exceptions* above). Playwright or Puppeteer can screenshot each state and range in §4.6/§4.10 on local or preview builds; Playwright's Electron launcher can drive the shell. A person still gives the approvals the plan names.
- Pay and hours are compared numerically.
- Every check is written into the step's delivery notes.

### 10.1 Automated

| Suite | Covers | Location |
|---|---|---|
| Route list | Unique full names; coverage of `PAGES` and universal pages; record parents; version gates; `hidden` | `tests/salary-engine/routes.test.ts` |
| Event log | Single-transaction read-modify-writes; concurrent `appendEvent`/`clearBuffer`/`markBufferFlushed` with `fake-indexeddb`; index integrity | `tests/salary-engine/localBuffer.test.ts` |
| Broker | Engine choice and holding it; claim refusal; sender checks; event queue order and timestamps; restart limit; quit ordering | new `tests/electron-broker` (plain Node; `broker.js` takes no Electron imports) |
| Existing | Salary engine, `unverifiedSpans`, `daySegments`, `timezone`, Firestore rules | unchanged; must stay green on every step |
| Static | `tsc --noEmit`, `npm run lint` with the growing finished-folder list, `npm ls react-aria-components @internationalized/date`, the §3.4 `grep text-danger` re-check, the §3.10 `git grep` | every step and simplify pass |

### 10.2 Manual protocols (each one is a checklist in the step's notes)

- **Tracking parity script**, on macOS and Windows: clock in; idle and return within 5s; lock and unlock; sleep more than 20 min and wake; break in and out, including the first-hour and last-hour block; a screenshot cycle; reload mid-shift; kill the renderer or engine mid-shift and mid-break; quit (Cmd+Q, Windows X); update install; manual sign-out; displacement from a second device. Compare `time_entries` totals, screenshot counts and activity values against a baseline run on the previous build.
- **Behaviour inventory per page:** every line ticked before and after, with any approved removals listed.
- **Visual check, approved by a person:** screenshots (tool-captured is fine) of each finished page beside `component-reference.png` for components, and beside all four references for the **same-app test** (Rule 5: a viewer must be convinced they all come from the same app), and the bar beside `embed-bar-reference.png`. Both platforms for shell surfaces.
- **Accessibility:** keyboard-only pass of each page (focus order, `Esc` closes only the top layer, `/` and `Cmd+K`); contrast spot-checks with the token math; reduced motion.
- **Range checks (§4.6):** 0, 1, 20 and 500 rows; the longest real names; an agent with one page and an admin with about 30; a week with no shifts and one with several per cell; window width of 1024px.
- **Old/new matrix** for each shell step: old shell with the new web; new shell with old web (no switch); new shell with the new web and the switch on or off.
- **Pay check (Phase 6 and any simplify pass touching pay):** for a closed month and the current month, every figure on My Salary, CA Admin Payroll and the Dashboard matches the previous build exactly.
- **Multi-tab cost (step 9 gate):** ten tabs; count Firestore reads, presence pings and listeners; memory per process.
- **Mini App:** in Telegram on iOS and Android, with the keyboard open, and the webview expanded and collapsed.

### 10.3 Release safety

- Rule 14 two-push sequence for the desktop build; verify the release assets before arming.
- Every new behaviour sits behind an HTTP-read switch with cohorts, so it can be turned off without a deploy race.
- The rollback rule for tracking (§2.8) is printed in the step 5 runbook.
- Sentry areas to watch per step: `time-tracking`, `navigation`, plus a new `shell-host` area for host claims and restarts.

---

### Appendix A. Verification log (what was measured for this plan, 2026-12-22)

- `npm ls`: `@heroui/react@3.2.9` resolves `react-aria-components@1.23.0` and `@internationalized/date@3.12.4`, one copy each.
- Runtime exports exist for every component in §3.6, plus `ToastProvider`, `Virtualizer`, `I18nProvider`, `RouterProvider`, `buttonVariants` and `linkVariants`. `DropZone` is not exported by HeroUI. `react-aria-components` exports `Autocomplete` and `DropZone`.
- `@heroui/styles` defaults: `--radius 0.5rem`, `--field-radius calc(var(--radius)*1.5)`, dark `--field-shadow` with a 14% white ring, `--z-index-overlay: 100000`, toast at overlay + 1.
- The §3.4 danger-as-text grep finds 9 rules: date-input-group, error-message, field-error, 2 in label, 2 in list-box-item, 2 in menu-item. All of them are covered by the override block.
- Contrast, computed from the `oklch` values:

  | Pair | Ratio |
  |---|---|
  | Dark `--danger` 58.5% under white text | 4.53:1 (59.4% gives 4.36:1) |
  | 58% ring on `--surface` / background / `--surface-tertiary` | 4.13 / 4.75 / 3.49 |
  | Muted text on `--surface` / `--surface-tertiary` | 6.77 / 5.72 |
  | Body text on `--surface` | 17.19 |
  | Accent button | 7.18 |
  | Active-tab fill / `--border` against the bar background | 1.30 / 1.39 |

  These match the spec.
- shadcn usage: 9 files with no importers (as the spec says). `drawer` is used only by the demo. `carousel` is used only by `ca-portal/custom-requests`. `button` is imported by 205 files, of which 197 are outside the demo.
- Elsewhere: Sonner is imported in 116 files and Tabler in 44. 36 files import `AppLayout`. There are 12 `var(--z-…)` users.
- In `main.js`: `RELOAD_MAX` 3 per 60s, `QUIT_FLUSH_TIMEOUT_MS` 4000, `INSTALL_FLUSH_TIMEOUT_MS` 10000, the six `!== mainWindow` guards, and three `getAllWindows` loops.
- **Electron 39.8.10 typings** (`electron/node_modules/electron/electron.d.ts`):
  - `BaseWindow` exposes only `fromId`, `getAllWindows` and `getFocusedWindow`. It has no `fromWebContents`.
  - `BrowserWindow.fromWebContents` returns `BrowserWindow | null`.
  - `WebContents.navigationHistory` (`canGoBack`, `goBack`, `getAllEntries`) exists.
  
  A runtime probe of the view and `pushState` behaviour was blocked because the Electron binary is incompletely installed (V5, V7).

### Appendix B. Runtime probe for V5 and V7 (Electron)

Save as `probe.js` anywhere outside the repo, then run it from `electron/`:

```bash
./node_modules/.bin/electron /path/to/probe.js
```

It needs a working Electron binary. It prints one JSON line.

```js
const { app, BaseWindow, BrowserWindow, WebContentsView } = require('electron');
app.whenReady().then(async () => {
  const bw = new BrowserWindow({ show: false });
  const v1 = new WebContentsView(); bw.contentView.addChildView(v1);
  const base = new BaseWindow({ show: false });
  const v2 = new WebContentsView(); base.contentView.addChildView(v2);
  await v2.webContents.loadURL('data:text/html,<p>a</p>');
  await v2.webContents.executeJavaScript("history.pushState({},'', '#b')");
  const r = {
    viewInBrowserWindow: BrowserWindow.fromWebContents(v1.webContents)?.id === bw.id,
    viewInBaseWindow_BrowserWindowFrom: BrowserWindow.fromWebContents(v2.webContents),
    viewInBaseWindow_BaseWindowFrom: typeof BaseWindow.fromWebContents === 'function' ? (BaseWindow.fromWebContents(v2.webContents)?.id === base.id) : 'n/a',
    hostWebContents_isBrowserWindow: BrowserWindow.fromWebContents(bw.webContents)?.id === bw.id,
    pushStateInHistory: v2.webContents.navigationHistory.length(),
    canGoBack: v2.webContents.navigationHistory.canGoBack(),
  };
  console.log(JSON.stringify(r)); app.quit();
});
```

**Read the result like this:**

- `viewInBrowserWindow` and `viewInBaseWindow_BrowserWindowFrom` answer V5.
- `pushStateInHistory` of **2 or more** with `canGoBack: true` answers V7 (`pushState` entries are in `navigationHistory`).

---

## Delivery log

| Date | Step | Commits | Notes |
|---|---|---|---|
| 2026-12-22 | Decisions | — | Q-2 wording approved (CLAUDE.md + architecture-overview.md). Q-3: 12px field radius (`--field-radius` omitted from the §3.4 theme). Q-4/D21: 58% field ring kept. Defaults built: Q-6 deferred to build A; Q-7 My Salary is its own entry; Q-8 `en-GB` (most-used display locale; 51 `en-GB` vs 36 `en-US` call sites); Q-9 dev-only harness at `src/app/dev-overlay-test` (outside `(main)` so it needs no sign-in; 404 in production); Q-10 Password Manager `hidden` |
| 2026-12-22 | 1 Phase 0 (partial) | `a359628`, `734bb7f` | Theme, Inter, static `dark`, `HeroProviders`, React Aria pins (`npm ls`: one copy each), dead deps (`@tanstack/react-table`, `@dnd-kit/*`, `vaul`, `google-fonts`) and the `/dashboard` demo + 10 unused `ui` files removed, `--z-banner` 100010, `NoConnectionModal` at 100020, route list + tests, `FINISHED` lint scaffold (self-tested, empty). The rename also covered `fill-muted` → `fill-default` (same collision). **Open:** the overlay test and Switch-track measurement are not yet run or recorded; before-and-after screenshots by a person are still owed |
| 2026-12-22 | 3 Tracking step 1 | `5dbfe46`, `c2c093b` | H18 fixed: every `localBuffer` read-modify-write is one transaction; 3 overlap tests fail on the old code and pass on the new. Engine/view split with a sink and `anchor`; consumers unchanged. **Open:** the manual parity script and the `time_entries` before/after comparison (§10.2) have not been run |
| 2026-12-22 | Simplify pass (1 + 3) | `820a2a3` | Removed: string-sliced record names, the `#pageId` sentinel, the Settings id special case, the duplicated version floors in `Sidebar.tsx`, a second payload build and a spurious anchor re-render, sequential reads inside transactions, a second Jest project. Skipped: moving the route side tables onto `PageDef` (wider than the diff), unifying `canOpenRoute` with `AppLayout`'s guard (Phase 1 replaces it), scoping HeroUI CSS away from public pages (Phase 8 uses the same theme), the light theme block (kept as supplied) |
| 2026-12-22 | Follow-ups | `489519c` | Route list skips (does not throw on) a page with no route; two stale CLAUDE.md lines fixed. Raw `var(--accent)` / `var(--muted)` uses: none found, so the class rename was complete. `npm run build`: **compiled successfully**, then stopped at Next.js's own security-advisory gate (`SecurityFatalError`) for the installed Next version. That gate is not caused by this work, but it means the prerender step was not verified. Dev server: `/`, `/training`, `/applications/time-tracking` and `/dev-overlay-test` render 200 with `class="dark"` and Inter; the 2 `instant` validation errors on `(main)` routes also occur on `c83a5f6` |
| 2026-12-22 | Font change | `35ffbb0` | By the user's decision, Google Sans (variable, `opsz` + `GRAD` axes, self-hosted via next/font as `--font-google-sans`) replaces §3.4's Inter; `body` sets `font-optical-sizing: auto` and `"GRAD" 0`. next/font has no fallback metrics for Google Sans, so the swap may shift text slightly on first paint |
| 2026-12-22 | 2 Phase 1, App frame | `39f7c62`, `d07ca34`, `2d07c3b` | Three commits, as planned: **(a)** a pure `git mv` of the framed tree into `app/(main)/(app)/` (doc and comment paths follow); **(b)** a behaviour-identical hoist (the old shadcn `AppLayout` rendered by `(app)/layout.tsx`, the 36 wrappers removed, content-only `(app)/loading.tsx`, neutral `(main)/loading.tsx`); **(c)** the HeroUI frame in `components/frame/` (`AppFrame`, `AppSidebar`, `PageHeader`, `GoTo`, `HeaderTimer`, `NotificationsButton`, `UserMenu`, `PageTitleContext`, `useOpenRoute`), now lint-enforced (`FINISHED`). Deleted: `AppLayout`, `TopBar`, the old `Sidebar`, `sidebar/NavUser`, `TimerPill`, `NotificationTray`, `savedScrollTop`. **Beyond the plan:** `useTimerStatus` (an anchor-only context, because one context carrying `anchor` and `elapsedSeconds` would still re-render the frame at 1 Hz); `LegacyPageProviders` (Radix `Tooltip` needs a provider that `SidebarProvider` used to supply); the main scroller resets on navigation (the frame no longer remounts); `Cmd/Ctrl+B` skips editable targets; `Toast.Provider` mounted in the frame for its HeroUI toasts (pages keep Sonner until Phase 2). **Q-13 (proposed, awaiting approval):** Admin `ShieldUser` (kept), CA `Headset`, SMM `Megaphone`, Creator `Clapperboard`, Apps `LayoutGrid`. **Titles:** every page's own title is removed and the header shows the route list's `shortName`, so three names change: CA Dashboard "My Dashboard" → "Dashboard", Sharing "Sharing & Permissions" → "Sharing", Admin Notifications "System Notifications" → "Notifications", and the SMM Admin tab heading "Account Database" is gone. Home's greeting stays (demoted to an `h2`). Record pages (Chatter, Fan, Prompt Library model, Training module) call `usePageTitle`. **Checks:** `tsc` clean; 35 tests pass; lint 15 errors / 11 warnings, all pre-existing (the frame, its layout and the changed pages add none); **`go to` composition verified in headless Chrome** via the dev harness (filter, arrow keys with focus staying in the field, Enter, close, no console errors). `npm run build` **passes** once `app/api/sentry-example-api` (a Sentry wizard sample whose GET throws on purpose, committed in `7ab99c6`) is moved aside; with it in place the build stops in prerender. **Not verified (needs a signed-in window):** the frame itself on screen, the behaviour inventory, the React DevTools Profiler no-remount check, the "clocked-out test", content starting within 72px, and *Go to* making no network request. **Skipped / open:** `NavigationProgress` is still the shadcn fixed hairline (not yet on the header's lower edge); the collapsed rail has no per-group heading (the Separator stands in); the Switch-track and overlay measurements from Phase 0 are still unrecorded |
| 2026-12-22 | 6 Phase 2, Shared parts and pilot | `ff023e8` | **Built:** `UserAvatar` (HeroUI `Avatar`, rule 7's `displayName` seed kept) and `CreatorAvatar`/`CreatorChip` on HeroUI; `PageEmptyState`; `FormSection` + `SaveBar` (the Form pattern); **Settings** as HeroUI `Tabs` with the tab in `?tab=` and an `AlertDialog` guard when leaving a tab with unsaved edits; **Resources** as the Index pattern (`ResourceFilterBar`: search, one menu per facet with faceted counts, removable tags; `ResourceIndex` pinned-first then A–Z with letter sections; HeroUI `ResourceFormDialog`; `FilterRail` deleted). Both folders are in `FINISHED`. `Toast.Provider` was already in the frame (Phase 1), so these pages call HeroUI `toast`. **Bugs fixed on the way:** a presence write to `users/{uid}` (every 10 min) wiped unsaved Settings edits — forms now sync by content; the Personal information tab's unsaved flag stayed on after a successful save, so the tab guard still fired; the sidebar `Tooltip.Trigger` added a second tab stop per item; the legacy search CSS painted inside HeroUI's search field (scoped with `:not(.search-field__input)`). **Deferred as planned (line 678, principle 10):** the people/creator/fan `ComboBox` pickers, the status `Chip` mapping and a shared `FilterBar` — each is extracted once a second page needs it; Resources' Users field stays a plain multi-select until then. **Behaviour differences:** the add-clock list opens on typing; labels in sentence case ("App settings", "Reset OS permissions"); "This takes effect straight away" on the settings that apply without Save. **Checks:** `tsc` clean; 321 tests pass with the same 7 pre-existing failures (`leaveBalance`, `scheduleMatch`); pilot folders lint clean; **full lint 308 problems (276 errors, 32 warnings) against 319 (284, 35) at `a359628` — this corrects the Phase 1 row, whose "15 errors / 11 warnings" was a subset run**; headless Chrome harness (Electron UA, scratch, never committed): Settings — values load, edits survive presence ticks, the photo chooser accepts jpeg/png/gif/webp, the date picker opens, the tab guard's Stay and Leave, the `?tab=` deep link, the sound switch, the timezone and extra-clock pickers, Cancel, the save-error toast; Resources — `/` focuses search, multi-select, tags, pin moves the row to Pinned, edit + groups ComboBox + save toast, delete `AlertDialog` + toast. **Not exercised:** a real save against the API (no signed-in session); the group read/write matrix from `resources.md` |
| 2026-12-22 | Simplify pass (Phase 2) | `19d1b86` | Four review angles (reuse, simplification, efficiency, altitude). **Fixed:** the permissions list fetched twice (the frame now computes route access once and passes it to the sidebar, header and *Go to* — one `canOpenRoute` rule); `opensWindow` on the route entry is the satellite window key (the separate `SATELLITE_KEYS` map is gone); *Go to* re-reads recent pages however it opens, including ⌘/Ctrl+K; the breadcrumb parent is a real link; notification rows wrap and clamp to two lines (`block` was defeating `line-clamp`); the header clock stayed blank when the user record arrived late; `lib/urlParams.ts` keeps page state in the address without `useSearchParams`, so a search keystroke no longer re-renders the page; `useServerDraft` + `FormSkeleton` shared by both Settings forms; reuse of `useAppVersion`, `getAppInfo`, `useAuthFetch`, `copyText`, `isTypingTarget`, `avatarSeed`; module-level collator and date formatter; the title-bar placeholders removed from four loading skeletons; dead props and stale comments; `prefetch={false}` on `TimezoneNotice`. **Skipped:** folding `AppFrame`'s route guard into `canOpenRoute` (behaviour differs); rewriting `usePermissions`' shared store; a gutter variable for `SaveBar`'s `-mx-6`; `UserAvatar`'s `text-[length:inherit]`; the avatar's inline `#fff`; 23 single-child fragments in 20 unfinished pages (each is rewritten in its phase); renaming the onboarding avatar; moving `PersonalInfoForm`'s fetches to `useAuthFetch` (it would change the toast copy); memoising the extra-clock ComboBoxes; `getTimezoneList` on mount; `memo(ResourceRow)`. **Checks:** `tsc` clean; 321 pass / 7 pre-existing failures; full lint unchanged at 308; `npm run build` passes (with the Sentry sample set aside — fixed in the last row); docs: `architecture-overview` (shared parts, breadcrumb), `resources.md` (URL state), `gologin.md` (window key, `toast.danger`) |
| 2026-12-22 | Phase 0 overlay test + Phase 1 follow-ups | `3da21df`, `e8ecec9`, `b25f8e9` | **Overlay test, run in headless Chrome (Chromium newer than the shell's 142; not in the Electron shell):** (1) ⌘/Ctrl+K over a Radix Dialog — **failed**: *Go to* drew on top and took mouse clicks, but Radix's focus trap kept focus and typing in the dialog behind it; (2) Esc — **failed**: one Esc closed both layers; (3) a Radix Dialog opened from a HeroUI Dropdown — **passed** (focus and typing land in it); (4) the banner and `NoConnectionModal` above HeroUI's overlays — **passed**, by pixel comparison (hit-testing is useless here: Radix locks `pointer-events` on `<body>` and React Aria marks everything outside its modal `inert`); (5) the unchecked Switch track on a surface — **1.19:1**, not §3.10's 1.86:1 (HeroUI 3.2.9 paints the track with `--default`, not 20% of the foreground); thumb 17.7:1 on a surface (as stated), 14.9:1 on the track. **Fix for 1–2, as §3.5 prescribes:** *Go to* waits — ⌘/Ctrl+K does nothing while a Radix modal layer is open; verified with the real `GoTo`: Radix keeps focus and typing, one Esc closes only it, and *Go to* works normally once it has closed. The reverse case (the offline dialog appearing over an open *Go to*) leaves *Go to* underneath; when the dialog goes, focus returns to its search field and it works. Noted: with a query typed, the first Esc clears it and the second closes (React Aria `SearchField`). The bell and user menu need no gate (unreachable under a Radix modal layer). **Harness deleted** (step 6). **Progress line on the header's lower edge** (open since Phase 1): `NavigationProgress` stays mounted in `(main)/layout.tsx` at `--z-banner`; `PageHeader` publishes its edge (`hooks/usePageHeaderEdge.ts`); verified on a mock header — y 46–48 under a 48px header, follows the sidebar (240 → 64px) and the window width, falls back to the window's top without a frame, keeps its colour with a HeroUI modal open; the hex colour became `bg-accent`. **Settings Desktop app section** (step 6's done-when), with a stubbed shell bridge: the timer-widget toggle marks the form unsaved, survives presence ticks and Cancel restores it; "Reset screenshot permissions" shows on macOS only (absent on Windows and with no bridge), calls the reset once with the success toast, and shows the right toast when the reset fails or the shell is too old. `tsc` clean, lint clean on the changed files |
| 2026-12-22 | Build fix | `313cdd2` | `npm run build` failed in prerender on `app/api/sentry-example-api` (its GET throws on purpose). **Cause: the Next 16.4.2 → 16.5.3 upgrade (`14b121c`)** — with `cacheComponents`, 16.5 prerenders a GET handler that reads no request data. Verified: a clean worktree at `14b121c` fails the same way; `main` (`960e409`, 16.4.2, same route) is READY on Vercel. Fix: `await connection()` before the throw, so it happens at request time as intended. The full build now passes with the route in place (listed as `ƒ`, dynamic) |
| 2026-12-22 | Settings polish (`/impeccable polish`) | `0769684`, `27ffdb9` | **Fixed:** App settings edits were thrown away without a prompt on a tab switch (inactive `Tabs.Panel`s unmount; only Personal information was guarded) — both tabs now report unsaved changes and the dialog names the tab being left (held in its own state, so the text does not flip while the dialog fades out); `SaveBar`'s `canSave` became `blockedReason`, so a disabled Save says why ("Choose a time zone to save your changes."); a failed validation moves focus to the first flagged field, and the nickname carries `isRequired`; the four save/upload handlers parse with `.json().catch(() => ({}))`, so an HTML 500 no longer surfaces as a `SyntaxError`; the page description removed (§4.2). **Copy:** "time zone" throughout (Add button, placeholder, empty list); "This takes effect straight away" on the photo row; Telegram busy reads "Connecting…" / "Disconnecting…"; "0.8.2 or later". **Left:** the SAST/PHT/UTC paragraph (factual copy, ask first); the labels CLAUDE.md quotes; a guard on sidebar / *Go to* navigation; the 1.19:1 Switch track (theme). **Checks:** `tsc` clean; lint clean on the settings folders. **Verified by reading code only** — no browser harness exists now (the Phase 2 one was deleted) and none was rebuilt for this pass |
| 2026-12-22 | Resources polish (`/impeccable polish`) | `8d333e4` + follow-up | **Fixed:** a link typed without `https://` was stored as a relative href that opened a path inside the app, and the API took any scheme — now `lib/resourceUrl.ts` (http(s) only, bare host gets `https://`) in the form, the row, Home's pinned widget and both write routes, for `url` and `notionPageUrl` (400 otherwise); pinning moved the row to another section and dropped keyboard focus — focus follows it; the lazy-load sentinel stalled when still inside its margin after a step (keyed per step; 500 rows load on a 2400px window); Save was disabled with no reason — now errors on Name, Groups and URL; archived user grants showed as uids; the footer counted pins of deleted/unshared resources; the pin hook's toasts were Sonner (now HeroUI; Home shares it). **Also:** emoji glyph hidden from screen readers, `role="img"` on the Pin/EyeOff marks, skeleton is a `role="status"`, "opens in a new window" for screen readers, type chips capped at 2 + `+N`, row dates use the app locale (`lib/appLocale.ts`, Q-8), copy ("Pin to Home", delete and dialog subtitles without "collection", the Users field says grants are read-only). **Checks:** `tsc` clean; lint clean on every touched file except `usePinnedResources.ts:37` (`set-state-in-effect`, pre-existing); headless Chrome on a scratch fixture route (deleted, never committed) — hrefs, `javascript:` row shows *No link*, chip cap, keyboard pin/unpin focus, form errors, `https://` on blur, `mailto:` refused, archived label, delete copy, 1280/1024/600, no console errors. **Left as is (user's call):** mono uppercase section letters; managers still cannot create a new type from the form (pre-pilot behaviour too) |
| 2026-12-22 | Settings refine (`/apple-design`, HIG review) | `2bd1773`, `7f2229a` | **Fixed:** App settings built its server state from defaults when the user doc failed to load, so picking a time zone and saving wrote all-on notification preferences, the timer widget and the default extra clocks over what was stored — reachable on any cold load, not only a failure, since `loading` is false before the first snapshot — it now waits for the doc (`useServerDraft` placeholder overload), and both tabs hold the skeleton until the doc arrives, then show a `PageEmptyState` failed state with *Reload* only if the listener errored (`useUserData` gains `failed`: `loading` is false while the first snapshot is in flight, so `!loading && !userData` is not a failure) (§4.6); `autoComplete` on name, email, phone and address fields; placeholders are examples (`name@example.com`) instead of label echoes; date of birth capped at today with an inline `FieldError` that blocks save. **Copy:** timer-widget and reset-permissions descriptions halved; the steps after a reset stay on the row (the toast is short); Telegram and extra-clock lines shortened; no "we" in the Contact description. **Left:** the SAST/PHT/UTC paragraph (ask first); the 1.19:1 Switch track (theme-wide); sentence case (decided); the labels CLAUDE.md quotes; a guard on sidebar / *Go to* navigation (`beforeunload` blocks quitting in Electron); ⌘S (not in §4.7); whether Payment needs a show-what-changes step (§4.4). **Checks:** `tsc` clean; lint clean on the settings folders; `electron.md` updated for the reset copy. **Verified by reading code only**
| 2026-12-22 | 8 Phase 3, first set built | `9ea4911`, `b304f31`, `6c8932c`, `615a991`, `abde357` | Home (Today), Tasks (Index), the shared rich-text editor, Snipping Tool (Index), login and signed-out screens. Inventories and "changed, by decision" lists: `documentation/redesign-briefs.md`. **Awaiting approval:** Home, as the first Today page (gates Time Tracking) |
| 2026-12-22 | 8 Phase 3, large-page mockups | `93301a2` | Onboarding and Prompt Library: brief, mockup and inventory. **Not built; awaiting approval** |
| 2026-12-22 | 8 Phase 3, polish of the first set (`/impeccable polish`) | `70241b0` | **Fixed on Home:** growth rows collapsed to the centre (HeroUI `Link` is `w-fit items-center`); a pin with no usable link was a dead button; long task titles ran past the text edge; chip padding; clock list `dt`/`dd` order; announcement title and date joined for screen readers. **Checked in a browser, no change needed:** editor Escape inside Radix and HeroUI dialogs, snip import (mixed and clean batches), login card. **Checks:** type-check and production build pass; finished files lint clean; 321 tests pass, the same 7 as before fail (`leaveBalance`, `scheduleMatch`). **Not done:** checks in the signed-in app; the Phase 3 simplify pass, which runs once every page of the phase is built |
| 2026-12-22 | 8 Phase 3, approvals | `4fbc2a5` | User approved Home as the first Today page, and the Prompt Library and onboarding mockups |
| 2026-12-22 | 8 Phase 3, remaining pages | `8e9cdf5`, `d4f8a26`, `913fb0b`, `f2953b5` | Time Tracking, Prompt Library and onboarding built. Personal-details fields now shared by Settings and onboarding (Settings screenshots byte-identical before and after). Alternative email stays under Profile (Settings' order), not Contact as the mockup drew it. Brief row 10 corrected: the emergency contact's **email** is required, not the number. Verified in headless Chrome with mocked data only |
| 2026-12-22 | 8 Phase 3, polish (`/impeccable polish`) | `f2953b5` | Onboarding: name moved onto the step line; toasts moved to the top so they no longer cover the buttons. Time Tracking and Prompt Library: no changes needed; detector reported nothing |
| 2026-12-22 | Simplify pass (Phase 3) | `6ec9140` | Four review angles. **Fixed:** shared `CalendarBody` (the date-of-birth and due-date year button opened nothing), `ConfirmDialog`, `useCopied`, `useSlashFocus`, `undoToast`, `BreakButton`, `toCalendarDate`, `toUpdatePayload`; `LoadError` moved to `components/states`; the ineffective memo on Time Tracking replaced; drawer drag switched off on the dialog itself (`lib/drawerDrag.ts`, check on a HeroUI upgrade). `/` now does nothing on Tasks and Resources while a dialog is open, as on the Prompt Library. **Left:** memoising search, share-picker and dialog re-renders and `SnipCard`; merging the New and Edit prompt fields; splitting the task form; three wordings of focus-first-invalid. **Checks:** type-check and build pass; 321 tests pass, the same 7 as before fail |
| 2026-12-22 | 8 Phase 4, Sharing | `6dae5e2` | Rebuilt on HeroUI, new shared `PersonPicker`. The matrix stays a real `<table>` (HeroUI classes, registered in the briefs) because HeroUI `Table` takes checkboxes out of the Tab order. Also fixed: every write swapped the tables for a skeleton. Verified in headless Chrome with mocked data |
| 2026-12-22 | 8 Phase 4, Notifications | `7a9a445` | Rebuilt on HeroUI. History rows are now reachable by keyboard; a failed history load shows Retry instead of an empty list. Verified in headless Chrome with mocked data |
| 2026-12-22 | 8 Phase 4, Training admin and live player | `bfe2e9f` | Rebuilt on HeroUI; shared `PlainTable` (registered). **Fixed:** HeroUI confirm dialogs ignored Escape (also on Settings, Resources, Snipping Tool, Time Tracking). The desktop fallback full screen needed a `globals.css` rule to escape the drawer. Verified in headless Chrome with mocked data; no real video was played |
| 2026-12-22 | 8 Phase 4, Users | `9f5c337` | Rebuilt on HeroUI. Side rail became the filter bar Resources uses; tick boxes always visible; time-tracking switch disabled until permissions are read. Mock-checked headless, not signed in |
| 2026-12-22 | 8 Phase 4, SMM (Dashboard, Viral Accounts, Admin) | `7341fbd` | Rebuilt on HeroUI one to one; account board is now a table stacked under the calendar. WeekCalendar registered as custom. Mock-checked headless, not signed in. Growth Tracking still gated. |
| 2026-12-22 | 8 Phase 4, close-out | `31aca3e` | Simplify pass (shared account options, training module skeleton, memoised recipient list). Polish check of the SMM pages at 960px: no page overflow, nothing changed. Type-check clean, build passes, 321 tests pass / 7 older failures (`leaveBalance`, `scheduleMatch`). **Not built:** Shift Management and Growth Tracking, both waiting on mockup approval, so Phase 4 is not complete. Stopped here (stop after Phase 4). |
| 2026-12-22 | 4 Shell build A | `cf49f63` + simplify commit | **Built:** `electron/broker.js`, the hidden `/shell/host`, the tracking service and the page's hosted mode, `GET /api/shell/config` (ships off), the §5.7 reroutes, H17 removals, shell 1.1.0. **Defaults taken:** D18 one host for every service (marked User; reversible behind the interface), D10 no offline start, Q-6 yes. **Gates, macOS only:** V1 partial (never-shown window, 540 one-second ticks in 9 min, worst gap 1.004s); V4 passes (AudioContext runs with no gesture). **V1 overnight/Windows, V2, V3 not run.** **Verified** in Electron with the real shell, engine and view against a local stub API and fake sign-in, 26 checks: crash mid-shift, mid-break and with the server unreachable; restart limit and Retry; switch flipped mid-shift; sign-out and quit flush. Not covered: update-install and displacement flushes, screenshots, a signed-in session. **Left for 5a (web only):** a shared `electronAPI` adapter for the host, and generic `useHostService` / `useServiceOwner` hooks, once a second service exists to shape them |
| 2026-12-23 | 7 Shell build B | `763840e` + `449db0f` | **Built:** the main window is a `BaseWindow` with a local bar view and one view per tab; `electron/tabs.js`, `shell-bar.*`, bundled theme and HeroUI CSS, `shellTabs` bridge, own application menu, shell 1.2.0. Tab support is in the shell behind `maxTabs` (stays 1), so step 9 needs web work and a config change, not a third shell build. **Defaults taken:** D2 custom Windows frame with `titleBarOverlay` (marked **User**), Q-5 yes. **Differs from the plan:** sign-in keeps an empty 44px strip, because without a title bar nothing else would move the window; `+` is hidden while one tab is allowed. **Gates, macOS:** V5 passes (`fromWebContents` also resolves a `BaseWindow`; the registry is used anyway); V7 passes (`pushState` entries give working back and forward). **Verified** in Electron with a local stub API and fake sign-in: 38 bar checks and the 26 tracking checks from step 4, plus 9 tab tests; type-check and build pass. Rendered beside the reference at 2x: controls and tabs within 1px. **Not run:** a real signed-in app, Windows, dragging the window, the traffic lights' position, a packaged build. **Simplify pass:** four angles; left the splash and offline screens in the tab's own history (a cover view would be simpler) and one helper for the snip windows' navigation lock. **For step 9:** a tab out of sight runs at full speed and throttling it has no effect, so count its polling in D17 |
| 2026-12-23 | Step 9, the shell half (before the 1.2.0 tag) | `ff46b64` | **Built:** open tabs are saved and reopened at the next launch, each loading when first shown; a single tab cannot be closed; `goHome` is gone. Saves only once a page allows more than one tab, so 1.2.0 alone still opens on Home. **Settled:** signing out clears the saved tabs. **Added:** a page that crashes twice in a row is left for Home, so it cannot return at every launch. **Checks:** 14 tab tests, 24 broker tests; four launches of the real shell on macOS against a stub page. **Not run:** Windows, a signed-in app. **Still to do in step 9 (web):** the sidebar calls `shellTabs.open` and a page sends `maxTabs` |
| 2026-12-23 | 8 Phase 4, approvals | – | User approved the Shift Management and Growth Tracking mockups |
| 2026-12-23 | 8 Phase 4, Shift Management | `8de410a` | Rebuilt on HeroUI: four tabs, the person drawer, the schedule grid (registered), the shift form as one dialog with steps, Settings as a Form, and the session walkthrough. **New shared parts:** `components/charts`, `DateRangeField`, `Segmented`, `SwitchRow`. **New:** gaps in words (`rosterGaps`, 3 tests). Verified in headless Chrome with mocked data: every view and drawer section, create / edit / delete / approve-leave requests, 960px, failed load. Not signed in. 331 tests pass; 8 fail as before (7 older; 1 because `shellServicesConfig.ts` has an uncommitted `allUsers: true`). **Awaits:** approval of the built page as the first Schedule page |
| 2026-12-23 | 8 Phase 4, Growth Tracking | `ac4f6e5` | Rebuilt on HeroUI: Overview, Posts and Accounts tabs, the account drawer, the post drawer, the usage dialog. View, period, filter and search are in the address. **New shared part:** `components/charts/StatTile`. **Changed as the mockup shows:** Signals follow the period instead of a fixed 7 days. **Fixed:** the drawer counted stopped posts among those Refresh now reads. Server: one error message names the Accounts tab; no other API change. Verified in headless Chrome with mocked data: all tabs, both drawers, usage, add, new category, search, pin, stop, delete, empty, failed load, 960px. Not signed in. Build passes; 331 tests pass, 8 fail as before |
| 2026-12-23 | 8 Phase 4, polish of Shift Management and Growth Tracking (`/impeccable polish`) | `0344d21` | 26 views measured at 960 and 1440px in headless Chrome with mocked data (page overflow, unnamed controls, text under 12px, contrast): nothing found; the script was checked against planted faults. **Fixed by eye:** account names ran under the category picker at 960px; the group's Open button was out of view in the narrow posts table; one person's analytics showed an Active people tile; analytics charts took 1.5s to draw |
| 2026-12-23 | 8 Phase 5, Creator Management | `1edb9a1` | Rebuilt on HeroUI as an Index: search and three filters (new) in the address, sub-accounts under each creator, one record drawer in place of the edit and sub-accounts dialogs. The Users filter bar is now shared (`components/filters/FilterBar`); `ConfirmDialog` takes a safer alternative. No API change. Verified in headless Chrome with mocked data: list, drawer, add, save, discard, delete, empty, filtered empty, failed load, 960px. Not signed in |
| 2026-12-23 | 8 Phase 4, simplify | `7f5a967` | Four review agents, then fixes. **Shared:** `ShiftEditor`, the settings cells, `dayLabel`, the pay engine's tier lookup in the shift form. **Fewer redraws:** the schedule, analytics and settings views no longer redraw on every heartbeat; bulk delete reads the screenshot counts once per open, not twice. **Visible:** text in every HeroUI dialog and drawer is the ordinary colour and tab content lines up with the page (both set once in `globals.css`); durations read "2h 05m" and can no longer read "1h 60m"; a shift card's worked time rounds to the nearest minute. **Left for later:** `PlainTable` parts, a shared record drawer, one date-field and one chart wrapper, `pluralise`. Lint and types clean; 331 tests pass, 8 fail as before |
| 2026-12-23 | 8 Phase 5, Onboarding | `d94c6c4` | Rebuilt on HeroUI as an Index with Applicants and Inbox tabs; tab, stage, mail filter and search (new) are in the address; answers open in a drawer. No API change. **Fixed:** a failed read of someone's answers left the panel loading for ever; it now offers Retry. Verified in headless Chrome with mocked data: both tabs, the answers, send new link, send reply, empty, failed list, failed answers, 960px. Not signed in |
| 2026-12-23 | 8 Phase 5, Content Planning | `4fb3886` | Rebuilt on HeroUI as an Index: finished and outstanding requests across all creators first, one creator's full list below. **New shared part:** `components/filters/DayField`. No API change. **Fixed:** a refused read no longer loads for ever; the record no longer offers a creator change the server ignores; the send step says the creator is told on Telegram, which the server already does. Verified in headless Chrome with mocked data: every section, record, new request, save, failed save, complete, delete, dismiss, dismiss all, empty, failed reads, 960px. Not signed in |
| 2026-12-23 | 8 Phase 5, polish of the three finished pages | `2255d1e` | 22 views measured at 960 and 1440px in headless Chrome with mocked data (page overflow, controls hidden by a scrolling table, unnamed controls, text under 12px, contrast). **Fixed:** a long handle pushed the row menu out of view in Creator Management at 960px; the creator is marked as required in a new content request. The only thing still reported is HeroUI's own hidden date input. The phase's simplify pass waits for Custom Requests |
| 2026-12-23 | 8 Phase 5, Custom Requests (Creator Portal) | `8c5b66f` | Brief and mockup for the first Queue page. **Awaits:** approval, and an answer on what Mark as complete does |
| 2026-12-23 | 8 Phase 6, Campaigns | `16f50bd` | Rebuilt on HeroUI as an Index: the viewer's unpaid campaigns by creator first, one creator's full list below, with search (new) and filters in the address. **New shared parts:** `hooks/useLiveQuery`, `hooks/useCampaignEntries` (all campaign and custom request writes), `components/campaign/*` (record drawer, new entry, transfer, archive), `components/fans/FanField`, `MoneyField`, `ClockField`, `TimezoneComboBox` (out of App settings). The shadcn fan picker and transfer dialog stay for the Creator Portal page. No API change. **Fixed:** loading and refused reads looked like an empty list; Archive says the old amounts do not come back. Verified in headless Chrome with mocked data: every section, record, save, bad amount, new campaign with known, new and wrong-platform fan, archive, refused archive, transfer, empty, failed reads, 960px. Not signed in |
| 2026-12-23 | 8 Phase 6, CA Custom Requests | `fba5083` | Rebuilt on the same parts: Needs info, own requests with overdue (new), one creator's full list. **The carousel is gone (F3)**; `components/ui/carousel.tsx` now has no user, and embla goes with it in Phase 10. An agent's own rejected request can be resubmitted from the full list too. No API change. Verified as above, plus resubmit, a new call with date and time, unarchive, search reaching archived. Both pages measured at 960 and 1440px (20 views): only HeroUI's own hidden date input reported |
| 2026-12-23 | 10 Phase 7, GoLogin window | `4c09f9f` | Rebuilt on HeroUI in its own frame; launch, session lock, close guard, Orbita gate and every permission check keep their logic. **New shared part:** `components/brand/PlatformMark`. No API change. **Fixed:** a failed read no longer says "0 profiles"; the close guard and the download screen can no longer cover each other. Verified in headless Chrome with a mocked desktop bridge and mocked data: gates, launch, failed proxy, stop, holder and release, launch confirm, search, folders, pins, delete and undo, every dialog, failed reads, close guard over an open dialog, download, `/` `j` `k`; contrast, overflow and text size measured at 900, 1100 and 1440px, nothing reported. **Not checked:** the real desktop window (launch, close guard, Orbita download) |
| 2026-12-23 | 11 Phase 8, front door, download, shared links, terms, raffle | `716ceef` | Rebuilt on HeroUI. Terms wording and `TERMS_VERSION` untouched; no route, token or middleware change. **Changed:** platform is a radio choice; a refused copy says so; the speed menu opens inside the player in full screen (not tested in full screen); Raffle Reset asks first. Verified in headless Chrome with mocked data at phone and desktop width; `tsc` and `eslint` clean |
| 2026-12-23 | 11 Phase 8, model application | `a5dce76` | Rebuilt on HeroUI. **New shared parts:** `components/public/{ActionBar,FormFields,NoticePage}`, `lib/celebrate`. **Fixed:** two photos finishing at the same moment could lose one. Payload, endpoints and limits unchanged. Whole flow run with a mocked server at 390 and 1200px |
| 2026-12-23 | 11 Phase 8, creator onboarding link | `97dea60` | Rebuilt on HeroUI. **Fixed:** the "choose yes or no" message was off screen on a phone; long names overflowed the pass. Autosave, token and question model unchanged. Every step run with a mocked server at 390 and 1280px |
| 2026-12-23 | 11 Phase 8, training | `e5cfbbb` | Rebuilt on HeroUI; both rooms share `RoomFrame`, every file goes in through `FileDrop`. `lib/publicSkin.ts` deleted. Clock, recorder, uploads, cookie and endpoints unchanged. Run with a mocked server and a fake screen share at 390 and 1360px: sign-in, screen check, start, upload fail and retry, T4 picks, T7, finish, time up, share stopped and resumed. **Not run:** a real screen share and recording against the API |
| 2026-12-23 | 11 Phase 8, polish | (none) | Public pages measured (overflow, unnamed controls, text under 12px, contrast). No change needed, so no commit |
| 2026-12-23 | 11 Phase 8, simplify pass | `a1dd7f5` | Done in one context, not with separate review agents. One reduced-motion helper; `/s` not-found uses `NoticePage` |
| 2026-12-23 | 6 Phase 2, fix | `994b368` | Fields showed through under the Settings save bar while scrolling |
| 2026-12-23 | Approvals | (none) | Built Shift Management and Growth Tracking approved. Creator Portal Custom Requests mockup approved; a completed request stays under Finished until someone dismisses it, wherever it was completed |
| 2026-12-23 | 5 Tracking service host | `8700dbc` | Switched on for the `admin` group (owner's commit) |
| 2026-12-23 | 9 Shell 1.2.0, fix | `3ab3053` | The loading and offline screens left a window-drag area over the page, so it got no clicks. **1.2.0 must include this** |
| 2026-12-23 | 8 Phase 5, Custom Requests (Creator Portal) | `073e80e` | Rebuilt as the first Queue: To decide, Follow up, full list. No API change. Run with mocked data at 960 and 1440px. **Fixed:** a refused table action no longer reports success. **Awaits:** approval of the built page |
| 2026-12-23 | 8 Phase 6, Shift Calendar | `3d9142d` | Rebuilt as a Schedule. **New shared parts:** `WeekNav`, `useMinuteClock`, `useCreatorsStatus`. No API change. Run with mocked data as editor and reader at 960 and 1440px, with edit and both load failures; `tsc` and `eslint` clean |
| 2026-12-23 | 8 Phase 5, Creator Earnings | `cf52c61` | Rebuilt as a Report. The parts the analytics and sales pages share (`analyticsUi`, `PeriodPicker`, `CreatorCombobox`, `SyncFreshness`) moved to HeroUI in place, so the unfinished pages already use them. Chart colours re-validated on the new surface. No API change. Run with mocked data at 960 and 1440px: figures, choosing a creator, both failures, empty |
| 2026-12-23 | 8 Phase 6, Chatter Analytics | `19416f9` | Page and agent report rebuilt as Reports. `SalesBoardRow` unchanged (rule 9k); no API change. Run with mocked data at 960 and 1440px as admin and agent, with an open shift, archive hours and a failure |
| 2026-12-23 | 8 Phase 6, Fan Analytics | `bb870eb` | Page, All fans and the fan report rebuilt. No API change. Run with mocked data at 960 and 1440px: agent and admin, empty, filtered to nothing, paging, failure, not found, handle only, rename saved and refused |
| 2026-12-23 | 8 Phase 6, My Salary | `71c0915` | Page and all of `components/salary` rebuilt; CA Admin and the CA Dashboard pick the parts up as they are. No API or engine change. **Pay check:** every figure on an open and a finalised made-up month is identical in the old and new build. Also run: empty, failed, filtered to nothing, one day, an edit refused, a removal accepted and refused, 960px. **Not run:** real data |
| 2026-12-23 | 8 Phase 6, CA Dashboard (not disputes) | `c872c20` | Page, time off, schedule, Full schedule and the leave request rebuilt; `ShiftCalendar` split into three files. No API change. Run with mocked data at 960 and 1440px: full, empty, each read failing, leave requested and refused, paid leave needing a reason, claim, withdraw, next week, month. **Waits:** the disputes column (Queue) |
| 2026-12-23 | 8 Phase 6, CA Admin shell and Rates | `f52da1a` | Page tabs and the Rates form rebuilt; the other tabs still draw their old panels inside. No API change; the body sent on save is the same six fields. Run with mocked data: load failure, problems, review, review refused, saved, save refused, discard, 960px |
| 2026-12-23 | 8 Phase 6, CA Admin Payroll | `2f6b328` | Roster, month close, agent detail, finalise and reopen rebuilt; `ConfirmDialog` gains a `size`. No API change. **Pay check:** every figure on the roster and one agent (open and finalised month, daily and sales) identical to the previous build, on made-up data. Run: load failure, empty, sort, close with one unticked, partial failure, refused, finalise, reopen, 960px |
| 2026-12-23 | 8 Phase 6, CA Admin Overview | `5b7b406` | Month figures, things to check, the agent × creator grid, profitability and creators by revenue rebuilt; reads through `useAnalytics`. No API change. **Pay check:** every figure identical to the previous build, on made-up data. Run: full, nothing to check, no sales, no agents, load failure, all creators shown, opening an agent, 1024px |
| 2026-12-23 | 8 Phase 6, CA Admin Sales | `454c88f` | Ledger, attention lines, bulk and single moves and the OnlyMonster mapping rebuilt; the page split into `components/ca-admin/sales/`. No API change; request bodies unchanged. **Pay check:** every row, figure and view count identical to the previous build, on made-up data. Run: load failure, empty, clean, no match, paging, focus and back, move and undo, bulk with a refusal, reassign done and refused, opening a claim, mapping and its failure, 1024px. **Waits:** the disputes feed and claim dialog (Queue) |
| 2026-12-23 | 8 Phases 5–6, polish of the pages since `2255d1e` (`/impeccable polish`) | `6661abe` | Every state of eleven pages measured in headless Chrome with mocked data (overflow, hidden controls, unnamed controls, text under 12px, contrast); detector clean. **Fixed:** red text used `--danger` (3.8:1) in 36 finished files, now the approved `text-danger-soft-foreground`, with a lint rule so it cannot return; creator chip names were 10–11px, now 12px; the Payroll roster hid Salary at 960px, now sticky. **Left:** small text in the dispute parts, which are rebuilt with the Queue pattern |
| 2026-12-23 | 8 Phases 5–6, simplify pass | `334a178` | Four review angles. **Shared:** `data-pin` in `globals.css` replaces hand-built sticky cells in five tables; one `LoadError`; `OptionSelect` and `MonthPicker` moved to `components/filters`, `Hint` to `components/Hint.tsx`; one `SOURCE_NAME`. **Fewer redraws:** the Sales ledger and Sales report tables no longer redraw per keystroke; a due date's deadline is worked out once; fan links no longer call the permissions API per table. **Simpler:** `ShiftCalendar` lost three props that repeated `view`. **Left for later:** one shared salary-tabs part, table density and header parts, one error-text helper, a guarded record drawer, no Insights request on the All fans tab, Payroll roster caching (risk of stale pay). Pay check repeated: identical. Build passes; 331 tests pass, the same 8 fail as before |
| 2026-12-23 | Plan reordered for release | `db70ef3` | **User's decision:** page redesigns wait until after the release; architecture and desktop work first. Three releases (web, desktop, switches) replace the old order. Custom Requests approved. Steps 4, 7 and 7a proposed as one desktop build (Q-16) |
| 2026-12-23 | Merge `main` | merge commit | The date-picker fix (`341796d`) had nothing left to apply to: the rebuilt pickers reach 2099. The branch now holds everything on `main` |
| 2026-12-23 | 5a Services in the host | `c99f930`, `cfe4427` | **Built:** notifications, snips and presence in the host, a shared ownership hook, tabs sharing dismissals, input and unsaved typing. **Also fixed:** turning off desktop alerts or sounds had no effect until a reload, or at all; a page reload during a screen recording told the shell to stop it. **Verified** by simulation, with the real broker and up to five pages and one host: one listener, banner, sound, ping and upload; a snip taken during a host restart is kept; the page takes over from a host that keeps crashing; sign-out leaves nothing running; an old shell and a switched-off service behave as before. **Not run:** the real desktop window, a signed-in session, a real recording |
| 2026-12-23 | 7a Sidebar in the shell | `2650e45` | **Built, switch off.** `electron/sidebar.js` with 18 tests, its view and native account menu, the web half (`useShellSidebar`), docs. Google Sans and both logos are now packaged with the shell, so the sidebar looks the same offline. Needs a new desktop build; nobody sees it until `SHELL_SIDEBAR` names them |
| 2026-12-23 | 9 Tabs, web half | `fed573b` | **Built, limit still 1.** `openPage` is the one way into a page for the sidebar, *Go to*, notifications and deep links; `SHELL_TABS` sets who may have tabs. Small shell addition before the 1.2.0 tag: an open tab can be moved to an exact address |
| 2026-12-23 | Simplify pass over 5a, 7a, 9 | `d19b13b` | One delivery path for sidebar clicks and addresses given to an open tab, one account-menu list, the sidebar's view made only when needed, the list sent only when it changes, tabs switching on what they depend on. **Left:** snip start and delete go through the host although main could do them; `useServiceOwner` and `useTrackingOwner` share a handshake (time tracking is too risky to touch before the release) |
| 2026-12-23 | 9 Tabs, page loading | (this commit) | **Built:** the boot animation plays once per launch; a new tab or a reload shows the frame's skeleton from the HTML, then the page's own. **Fixed:** a page with nothing left to load waited 20s for the loader's failsafe. Providers download together; the active-account check is shared by the tabs; the shift card and header timer no longer say "Clocked out" while loading. A new tab's background is the app's, not the splash's (needs the 1.2.0 build). **Measured** (production build, made-up user, 150ms per request): Settings in a new tab 20.7s before, 0.6s after; Tasks and Time Tracking 3.3s before, 0.7s after. **Not run:** the real desktop app signed in |
| 2026-12-23 | 7a Sidebar in the shell, fix | (this commit) | The sidebar stood beside the start-up animation. It now waits for `shellSidebar.reveal()`, sent when the cover lifts; reloads leave it standing. **1.2.0 must include this.** Run in the real shell against a stub page: hidden until the reveal, and of four saved tabs only the front one loaded |
| 2026-12-23 | 9 Tabs, limit of ten | (this commit) | **User's decision (D17):** at most ten tabs; opening another closes the one longest out of use, never the one showing, and one with a dialog open only as a last resort. The shell part **must be in 1.2.0**; the number is a web setting |
| 2026-12-23 | 4, 7, 7a Desktop shell, last parts for 1.2.0 | `f23e736` | **Built:** an update window that shows the download and install; the account menu drawn in the sidebar instead of a native one; the offline screen on the new theme. **1.2.0 must include these.** Shell tests (40) and broker tests (24) pass. **Not run:** a real update download, Windows |
| 2026-12-23 | 9 Tabs, shared requests | (this commit) | **Built:** the update policy, announcements and deployment id are asked once per machine at a clock-out, not once per tab, and the half-hourly deployment check once for all pages and the host. A failure is never shared, and answers are kept per person. 9 tests with ten simulated tabs; the other 8 failing tests are the ones noted before. **Not run:** the real desktop window |
| 2026-12-23 | Home polish (`/impeccable polish`) | — | **Fixed:** a failed tasks or pinned-resources load showed as empty ("Nothing outstanding", "No pinned resources yet") — each now says it failed, with Try again; the shift card was blank below the time when idle or paused — idle now says the timer resumes on return, paused links to Time Tracking. **Left (behaviour, user decision):** Resume and Clock Out on Home's shift card while paused. **Checks:** `tsc` and lint clean; headless Chromium harness with mocked hooks (scratch, never committed) at 1440 and 900px: working, paused, idle, clocked out, empty, failed. Not checked in the signed-in app |
| 2026-12-23 | 8 Phase 6, disputes (`/impeccable polish`) | (this commit) | **User's decision:** built before the release. The dashboard column, All disputes, New dispute, the record (now a drawer) and CA Admin's Moved by dispute rebuilt with the Queue pattern. No API change; request bodies unchanged. **Fixed:** New dispute kept showing the previous creator's sales, still pickable, while the next search ran; its latest day went stale in a window left open for days. **Run** with made-up data at 960 and 1440px: load failure, empty, loading, approve, a refused reject, overturn, un-transfer, search and submit. **Not done:** oldest first (the API returns newest first). **Not run:** the signed-in app, a production build |
| 2026-12-24 | Creator Mini App polish (`/impeccable polish`) | (this commit) | Within its existing look; the Phase 9 redesign is still to come. **Fixed:** the dialogs' Close button sat hidden under the sticky header; a failed load was headlined "all caught up"; dialogs lost the mono font and overflowed sideways on long words; a long fan name widened the page at tablet width; the completed row's recede animation never played; several targets were under 44px (Undo, View profile, View all, header buttons); 10–11px text is now 12px; Low priority contrast; the row arrow and the priority chip wrapped badly. Sign-in, listeners and writes unchanged. **Checks:** `tsc` clean; lint has one error, in code this pass did not change (`useCreatorWork.ts:175`); made-up data in a scratch copy at 320, 390, 768 and 1280px: loaded, empty, loading, failed, long text, done, undo, failed done. **Not run:** Telegram on iOS or Android, real sign-in, a production build |
| 2026-12-24 | Pre-merge audit and clean-up | (this commit) | Dead code only, no page changed. **Removed:** 21 unused shadcn files and 6 other dead files, 4 API routes nothing calls (`sentry-example-api`, `notifications/create`, `admin/seed`, `auth/google-url`), 28 unused images, 17 packages. Packages the app used without declaring are now in `package.json`. **Fixed:** nine out-of-date tests, stale docs. Lint: React Compiler advice is a warning, `require` is allowed in scripts. **Kept:** what is left of shadcn, Radix, Sonner and Tabler, still used by CA Admin Coverage, Model Submissions, the Mini App and the shared dialogs (Phase 10). **Checks:** `tsc`, lint (0 errors), 427 tests, production build. **Not run:** the Firestore rules tests (no Java on this machine), the signed-in app |
| 2026-12-24 | 9 and 10: last surfaces and removal of the old stack | `df66c7a` to the commit holding this row | **Rebuilt on HeroUI:** CA Admin Coverage, Model Submissions (queue then index), the creator Mini App, the update, stalled, offline, announcement, email-migration, input-monitoring and navigation pieces. **Removed:** `components/ui`, Radix, Sonner, Tabler, next-themes, tw-animate, the shadcn aliases and unused global CSS; the lint guard now covers every UI file. **Fixed:** toasts did not show in the GoLogin window or on public pages, because the only region was inside the frame; the Coverage leave day used UTC; a failed leave queue or application record looked empty. **Checks:** `tsc` and lint clean, 427 tests, production build; screenshots with made-up data. **Not run:** Telegram on iOS or Android, a signed-in app, Windows, Firestore rules tests |
