# REDESIGN.md — Bluu v2.0

**Status:** requirements gathering (iteration 8). This document grows by iteration: each iteration appends requirements and records decisions. Nothing here is built yet.
**Related:** [`DESIGN.md`](DESIGN.md) (visual system of record, to be revised alongside this), [`documentation/electron.md`](documentation/electron.md) (the shell this redesign changes).

---

## 0. Overall goal

Bluu becomes **v2.0**: a major release whose focus is the move from an internal tool to a **better SaaS product on an industry-grade architecture**.

What "industry-grade" has to mean in practice is not yet decided. Candidate areas, each to be pinned down by a requirement in a later iteration:

- Shell and navigation (§1)
- Time tracking owned by the shell (§2)
- Visual language and component library (§3)
- Information architecture: the app frame and page patterns (§4)
- Data, auth and tenancy boundaries
- Observability, release and update mechanics

Until a requirement exists for one of these, it is a candidate and not a commitment.

**Standing constraints that every requirement is checked against** (they come from [`CLAUDE.md`](CLAUDE.md), and the redesign does not suspend them):

- Electron changes ship as a **new build in two pushes** (rule 14). The renderer must keep working on shells that predate the change, so every new native API is feature-detected.
- The renderer a user runs may be **weeks old** (rule 9c). Nothing new may depend on a compiled-in constant.
- **Exactly one time-tracking engine runs per machine.** Today that is the main window's page; under §2 it is an engine the shell owns. Nothing in the redesign may start a second one.
- UI is built from **HeroUI** components on the §3 theme. Pages that have not been migrated yet stay on `src/components/ui`, and no page mixes the two.

---

## 1. Requirement: the desktop shell gets an embed bar

### 1.1 Statement

> Bluu's Electron shell should have an **embed bar at the top** showing **pages as tabs**, with controls to **navigate back / forward** and to **reload** the page. On the **right-hand side** it shows the **app version**.

### 1.2 Reference

The reference is the OnlyMonster desktop browser (screenshot attached to the request; a different product, used for layout only). One row of window chrome contains, left to right:

| Zone | Contents in the reference |
|---|---|
| Window controls | The native traffic lights, sitting in the bar rather than above it |
| Navigation | Back, forward, reload |
| Tabs | One tab per open page: icon, title, a close button on the active tab, and a `+` after the last tab. The active tab is raised and outlined; inactive tabs sit flat |
| Status (far right) | The app version (`3.119.0`), then a utility icon |

Below the bar the page begins with its own sidebar and content. **The bar is shell chrome and the sidebar is app chrome; they coexist.** Bluu keeps its sidebar.

What is taken from the reference: the single-row layout, the control order, tabs-as-pages, version on the right. What is **not** taken: its branding, its icons and its palette. Bluu's bar is drawn in Bluu's own visual language (§1.6).

### 1.3 Behaviour

**Controls**

- **Back / Forward** step through the active tab's history. Each is disabled when there is nothing in that direction.
- **Reload** reloads the active tab. It must work mid-shift: a reload never ends a time-tracking session, because the session survives a page load. The `NavigationWatchdog` already reloads mid-shift for the same reason.
- Keyboard: `Cmd/Ctrl+[` and `Cmd/Ctrl+]` for back/forward, `Cmd/Ctrl+R` for reload, `Cmd/Ctrl+T` / `Cmd/Ctrl+W` for new/close tab. Final bindings to be confirmed in a later iteration.

**Tabs**

- Each tab is a **page** (a route), titled with the page name and carrying that page's icon.
- Exactly one tab is active. Selecting a tab shows it. Closing the active tab activates its neighbour. The last tab cannot be closed (or closing it replaces it with Home); to be decided (§1.7).
- The tab strip scrolls or compresses when it overflows; tabs never wrap onto a second row.

**Version**

- Shows the installed shell version (the value `app.getVersion()` already returns over `app:getVersion`), in the same quiet style as the reference.
- It is the **shell** version, not the web app's. The web app deploys continuously and has no version number.

### 1.4 Where the bar lives — the decision this requirement turns on

A bar that survives page loads, the loading splash, and the offline screen cannot be drawn by the page it is controlling. Two ways to build it:

| | A. Native bar (recommended) | B. Renderer-drawn bar |
|---|---|---|
| What it is | A local HTML page (`electron/shell-bar.html`) in its own view above the app view, with its own preload | A React component inside the Next.js app |
| Needs a new Electron build | **Yes** — rule 14's two-push release | No — a plain Vercel deploy |
| Survives `loading.html` / `offline.html` / a crashed renderer | **Yes** — it is not the page that failed | No — it disappears with the page. Back and Reload are exactly the controls needed when the page has failed |
| Controls the page's history | Directly (`webContents.navigationHistory`) | Only through IPC back into main |
| Reaches users on old shells | No — they have no bar until they update (acceptable: they keep today's UI) | Yes, **and** it would then double up with whatever native chrome exists |
| Matches the reference | Yes | Approximately |

**Proposal: A.** The bar is shell chrome, so it belongs to the shell. The renderer keeps *policy* (what a tab is called, which route opens), and the shell keeps *capability* (history, reload, the view). That is the split `electron.md` already prescribes.

Consequences of A, to be designed in the iteration that builds it:

- The main window gains a second view. Today the main window is one `webContents` with a native title bar; the bar needs a top-level view arrangement (a `BaseWindow` with two `WebContentsView`s, or an equivalent), and every existing handler that resolves its target with `BrowserWindow.fromWebContents(event.sender)` needs re-checking, because the sender may now be the bar or the app view.
- The 90% content zoom (`setZoomFactor(0.9)`) applies to the **app view only**. The bar is sized in fixed pixels so it does not shrink.
- Window sizing (`1430×870` default, `1024×720` floor, the work-area clamp) is expressed in outer size and keeps working, but the content area is now the window minus the bar height.
- macOS traffic lights move into the bar (`titleBarStyle: 'hidden'` with a traffic-light position). **Windows** needs its own decision: a custom frame with `titleBarOverlay` so the caption buttons sit in the bar. The two platforms must be specified separately.
- The bar's own page is **local and sandboxed**, with a preload exposing only what it needs (tab list in, tab actions out, no URL strings it can navigate to). It never loads remote content.

### 1.5 The constraint that shapes "pages as tabs"

**Only one page may run time tracking.** `TimeTrackingProvider` owns the session log, idle detection, screenshot scheduling and the clock-out flush, and it currently lives inside the app page. If every tab were a full copy of the app, each would run its own tracker against the same session: duplicate screenshots, duplicate heartbeats, and several writers on one event log.

**§2 removes this constraint by moving the tracker out of the tabs.** Once the shell owns the engine, every tab is an equal view of the same clock. There is no "primary tab": any tab can be closed, reloaded or crash without touching the session.

**§2 is therefore a prerequisite.** It ships and is proven before a second app tab can be opened. The bar itself (back, forward, reload, version, a single tab) does not depend on it.

### 1.6 Visual treatment

- The bar follows the HeroUI theme in §3.4: its palette, typography and surfaces, not the reference's. It uses the bundled HeroUI stylesheet (§3.9).
- One row, fixed height, the same height on both platforms.
- Active tab is distinguished by surface and outline, not by colour alone (accessibility).
- The bar is draggable in empty space so it still moves the window, and tabs and controls are the only non-drag regions.
- The version is low-emphasis text, never a button, and never wraps.
- `DESIGN.md` is to be updated in the same change that introduces the bar, since it becomes a new surface in the visual language.

### 1.7 Open questions

1. **Tabs per page, or a single view?** One webContents per tab, or one webContents with client-side tabs. §2 makes the first safe for time tracking; what remains is memory per tab against keeping each tab's live state and scroll position.
2. **What opens a tab?** Does a sidebar click navigate the current tab or open a new one? Does a notification action, a shared link, or a deep link open a new tab? Middle-click and Cmd/Ctrl-click are the usual answer for "new tab".
3. **Which pages can be tabs at all?** With §2 in place, time tracking no longer limits this. Is there any other reason to exclude a page?
4. **Persistence.** Are open tabs restored on relaunch? Reopening a closed tab?
5. **The last tab.** Can the user close it? What is shown with no tabs?
6. **The login and onboarding screens.** The login window is fixed-size and un-resizable. Is the bar shown there, shown with controls disabled, or hidden until sign-in?
7. **Satellites.** OF Manager and GoLogin are separate windows today. Do they stay separate windows, become tabs, or both (pop-out)?
8. **Windows chrome.** Custom frame with `titleBarOverlay`, or keep the native frame and put the bar beneath it?
9. **Overflow.** Scroll arrows, shrinking tabs, or a tab-list menu?
10. **Tab titles.** ~~Where does each page's title come from?~~ **Answered in §4.3:** a route list the renderer owns.

### 1.8 Delivery notes

- **Rule 14 applies.** Because the bar needs a native build, ship it in the two-push order: push the code with `appUpdateConfig.ts` entries still `null`, tag, **wait for both release builds**, verify the release, and only then arm the config.
- **Feature-detect everything.** The renderer must not assume the bar exists. On a shell without it, the app behaves as today.
- **Docs.** [`documentation/electron.md`](documentation/electron.md) (Files, IPC surface, window sizing, multi-window) and `DESIGN.md` both become inaccurate on delivery and are updated in the same change (rule 11).
- A new IPC surface means new rows in the `electron.md` IPC table and new optional entries in [`src/types/electron.d.ts`](src/types/electron.d.ts).

### 1.9 Acceptance criteria (draft)

- A top bar is present on the main window on macOS and Windows, containing back, forward, reload, a tab strip and the shell version.
- Back and forward reflect the active tab's real history and are disabled at the ends.
- Reload reloads the active tab and does not end a running time-tracking session.
- The bar stays visible and usable when the app page is on the loading splash, the offline screen, or has crashed.
- There is never more than one time-tracking engine, whatever tabs are open (§2.9).
- On a shell older than the bar, the app loads and behaves exactly as before.
- The version shown equals `app.getVersion()` of the running shell.

---

## 2. Requirement: time tracking owned by the shell

### 2.1 Statement

> Time tracking is routed through the Electron shell itself, so that it is **independent of any session, tab or window**.

In practice: a user clocks in once, and the session carries on whatever happens to the pages. Opening, closing, reloading or crashing a tab never affects it, and every tab shows the same clock.

### 2.2 Where it lives today

| Part | Owner today |
|---|---|
| Idle time, input monitoring, 5-second activity samples, screen capture, power and lock events, sleep blocker, tray / HUD timer | **Shell** (`electron/main.js`) |
| Session state, event log, idle decisions, screenshot schedule and upload, heartbeat, breaks, clock-out flush | **The app page** (`TimeTrackingContext.tsx`, about 1,700 lines) |
| Final hours: evidence rules, totals, the ledger write | **Server** (`/stop`, `/upload-log`) |

The shell already does the sensing and the server already does the pay arithmetic. **Only the middle row has to move.** It depends on three things a page has and the shell's main process does not: the Firebase sign-in, the event log in IndexedDB, and policy that updates with every Vercel deploy.

### 2.3 Options

| | A. Engine in the main process | B. Hidden engine window owned by the shell (recommended) |
|---|---|---|
| What it is | The tracker rewritten as Node code in `electron/` | A hidden window, created and supervised by the shell, that loads a UI-less route and runs today's tracker |
| Independent of tabs | Yes | Yes |
| Survives an engine crash | An engine crash takes the whole app down | The shell restarts the engine and tells it which session to resume |
| Sign-in | Needs a way to obtain and refresh tokens outside Firebase's client | Shares the app's sign-in (same origin), as OF Manager and GoLogin already do |
| Event log | Must migrate from IndexedDB to disk | Same IndexedDB log, no migration |
| Fixing a tracking bug | New native build, installed only when each user updates | Vercel deploy, picked up at the next engine reload |
| Older shells | Two implementations of the same rules, kept in step by hand | One implementation, mounted in one of two places |
| Cost | A rewrite of the most bug-sensitive subsystem | One extra background renderer process |

**Recommendation: B.** The shell owns the engine's *lifetime and uniqueness*, which is what independence requires. The *rules* stay in web code, where they can be corrected the same day. This matters because hours feed pay, and `electron.md` already sets this split: capability in the shell, policy in the renderer.

The trade-off is that the engine's code is still served from Vercel, so a cold start with no network cannot start it. That is no worse than today, since clocking in already needs the server. If tracking must one day work from a cold offline start, A can replace B behind the same interface (§2.5) without changing any tab.

### 2.4 Design

```
 Tab 1   Tab 2   OF Manager …          views: show the clock, send commands
    \      |      /
     ▼     ▼     ▼
   Electron main process               broker: one engine, last known state,
     ▲            │                    command routing, crash restart, quit hold
     │ state      │ commands, power events
     │            ▼
   Hidden engine window (/shell/tracker)
     the only writer of the event log ──► existing /api/time-tracking/* routes
```

**Engine (hidden window).**
- Loads a new route with its own minimal layout: sign-in, user settings and the tracker. No sidebar, notifications or onboarding.
- Uses a hidden `BrowserWindow` with `backgroundThrottling: false`. The macOS app already tracks this way when its window is closed to the dock.
- It is the only thing that writes the event log.

**Broker (main process).**
- Creates the engine when a signed-in page asks for it, and destroys it after sign-out.
- **Decides which engine runs, not the page.** On load, a page asks the broker first. If an engine is alive the page uses it, whatever the rollout switch says. The choice is held here until the next clock-out, so a page reloaded mid-shift cannot start a second tracker.
- Keeps the last published state, so a new tab shows the right clock at once.
- Accepts state **only from the engine's own window**, and commands only from Bluu app tabs. Satellites are read-only, because OF Manager renders content supplied by fans.
- Sends power, lock and window-focus events to the engine. While the engine is restarting it holds them, with their original timestamps, and then delivers them.
- Feeds the tray / HUD timer from the engine's state.

**Views (tabs).**
- `useTimeTrackingContext()` keeps its current shape, so its consumers do not change. Behind it, a thin provider reads state from the broker and forwards commands.
- The engine publishes an **anchor** (a base value and the moment it was true), not a number every second. Each view derives its own clock, as the tray timer does today.
- Messages the tracker shows as toasts become events that the active tab displays.
- Some effects reach only the window they happen in, so each view repeats them when the state changes: clearing the timesheet cache (held per window) and the clocked-out event that brings back the update prompt.
- Screenshot notifications are sent on behalf of the main window. Otherwise, clicking one would open the hidden engine window.

### 2.5 The interface

| Channel | Direction | Purpose |
|---|---|---|
| `tracker.start()` | Tab → shell | Ask which engine to use, passing the rollout switch. Starts the shell engine if allowed, and always returns the one already running |
| `tracker.getState()` / `onState()` | Shell → views | State, session id, anchor, break figures, break restrictions, loading flags |
| `tracker.command(name)` | Tab → engine | Clock in, clock out, pause, resume, start / end break, soft clock-out. Resolves when the engine has finished |
| `tracker.onNotice()` | Shell → active tab | Messages for the user |
| `trackerHost.*` | Engine ↔ shell | Claim ownership, publish state, receive commands and power events. Rejected from any other window |

Commands run one at a time and are safe to repeat. Two tabs pressing Clock Out produce one clock-out.

### 2.6 Lifecycle

| Event | Behaviour |
|---|---|
| Tab reloads, closes or crashes | Nothing happens to the session. Today a page crash also removes the tray timer; it no longer will |
| Engine crashes | The shell restarts it and passes the session id it was running, so it resumes from the log even during a break. The 15-minute freshness rule applies only when the whole app restarted |
| Engine keeps crashing | After the existing limit of 3 restarts in 60 seconds, tabs show that tracking has stopped, with a Retry button. It must never fail silently |
| Network down while the engine restarts | The log is safe on disk, but nothing is tracked until the page loads again. The shell keeps retrying, holds power events, and tabs show the interruption |
| New deployment | Tabs may reload at any time. The engine reloads only while clocked out |
| Sleep, wake, lock | Same rules as today, sent straight to the engine. It has no visible page, so the checks now triggered by page focus are triggered by the shell |
| Quit, or installing an update | The shell waits for the **engine** to flush, with today's time limits (4s and 10s) |
| Sign-out, or displaced by another device | The engine detects displacement itself, since it may be the only page open. In both cases the soft clock-out **finishes before anything signs out**. Sign-in is shared, so signing out first would leave the engine unable to close the session |
| Windows: main window closed | The hidden window must not keep the app alive. The shell destroys it explicitly after the flush. It is also left out of the satellite limit and of messages sent to every window |

### 2.7 What does not change

- **API routes, Firestore, rules and indexes.** The engine calls the same endpoints with the same payloads.
- **How hours are calculated.** The server still applies the evidence rule and computes totals.
- **The tracking invariants in [`time-tracking.md`](documentation/time-tracking.md):** no state change waits on the network (§3c), return from idle within 5 seconds (§3e), a gap is trimmed only when sleep is confirmed, and an activity score that cannot be measured is `null`, never `0`.
- **Per-device sessions.** The rules for clocking in on a second machine stay as they are.

### 2.8 Rollout

1. **Prepare (web only).** Split the provider into an engine and a view behind the same hook, both still in one page. No visible change.
   - Fix a weakness in the event log first: `appendEvent` reads and writes in two separate transactions, so two appends at the same moment can lose one. It should be a single transaction.
2. **Shell build.** Add the broker, the hidden window and the interface. It does nothing until a page calls `tracker.start()`, so it is safe to install early. Released in two pushes (rule 14).
3. **Enable by cohort.** One user, then one group, then everyone. The switch is **read over HTTP** (rule 9c), and turning it off takes effect at each user's next clock-out, so nobody changes engine mid-shift.
4. **Allow a second tab (§1)** once the engine has run fleet-wide without problems.
5. **Remove the in-page engine** once no older shell remains.

| Shell | Page | Which engine runs |
|---|---|---|
| Old | Any | In-page, as today |
| New | Old (web rollback) | In-page. **Unsafe if a shell engine is already running**; see below |
| New | New, switch off | In-page, unless a shell engine is already running |
| New | New, switch on | Shell-owned. The page does not mount its own |

**Rollback rule.** A page from before step 1 does not know to ask the broker, so it would resume the same session alongside a running shell engine. From step 3 on, turn the switch off and let users clock out before rolling the web app back past step 1; otherwise fix forward. As a backstop, the shell refuses screenshot capture to any other window while its engine is running.

**No parallel shadow run is proposed.** A shadow engine would need its own session and log, and would double the screenshots. The rules are the same code in both modes, so the risk is in lifecycle, which a small cohort tests directly.

### 2.9 Acceptance criteria (draft)

- With several tabs open, there is one heartbeat, one screenshot schedule and one event log.
- Closing, reloading or crashing any tab, including the last, leaves the session running and its hours unchanged.
- Turning the switch off and reloading a tab mid-shift does not start a second engine.
- Killing the engine process mid-shift, and again mid-break, resumes the same session with no lost events.
- Every tab and the tray timer show the same time.
- Clock-out completes on quit, update install, sign-out and displacement.
- Idle, sleep and activity results match the in-page engine for the same input.
- On an older shell, tracking behaves exactly as it does now.

### 2.10 To verify before building

1. That timers keep full speed in a window that is **never shown**. The macOS precedent is a window that was shown and then hidden. Test on both platforms, including overnight.
2. Memory and CPU cost of the extra process on the lowest-spec staff machine.
3. That a sign-out in one tab reaches the engine promptly, and that the engine refreshes its own sign-in over a full shift.

### 2.11 Open questions

1. Should tracking ever be able to start **offline**? It cannot today. A yes is the main argument for option A.
2. If the last tab is closed on Windows, does the app quit and clock out as it does now, or keep tracking in the tray?
3. Should satellites gain clock controls, or stay read-only?

### 2.12 Side benefits

- **Smoother navigation.** The once-a-second React update that can interrupt sidebar navigation (`CLAUDE.md`, app-shell known issue 2) goes away if views write the clock directly to the page instead of through React state.
- **Fresher tabs.** `DeploymentRefresher` avoids reloading mid-shift to protect the session. Once tabs hold no session, it can update them sooner, subject to not losing unsaved input.

---

## 3. Requirement: HeroUI replaces shadcn, and every interface is redesigned

### 3.1 Statement

> The web app's primary UI library moves from **shadcn to HeroUI**. Every interface is overhauled in phases. HeroUI's [Design Principles](https://heroui.com/en/docs/react/getting-started/design-principles) are followed strictly, custom-made components are reduced as far as possible, and the current design is treated as an **anti-pattern**: screens are redesigned, not re-skinned.

**Scope decisions (2026-12-21):**

- **Dark mode only, for now.** No light mode is built or switched on (§3.12). The contrast changes in §3.4 are approved.
- **Icons: Lucide only.** Tabler is removed. Each page moves its Tabler icons to Lucide when it is redesigned, and the package goes in Phase 10. HeroUI's own demos use another icon set (Gravity UI), which is not installed and not used here.
- **HeroUI Pro is not used.** Everything is built from the free `@heroui/react` library.
- **Public pages are included** and use the same theme as the rest of the app.
- **The Creator Mini App (`/creator`) is included**, as its own phase (Phase 9), because it is the last user of shadcn and Radix.

What follows from "redesigned, not re-skinned":

- **No compatibility layer.** We do not rebuild shadcn's `Button` or `Dialog` API on top of HeroUI. That would keep every current layout and only change its paint.
- **The unit of work is a page**, not a component. Each page is redesigned from the job it does, then built with HeroUI, including its dialogs, menus and empty states.
- **Current screens are evidence of what users need, not of how it should look.** Behaviour, permissions and data rules carry over. Layout, styling and component structure do not.

### 3.2 Starting point

Measured on 2026-12-21 in `src/app` and `src/components`, excluding `components/ui` unless stated:

| | Count | Why it matters |
|---|---|---|
| shadcn component files | 49 | 9 have no importers and can be deleted at once |
| Files importing shadcn `Button` | 207 | The most used component; next are Skeleton (99), Input (65), Dialog (61) |
| Hard-coded palette classes (`text-zinc-400`, `bg-blue-500/10`) | 3,062 in 256 files | They ignore the theme, so changing the CSS alone does not restyle the app |
| White / black overlay classes (`bg-white/5`) | 1,437 in 238 files | They only work on a dark background |
| Hex colours | 254 in 92 files | Same problem |
| Raw `<button>` / `<input>` / `<table>` | 243 / 83 / 23 | Custom controls that HeroUI should replace |
| `onClick` / `asChild` | 956 / 170 | HeroUI uses `onPress`, and most parts take `render` instead of `asChild` (§3.7) |

HeroUI **3.2.9** is the current release and is already in `src/package.json` (uncommitted). It needs React 19 and Tailwind 4, which the app has. It needs no provider, and styling is plain CSS variables.

This is a **web-only change**: it ships through Vercel, with no Electron build. The one exception is the shell's own local pages (§3.9).

### 3.3 The design principles, as rules

| HeroUI principle | Rule in Bluu |
|---|---|
| 1. Semantic intent over visual style | One `primary` action per context. `secondary` for alternatives, `tertiary` for cancel or dismiss, `danger` for destructive. Never choose a variant for its colour |
| 2. Accessibility as foundation | WCAG 2.1 AA. Every icon-only button has an `aria-label`. Focus, keyboard and ARIA behaviour is never overridden |
| 3. Composition over configuration | Build from HeroUI's compound parts (`Card.Header`, `Modal.Body`). No wrapper that hides them behind a long prop list |
| 4. Progressive disclosure | Start with the fewest props. Applied to screens too: the main task first, detail in a Drawer, Disclosure or tab. |
| 5. Predictable behaviour | Standard `sm` / `md` / `lg` sizes and variants only. The same job uses the same component on every page |
| 6. Type safety first | Use HeroUI's exported prop types. No `any` and no re-declared props |
| 7. Separation of styles and logic | Style a `next/link` with `buttonVariants` / `linkVariants` instead of making a custom link button |
| 8. Developer experience | Install the HeroUI agent skill or MCP server in the project, so code is written from the docs of the installed version |
| 9. Complete customization | Customise through **theme variables**. A global `.button {}` override needs a recorded reason. `className` is for layout, not for colour, radius or type |
| 10. Open and extensible | Extend with `tv({ extend: … })`, and only once a second page needs the result |

**If the principles page and a component's API page disagree, follow the API page.** For example, the principles page shows `<Chip variant="success">`, but the Chip API takes `color="success"` and uses `variant` for emphasis.

**Order of preference when building anything:**

1. A HeroUI component as it ships.
2. Several HeroUI components composed in the page.
3. A shared composition, once two pages need it.
4. A custom component, only if HeroUI has nothing for the job. It is built from HeroUI tokens and React Aria, and listed in the register (§3.6) with its reason.

### 3.4 Theme

The CSS below is the theme's source of truth. It goes in `globals.css` after `@import "@heroui/styles"`, outside any `@layer`, so that it overrides HeroUI's defaults.

```css
:root,
.light,
.default,
[data-theme="light"],
[data-theme="default"] {
  /* Theme Colors (Light Mode) */
  --accent: oklch(68.97% 0.1230 241.02);
  --accent-foreground: oklch(15% 0.0246 241.02);
  --background: oklch(97.02% 0.0135 241.02);
  --border: oklch(90.00% 0.0135 241.02);
  --danger: oklch(65.32% 0.2391 24.20);
  --danger-foreground: oklch(99.11% 0 0);
  --default: oklch(94.00% 0.0135 241.02);
  --default-foreground: oklch(21.03% 0.0059 241.02);
  --field-background: oklch(100.00% 0.0067 241.02);
  --field-border: transparent;
  --field-foreground: oklch(21.03% 0.0135 241.02);
  --field-placeholder: oklch(55.17% 0.0270 241.02);
  --focus: oklch(68.97% 0.1230 241.02);
  --foreground: oklch(21.03% 0.0135 241.02);
  --muted: oklch(55.17% 0.0270 241.02);
  --overlay: oklch(100.00% 0.0040 241.02);
  --overlay-foreground: oklch(21.03% 0.0135 241.02);
  --scrollbar: oklch(87.10% 0.0135 241.02);
  --segment: oklch(100.00% 0.0135 241.02);
  --segment-foreground: oklch(21.03% 0.0135 241.02);
  --separator: oklch(92.00% 0.0135 241.02);
  --success: oklch(73.29% 0.1987 149.27);
  --success-foreground: oklch(21.03% 0.0059 149.27);
  --surface: oklch(100.00% 0.0067 241.02);
  --surface-foreground: oklch(21.03% 0.0135 241.02);
  --surface-secondary: oklch(95.24% 0.0108 241.02);
  --surface-secondary-foreground: oklch(21.03% 0.0135 241.02);
  --surface-tertiary: oklch(93.73% 0.0108 241.02);
  --surface-tertiary-foreground: oklch(21.03% 0.0135 241.02);
  --warning: oklch(78.19% 0.1628 70.79);
  --warning-foreground: oklch(21.03% 0.0059 70.79);

  /* Border Radius */
  --radius: 0.5rem;
  --field-radius: 0.5rem;

  /* Font Family */
  /* Make sure to load Inter font in your app */
  --font-sans: var(--font-inter);
}

.dark,
[data-theme="dark"] {
  color-scheme: dark;
  /* Theme Colors (Dark Mode) */
  --accent: oklch(68.97% 0.1230 241.02);
  --accent-foreground: oklch(15% 0.0246 241.02);
  --background: oklch(12.00% 0.0135 241.02);
  --border: oklch(28.00% 0.0135 241.02);
  --danger: oklch(59.40% 0.2020 23.09);
  --danger-foreground: oklch(99.11% 0 0);
  --default: oklch(27.40% 0.0135 241.02);
  --default-foreground: oklch(99.11% 0 0);
  --field-background: oklch(21.03% 0.0270 241.02);
  --field-border: transparent;
  --field-foreground: oklch(99.11% 0.0135 241.02);
  --field-placeholder: oklch(70.50% 0.0270 241.02);
  --focus: oklch(68.97% 0.1230 241.02);
  --foreground: oklch(99.11% 0.0135 241.02);
  --muted: oklch(70.50% 0.0270 241.02);
  --overlay: oklch(21.03% 0.0270 241.02);
  --overlay-foreground: oklch(99.11% 0.0135 241.02);
  --scrollbar: oklch(70.50% 0.0135 241.02);
  --segment: oklch(39.64% 0.0135 241.02);
  --segment-foreground: oklch(99.11% 0.0135 241.02);
  --separator: oklch(25.00% 0.0135 241.02);
  --success: oklch(73.29% 0.1987 149.27);
  --success-foreground: oklch(21.03% 0.0059 149.27);
  --surface: oklch(21.03% 0.0270 241.02);
  --surface-foreground: oklch(99.11% 0.0135 241.02);
  --surface-secondary: oklch(25.70% 0.0203 241.02);
  --surface-secondary-foreground: oklch(99.11% 0.0135 241.02);
  --surface-tertiary: oklch(27.21% 0.0203 241.02);
  --surface-tertiary-foreground: oklch(99.11% 0.0135 241.02);
  --warning: oklch(82.03% 0.1425 74.80);
  --warning-foreground: oklch(21.03% 0.0059 74.80);
}
```

**Contrast changes (approved 2026-12-21).** Some pairs in the supplied theme measure below AA, which principle 2 requires. These changes are approved. Rows marked *light* are recorded for when light mode is built (§3.12) and are not applied now:

| Token | Measured | Needs | Change |
|---|---|---|---|
| `--danger` (light), under button text | 3.55:1 | 4.5 | *Light:* lightness 65.32% → **59%** |
| `--danger` (dark), under button text | 4.36:1 | 4.5 | Lightness 59.40% → **58.5%** |
| `--danger` **as text**: field errors, required marks, destructive menu items | 3.95:1 on a dark surface, 3.62:1 on a light one | 4.5 | Point those few HeroUI styles at `--danger-soft-foreground` (at least 5.1:1 in both modes with the changes above) |
| `--muted` (light), as text | 4.41:1 on the background, 3.99:1 on `--surface-tertiary` | 4.5 | *Light:* lightness 55.17% → **52%** |
| `--focus` (light), the focus ring | 2.51:1 on the background | 3.0 | *Light:* lightness 68.97% → **61.5%** |
| Accent text on a soft accent chip (light) | 4.22:1 | 4.5 | *Light:* darken `--accent-soft-foreground` slightly |

The dark-mode changes apply in Phase 0. Dark mode is otherwise sound: body text 17:1 and muted text 6.8:1 on a surface, and 7.2:1 for button text on the accent. When light mode is built, `--accent`, `--success` and `--warning` are **fill colours only** there (at most 2.7:1 as text). Coloured text uses HeroUI's `*-soft-foreground` tokens.

**Notes on using the theme:**

- **Inter must be loaded** with `next/font` as `--font-inter`, set on `<html>`. It replaces Google Sans, and self-hosting removes a third-party request at start-up. The existing `--font-sans` line in `@theme inline` must be removed, or it wins.
- **Set `--scrollbar-thumb` to the same value as `--scrollbar`.** Page scrollbars read `--scrollbar`, but tables, menus and drawers read `--scrollbar-thumb`, so otherwise the two differ.
- **Do not add a `border` to a Card or field.** HeroUI 3.2.9 already draws a 1px edge in the shadow, so a border shows twice.
- **Fields inside a Card use `variant="secondary"`.** In dark mode the field and surface colours are identical.
- **Tooltips wait 1.5 seconds by default.** Set `--tooltip-delay` once in the theme.

### 3.5 Running both libraries during the migration

shadcn and HeroUI use **the same variable names for different things**, so they cannot simply be loaded together:

| Name | In shadcn | In HeroUI | If ignored |
|---|---|---|---|
| `--accent` | Neutral hover grey | Brand blue | Every menu and list hover on old pages turns blue |
| `--muted` | Background grey | Text colour | Old muted panels become mid-grey blocks |
| `--radius` | 10px | 8px | Old corners change by about 2px (acceptable) |

**Approach: HeroUI's names win from day one, and old code moves onto them in one mechanical commit.**

- Rename the colliding classes everywhere, including in `components/ui`: `bg-accent` and `bg-muted` → `bg-default`, `text-accent-foreground` → `text-default-foreground`, `text-muted-foreground` → `text-muted`. In dark mode shadcn's grey and HeroUI's `--default` have the same lightness, so old pages barely change.
- Point the shadcn-only names at HeroUI tokens until they are deleted: `--card` → `--surface`, `--popover` → `--overlay`, `--primary` → `--accent`, `--secondary` → `--default`, `--destructive` → `--danger`, `--ring` → `--focus`, `--muted-foreground` → `--muted`, `--input` → `--border`. One visible change: today's near-white primary buttons become blue.
- **Remove the old unlayered rules in `globals.css`.** Unlayered CSS beats HeroUI's layered component styles. The old `:root` and `.dark` blocks can override the new theme. The shadcn `@theme inline` block redefines the colour names and the radius scale. The global `button, a, input { transition… }` rule would disable HeroUI's press animation.
- **IDs change typeface.** `font-mono` is mapped to Google Sans today. Once that mapping goes, codes such as CR0001 use a real monospace font.

**Rules while both exist:**

- A file imports from HeroUI **or** from `components/ui`, never both.
- **Overlays on one page move together.** Radix and React Aria each trap focus and block outside clicks. A HeroUI Select inside a Radix Dialog is expected to misbehave; Phase 0 tests this.
- A lint rule blocks `components/ui`, hex colours and palette classes in finished folders, so they cannot slip back.

### 3.6 Component mapping

| Today | HeroUI | Note |
|---|---|---|
| Button, Toggle, ToggleGroup | Button, ButtonGroup, CloseButton, ToggleButton, ToggleButtonGroup | |
| **Badge** | **Chip** | HeroUI's *Badge* is a count or dot pinned to another element |
| Dialog / AlertDialog | Modal / AlertDialog | |
| Sheet, Drawer | Drawer; Sheet for swipeable mobile panels | |
| DropdownMenu | Dropdown | |
| Command + Popover pickers | ComboBox or Autocomplete | Replaces most hand-built pickers, including people, creators and fans |
| Input, Textarea, Label, Form | TextField, TextArea, NumberField, SearchField, InputGroup, Fieldset, Form, FieldError | Validation messages come from the field, not custom text |
| Select, Checkbox, RadioGroup, Switch, Slider | Same names | |
| Calendar | Calendar, DatePicker, DateRangePicker, TimeField | See the timezone rule in §3.7 |
| Table, Pagination | Table (sorting, selection, expandable rows, virtualization), Pagination | Replaces the 23 raw tables |
| Accordion, Collapsible | Accordion, Disclosure | |
| Tabs, Breadcrumb, Separator, Tooltip, Popover, Skeleton, Alert, Card, Avatar | Same names (Breadcrumbs) | Creators and staff keep one shared avatar component each |
| Progress, Loader | ProgressBar, ProgressCircle, Meter, Spinner | |
| Sonner (108 files) | Toast | `toast.error` → `toast.danger` |
| Hand-written headings and text sizes | Typography | |
| Tabler icons (44 imports) | Lucide | Replaced page by page. Check that each Lucide icon keeps the same meaning |

**No ready-made component in the free library.** Each of these is composed from free components, kept as custom, or redesigned so that it is not needed:

| Need | Used in | What we do |
|---|---|---|
| App frame and sidebar | Every page | One shared composition of Surface, Disclosure, ScrollShadow and links styled with HeroUI |
| Stat cards | All dashboards | One shared composition of Card, Typography and Chip |
| Charts | All dashboards | Keep `recharts`, in a small shared wrapper that uses theme colours. It replaces shadcn's `chart.tsx` |
| Kanban | Custom requests, content planning, SMM, prompts | First choice: a Table with status Tabs. Where a board is really needed, one shared composition of Card and ScrollShadow |
| Large tables | Salaries, sales, growth | Table with Virtualizer, both free |
| Shift calendar | CA and Admin portals | Custom, on theme tokens |
| Rich text editor | Prompts, tasks | Keep the current editor, with a HeroUI Toolbar |
| Onboarding steps | First run, `/join` | ProgressBar and Typography |
| File upload | Snips, training, applications, OF Manager | React Aria's DropZone (already installed with HeroUI), styled with tokens |
| Hover card | 6 files | Popover on press, which also works by keyboard and touch |
| Carousel | 1 page | Redesign without one |

HeroUI's docs and agent tools also mention Pro components. **Do not import them, and do not rebuild them one for one.** Start from what the page needs.

**Register of approved custom components.** Starts empty. Expected entries: the Mini App's time axis and completion animation, the chart wrapper, the shift coverage grid, the session evidence timeline, the rich text editor and the OF Manager message composer. The sidebar, stat card and kanban board are shared compositions of HeroUI parts, so they do not count as custom. Anything else needs a reason recorded here.

### 3.7 Rules that protect existing behaviour

- **`onPress` does not bubble like `onClick`.** Clickable rows that contain buttons need re-testing one by one. This cannot be a find-and-replace.
- **`asChild` becomes one of two things.** For a link that looks like a button, use `buttonVariants` on `next/link`. To change the element a HeroUI part renders, use its `render` prop.
- **Layering.** The app's banner and toast layers assume dialogs sit at `z-50`. HeroUI manages its own layers, so Phase 0 checks that the update banner and offline screen still appear on top.
- **Links.** Use `next/link` styled with HeroUI's variant functions, with `prefetch={false}` in the sidebar, top bar and tab strips (rule 9i). Where a HeroUI component takes an `href`, `RouterProvider` must navigate through the Next.js router **and** arm `NavigationWatchdog`, which today only sees clicks on anchors.
- **Dates.** HeroUI's date components use `@internationalized/date`. Zones always come from `useViewerTimezone()` / `safeTimezone()` (rule 9g), never from the computer. Salary dates stay in `Africa/Harare` (rule 9f). `I18nProvider` gets a **fixed locale**, so dates look the same on every machine.
- **Do not copy HeroUI's Next.js locale example.** It reads request headers in the root layout, which would make every route dynamic.
- **Status colours.** Chip has five colours, but Bluu has six statuses, a violet Paused state and nine growth categories. Map statuses to HeroUI's five where the meaning matches. Add named theme tokens for the rest, in the one place each palette already lives.
- **Avatars.** Rebuild the shared avatar, `CreatorAvatar` and `CreatorChip` once on HeroUI's Avatar, keeping the `displayName` colour seed (rule 7).
- **Data and permissions do not change.** No API, Firestore rule or index is part of this work. A phase that seems to need one becomes its own requirement.

### 3.8 Phases

Every phase ships on its own and leaves the app usable. Sizes are current `.tsx` files and lines, as a guide to effort.

| Phase | Scope | Size | Done when |
|---|---|---|---|
| **0. Foundation** | Theme, Inter, token rename, toast and locale set-up, lint rule, overlay test. Route list (§4.3). Delete dead code: the `/dashboard` demo and its 8 components, the 9 unused shadcn files, unused CSS. That also frees `@tanstack/react-table` and `@dnd-kit` | Whole app, mechanical | Old pages look nearly the same, apart from blue primary buttons and Inter |
| **1. App shell** | Sidebar, page header, *Go to*, notifications, user menu, timer, update and system dialogs, as shaped in §4.2. `AppLayout` moves into a shared layout (§4.8) | 44 files use `AppLayout` | The shell renders once and no longer remounts on navigation |
| **2. Shared parts and pilot** | Avatars, chips, people / creator / fan pickers, page header, filter bar, empty and loading states. Proven on **Settings** (forms) and **Resources** (list, filters, dialogs) | 2 pages | Both pages are approved as the new reference, and `DESIGN.md` is rewritten from them |
| **3. Everyday apps** | Home, tasks, time tracking and timesheet, snipping tool, prompt library, password manager; login and onboarding | 78 files, 17k lines | |
| **4. Admin and SMM portals** | Users, sharing, shifts, notifications, training admin; accounts, growth, bonuses | 127 files, 29k lines | |
| **5. Creator portal (staff side)** | Custom requests, content planning, creator management, submissions, onboarding, analytics | 14 files, 7k lines | The 2,331-line custom requests page is split up |
| **6. CA portal** | Dashboard, salary, sales, disputes, campaigns, customs, shift calendar, analytics | 58 files, 21k lines | Every pay figure matches the old page for the same month |
| **7. Satellite windows** | GoLogin, OF Manager | 29 files, 9k lines | |
| **8. Public pages** | `/join`, `/model-submissions`, `/training`, `/download`, the front door (`/desktop-only`), share pages (`/p`, `/s`), terms, raffle | 57 files, 12k lines | Each page works on a phone and in an ordinary browser, and saved or in-progress forms and tests still open |
| **9. Creator Mini App** | `/creator`: dashboard, customs, content requests, welcome guide, the shell and its sign-in screens, the time axis (spine), dialogs and both navigation bars | 18 files, 2.7k lines, plus a 4k-line data layer, theme and stylesheet that mostly stay | Tested inside Telegram on iOS and Android (§3.8a). The rules in §3.8a still hold |
| **10. Finish** | Delete `components/ui`, shadcn, Radix, cmdk, vaul, sonner, react-day-picker, `@tabler/icons-react`, Google Sans, JetBrains Mono (if §3.11 says so) and the temporary token names. Remove the theme switch | – | §3.10 is met |

**Why this order.** The shell comes first because it frames every page, and moving `AppLayout` also fixes two known problems: the sidebar hang and the prefetch cost (`CLAUDE.md`). The pilot comes before the portals so the pattern is agreed on two pages, not repeated across forty. The CA portal is late because it shows pay, and by then the patterns are proven.

**Dark only.** The app stays dark. `next-themes` is set to `dark`, system detection stays off, and no theme switch is built. The light half of the theme CSS stays in the file as supplied but is never applied. New code still uses semantic tokens (`bg-surface`, `text-muted`) and never hard-coded colours, so light mode can be added later without redoing pages (§3.12).

**The Mini App while it waits.** It shares the root layout, `globals.css` and six shadcn components (Avatar, Button, Dialog, Popover, Sidebar, Loader), so Phases 0 to 8 touch it even though its own redesign is Phase 9:

- **Phase 0:** it takes the new font and the renamed tokens with everything else. Its own colours come from `theme.ts` and do not change. Compare every screen before and after, including dialogs and popovers, which render outside the page's own wrapper.
- **Phase 2:** the shared toast changes to HeroUI, but two Mini App files still call Sonner. Keep Sonner's `Toaster` on `/creator` only, until Phase 9.
- **Phases 1 to 8:** no other change to `/creator`.

**Steps for each page:**

1. Write down what the page is for, its main action, who uses it, and its pattern (§4.4).
2. Redesign it from HeroUI components, with a short mockup for approval on larger pages.
3. Build it with its overlays, empty, loading and error states.
4. Check behaviour against the old page: permissions, every action, keyboard use. Visual review is by screenshots from a person, not a headless browser.
5. Delete the old components, then add the folder to the lint rule.

### 3.8a The Creator Mini App (Phase 9)

Creators open it **inside Telegram**, on a phone, to answer one question: what do I owe, and is anything late? `DESIGN.md` §7 records why it looks as it does. The redesign changes the components and colours. **It keeps these rules**, because each one came from a measured failure or a client decision:

- **Sign-in and data are untouched.** `CreatorPortalShell`, `initData` sign-in and the Firestore listeners keep working as they do now.
- **The time axis stays the main idea.** Work sits on one vertical line in the order it is due, not in a card grid. The axis, its "now" marker and the completion animation are custom components (listed in the register), built from HeroUI tokens.
- **Every state is a shape plus a colour, never colour alone.** Urgency stays a closed set (`late`, `today`, `soon`, `later`, `undated`), now drawn from HeroUI's `danger`, `warning`, `accent` and `default` tokens.
- **The button says "Done"**, never "Mark Completed" or "Submit for review". Every completion can be undone, from every screen that offers it. Customs need a second confirming step and content requests complete in one tap.
- **One primary button per screen.** This matches HeroUI principle 1.
- **Every control is at least 44px.** Check each HeroUI size on a phone before relying on it. Use the large size or extra hit area where needed.
- **Field text is at least 16px and zoom is never blocked**, so iOS does not zoom on focus.
- **`min-h-dvh`, not `min-h-screen`**, because Telegram resizes its webview.
- **A failed listener shows an error with a Retry button, never an empty list.** The empty state is reachable only from a successful load with no documents.
- **No service worker, no install prompt, no sign-in page.** Telegram is the only way in.
- **Four destinations**, declared once in `nav.ts` and shared by the bottom bar and the desktop sidebar. Past four, the bar needs rethinking.
- **Haptic feedback stays optional.** It is silently skipped when Telegram does not offer it.

**Verify before building.** HeroUI's overlays (Modal, Drawer, Popover, Select) lock page scroll and trap focus through React Aria. Test them in the Telegram webview on iOS and Android, with the keyboard open and with the webview expanded and collapsed. If one misbehaves, the portal keeps its own dialog until it is fixed.

### 3.9 Effect on other requirements and documents

- **§1 (embed bar).** The bar, `loading.html` and `offline.html` are local pages with no React. They can use the prebuilt `@heroui/styles` CSS, **bundled in the app and not loaded from a CDN**, because they must work offline. That part needs an Electron build (rule 14).
- **§2 (time tracking).** Independent. The timer reads `useTimeTrackingContext()`, whose shape does not change.
- **`DESIGN.md`** is rewritten in Phase 2. These rules end: Google Sans only, no shadows, white overlays instead of greys, Action Blue, and `custom-requests/page.tsx` as the reference. The separate looks for the application form, installer page, front door and training (§8–11) end in Phase 8, and the Mini App's section (§7) in Phase 9. §7's rules, listed in §3.8a, move into the new `DESIGN.md`. The email style stays, because HeroUI does not render email. Still valid: colour carries meaning, numbers use `tabular-nums`, and the avatar seed.
- **`CLAUDE.md`** changes when Phase 0 ships: the UI rule in Context, rules 7 and 13, and the UI stack in `architecture-overview.md`. **Until then the current shadcn rules still apply.**

### 3.10 Acceptance criteria (draft)


- No imports from `@tabler/icons-react`, `components/ui`, `radix-ui`, `@radix-ui/*`, `cmdk`, `vaul`, `sonner` or `react-day-picker`. 
- No `@heroui-pro` package.
- In the Mini App, every rule in §3.8a still holds, and it has been tested inside Telegram on iOS and Android.
- No palette classes, white / black overlay classes or hex colours in page code, except in named theme or chart files.
- No raw `<button>`, `<input>`, `<select>`, `<textarea>` or `<table>` outside registered custom components.
- Every custom component is in the register, with a reason.
- No context has more than one `primary` action.
- All text and focus rings meet AA in dark mode, and every flow works by keyboard alone.
- Moving between pages does not remount the shell.
- Pay, hours and permissions are identical before and after.

### 3.11 Open questions

1. **Does JetBrains Mono go in Phase 10?** Codes such as CR0001 can use the system monospace font instead (§3.5).

### 3.12 Future work

- **Light mode.** The light half of the theme is in §3.4, with the contrast changes marked *Light* still to apply. It needs a theme switch and a check of every page.

---

## 4. Requirement: the app frame and the page patterns

### 4.1 Statement

> Every internal screen sits in **one shared frame** and follows **one of six page patterns**. The frame gets thinner so the work gets more room.

§1 decides what the shell draws and §3 decides what components look like. This section decides how screens are structured, which neither of them does. It covers the internal web app. The Mini App (§3.8a), public pages and satellite windows keep their own frames.

**Scope decisions (2026-12-21):**

- This round covers the frame and the patterns. Each page still gets its own short redesign when its phase arrives (§3.8, "Steps for each page").
- **The in-app top bar stays, and becomes the page header.** It is the same on every shell, so old and new builds share one layout.
- **The "Cloudsync" mockups in `REDESIGN/` are dropped.** The only visual direction is HeroUI with the §3.4 theme.

**Who it is for.** Chat agents, social media managers and admins, in this window for a whole shift. They come back to the same few pages many times a day, so a steady layout matters more to them than explanation.

### 4.2 The frame

```
┌ Embed bar (native, new shells only) ─ back · forward · reload · tabs · version ┐
├ Sidebar ─────────┬ Page header ───────────────────────────────────────────────┤
│ Home             │ Title            page actions │ Go to · Timer · Bell       │
│ Resources        ├────────────────────────────────────────────────────────────┤
│ Tasks            │                                                            │
│ ▾ CA Portal      │ Page content, in one of the six patterns                   │
│   Dashboard      │                                                            │
│   …              │                                                            │
│ User menu        │                                                            │
└──────────────────┴────────────────────────────────────────────────────────────┘
```

Each layer answers one question, and nothing is a control in two of them:

| Layer | Question | Holds |
|---|---|---|
| Embed bar | Which page, and how do I get back? | History, reload, tabs, shell version |
| Sidebar | Where can I go? | Destinations and the user menu |
| Page header | What is this, and what can I do here? | Title, page actions, Go to, shift timer, notifications |

On an old shell the embed bar is absent and nothing else moves. **The header never shows back, reload or a version**, even there.

**Page header**

- **One row, 48px, always visible.** It replaces today's 56px top bar *and* the title and description block under it.
- **Left: the page title**, as the page's `<h1>`. A record page shows Breadcrumbs, for example *Fan Analytics / fan name*. The title comes from the route list (§4.3), so it appears the moment navigation starts and stays through loading and errors.
- **Middle: page actions.** One `primary` at most, then `secondary`. The rest go in a Dropdown.
- **Right: Go to, timer, notifications**, in that order on every page.
- **The page description goes.** If a page needs explaining, the explanation goes in its empty state, or beside the control it is about.
- **When space runs out**, secondary actions move into the Dropdown first, then the *Go to* label becomes an icon, then the title truncates. The timer and bell never shrink. At the 1024px window floor, with the sidebar open, the header is about 880px wide.
- **Loading** shows as a thin line on the header's lower edge, driven by the existing `NavigationProgress`.

**Timer.** State icon, state word and time, so state is never colour alone. It stays a link to Time Tracking, because `NavigationWatchdog` only sees links. People without that page do not see it. Its once-a-second update stays inside the timer and never re-renders the header (§2.12).

**Go to.** A Modal with a search field and a list, opened from the header or with `Cmd/Ctrl+K`. It lists the pages this person can open, by full name ("CA Portal · Dashboard"), with recent pages first. It works from the permissions already in memory: **no API call and no Firestore read.** It finds pages only. Searching people, creators and fans is an open question (§4.9).

**Sidebar**

- The same places in the same order as today: Home, Resources and Tasks, then the portals as collapsible groups.
- An admin has about 30 destinations, so the list scrolls and portal groups stay collapsible.
- **Every portal gets its own icon.** Admin and Creator Portal share one today, and so do CA and SMM Portal.
- **When collapsed, tooltips show the full name.** "Admin", "Dashboard" and "Custom Requests" each exist in two portals with the same icon, so the icon rail cannot tell them apart.
- GoLogin and OF Manager are marked as opening their own window.
- All links use `prefetch={false}` (rule 9i).
- **Password Manager is removed from the sidebar** until it exists. The page is an empty placeholder.

**Notifications.** Same tray and same content, opened from the header. Actions still go through `navigateToNotificationAction`.

### 4.3 One list of page names

Three places need a page's name: the embed bar's tabs, the header and *Go to*. All three read one route list in the web app, built from `definitions.ts` plus the universal and record pages. Each entry has a **short name** ("Dashboard") and a **full name** ("CA Portal · Dashboard").

- The sidebar and header use the short name, because the surroundings make it clear.
- Tabs, *Go to* and collapsed tooltips use the full name. A tab may shorten it to "CA · Dashboard".
- Record pages add the record's name once it has loaded.

This answers §1.7 question 10: the title comes from a route list the renderer owns, not from the document title.

### 4.4 The six page patterns

Each pattern has a fixed order of regions, so someone who knows one page knows the others of its kind.

| Pattern | The question it answers | Order on the page |
|---|---|---|
| **Today** | What needs me now? | What needs action → my current figures → what is coming up |
| **Report** | How are we doing? | Period and filters → key figures → main chart → table behind it |
| **Index** | Where is the one I need? | Filter bar → Table or list → record in a Drawer |
| **Queue** | Yes or no, for each of these? | Oldest first, evidence in full, verdict buttons on the row |
| **Schedule** | Who, and when? | Range and filters → grid → gaps stated in words |
| **Form** | Change this safely | Sections → fields → save, with unsaved changes shown |

**Rules for each**

- **Today.** The first thing on the page is something to act on, or a plain statement that there is nothing. No welcome text or decoration.
- **Report.** One period control for the whole page. Every figure says its basis (gross or net) and how fresh it is.
- **Index.** Search, filters and sort sit in one row above the results, and `/` focuses search. Opening a record never loses the filters, scroll position or selection.
- **Queue.** Approve and Reject are always visible on the row. A rejection asks for its reason in place, not in a dialog, and a failed save keeps what was typed.
- **Schedule.** The grid is a registered custom component (§3.6). Gaps are written as hours, not only drawn.
- **Form.** Settings that save at once say so. Settings that affect pay or access show what will change before saving.

**Which page uses which**

| Page | Pattern | What changes in structure |
|---|---|---|
| Home | Today | Tasks, shift and notifications lead. The Group and Welcome cards go: group moves to the user menu, and feedback becomes an item there |
| CA Dashboard | Today | Pay, leave, disputes and the week stay together. Disputes is a Queue region |
| SMM Dashboard | Today | Schedule, accounts and bonus. The account board becomes a Table |
| Time Tracking | Today | The ring and clock stay the focus (its own brief is recent) |
| My Salary | Report | Overview, daily breakdown and sales stay |
| Chatter Analytics, Creator Earnings, Growth Tracking | Report | – |
| Fan Analytics | Report, with an Index tab | *Worth a message* leads, and *All fans* is the Index |
| CA Admin | Report, Index, Queue and Form tabs | Overview is a Report, Payroll and Sales are Indexes, Coverage is a Queue and Rates is a Form |
| Custom Requests (Creator Portal) | Queue, then Index | See below |
| Custom Requests (CA), Campaigns, Content Planning | Index | See below |
| User Management, Creator Management, Viral Accounts | Index | – |
| Model Submissions | Queue, then Index | Undecided first, decided below |
| Onboarding | Index | Applicants and Inbox stay as tabs |
| Resources, Prompt Library, Snipping Tool | Index | Snipping Tool keeps its image grid |
| Tasks | Index | Grouped by status, with the people list kept |
| Notifications, Training | Index | The live training player keeps its own view |
| Shift Management, Shift Calendar | Schedule | Shift Management's settings are a Form |
| SMM Admin | Index, Schedule and Form tabs | One per tab |
| Sharing | Form | The permission table is the form |
| Settings | Form | – |

**Creator is a filter, not a page.** On Custom Requests and Content Planning, the first control is a "Select a Creator" menu that swaps the whole page. It hides work belonging to every creator not selected. In the redesign:

- What needs a decision or is overdue comes first, **across all creators**, using the data the Overview already loads.
- The full table sits below, and creator is the first control in its filter bar.
- **It still loads one creator at a time**, as now. Loading every creator's history at once would multiply Firestore reads (rule 9), so "All creators" is not offered for the full table.

### 4.5 Sizes

**HeroUI's default sizes are used everywhere**, including its 45px table row (today's is 37px), so no size override is needed (§3.3, principle 9).

- **Page header 48px, content padding 24px.** Content starts 72px below the top of the app view, against 168px on the CA Dashboard today. These are CSS pixels inside the app view, which runs at 90% zoom.
- **The embed bar is at most 40 real pixels**, so the two bars together still take less height than today's top bar and title block.
- **Tables and schedules use the full width.** Text and forms keep a readable maximum.

### 4.6 States

Every pattern has these states. Most of the rules come from faults that earlier reviews of this app found.

| State | Rule |
|---|---|
| Loading | Skeletons in the shape of the content. The frame, title and filters stay in place |
| Empty, nothing exists yet | Say what will appear here and offer the action that creates it |
| Empty, filtered | Say that filters are hiding results, and offer *Clear filters* |
| Failed | Say what failed and offer *Retry*. **Never show a failed load as an empty list** |
| Saving | Only the row or field being saved shows it. **A save never blanks the page** or loses the user's place |
| Saved, can be undone | Toast with *Undo* |
| Cannot be undone, or affects pay or access | AlertDialog that names the record and the effect |
| Stale | Synced figures say when they were last updated |
| No access | The page is not listed. A direct link returns to Home, as today |
| Shell too old | A full-page message with the version needed, as Snipping Tool does now |

**Ranges to design for:** 0, 1, 20 and 500 rows; the longest real names; an agent with one page and an admin with about 30; a week with no shifts and one with several per cell.

### 4.7 Interaction

- **Keyboard:** `Cmd/Ctrl+K` for *Go to*, `/` for page search, `Cmd/Ctrl+B` for the sidebar, `Esc` to close the top layer. Text editors keep their own shortcuts, and `Cmd/Ctrl+B` stays bold inside them. None of these clash with the embed bar's (§1.3).
- **Click a row to open it.** Buttons on the row act without opening it (§3.7, `onPress`).
- **Drawer for a record, Modal for a short task, AlertDialog for a warning.** A Modal never opens another Modal.
- **Tabs and filters are kept in the URL**, so reload, back and a shared link return to the same view. This matters more once the embed bar offers all three.
- **Motion** is HeroUI's default, only to show a change of state. Reduced motion is respected.
- **Narrow windows:** at 1024px, side columns drop below the main column in order of urgency, and tables scroll sideways inside their own box.

### 4.8 Delivery

This adds no phase. It changes what §3.8 delivers:

- **Phase 0** adds the route list.
- **Phase 1** builds the frame. Moving `AppLayout` out of the pages already touches each of those files, so **the same change removes each page's own title**, which the header now shows. Page buttons and descriptions stay where they are until the page is redesigned.
  - **Onboarding and the sign-in result pages share `(main)/layout.tsx` but have no frame.** The frame therefore goes in a nested route group, not in `(main)/layout.tsx` itself. Otherwise the sidebar would appear during onboarding.
  - Growth Tracking moves keyboard focus to its `<h1>` when its view changes. That must still work once the title is in the header.
- **Phase 2** proves Form (Settings) and Index (Resources).
- **Later phases:** the first page of each remaining pattern is approved before the others of that pattern start. Today starts with Home (Phase 3), Schedule with Shift Management (Phase 4), Queue with Custom Requests (Phase 5) and Report with the first analytics page built.

The frame needs no Electron build. It ships before or after the embed bar.

**Not part of this:** page permissions, portal names, moving pages between portals, API routes, and any new cross-app search.

### 4.9 Open questions

1. **Should *Go to* also find people, creators and fans?** It would need a search route and has a read cost. Assumed no for v2.0.

### 4.10 Acceptance criteria (draft)

- Every internal page uses the shared frame and is listed with a pattern in §4.4.
- Content starts at most 72px below the top of the app view.
- The frame looks the same on old and new shells, apart from the embed bar.
- No two entries in *Go to*, the tab strip or the collapsed sidebar have the same name.
- Moving between pages does not remount the frame, and onboarding and sign-in pages do not show it.
- *Go to* makes no network request.
- Every page has all the states in §4.6 that can occur on it.

---

## Iteration log

| # | Date | Added |
|---|---|---|
| 1 | 2026-12-21 | Overall goal (v2.0, SaaS, industry-grade architecture); §1 desktop shell embed bar |
| 2 | 2026-12-21 | §2 shell-owned time-tracking engine; §1.5 rewritten, because tabs no longer need a primary tab |
| 3 | 2026-12-21 | §3 HeroUI replaces shadcn, with a phased redesign of every interface; §0 UI constraint and §1.6 now point to the HeroUI theme |
| 4 | 2026-12-21 | §3: HeroUI Pro ruled out, public pages confirmed in scope, Creator Mini App deferred to future work (§3.12) |
| 5 | 2026-12-21 | §3: Creator Mini App brought into scope as Phase 9, with the rules it keeps (§3.8a); finish moves to Phase 10 |
| 6 | 2026-12-21 | §3: contrast changes approved; dark mode only, light mode moved to future work (§3.12) |
| 7 | 2026-12-21 | §3: Lucide is the only icon set; Tabler removed page by page and in Phase 10 |
| 8 | 2026-12-21 | §4 app frame and page patterns: the top bar becomes the page header, six page patterns, HeroUI default sizes. §1.7 question 10 answered; §3.8 Phases 0 and 1 adjusted; missing §3.11 and §3.12 written |

Future iterations append numbered sections (§5, §6, …) above this log and add a row to it.
