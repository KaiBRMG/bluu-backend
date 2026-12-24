# REDESIGN.md — Bluu v2.0

**Status:** final review done (iteration 16). This is the build plan for v2.0. Nothing is built yet. Building starts once the open decisions in §0.4 are settled. Until then, any decision still open is built to its proposed default, and the default is written into the delivery notes.
**How to use it:** follow the order in §0.3. Before each step, read the section it names and the spokes listed in §0.2. A step is done when its "Done when" line or acceptance criteria pass, its polish pass has run if it redesigned pages (§0.2, Rule 6), and its simplify pass has run (§0.1).
**Related:** [`DESIGN.md`](DESIGN.md) (visual system of record, to be revised alongside this), [`documentation/electron.md`](documentation/electron.md) (the shell this redesign changes).

---

## 0. Overall goal

Bluu evolves into **v2.0**: a major release focused on transforming an internal tool into a **more mature, scalable SaaS product built on an industry-grade architecture**.

This build covers five requirements:

- Shell and navigation (§1)
- Time tracking owned by the shell (§2)
- Visual language and component library (§3)
- Information architecture: the app frame and page patterns (§4)
- Critical processes owned by the shell: notifications, snips, presence, session (§5)

**Out of scope for this build:** data, auth and tenancy boundaries, and observability, release and update mechanics. Each becomes a requirement in a later iteration (§5 onward) before any work on it starts. Work in §1 to §4 does not change them.

**Standing constraints that every requirement is checked against** (they come from [`CLAUDE.md`](CLAUDE.md), and the redesign does not suspend them):

- Electron changes ship as a **new build in two pushes** (rule 14). The renderer must keep working on shells that predate the change, so every new native API is feature-detected.
- The renderer a user runs may be **weeks old** (rule 9c). Nothing new may depend on a compiled-in constant.
- **Exactly one time-tracking engine runs per machine.** Today that is the main window's page; under §2 it is an engine the shell owns. Nothing in the redesign may start a second one.
- UI is built from **HeroUI** components on the §3 theme. Pages that have not been migrated yet stay on `src/components/ui`, and no page mixes the two.
- **Components look like [`documentation/design/component-reference.png`](documentation/design/component-reference.png) at all times**, and every build takes inspiration from the three dashboard screenshots. A redesigned page passes only when its screenshots, beside the four references, convince a viewer that all of them come from the same app (§0.2, Rule 5).
- **The relevant spoke in [`documentation/`](documentation/) is read before any code is touched** (§0.2), as `CLAUDE.md` rule 12 already requires.
- **Functionality is preserved** (§0.2). A redesign changes how things look and are arranged, never what they do.
- **Every set of redesigned pages gets `/impeccable polish`** (§0.2, Rule 6), before its simplify pass.
- **A simplify pass closes every critical iteration** (§0.1). The next iteration does not start until it is done.

### 0.1 The simplify pass

A redesign this size leaves duplicated styles, one-off wrappers and half-migrated code behind it. Cleaning up at the end would be too late, because the next iteration copies whatever the last one left. So each critical iteration ends with a **simplify pass**: the `/simplify` skill (`CLAUDE.md` rule 17) run over the iteration's changes, with the fixes applied.

**What counts as a critical iteration**

| Where | The iteration |
|---|---|
| §1 | The embed bar build (§1.8) |
| §2 | Each rollout step that changes code: steps 1, 2 and 5 (§2.8) |
| §5 | Build A (with §2 step 2), and each service moved to the host (§5.8) |
| §3, §4 | Each phase in §3.8. Phase 1 includes the frame from §4.2 |

Step 3 of §2.8 is a configuration change and step 4 is a decision, so neither needs one.

**The rules for the pass**

- **It is a separate commit** after the iteration's own work, so it can be reviewed or reverted alone.
- **It must not change behaviour.** It looks for reuse, duplication, needless wrappers and wasted work. It does not hunt for bugs; `/code-review` does that, and a bug it finds becomes its own fix.
- **It ends on the iteration's own checks.** Type-check and lint pass, and the iteration's "Done when" or acceptance criteria are re-checked. For anything touching pay or hours, the figures are compared again before and after the pass.
- **It checks against this plan.** It removes custom components that are not in the register (§3.6), wrappers that rebuild a shadcn API on HeroUI (§3.1), palette classes and raw `<button>` or `<table>` elements that slipped in, and styles that two pages now share and should become one (§3.3, principle 10).
- **Electron changes are simplified before the tag**, so the build that ships is the cleaned-up one (§1.8, §2.8).
- **Visual review stays with a person.** The pass does not use a headless browser to check the result.
- **The log records it.** Each iteration's line in the delivery notes says what the pass removed, even if the answer is "nothing".

### 0.2 Six working rules

**Rule 1: read the documentation first.** Before touching any code in an area, read the spoke for it in [`documentation/`](documentation/), through the index in [`CLAUDE.md`](CLAUDE.md). The spokes record rules and past failures that the code does not show, and several of them (time tracking, the salary engine, permissions) carry invariants that a layout change can break without anyone noticing. Starting points:

| Work | Read first |
|---|---|
| Embed bar, window, tray (§1) | `electron.md`, `boot-loading-screen.md` |
| Shell-owned time tracking (§2) | `time-tracking.md`, `electron.md`, `auth.md`, `notifications.md` |
| Shell-owned services (§5) | `electron.md`, `notifications.md`, `snipping-tool.md`, `auth.md`, `user-management.md`, `telegram.md` |
| App frame, sidebar, header (§3 Phase 1, §4) | `architecture-overview.md`, `permissions.md`, `notifications.md`, `boot-loading-screen.md`, `user-management.md` |
| Any page | That page's own spoke: `tasks.md`, `resources.md`, `ca-salary.md`, `onlymonster.md`, `snipping-tool.md`, `gologin.md` and the others in the index |
| Public pages, Mini App (§3 Phases 8, 9) | `model-submissions.md`, `creator-onboarding.md`, `training.md`, `telegram.md`, and `DESIGN.md` §7 |

If the code and its spoke disagree, **the code is right**: correct the spoke in the same change (rule 11). Reading the spoke is not optional for a "small" change, and it is a step of each page's checklist (§3.8).

**Rule 2: functionality must be preserved.** §3.1 already says behaviour, permissions and data rules carry over, and this makes it a rule for every section. In practice:

- **Before a page is redesigned, list what it does**: every action, permission check, keyboard shortcut, deep link, query parameter, empty and error state, and rule from its spoke. This is the page's **behaviour inventory**, and it goes in the page's brief.
- **After the redesign, check every line of the inventory** against the new page. A page is done when each line still works, not when it looks right.
- **Nothing is removed silently.** If a control, figure or route is to go, the page's brief names it and gives the reason, and the user approves it before the work starts. Merging two controls into one is fine; losing what either did is not.
- **Data and rules stay as they are.** No change to API contracts, Firestore rules or indexes, pay calculations or permission checks comes in through a redesign (§3.7). A need for one becomes its own requirement.
- **Old shells and old renderers keep working** (§0, standing constraints).
- **Simplify passes obey the same rule** (§0.1).

**Rule 3: `DESIGN.md` describes, this plan decides.** The suspension of [`DESIGN.md`](DESIGN.md) was lifted on 2026-12-23 (user), when the file was rewritten from the finished v2.0 pages.

- **Read it before UI work**, for the look as built: colour roles, type, depth, shapes and component treatment.
- **This plan (§3, §4), the theme in `globals.css` and `component-reference.png` win** where they disagree with it. Correct `DESIGN.md` in the same change.
- **Keep it current.** A change to the visual system updates `DESIGN.md`, and `.impeccable/design.json` with it.
- **The old file is gone.** A reference to a numbered section (`DESIGN.md` §7, §8–11) means the version deleted on 2026-12-23. Do not follow it. The Mini App's rules are in §3.8a.

**Rule 4: use the HeroUI skills for all HeroUI work.** Three skills live in `.claude/skills/`: `/heroui-react`, `/heroui-theming` and `/heroui-migration`. Whoever writes or changes HeroUI code, theme CSS or a page's conversion invokes the matching skill **first** and works from what it returns, not from memory.

| Work | Skill | What it is for |
|---|---|---|
| Building with a component: anatomy, props, variants, `onPress`, `render`, `buttonVariants` | `/heroui-react` | Reads the docs of the installed version (`src/node_modules/@heroui/react/docs`, start at `llms.txt`) |
| Tokens, the §3.4 theme, BEM overrides, layers, anything in `globals.css` that touches HeroUI | `/heroui-theming` | Lists the installed tokens and component classes, and holds the layer rules (§3.4). Run `list_tokens.mjs` or `list_component_classes.mjs` before naming a token or class |
| Converting a page: how a shadcn or flat-prop pattern becomes a compound v3 component, and the `onClick` → `onPress`, `classNames` → `className` and hook changes | `/heroui-migration` | Its component guides describe v3 anatomy against the old flat-prop API. **It covers HeroUI v2 → v3, and this app is moving from shadcn**, so use it as a lookup for the v3 pattern. Do not follow its project-level workflow (provider removal, package switch, `pnpm` aliases), which does not apply. §3.5 is the migration plan |

- **Never write a token, class, prop or import from memory.** The installed 3.2.9 is the authority. If a skill, the docs and this plan disagree, the installed package wins for what exists, and this plan wins for what to build (the same order as §3.3's rule on principles against the API page).
- **Run the skill's scripts from `src/`**, so they resolve the installed package.
- **A subagent doing HeroUI work is told to invoke these skills.** Skills do not carry over to one automatically.
- **Do not fetch URLs from the migration skill that contain a placeholder**, and do not call `heroui.com` when the installed docs have the page.
- **The simplify pass checks it** (§0.1): a token, class or prop that is not in the installed package is removed.

**Rule 5: build to the visual references.** Four screenshots set how v2.0 looks: the component reference in `documentation/design/`, and three more at the repo root. They are not equal: one is binding, three are inspiration.

| Screenshot | Role | What it shows |
|---|---|---|
| [`documentation/design/component-reference.png`](documentation/design/component-reference.png) | **The component reference. VERY IMPORTANT: binding at all times** | HeroUI components on the dark theme: text field with label, description and required mark, select, checkbox, switch, radio, spinner, slider, segmented tabs (plain and with icons), avatar group, OTP input, buttons in filled, soft and plain treatments in the accent and danger colours, sign-up card, profile and group cards, menu with sections, shortcuts and a danger zone, an inline alert with action, a setting row with switch, and a confirm dialog |
| [`inspiration-11.37.30.png`](documentation/design/inspiration-11.37.30.png) | Inspiration | A dashboard: sidebar with profile header and footer links, greeting header with icon actions, tabs, KPI cards with trend chips, bar and line chart cards, and a table with a filter / sort / columns toolbar, search and row actions |
| [`inspiration-11.38.02.png`](documentation/design/inspiration-11.38.02.png) | Inspiration | A dashboard: KPI cards, a chart card with a range switcher, a side list with sparklines and a "see all" action, and an activity table with status chips |
| [`inspiration-11.38.23.png`](documentation/design/inspiration-11.38.23.png) | Inspiration | A dashboard: grouped sidebar with count badges, page title with description and a date-range picker, KPI cards with icon tiles, sparklines and progress bars, and chart cards with legends |

- **Every component, on every surface, must look like `component-reference.png`, at all times.** Its fields, controls, buttons, cards, menus, alerts and dialogs are the target for shape, radius, fill, spacing, type weight and state. A component that does not match it is not done, whatever else passes. This holds in every phase of §3.8, in the §1 bar's look where the two overlap, and in every simplify pass (§0.1).
- **Whenever building, look at the three inspiration screenshots first** (`inspiration-11.37.30.png`, `inspiration-11.38.02.png`, `inspiration-11.38.23.png`). They show how components come together into a page: the sidebar, the page header, KPI rows, chart cards, lists and tables. Take layout, density and hierarchy from them where they fit the page's pattern (§4.4). They are not to be copied pixel for pixel, and they never override this plan's frame (§4.2), patterns (§4.4) or a page's behaviour inventory (Rule 2).
- **They show a product that is not Bluu.** Take no names, copy, logos, data or branding from them. Colours come from the §3.4 theme; where the screenshots and the theme differ, the theme wins and the difference is raised as an open decision (§0.4).
- **If the reference and this plan disagree on what to build** (a component the plan rules out, a pattern §4 does not have), the plan wins and the conflict is raised in §0.4. If they disagree on how a component looks, the reference wins.
- **The pass test: the same-app test.** Put screenshots of a redesigned page beside the four references. A viewer must be convinced that all of them were taken from the same app. If any screenshot looks like it came from a different product, the page is not done, even if every component matches `component-reference.png` on its own.
  - The test judges the whole page, not just its parts: the type, the surfaces, the spacing rhythm, the density and the way cards, headers, lists and charts sit together.
  - The content is still Bluu's own, as the bullet above requires. The test asks whether the pages look like the same product. It does not ask for the same data, names or layout. A page can follow its own pattern (§4.4) and still pass.
  - The test applies to every redesigned page and to the frame around it (§4.2), from Phase 1 to Phase 9.
- **A person checks the match from screenshots**, as for the bar (§1.9), and gives the same-app verdict. It is not checked with a headless browser (§0.1).

**Rule 6: polish every set of redesigned pages.** Whenever a set of pages has been redesigned, run **`/impeccable polish` on those surfaces** before the set is called done. A set is the pages delivered together: a phase, a batch within a large phase, or the first page of a pattern on its own (§4.8).

- **It comes after each page's five steps (§3.8) and before the simplify pass (§0.1)**, so the clean-up also covers what polish changed.
- **It is its own commit or commits**, kept apart from the build and from the simplify pass.
- **It works inside Rules 2 to 5.** Polish does not apply a fix that would remove or change behaviour, an API, a Firestore rule or index, pay or a permission, or that departs from `component-reference.png`. It lists that fix as *Left* for the user to decide.
- **It may spawn the sub-agents its reference file requires without asking** (`CLAUDE.md` rule 16). A sub-agent applying HeroUI fixes is told to invoke the HeroUI skills (Rule 4).
- **The log records it.** The delivery notes give one line per pass: what was fixed, what was left and why, and the checks that ran.
- **Phase 2 is already covered.** Settings and Resources had their polish passes on 2026-12-22.

### 0.3 Build order

The four requirements share files and depend on each other, so they are built in this order. A **web** step is a Vercel deploy. A **shell** step is a new Electron build released in two pushes (rule 14). Web steps can carry on while a shell step's release waits.

| # | Step | Kind | Needs | Section |
|---|---|---|---|---|
| 1 | **Phase 0, Foundation.** Theme, Inter, token rename and `globals.css` clean-up, layer stack, React Aria dependencies, route list, lint rule, overlay test, dead code. `CLAUDE.md` UI rules updated | Web | – | §3.8, §3.4, §3.5, §3.7, §4.3 |
| 2 | **Phase 1, App frame.** `AppLayout` moves into a shared layout; header, sidebar, *Go to* | Web | 1 | §3.8, §4.2, §4.8 |
| 3 | **Tracking step 1.** Engine and view split, `appendEvent` fix | Web | – | §2.8 |
| 4 | **Shell build A: the service host, the broker and the channel reroutes**, with tracking as the first service (tracking step 2). Built generic, so later services need no native build. The checks in §2.10 and §5.11 come first | Shell | 3 | §2.4–§2.6, §5.6, §5.7 |
| 5 | **Tracking step 3.** Enable by cohort: one user, one group, everyone. Runs alongside the steps below | Config | 4 released | §2.8 |
| 6 | **Phase 2, Shared parts and pilot** (Settings, Resources). `DESIGN.md` rewritten | Web | 2 | §3.8 |
| 7 | **Shell build B: embed bar**, with back, forward, reload and version. Starts with a single tab. Uses the bundled HeroUI CSS | Shell | 1 | §1, §3.9 |
| 8 | **Phases 3 to 6**, one pattern's first page approved before the rest (§4.8) | Web | 6 | §3.8, §4.4 |
| 5a | **Move the other services to the host**, one switch each: notifications, session, presence and snips, then prompts and routing | Web, then config | 4 released | §5.5, §5.8 |
| 9 | **Tracking step 4: a second tab is allowed.** Only after steps 5 and 5a have run fleet-wide without problems. If build B already holds multi-tab support behind a switch read over HTTP, this is a configuration change. Otherwise it is another shell build | Config or shell | 5, 5a, 7 | §1.5, §2.8, §5 |
| 10 | **Phase 7, GoLogin.** Redesigned as a window. It becomes a tab only once step 9 is live | Web | 6, and 9 for the tab | §1.7 Q7, §3.8 |
| 11 | **Phases 8 and 9**, public pages and the Mini App | Web | 6 | §3.8, §3.8a |
| 12 | **Tracking step 5.** Remove the in-page engine once no shell older than build A remains | Web | 5 | §2.8 |
| 13 | **Phase 10, Finish** | Web | 8, 10, 11 | §3.8, §3.10 |

Builds A and B are kept apart on purpose. Each one reworks how the main window is put together. Shipping them separately means a regression can be traced to one of them.

### 0.4 Decisions open at the start of the build

Each open question has a **proposed default**. Where a decision is still open when its step starts, the step builds the default and records it. Decisions marked **user** change the architecture, so they are settled before their step starts.

| # | Question | Proposed default | Blocks step |
|---|---|---|---|
| D1 | §1.7 Q1: what the bar is, and one webContents per tab or client-side tabs | **Decided (iteration 14):** the bar is part of the Electron shell and replicates the reference's look and function (§1.2, §1.6), with the app's renderer directly below it. Implementation: one `WebContentsView` per tab, so a tab can crash or reload alone and keeps its own scroll and state. §2 makes this safe | 7 |
| D2 | §1.7 Q8: Windows chrome **User** | A custom frame with `titleBarOverlay`, so the caption buttons sit in the bar, as §1.4 assumes | 7 |
| D3 | §1.7 Q2: what opens a tab? | **Decided (iteration 14) for the sidebar:** a sidebar click opens the page in a new tab, or switches to its tab if it is already open (§1.3). Proposed default for the rest: notification actions and deep links follow the same rule. Links inside a page navigate their own tab | 9 |
| D15 | §1.3: what `+` and `Cmd/Ctrl+T` open | *Go to* (§4.2) in the active tab. The page chosen there follows the open-or-switch rule, so `+` never makes a duplicate | 7 |
| D16 | §1.2: the utility icon at the far right of the reference | The slot is kept and left empty. The shift timer stays in the page header (§4.2) | 7 |
| D17 | §1.6: how many tabs may be open | **Ten** (user, 2026-12-23). Opening an eleventh replaces the tab longest out of use | 9 |
| D18 | §5.3: one host for every service, or tracking in its own window? **User** | One host. Each service is isolated in its own error boundary; a process crash is covered by the restart (§2.6). A service that proves unstable can move to its own window behind the same interface | 4 |
| D19 | §5.5: which services move in v2.0 | All seven in §5.5: tracking, notifications, snips, presence, session, routing, prompts | 5a |
| D20 | §5.5: where the notifications tray gets its list | From the host's published state (unread count and the latest 50), so tabs open no notifications listener of their own | 5a |
| D4 | §1.7 Q3: which pages can be tabs? | Every page in the internal frame (§4.2). Onboarding and the sign-in result pages cannot be tabs | 7 |
| D5 | §1.7 Q4: are tabs restored on relaunch? | No. The app opens on one Home tab. Reopening a closed tab is not offered in v2.0 | 7 |
| D6 | §1.7 Q5 and §2.11 Q2: the last tab | Closing the last tab replaces it with Home, so the window never has no tabs. Closing the **window** works as it does today on each platform, including the clock-out on Windows | 7 |
| D7 | §1.7 Q6: login and onboarding | The login window has no bar. During onboarding the bar shows back, forward, reload and the version, with a single tab and no `+` | 7 |
| D8 | §1.7 Q9: tab overflow | Tabs shrink to a minimum width, then the strip scrolls sideways. There is no tab-list menu | 7 |
| D9 | §1.3: final key bindings | As listed in §1.3 and §4.7 | 7 |
| D10 | §2.11 Q1: can tracking start offline? | No. Option B stands | 4 |
| D11 | §2.11 Q3: do satellites get clock controls? | No, they stay read-only. Once GoLogin is a tab there is no satellite left | – |
| D12 | §3.11 Q1: does JetBrains Mono go? | Yes, in Phase 10. Codes use the system monospace font | 13 |
| D13 | §4.9 Q1: does *Go to* find people, creators and fans? | No, for v2.0 | – |
| D14 | §3.4: tooltip delay | 500ms, against HeroUI's 1.5s, so collapsed-sidebar names show promptly | 1 |
| D21 | §3.4: field edges measure 1.5:1, below WCAG 1.4.11's 3:1 | **User.** Proposed default: fix it in the theme. The dark `--field-shadow` ring goes to 58% lightness (at least 3.49:1 on every surface), and fields keep the default variant inside Cards. Visible effect: a grey 1px ring around every input, select, checkbox, radio and switch thumb, including a checked checkbox. The alternative is to record 1.4.11 as an exception in §3.10 and drop the token | 1 |
| D22 | §3.7: HeroUI's overlays (z 100000) cover the app's banners (60) and `NoConnectionModal` (50) | Keep HeroUI's stack and raise the app's layers above it. Lowering HeroUI's is not possible, because React Aria sets popovers at 100000 inline | 1 |

**Gates that are not decisions.** The checks in §2.10 and §5.11 must pass before build A is tagged.

---

## 1. Requirement: the desktop shell gets an embed bar

### 1.1 Statement

> Bluu's Electron shell should have an **embed bar at the top** showing **pages as tabs**, with controls to **navigate back / forward** and to **reload** the page. On the **right-hand side** it shows the **app version**.

### 1.2 Reference

The reference is the OnlyMonster desktop browser: [`documentation/redesign/embed-bar-reference.png`](documentation/redesign/embed-bar-reference.png), a different product. **The bar replicates its look and function** (decided in iteration 14, §0.4 D1). One row of window chrome contains, left to right:

| Zone | Contents in the reference |
|---|---|
| Window controls | The native traffic lights, sitting in the bar rather than above it |
| Navigation | Back, forward, reload |
| Tabs | One tab per open page: a rounded-square app icon, then the title, truncated with an ellipsis, then a `+` after the last tab. Tabs are rounded rectangles of equal width. The active tab has a lighter fill and a 1px outline; inactive tabs have a faint fill and no outline. No close button shows at rest |
| Status (far right) | The app version (`3.119.0`) in muted grey, then a utility icon |
| Navigation states | Back and forward are dimmed when there is nothing in that direction. Reload is always full strength |

Below the bar the page begins with its own sidebar and content. **The bar is shell chrome and the sidebar is app chrome; they coexist.** Bluu keeps its sidebar.

What is taken from the reference: **everything that makes up its look and behaviour**. That means the single row, the control order, the proportions, tab shape and states, truncation, the muted version, and tabs-as-pages. Only its **branding** is not taken. Bluu's app icon stands where OnlyMonster's logo is, and tab titles are Bluu's page names (§4.3).

### 1.3 Behaviour

**Controls**

- **Back / Forward** step through the active tab's history. Each is disabled when there is nothing in that direction.
- **Reload** reloads the active tab. It must work mid-shift: a reload never ends a time-tracking session, because the session survives a page load. The `NavigationWatchdog` already reloads mid-shift for the same reason.
- Keyboard: `Cmd/Ctrl+[` and `Cmd/Ctrl+]` for back/forward, `Cmd/Ctrl+R` for reload, `Cmd/Ctrl+T` / `Cmd/Ctrl+W` for new/close tab. Final bindings: §0.4 D9.

**Tabs**

- Each tab is a **page** (a route), titled with the page's full name (§4.3) and carrying Bluu's app icon, as the reference does.
- **A sidebar click opens or switches (decided in iteration 14).** If the page is already open in a tab, that tab is activated, keeping its own URL, filters and scroll. Otherwise a new tab opens on that page and becomes active. "Already open" is matched on the route-list entry (§4.3), not the full URL, so `/ca-portal/fan-analytics/abc` counts as Fan Analytics being open. **`Cmd/Ctrl`+click always opens a new tab** (2026-12-24), even if the page already has one. Links inside a page navigate their own tab.
- **Until a second tab is allowed (§0.3 step 9)** there is only one tab, and a sidebar click navigates it, as it does today. On a shell without the bar, the sidebar works exactly as it does today.
- The sidebar lives inside each tab's renderer, so a click is sent to the shell (a new `shellTabs.open(pageId)`, feature-detected). The shell accepts only a page id that resolves to an app path on the app's own origin.
- Hovering a tab shows its close button. Closing follows D6 (§0.4).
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
- **Every tab is a full renderer, so app-wide work would multiply with the tab count.** Each tab would otherwise run its own copy of everything `(main)/layout.tsx` mounts (§4.8): N toasts per notification, N presence pings, N snip controllers, N copies of every prompt. **§5 solves this.** Notifications, snips, presence, the session checks, deep-link routing and the prompt decisions move into the shell's service host before a second tab is allowed (§0.3 step 5a). Each tab's own `users/{uid}` listener stays per tab in v2.0, and its cost is measured (§0.4 D17).

### 1.5 The constraint that shapes "pages as tabs"

**Only one page may run time tracking.** `TimeTrackingProvider` owns the session log, idle detection, screenshot scheduling and the clock-out flush, and it currently lives inside the app page. If every tab were a full copy of the app, each would run its own tracker against the same session: duplicate screenshots, duplicate heartbeats, and several writers on one event log.

**§2 removes this constraint by moving the tracker out of the tabs.** Once the shell owns the engine, every tab is an equal view of the same clock. There is no "primary tab": any tab can be closed, reloaded or crash without touching the session.

**§2 is therefore a prerequisite.** It ships and is proven before a second app tab can be opened. The bar itself (back, forward, reload, version, a single tab) does not depend on it.

### 1.6 Visual treatment

- **It is a replica of the reference** (§1.2): the same layout, proportions, tab shape, states and truncation, measured from the screenshot.
- **Colours come from the §3.4 dark theme**, the tokens nearest the reference: `--background` for the bar, `--surface` for inactive tabs, `--surface-secondary` for the active tab, `--muted` for the version and dimmed controls. The active tab's 1px outline uses the §3.4 edge colour (`oklch(58% 0.0135 241.02)`, 4.75:1 on the bar), not `--border`. Neither the fill nor `--border` reaches the 3:1 a state indicator needs (1.30:1 and 1.39:1 on the bar's background). The reference's near-black is warmer than Bluu's blue-tinted one. Matching its exact hue would put two different blacks on one window, so the bar takes the app's own. It uses the bundled HeroUI stylesheet (§3.9).
- One row, fixed height, the same height on both platforms: about 44px, measured from the reference (§4.5).
- Active tab is distinguished by surface and outline, not by colour alone (accessibility).
- The bar is draggable in empty space so it still moves the window, and tabs and controls are the only non-drag regions.
- The version is low-emphasis text, never a button, and never wraps.
- `DESIGN.md` is to be updated in the same change that introduces the bar, since it becomes a new surface in the visual language.

### 1.7 Open questions

1. ~~**Tabs per page, or a single view?**~~ **Decided (iteration 14, §0.4 D1):** the bar is shell chrome that replicates the reference, with one view per tab. Every tab is then a full renderer, and the consequences are listed in §1.4.
2. ~~**What opens a tab?**~~ **Decided (iteration 14) for the sidebar:** a click opens the page in a new tab, or switches to it if it is already open (§1.3). Notification actions and deep links have a proposed default in §0.4 D3.
3. **Which pages can be tabs at all?** With §2 in place, time tracking no longer limits this. Is there any other reason to exclude a page?
4. **Persistence.** Are open tabs restored on relaunch? Reopening a closed tab?
5. **The last tab.** Can the user close it? What is shown with no tabs?
6. **The login and onboarding screens.** The login window is fixed-size and un-resizable. Is the bar shown there, shown with controls disabled, or hidden until sign-in?
7. **Satellites.** ~~GoLogin is the only separate window today (OF Manager was removed on 2026-12-21). Does it stay a separate window, become a tab, or both (pop-out)?~~ **Decided (iteration 12): GoLogin becomes a tab** in the embed bar, and is no longer a separate window. No pop-out is offered. Consequences to design in the bar's iteration:
   - **It needs the bar and a second tab.** As a tab, GoLogin is a second app tab with the full frame and timer, which §1.5 allows only after §2 step 4. Until both the bar and §2 step 4 are live (§0.3 step 9), nothing changes: GoLogin stays its own window on every shell. Shells older than the bar keep the window after that too.
   - **Closing the tab must keep the close guard.** Today `guardGoLoginWindowClose` in `electron/main.js` stops the window closing while a profile is still committing its session back to GoLogin. A tab close, the last-tab rule (question 5) and quitting the app must all go through the same check.
   - **Its own layout goes, but only when it becomes a tab.** `/gologin` skips `(main)`'s layout so it never runs a second time-tracking engine (`documentation/gologin.md`). Under §2 every tab is an equal view of one clock, so that reason falls away. As a tab it uses the frame from §4.2. As a window, before then, it keeps its own frame (§4.1).
   - **The minimum shell version (0.12.0) still applies.** GoLogin needs main-process code (the Orbita downloader, the session lock's lease) that older shells lack, so the refusal stays. Today the gate is `SATELLITE_PAGES["apps-gologin"].minVersion` in `Sidebar.tsx` (`documentation/gologin.md`). Phase 1 rewrites that file, so the gate moves with the sidebar entry: GoLogin's route-list entry (§4.3) carries the minimum version, and the sidebar refuses below it as it does now.
   - **The satellite mechanism** (`SATELLITE_PREFIXES`, `openSatellite`) has no user once GoLogin leaves it. Whether it is removed or kept for a future window is left to the bar's build.
8. **Windows chrome.** Custom frame with `titleBarOverlay`, or keep the native frame and put the bar beneath it?
9. **Overflow.** Scroll arrows, shrinking tabs, or a tab-list menu?

Questions 3 to 6, 8 and 9 have proposed defaults in §0.4 (D2 and D4 to D8).
10. **Tab titles.** ~~Where does each page's title come from?~~ **Answered in §4.3:** a route list the renderer owns.

### 1.8 Delivery notes

- **Simplify before tagging.** The simplify pass (§0.1) runs on the bar's code before the tag in step 2 of rule 14, so the shipped build is the cleaned-up one.
- **Rule 14 applies.** Because the bar needs a native build, ship it in the two-push order: push the code with `appUpdateConfig.ts` entries still `null`, tag, **wait for both release builds**, verify the release, and only then arm the config.
- **Feature-detect everything.** The renderer must not assume the bar exists. On a shell without it, the app behaves as today.
- **Docs.** [`documentation/electron.md`](documentation/electron.md) (Files, IPC surface, window sizing, multi-window) and `DESIGN.md` both become inaccurate on delivery and are updated in the same change (rule 11).
- A new IPC surface means new rows in the `electron.md` IPC table and new optional entries in [`src/types/electron.d.ts`](src/types/electron.d.ts).

### 1.9 Acceptance criteria

- A top bar is present on the main window on macOS and Windows, containing back, forward, reload, a tab strip and the shell version.
- Back and forward reflect the active tab's real history and are disabled at the ends.
- Reload reloads the active tab and does not end a running time-tracking session.
- The bar stays visible and usable when the app page is on the loading splash, the offline screen, or has crashed.
- There is never more than one time-tracking engine, whatever tabs are open (§2.9).
- On a shell older than the bar, the app loads and behaves exactly as before.
- The version shown equals `app.getVersion()` of the running shell.
- Side by side with the reference screenshot, the bar matches it in layout, proportions, tab shape and states. Only the branding and the theme colours differ (§1.6). A person checks this from screenshots.
- Once a second tab is allowed, a sidebar click opens a page in a new tab, or switches to its tab if it is already open. `Cmd/Ctrl`+click always opens a new tab, even if the page already has one.
- With several tabs open, each notification produces one OS toast, and presence, global shortcuts and deep links act once (§1.4).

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
| Sign-in | Needs a way to obtain and refresh tokens outside Firebase's client | Shares the app's sign-in (same origin), as GoLogin already does |
| Event log | Must migrate from IndexedDB to disk | Same IndexedDB log, no migration |
| Fixing a tracking bug | New native build, installed only when each user updates | Vercel deploy, picked up at the next engine reload |
| Older shells | Two implementations of the same rules, kept in step by hand | One implementation, mounted in one of two places |
| Cost | A rewrite of the most bug-sensitive subsystem | One extra background renderer process |

**Recommendation: B.** The shell owns the engine's *lifetime and uniqueness*, which is what independence requires. The *rules* stay in web code, where they can be corrected the same day. This matters because hours feed pay, and `electron.md` already sets this split: capability in the shell, policy in the renderer.

The trade-off is that the engine's code is still served from Vercel, so a cold start with no network cannot start it. That is no worse than today, since clocking in already needs the server. If tracking must one day work from a cold offline start, A can replace B behind the same interface (§2.5) without changing any tab.

### 2.4 Design

```
 Tab 1   Tab 2   GoLogin …            views: show the clock, send commands
    \      |      /
     ▼     ▼     ▼
   Electron main process               broker: one engine, last known state,
     ▲            │                    command routing, crash restart, quit hold
     │ state      │ commands, power events
     │            ▼
   Hidden engine window (/shell/tracker)
     the only writer of the event log ──► existing /api/time-tracking/* routes
```

**The engine is the first service of the service host in §5.** The route `/shell/tracker` below becomes `/shell/host`, and the `tracker.*` and `trackerHost.*` channels in §2.5 are the tracking service's use of the generic `services.*` and `host.*` channels in §5.6.

**Engine (hidden window).**
- Loads a new route with its own minimal layout: sign-in, user settings and the tracker. No sidebar, notifications or onboarding.
- Uses a hidden `BrowserWindow` with `backgroundThrottling: false`. The macOS app already tracks this way when its window is closed to the dock.
- It is the only thing that writes the event log.

**Broker (main process).**
- Creates the engine when a signed-in page asks for it, and destroys it after sign-out.
- **Decides which engine runs, not the page.** On load, a page asks the broker first. If an engine is alive the page uses it, whatever the rollout switch says. The choice is held here until the next clock-out, so a page reloaded mid-shift cannot start a second tracker.
- Keeps the last published state, so a new tab shows the right clock at once.
- Accepts state **only from the engine's own window**, and commands only from Bluu app tabs. Satellites are read-only: least privilege, since a satellite has no need to command the clock. (The reason first given, that OF Manager rendered content supplied by fans, no longer applies because that window was removed on 2026-12-21. The rule stays.)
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

**Simplify passes (§0.1).** After steps 1, 2 and 5. Step 1 is where the engine and view split is easiest to leave half-done. Step 2 runs before the tag, so the shipped shell is the cleaned-up one. Step 5 is itself a removal, and its pass checks that nothing still refers to the in-page engine.

| Shell | Page | Which engine runs |
|---|---|---|
| Old | Any | In-page, as today |
| New | Old (web rollback) | In-page. **Unsafe if a shell engine is already running**; see below |
| New | New, switch off | In-page, unless a shell engine is already running |
| New | New, switch on | Shell-owned. The page does not mount its own |

**Rollback rule.** A page from before step 1 does not know to ask the broker, so it would resume the same session alongside a running shell engine. From step 3 on, turn the switch off and let users clock out before rolling the web app back past step 1; otherwise fix forward. As a backstop, the shell refuses screenshot capture to any other window while its engine is running.

**No parallel shadow run is proposed.** A shadow engine would need its own session and log, and would double the screenshots. The rules are the same code in both modes, so the risk is in lifecycle, which a small cohort tests directly.

### 2.9 Acceptance criteria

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

Proposed defaults are in §0.4: question 1 is D10, question 2 is D6 and question 3 is D11.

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

HeroUI **3.2.9** is the current release and is already in `src/package.json` (uncommitted). It needs React 19 and Tailwind 4, which the app has. Its styling needs no provider and is plain CSS variables. The app adds `I18nProvider`, `RouterProvider` and the toast region for its own reasons (§3.5, §3.7). On 2026-12-22 these were checked against the installed 3.2.9 package and its bundled docs:
- every component in §3.6
- the tokens, selectors and contrast figures in §3.4
- the `globals.css` collisions in §3.5
- the layer stack and dependencies in §3.7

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
| 8. Developer experience | Write code from the docs of the installed version: `src/node_modules/@heroui/react/docs` (start at `llms.txt`), through the `heroui-react`, `heroui-theming` and `heroui-migration` skills in `.claude/skills`, as Rule 4 in §0.2 requires. Never write a token, class or prop from memory. `heroui-migration` covers v2 → v3 and is used as a lookup for v3 patterns only |
| 9. Complete customization | Customise through **theme variables**. A global `.button {}` override needs a recorded reason. `className` is for layout, not for colour, radius or type |
| 10. Open and extensible | Extend with `tv({ extend: … })`, and only once a second page needs the result |

**If the principles page and a component's API page disagree, follow the API page.** For example, the principles page shows `<Chip variant="success">`, but the Chip API takes `color="success"` and uses `variant` for emphasis.

**Order of preference when building anything:**

1. A HeroUI component as it ships.
2. Several HeroUI components composed in the page.
3. A shared composition, once two pages need it.
4. A custom component, only if HeroUI has nothing for the job. It is built from HeroUI tokens and React Aria, and listed in the register (§3.6) with its reason.

### 3.4 Theme

The CSS below is the theme's source of truth. It goes in `globals.css` directly after `@import "@heroui/styles"`.

**Tokens go in `@layer theme` and component overrides in `@layer components`, never unlayered.** A later rule in the same layer beats HeroUI's own rule, which is all an override needs. Unlayered CSS would also beat every `className` utility on those parts, and any named theme added later.

Because the light block matches `:root`, it also outranks HeroUI's built-in dark values in dark mode. **Every colour token set in the light block is therefore set again in the dark block.** Tokens that are the same in both modes go in the shared block.

```css
@layer theme {
  /* Shared: the same in every mode */
  :root {
    --radius: 0.5rem;
    --field-radius: 0.5rem;
    --font-sans: var(--font-inter);  /* Inter, loaded with next/font (notes below) */
    --scrollbar-thumb: var(--scrollbar);
    --tooltip-delay: 500ms;          /* HeroUI default 1500ms (§0.4 D14) */
  }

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
  }

  .dark,
  [data-theme="dark"] {
    color-scheme: dark;
    /* Theme Colors (Dark Mode) */
    --accent: oklch(68.97% 0.1230 241.02);
    --accent-foreground: oklch(15% 0.0246 241.02);
    --background: oklch(12.00% 0.0135 241.02);
    --border: oklch(28.00% 0.0135 241.02);
    --danger: oklch(58.50% 0.2020 23.09); /* supplied 59.40%; approved contrast change */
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

    /* Addition to the supplied theme: field edge at 3:1 or more (WCAG 1.4.11; §0.4 D21).
       Never set a shadow token to `none`: it would also remove the focus ring. */
    --field-shadow: 0 0 0 1px oklch(58.00% 0.0135 241.02), 0 1px 2px 0 rgba(0, 0, 0, 0.4);
  }
}

@layer components {
  /* Danger used as text reads --danger-soft-foreground (approved contrast change).
     This is every rule in @heroui/styles 3.2.9 that paints text-danger as text
     (the spinner is not text). Re-check after each HeroUI upgrade (notes below). */
  .field-error,
  .error-message,
  .date-input-group__segment[data-invalid="true"],
  .label--invalid,
  [data-invalid="true"] .label,
  [aria-invalid="true"] .label,
  .menu-item--danger .menu-item__indicator,
  .menu-item--danger [data-slot="label"],
  .list-box-item--danger .list-box-item__indicator,
  .list-box-item--danger [data-slot="label"] {
    @apply text-danger-soft-foreground;
  }

  /* The required-field asterisk: the same selectors as label.css */
  .label--required,
  [data-required="true"]:not([role="group"]):not([role="radiogroup"]):not([role="checkboxgroup"]) > .label,
  [data-required="true"]:not([data-slot="radio"]):not([data-slot="checkbox"]) > .label {
    @apply after:text-danger-soft-foreground;
  }
}
```

The light colours are kept exactly as supplied. Radius and font moved to the shared block. The light block's approved changes, in the table below, apply only when light mode is built (§3.12). **Nothing applies the light values today, but they sit on `:root`.** Any surface that does not set `.dark` therefore renders light, so the app's `<html>` and the shell's local pages (§3.9) must always carry `class="dark"`.

**Contrast changes (approved 2026-12-21).** Some pairs in the supplied theme measure below AA, which principle 2 requires. These changes are approved. Rows marked *light* are recorded for when light mode is built (§3.12) and are not applied now:

| Token | Measured | Needs | Change |
|---|---|---|---|
| `--danger` (light), under button text | 3.55:1 | 4.5 | *Light:* lightness 65.32% → **59%** |
| `--danger` (dark), under button text | 4.36:1 | 4.5 | Lightness 59.40% → **58.5%**, giving 4.53:1. The margin is 0.03, so the value is never rounded or converted to hex (§3.9) |
| `--danger` **as text**: field errors, invalid labels, required marks, invalid date segments, destructive menu and list items | 3.80:1 on a dark surface, 3.62:1 on a light one | 4.5 | Point those HeroUI rules at `--danger-soft-foreground` (the `@layer components` block above): 6.1:1 on a dark surface, 5.5:1 on a soft danger chip |
| **Field edges** (dark), WCAG 1.4.11: inputs, selects, checkboxes, radios, date, number and OTP fields | 1.52:1 for HeroUI's 14% white ring. The field fill equals `--surface`, so the ring is the only edge. 1.28:1 for `variant="secondary"`, which has no ring | 3.0 | `--field-shadow` ring at 58% lightness: 4.13:1 on a surface and at least 3.49:1 on every dark surface. Every part with `shadow-field` takes it from the token |
| `--muted` (light), as text | 4.41:1 on the background, 3.99:1 on `--surface-tertiary` | 4.5 | *Light:* lightness 55.17% → **52%** |
| `--focus` (light), the focus ring | 2.51:1 on the background | 3.0 | *Light:* lightness 68.97% → **61.5%** |
| Accent text on a soft accent chip (light) | 4.22:1 | 4.5 | *Light:* darken `--accent-soft-foreground` slightly |

The dark-mode changes are already in the CSS above and apply in Phase 0. Dark mode is otherwise sound:
- body text 17.2:1 and muted text 6.8:1 on a surface (5.7:1 on `--surface-tertiary`)
- placeholders 6.8:1
- button text on the accent 7.2:1
- the focus ring at least 6.5:1
- every soft chip (accent, success, warning, danger) at least 5.5:1

`--border` (1.21:1) is for decoration only and never the edge that identifies a control. The unchecked Switch track (20% of the foreground) measures 1.86:1 on a surface. That is accepted, because the white thumb identifies the control (17.7:1 on a surface, 9.5:1 on the track) and its position shows the state. The same 58% edge is used wherever an outline has to mark a state, such as the embed bar's active tab (§1.6).

Figures are WCAG ratios computed from the `oklch()` values, with translucent tokens blended in sRGB as the browser does.

When light mode is built, `--accent`, `--success` and `--warning` are **fill colours only** there (at most 2.7:1 as text). Coloured text uses HeroUI's `*-soft-foreground` tokens.

**Notes on using the theme:**

- **Inter must be loaded** with `next/font` as `--font-inter`, set on `<html>`. It replaces Google Sans, and self-hosting removes a third-party request at start-up. The app's `@theme inline` lines for `--font-sans` and `--font-mono` must be removed (§3.5), or they win.
- **`--scrollbar-thumb` follows `--scrollbar`** (shared block). Page scrollbars read `--scrollbar`, but tables, menus and drawers read `--scrollbar-thumb`, so otherwise the two differ.
- **Do not add a `border` to a Card or field.** HeroUI draws a 1px edge in the shadow: `--surface-shadow` for Cards, and `--field-shadow`, raised above, for fields. A border would show twice. Setting `--field-border` alone draws nothing, because `--field-border-width` is `0px`.
- **Fields use the default variant everywhere, including inside a Card.** HeroUI's docs suggest `variant="secondary"` on a Surface. In 3.2.9 that variant removes the shadow (`shadow-none`) and with it the field's only edge (1.28:1). The default field matches `--surface` in dark mode, and its ring is what marks it.
- **Tooltip delay.** HeroUI reads `--tooltip-delay` once from `<html>`, on the first tooltip, and caches it. Change the value in the CSS, never at runtime. Collapsed-sidebar tooltips (§4.2) depend on it.
- **Re-check the overrides after every HeroUI upgrade.**
  - From `src/`, `grep -n 'text-danger' node_modules/@heroui/styles/dist/components/*.css` must list nothing beyond the `@layer components` block above, apart from `-soft` and `-foreground` tokens and the spinner.
  - The heroui-theming skill's `list_tokens.mjs` must still show every token the theme sets.

### 3.5 Running both libraries during the migration

shadcn and HeroUI use **the same variable names for different things**, so they cannot simply be loaded together:

| Name | In shadcn | In HeroUI | If ignored |
|---|---|---|---|
| `--accent` | Neutral hover grey | Brand blue | Every menu and list hover on old pages turns blue |
| `--muted` | Background grey | Text colour | Old muted panels become mid-grey blocks |
| `--radius` | 10px | 8px | Old corners change by about 2px (acceptable) |

**Approach: HeroUI's names win from day one, and old code moves onto them in one mechanical commit.**

- Rename the colliding classes everywhere, including in `components/ui`: `bg-accent` and `bg-muted` → `bg-default`, `text-accent-foreground` → `text-default-foreground`, `text-muted-foreground` → `text-muted`. In dark mode shadcn's grey and HeroUI's `--default` have the same lightness, so old pages barely change.
- **Point the shadcn-only names at HeroUI tokens until they are deleted, a background and its `-foreground` together.** One `:root` rule in the theme's `@layer theme` serves both modes, because a `var()` resolves on `<html>`, which carries `.dark`. The mappings:
  - `--card` / `--card-foreground` → `--surface` / `--surface-foreground`
  - `--popover` / `--popover-foreground` → `--overlay` / `--overlay-foreground`
  - `--primary` / `--primary-foreground` → `--accent` / `--accent-foreground`
  - `--secondary` / `--secondary-foreground` → `--default` / `--default-foreground`
  - `--destructive` → `--danger`, `--ring` → `--focus`, `--muted-foreground` → `--muted`, `--input` → `--border`

  One visible change: today's near-white primary buttons become blue with dark text (7.2:1).
- **Remove only what collides, and keep the rest until Phase 10.** Unlayered CSS beats HeroUI's layered styles, and `@theme` is global. Removing the old blocks wholesale would also stop Tailwind generating `bg-card`, `bg-primary`, `ring-ring` and the sidebar and chart classes that unmigrated pages use. In `globals.css`:

  | What | Phase 0 | Why |
  |---|---|---|
  | Old `:root` / `.dark` values of `--background`, `--foreground`, `--border`, `--accent`, `--accent-foreground`, `--muted`, `--radius` | Remove | HeroUI owns these names. The unlayered values would override the theme |
  | Old values of `--card`, `--popover`, `--primary`, `--secondary`, their `-foreground`s, `--destructive`, `--ring`, `--input`, `--muted-foreground` | Replace with the aliases above | |
  | `@theme inline`: the radius scale (`--radius-sm` to `--radius-4xl`), `--font-sans`, `--font-mono` | Remove | They replace HeroUI's scale (multiples of `--radius`) and the Inter mapping |
  | `@theme inline`: `--color-*` lines for names HeroUI also maps (background, foreground, accent, accent-foreground, muted, border) | Remove | Identical to HeroUI's own mapping |
  | `@theme inline`: `--color-*` lines for shadcn-only names (card, popover, primary, secondary, destructive, ring, input, muted-foreground, `sidebar-*`, `chart-*`) and app names (`action-blue`, `hover-bg`, `border-subtle` and the rest) | **Keep** | Unmigrated pages use the classes they generate |
  | App tokens in `:root`: `--z-*`, `--action-blue`, `--sidebar-*`, `--hover-background`, `--border-subtle` and the rest | **Keep** | Unmigrated pages read them. The `--z-*` values change (§3.7) |
  | `@import "shadcn/tailwind.css"` and `@import "tw-animate-css"` | **Keep** | shadcn components use their `data-*` variants and enter/exit animations. HeroUI's CSS uses none of those variants (checked on 3.2.9), so they do not interfere |
  | The global `button, a, [role="button"], input, select, textarea, [tabindex] { transition-property… }` rule | Remove | It drops `transform` and `box-shadow` from HeroUI's transitions, which kills the press animation and the focus-ring fade |

- **IDs change typeface.** `font-mono` is mapped to Google Sans today. Once that mapping goes, codes such as CR0001 use a real monospace font.

**Rules while both exist:**

- A file imports from HeroUI **or** from `components/ui`, never both.
- **Overlays on one page move together.** Radix and React Aria each trap focus and block outside clicks. A HeroUI Select inside a Radix Dialog is expected to misbehave; Phase 0 tests this.
- **The frame is the one exception, and it is tested for.** From Phase 1 until each page is redesigned, the HeroUI frame's overlays (*Go to*, the notifications tray, the user menu) sit around pages that still use Radix. Paint order is already known: once §3.7's stack is set, every HeroUI overlay draws above every Radix one (100000 against 50), whichever opened first. The test is therefore about **focus and dismissal**. Radix's focus trap can keep focus out of *Go to*, and an outside click can close the wrong layer. Phase 0's overlay test covers these pairings: `Cmd/Ctrl+K` while a Radix Dialog is open, a Radix Dialog opened from a HeroUI Dropdown, and `Esc` closing only the top layer. If a pairing fails, the frame's overlay waits for the page's Radix overlay to close, and the fault goes in the delivery notes.
- **Both toast systems run until Phase 10.** 116 files call Sonner's `toast` directly, and its `Toaster` is mounted once in the root layout. Phase 2 adds HeroUI's toast region **beside** it. Sonner's `Toaster` stays in the root layout, for every surface, until the last Sonner import is gone in Phase 10. A page moves to HeroUI's toast when it is redesigned. Otherwise a page still waiting for its phase, such as the Sharing page's Undo toasts, would show no toasts at all.
- A lint rule blocks `components/ui`, hex colours and palette classes in finished folders, so they cannot slip back.

### 3.6 Component mapping

| Today | HeroUI | Note |
|---|---|---|
| Button, Toggle, ToggleGroup | Button, ButtonGroup, CloseButton, ToggleButton, ToggleButtonGroup | |
| **Badge** | **Chip** | HeroUI's *Badge* is a count or dot pinned to another element |
| Dialog / AlertDialog | Modal / AlertDialog | |
| Sheet, Drawer | Drawer; Sheet for swipeable mobile panels | |
| DropdownMenu | Dropdown | |
| Command + Popover pickers | The shared `TokenPicker` (`DESIGN.md`, Token Picker) for people, creators, groups and labels; ComboBox for free typing with suggestions, such as fans | Replaces the hand-built pickers |
| Input, Textarea, Label, Form | TextField, TextArea, NumberField, SearchField, InputGroup, Fieldset, Form, FieldError | Validation messages come from the field, not custom text |
| Select, Checkbox, RadioGroup, Switch, Slider | Same names | |
| Calendar | Calendar, DatePicker, DateRangePicker, TimeField | See the timezone rule in §3.7 |
| Table, Pagination | Table (sorting, selection, expandable rows, virtualization), Pagination | Replaces the 23 raw tables |
| Accordion, Collapsible | Accordion, Disclosure | |
| Tabs, Breadcrumb, Separator, Tooltip, Popover, Skeleton, Alert, Card, Avatar | Same names (Breadcrumbs) | Creators and staff keep one shared avatar component each |
| Progress, Loader | ProgressBar, ProgressCircle, Meter, Spinner | |
| Sonner (116 files) | Toast | `toast.error` → `toast.danger`. Both run until Phase 10 (§3.5) |
| Hand-built empty states | EmptyState | The empty states in §4.6. Exported in 3.2.9 but it has no docs page, so work from its types |
| 6-digit code boxes | InputOTP | Training's emailed sign-in code |
| Keyboard hints | Kbd | `Cmd/Ctrl+K`, `/` and the shortcuts in *Go to* |
| Tag lists, avatar stacks | TagGroup, AvatarGroup | Filter chips that can be removed; stacks of assignees |
| Hand-built option lists | ListBox | The list inside *Go to* (§4.2) |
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
| File upload | Snips, training, applications | `DropZone` from `react-aria-components`, styled with tokens. HeroUI does not export it; it becomes a direct dependency in Phase 0 (§3.7) |
| Hover card | 6 files | Popover on press, which also works by keyboard and touch |
| Carousel | 1 page | Redesign without one |

HeroUI's docs and agent tools also mention Pro components. **Do not import them, and do not rebuild them one for one.** Start from what the page needs.

**Register of approved custom components.** Starts empty. Expected entries: the Mini App's time axis and completion animation, the chart wrapper, the shift coverage grid, the session evidence timeline, and the rich text editor. The sidebar, stat card and kanban board are shared compositions of HeroUI parts, so they do not count as custom. Anything else needs a reason recorded here.

### 3.7 Rules that protect existing behaviour

- **`onPress` does not bubble like `onClick`.** Clickable rows that contain buttons need re-testing one by one. This cannot be a find-and-replace.
- **`asChild` becomes one of two things.** For a link that looks like a button, use `buttonVariants` on `next/link`. To change the element a HeroUI part renders, use its `render` prop.
- **Layering is set in Phase 0, not discovered.** HeroUI's stack is fixed:
  - Modal, Drawer and Sheet sit at `--z-index-overlay` (100000, in `@heroui/styles` base).
  - Toasts sit at 100001.
  - React Aria places popovers, menus and tooltips at 100000 as an inline style, which CSS cannot lower.

  The app's own layers sit far below:
  - `--z-overlay: 50` holds Radix overlays, GoLogin's close guard and Orbita gate, and the timesheet tooltip.
  - `--z-banner: 60` holds the update banner, the announcement card, the navigation progress line, and the invite and input-monitoring prompts.
  - `--z-toast: 70` has no users.

  As things stand, every HeroUI Modal, *Go to* included, would cover the banners and the progress line. It would also cover `NoConnectionModal`, the in-app offline screen, which is a Radix Dialog at 50. (`offline.html` is a separate shell page and shares no document with them.) Sonner is not affected: its own default z-index is 999999999.

  **Phase 0 keeps HeroUI's stack and raises the app's above it:**
  - `--z-banner` becomes 100010.
  - `NoConnectionModal` gets a z-index above `--z-banner` until Phase 1 rebuilds it on HeroUI.
  - The unused `--z-toast` is deleted.
  - **Sonner's z-index is left alone.** Setting it to an app token would lower it.
  - `--z-overlay` stays at 50 for the Radix overlays until Phase 10.

  Find the elements with `grep -rn 'var(--z-' src/app src/components`. The overlay test (§3.5) confirms the result.
- **React Aria packages are direct dependencies.** Today `react-aria-components` and `@internationalized/date` are only installed because HeroUI needs them, yet this plan imports both: `DropZone` for uploads, `Autocomplete` for *Go to*, and the date types for every date field.
  - Phase 0 adds them to `src/package.json` at **exactly** the versions `@heroui/react` resolves: 1.23.0 and 3.12.4 for HeroUI 3.2.9, checked with `npm ls react-aria-components @internationalized/date`.
  - Every HeroUI upgrade bumps them in the same commit.
  - A second copy would split React Aria's contexts, so `I18nProvider` and `RouterProvider` would silently stop reaching HeroUI's components.
  - Import `I18nProvider`, `RouterProvider` and `Virtualizer` from `@heroui/react`, which re-exports them. Import from `react-aria-components` only what HeroUI does not export.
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
| **0. Foundation** | Theme (§3.4), Inter, token rename and the `globals.css` clean-up table (§3.5), the layer stack and React Aria dependencies (§3.7), locale set-up (`I18nProvider`, §3.7), lint rule, overlay test including the frame pairings (§3.5). Route list (§4.3). `CLAUDE.md` UI rules updated (§3.9). Delete dead code: the `/dashboard` demo and its 8 components, the 9 unused shadcn files, unused CSS. `components/data-table.tsx` is the only user of `@tanstack/react-table` and `@dnd-kit`, and only `/dashboard` imports it, so both packages go too | Whole app, mechanical | Old pages look nearly the same, apart from blue primary buttons, Inter and visible field edges. The banners and `NoConnectionModal` draw above a HeroUI Modal. The overlay test results and the Switch-track measurement are recorded |
| **1. App shell** | Sidebar, page header, *Go to*, notifications, user menu, timer, update and system dialogs, as shaped in §4.2. `AppLayout` moves into a shared layout (§4.8) | 41 page files import `AppLayout` (45 files in all) | The shell renders once and no longer remounts on navigation. Every app-wide mount listed in §4.8 still runs |
| **2. Shared parts and pilot** | Avatars, chips, people / creator / fan pickers, page header, filter bar, empty and loading states. HeroUI's toast region is added beside Sonner's (§3.5). Proven on **Settings** (forms) and **Resources** (list, filters, dialogs) | 2 pages | Both pages are approved as the new reference, and `DESIGN.md` is rewritten from them |
| **3. Everyday apps** | Home, tasks, time tracking and timesheet, snipping tool, prompt library; login and onboarding. The Password Manager placeholder is not redesigned. It leaves the sidebar in Phase 1 (§4.2) | 78 files, 17k lines | Every page's behaviour inventory passes. Home keeps its `TEMP ANALYTICS` lines until `CLAUDE.md` says to remove them |
| **4. Admin and SMM portals** | Users, sharing, shifts, notifications, training admin; accounts, growth, bonuses | 127 files, 29k lines | Every page's behaviour inventory passes. Access and permission changes behave as before |
| **5. Creator portal (staff side)** | Custom requests, content planning, creator management, submissions, onboarding, analytics | 14 files, 7k lines | The 2,331-line custom requests page is split up |
| **6. CA portal** | Dashboard, salary, sales, disputes, campaigns, customs, shift calendar, analytics | 58 files, 21k lines | Every pay figure matches the old page for the same month |
| **7. Satellite windows** | GoLogin (OF Manager was removed on 2026-12-21, which took this phase from 29 files and 9k lines to 18 and 5.7k). Redesigned as a window, keeping its own frame. It becomes a tab once the embed bar and §2 step 4 are both live (§0.3 step 9, §1.7 question 7) | 18 files, 5.7k lines | Launch, the close guard, the session lock and the 0.12.0 refusal behave as before |
| **8. Public pages** | `/join`, `/model-submissions`, `/training`, `/download`, the front door (`/desktop-only`), share pages (`/p`, `/s`), terms, raffle | 57 files, 12k lines | Each page works on a phone and in an ordinary browser, and saved or in-progress forms and tests still open |
| **9. Creator Mini App** | `/creator`: dashboard, customs, content requests, welcome guide, the shell and its sign-in screens, the time axis (spine), dialogs and both navigation bars | 18 files, 2.7k lines, plus a 4k-line data layer, theme and stylesheet that mostly stay | Tested inside Telegram on iOS and Android (§3.8a). The rules in §3.8a still hold |
| **10. Finish** | Delete:<br>• `components/ui`, shadcn and the `shadcn/tailwind.css` import<br>• Radix, cmdk, vaul, sonner, react-day-picker, `tw-animate-css`<br>• `embla-carousel-react` (its one user, custom requests, loses its carousel in Phase 5)<br>• `@tabler/icons-react`, Google Sans, and JetBrains Mono if §3.11 says so<br>• the aliases, kept `--color-*` mappings and app tokens from §3.5, and `--z-overlay`<br><br>No theme switch exists to remove. `next-themes` (root layout, `defaultTheme="dark"`) is replaced by `class="dark"` on `<html>`. It goes here, not earlier, because `components/ui/sonner.tsx` reads `useTheme` | – | §3.10 is met. `git grep -nE 'next-themes\|tw-animate\|embla' -- src` finds nothing (unescape the `\|` when running it) |

**Why this order.** The shell comes first because it frames every page, and moving `AppLayout` also fixes two known problems: the sidebar hang and the prefetch cost (`CLAUDE.md`). The pilot comes before the portals so the pattern is agreed on two pages, not repeated across forty. The CA portal is late because it shows pay, and by then the patterns are proven.

**Dark only.** The app stays dark. `next-themes` is set to `dark`, system detection stays off, and no theme switch is built. The light half of the theme CSS stays in the file as supplied but is never applied. New code still uses semantic tokens (`bg-surface`, `text-muted`) and never hard-coded colours, so light mode can be added later without redoing pages (§3.12).

**The Mini App while it waits.** It shares the root layout, `globals.css` and six shadcn components (Avatar, Button, Dialog, Popover, Sidebar, Loader), so Phases 0 to 8 touch it even though its own redesign is Phase 9:

- **Phase 0:** it takes the new font and the renamed tokens with everything else. Its own colours come from `theme.ts` and do not change. Compare every screen before and after, including dialogs and popovers, which render outside the page's own wrapper.
- **Phase 2:** HeroUI's toast region is added beside Sonner's (§3.5). The two Mini App files that call Sonner keep working, because Sonner's `Toaster` stays in the root layout until Phase 10. They move to HeroUI's toast in Phase 9.
- **Phases 1 to 8:** no other change to `/creator`.

**Steps for each page:**

1. Read the page's spoke in `documentation/` (§0.2). Write down what the page is for, its main action, who uses it, its pattern (§4.4), and its behaviour inventory (§0.2).
2. Redesign it from HeroUI components, invoking the HeroUI skills first (Rule 4, §0.2), with a short mockup for approval on larger pages.
3. Build it with its overlays, empty, loading and error states.
4. Check behaviour against the old page and the inventory from step 1: permissions, every action, keyboard use. Visual review is by screenshots from a person, not a headless browser. The page must pass the same-app test (Rule 5): beside the four references, its screenshots look as if they were taken from the same app.
5. Delete the old components, then add the folder to the lint rule.

**Polishing each set.** When a set of pages has been through those steps, run `/impeccable polish` on those surfaces (§0.2, Rule 6). A large phase can polish in several sets as its batches land. Every page is polished before the phase closes.

**Closing a phase.** When every page in the phase has been through those steps and been polished, run the simplify pass (§0.1) over the whole phase before the next one starts. It runs on the phase's diff, not page by page, because duplication between pages only shows up across them. Shared compositions are extracted at that point, which is when a second page makes them worth extracting (§3.3, principle 10).

### 3.8a The Creator Mini App (Phase 9)

Creators open it **inside Telegram**, on a phone, to answer one question: what do I owe, and is anything late? `DESIGN.md` §7 records why it looks as it does. The redesign changes the components and colours. **It keeps these rules**, because each one came from a measured failure or a client decision:

- **Sign-in and data are untouched.** `CreatorPortalShell`, `initData` sign-in and the Firestore listeners keep working as they do now.
- **The time axis stays the main idea.** Work sits on one vertical line in the order it is due, not in a card grid. The axis, its "now" marker and the completion animation are custom components (listed in the register), built from HeroUI tokens.
- **Every state is a shape plus a colour, never colour alone.** Urgency stays a closed set (`late`, `today`, `soon`, `later`, `undated`), now drawn from HeroUI's `danger`, `warning`, `accent` and `default` tokens.
- **The button says "Done"**, never "Mark Completed" or "Submit for review". Every completion can be undone, from every screen that offers it. Customs need a second confirming step and content requests complete in one tap.
- **One primary button per screen.** This matches HeroUI principle 1.
- **Every control is at least 44px.** HeroUI's `lg` Button is 44px below 768px wide and 40px from 768px up (`h-11 md:h-10`); `md` and `sm` are smaller everywhere. So phones get 44px from `size="lg"`, but Telegram Desktop and tablets at 768px or wider need extra hit area. Check other parts the same way before relying on them.
- **Field text is at least 16px and zoom is never blocked**, so iOS does not zoom on focus.
- **`min-h-dvh`, not `min-h-screen`**, because Telegram resizes its webview.
- **A failed listener shows an error with a Retry button, never an empty list.** The empty state is reachable only from a successful load with no documents.
- **No service worker, no install prompt, no sign-in page.** Telegram is the only way in.
- **Four destinations**, declared once in `nav.ts` and shared by the bottom bar and the desktop sidebar. Past four, the bar needs rethinking.
- **Haptic feedback stays optional.** It is silently skipped when Telegram does not offer it.

**Verify before building.** HeroUI's overlays (Modal, Drawer, Popover, Select) lock page scroll and trap focus through React Aria. Test them in the Telegram webview on iOS and Android, with the keyboard open and with the webview expanded and collapsed. If one misbehaves, the portal keeps its own dialog until it is fixed.

### 3.9 Effect on other requirements and documents

- **§1 (embed bar).** The bar, `loading.html` and `offline.html` are local pages with no React. They can use the prebuilt `@heroui/styles` CSS plus the §3.4 theme, **bundled in the app and not loaded from a CDN**, because they must work offline. Each sets `class="dark"` on its `<html>`, or it renders the light half of the theme (§3.4). The theme is bundled exactly as written in `oklch()`: dark `--danger` passes button contrast by only 0.03, so rounding it or converting it to hex can fail AA. That part needs an Electron build (rule 14).
- **§2 (time tracking).** Independent. The timer reads `useTimeTrackingContext()`, whose shape does not change.
- **`DESIGN.md`** is rewritten in Phase 2. These rules end: Google Sans only, no shadows, white overlays instead of greys, Action Blue, and `custom-requests/page.tsx` as the reference. The separate looks for the application form, installer page, front door and training (§8–11) end in Phase 8, and the Mini App's section (§7) in Phase 9. §7's rules, listed in §3.8a, move into the new `DESIGN.md`. The email style stays, because HeroUI does not render email. Still valid: colour carries meaning, numbers use `tabular-nums`, and the avatar seed.
- **`CLAUDE.md`** changes when Phase 0 ships: the UI rule in Context, rules 7 and 13, and the UI stack in `architecture-overview.md`. **Until then the current shadcn rules still apply.**

### 3.10 Acceptance criteria

- No imports from `@tabler/icons-react`, `components/ui`, `radix-ui`, `@radix-ui/*`, `cmdk`, `vaul`, `sonner` or `react-day-picker`. 
- No `@heroui-pro` package.
- In the Mini App, every rule in §3.8a still holds, and it has been tested inside Telegram on iOS and Android.
- No palette classes, white / black overlay classes or hex colours in page code, except in named theme or chart files.
- No raw `<button>`, `<input>`, `<select>`, `<textarea>` or `<table>` outside registered custom components.
- Every custom component is in the register, with a reason.
- No context has more than one `primary` action.
- All text (WCAG 1.4.3), focus rings and control edges (1.4.11) meet AA in dark mode, and every flow works by keyboard alone.
- The banners, the navigation progress line, Sonner toasts and `NoConnectionModal` (or its HeroUI replacement) draw above every HeroUI overlay (§3.7).
- `react-aria-components` and `@internationalized/date` are direct dependencies at the versions `@heroui/react` resolves, and `npm ls` shows one copy of each.
- Moving between pages does not remount the shell.
- Pay, hours and permissions are identical before and after.
- Every line of each page's behaviour inventory (§0.2) still works, and nothing was removed without an approved entry in the page's brief.

### 3.11 Open questions

1. **Does JetBrains Mono go in Phase 10?** Codes such as CR0001 can use the system monospace font instead (§3.5). Proposed default: §0.4 D12.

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
- **The "Cloudsync" mockups are dropped**, and their `REDESIGN/` folder has been deleted. The only visual direction is HeroUI with the §3.4 theme.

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
- **Left: the page title**, as the page's `<h1>`, at the end of a breadcrumb trail: *CA Portal / Dashboard*, or *CA Portal / Fan Analytics / fan name* on a record page. The portal name is text, not a link. Pages outside a portal show the title alone. The title comes from the route list (§4.3), so it appears the moment navigation starts and stays through loading and errors.
- **Middle: page actions.** One `primary` at most, then `secondary`. The rest go in a Dropdown.
- **Right: Go to, timer, notifications**, in that order on every page.
- **The page description goes.** If a page needs explaining, the explanation goes in its empty state, or beside the control it is about.
- **When space runs out**, secondary actions move into the Dropdown first, then the *Go to* label becomes an icon, then the title truncates. The timer and bell never shrink. At the 1024px window floor, with the sidebar open, the header is about 880px wide.
- **Loading** shows as a thin line on the header's lower edge, driven by the existing `NavigationProgress`.

**Timer.** State icon, state word and time, so state is never colour alone. It stays a link to Time Tracking, because `NavigationWatchdog` only sees links. People without that page do not see it. Its once-a-second update stays inside the timer and never re-renders the header (§2.12).

**Go to.** A Modal holding a HeroUI SearchField and ListBox, opened from the header or with `Cmd/Ctrl+K`.
- **Keyboard wiring.** The two are joined by React Aria's `Autocomplete` from `react-aria-components` (§3.7). Focus stays in the search field while the arrow keys move through the list and `Enter` opens the highlighted page. HeroUI's own `Autocomplete` component is a select-style popover, not this.
- **If HeroUI's parts do not work inside it,** *Go to* goes in the register (§3.6) as a custom component.

It lists the pages this person can open, by full name ("CA Portal · Dashboard"), with recent pages first. It works from the permissions already in memory: **no API call and no Firestore read.** It finds pages only. Searching people, creators and fans is an open question (§4.9).

**Sidebar**

- Home, Resources and Tasks, then **Quick Access** (the five portal pages opened last, latest first), then the portals as collapsible groups at the bottom. Groups start collapsed, and opening a page collapses its group (decided 2026-12-24). A Quick Access row names its portal in full on a small line above the page, with an arrow from it down to the page; on the icon rail the portal's icon sits in the corner of the page's.
- An admin has about 30 destinations, so the list scrolls and portal groups stay collapsible.
- **Every portal gets its own icon.** Admin and Creator Portal share one today, and so do CA and SMM Portal.
- **When collapsed, tooltips show the full name.** "Admin", "Dashboard" and "Custom Requests" each exist in two portals with the same icon, so the icon rail cannot tell them apart.
- GoLogin is marked as opening its own window until the embed bar and §2 step 4 are both live. After that it opens as a tab (§1.7 question 7) and the mark goes. Its 0.12.0 minimum shell version moves to its route-list entry (§4.3).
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
| Tasks | Index | A board of cards (decided 2026-12-24): recurring work first, then columns by status for an admin and by due date for an assignee, with the people list kept |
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
- **The embed bar is about 44 real pixels**, measured from the reference (§1.6). The two bars together still take less height than today's top bar and title block.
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
  - **What `AppLayout` does besides drawing, and must keep doing in the new layout:** it redirects a page the user cannot open back to `/` (the "No access" state in §4.6), it holds the `app-data` boot phase (`useBootPhase`), and it mounts `TimezoneNotice` app-wide (rule 9g). Each is a line in the frame's behaviour inventory.
  - **`(main)/layout.tsx` keeps every mount it has today**, outside the frame's route group: `NavigationWatchdog`, `NavigationProgress`, `DeepLinkRouter`, `SnipController`, the presence, timezone and version reporters, `DeploymentRefresher`, `TermsUpdateSignOut`, `EmailMigrationDialog`, the update banner and the announcement card. Onboarding depends on several of them too.
  - The module-scope `savedScrollTop` in `Sidebar.tsx` exists only because the sidebar remounted. It goes once the sidebar no longer remounts.
- **Phase 2** proves Form (Settings) and Index (Resources).
- **Later phases:** the first page of each remaining pattern is approved before the others of that pattern start. Today starts with Home (Phase 3), Schedule with Shift Management (Phase 4), Queue with Custom Requests (Phase 5) and Report with the first analytics page built.

The frame needs no Electron build. It ships before or after the embed bar.

**Not part of this:** page permissions, portal names, moving pages between portals, API routes, and any new cross-app search.

### 4.9 Open questions

1. **Should *Go to* also find people, creators and fans?** It would need a search route and has a read cost. Assumed no for v2.0 (§0.4 D13).

### 4.10 Acceptance criteria

- Every internal page uses the shared frame and is listed with a pattern in §4.4.
- Content starts at most 72px below the top of the app view.
- The frame looks the same on old and new shells, apart from the embed bar.
- No two entries in *Go to*, the tab strip or the collapsed sidebar have the same name.
- Moving between pages does not remount the frame, and onboarding and sign-in pages do not show it.
- *Go to* makes no network request.
- Every page has all the states in §4.6 that can occur on it.

---

## 5. Requirement: critical processes run in the shell, not in a tab

### 5.1 Statement

> Work that must happen **exactly once per machine**, whatever pages are open, moves out of the page and into a process the Electron shell owns. That covers time tracking, notifications, the Snipping Tool's capture handling and upload, presence, and the session checks. A tab only draws the interface and sends commands.

§2 already does this for time tracking. This section turns §2's design into the rule for every critical process, so the app scales to many tabs, many machines and many organisations without each new tab adding listeners, pings or duplicate alerts.

**Why it matters for the overall goal (§0):**

- **Correctness with many tabs.** Each tab is a full renderer (§1.4). Without this, N tabs means N OS toasts per notification, N presence pings, N snip shortcuts competing, and N listeners on the same documents.
- **Cost grows with users, not tabs.** Firestore reads and Vercel origin traffic (rules 9 and 9i) stay at one set per machine, however many tabs are open.
- **Reliability.** A crashed or reloaded tab no longer stops tracking, drops a notification or loses a snip mid-upload. The shell supervises and restarts the process that does the work.
- **Same-day fixes.** The rules stay in web code served from Vercel, so a bug in notifications or snips is fixed with a deploy, not a native release that each user must install.

### 5.2 Where each process runs today

The page does far more than draw. `(main)/layout.tsx` and `LazyProviders` mount, in every main window:

| Process | Today | Problem with several tabs |
|---|---|---|
| Time tracking | `TimeTrackingProvider` | Several writers on one session (§1.5). Solved by §2 |
| Notifications | `NotificationsProvider` (`useNotifications`): a Firestore listener, the OS toast via `notifications.show`, the sound, the unread badge | One toast, one sound and one listener **per tab** |
| Snipping Tool | `SnipController`: configures the shortcut and tray item, receives captures (`snip:captured`, `snip:recorded`), uploads, copies the link, notifies | Main sends captures to `mainWindow` only. Several controllers would each re-configure the shortcut |
| Presence, version, timezone | `PresenceReporter`, `AppVersionReporter`, `TimezoneReporter` | One ping per tab. The cost figures in `CLAUDE.md` count windows from presence pings |
| Session checks | `useUserData` detects displacement by another device. `TermsUpdateSignOut` signs out stale sessions | Each tab reacts on its own, and a sign-out can race the clock-out (§2.6) |
| Deep links | `DeepLinkRouter`, fed by `deeplink:route` to `mainWindow` | Which tab gets the link? |
| Update and announcement prompts | `UpdateAvailableBanner`, `AnnouncementCard`, `EmailMigrationDialog`, `InputMonitoringPrompt` | The same prompt in every tab |
| Per-page by nature | `NavigationWatchdog`, `NavigationProgress`, `DeploymentRefresher`'s reload, analytics | None. These belong to each tab |

### 5.3 Options

| | A. Main process (Node) | B. Service host: one hidden window the shell owns (recommended) | C. One hidden window per process |
|---|---|---|---|
| What it is | Each process rewritten as Node code in `electron/` | §2's engine window, generalised. It loads `/shell/host` and runs every shell-owned service | §2's engine window repeated for each process |
| Sign-in, Firestore | Needs its own token handling, and no IndexedDB | Shares the app's sign-in and Firestore cache (same origin) | Same as B |
| Fixing a bug | New native build, installed when each user updates | Vercel deploy | Vercel deploy |
| Processes | None extra | One | One per service |
| A bug in one service | Can take the whole app down | Can crash the host, and so every service, until the shell restarts it | Contained to its window |

**Recommendation: B.** It is the pattern large Electron apps use: a supervised background process beside the windows (VS Code's shared process, for example). It keeps §2's split: **the main process owns capability, the host owns stateful work and rules, tabs own the interface.** A is rejected for the reason §2.3 gives: no web sign-in, and each fix would need a native build. C costs a process per service on the lowest-spec machines (§2.10).

**Isolation inside the one host** (§0.4 D18). Each service runs in its own error boundary and its own async context, so an exception in one never reaches another. A crash of the whole process is covered by the shell's restart (§2.6), and tracking resumes from its log. If a service turns out to crash the host, it can move into its own window behind the same interface, without changing any tab.

**Later, behind the same interface.** If a service ever has to run with no network at cold start (§2.11 question 1), or without a DOM, it can move to an Electron `utilityProcess`, as VS Code later did with its shared process. Nothing in this section rules that out, and no tab would change.

### 5.4 The three layers

| Layer | Holds | Does not hold |
|---|---|---|
| **Main process** | Native capability: idle and input sensing, screen capture, power events, the tray and HUD, global shortcuts, OS toast display, badges, deep-link receipt, the clipboard, downloads. Supervision of the host. Routing between host and tabs | Firebase, business rules, anything that changes with a deploy |
| **Service host** (`/shell/host`) | Every service in §5.5: the Firestore listeners and API calls they need, their rules, their state. Exactly one per shell, created after sign-in and destroyed after sign-out | Any visible interface |
| **Tabs** | Pages, dialogs, banners and toasts. Per-page work: the navigation watchdog and progress line, the tab's own deploy reload, analytics | A second copy of any service |

### 5.5 Services

| Service | Moves to the host | Main gains | Stays in the tab | Switch |
|---|---|---|---|---|
| **Tracking** (§2) | All of §2.4's engine | §2's broker | The clock display and commands | `tracking` |
| **Notifications** | The Firestore listener, unread count, the sound, the decision to show an OS toast | Toast clicks go to the broker, which opens or switches to the action's tab (§0.4 D3). Badges set from host state | The tray list, which reads the host's published state (§0.4 D20) | `notifications` |
| **Snips** | Configuring the shortcut and tray item from the user's settings, receiving captures and recordings, uploading, finalising, copying the link, the "copied" notice | `snip:*` events go to the host once it has claimed the service. The clipboard and OS toasts are reachable from the host | The Snipping Tool page | `snips` |
| **Presence** | Presence, app version and timezone reporting | – | – | `presence` |
| **Session** | Displacement by another device, the terms sign-out, and the order of every sign-out: clock-out first, then sign-out (§2.6) | Sign-out reaches every tab and then the host | The sign-out button, which sends a command | `session` |
| **Routing** | Deciding which tab a deep link, notification action or snip link opens in | Deep links go to the broker, not `mainWindow` | – | (part of the bar) |
| **Prompts** | Deciding whether an update, announcement, migration or input-monitoring prompt is due, and whether it is safe to show (clocked out, not updating) | – | Drawing the prompt, in the **active tab only** | `prompts` |

**Not moved in v2.0:** each tab's own `users/{uid}` listener. Every page's permissions read it, so moving it means broadcasting the user document to every tab, which is a much larger change. Its cost with ten tabs is measured under §0.4 D17. Firestore already runs with `persistentMultipleTabManager`, so tabs and the host share one local cache.

**The order services move in.** Tracking first (§2.8 steps 1 to 3). Then notifications, session, presence and snips, which together remove every duplication listed in §1.4. Prompts and routing follow. **All of these are live before a second tab is allowed** (§0.3 step 9).

### 5.6 The interface

§2.5's channels become generic, so **a new service is a web deploy, not a native build.** Main routes messages by service name and does not need to know what a service does.

| Channel | Direction | Purpose |
|---|---|---|
| `services.status()` / `onStatus()` | Shell → tabs | Which services the host has claimed, their health, and the host's contract version |
| `services.getState(name)` / `onState(name)` | Shell → tabs | The service's last published state, replayed at once to a new tab |
| `services.command(name, op, args)` | Tab → host | Resolves with the host's answer. Commands run one at a time per service and are safe to repeat |
| `services.onNotice()` | Shell → active tab | Messages for the user, shown as toasts or prompts |
| `host.claim(name, version, capabilities)` | Host → shell | Claims a service. Main refuses a second claim and anything not from the host window |
| `host.publish(name, state)` / `host.onCommand(name)` | Host ↔ shell | State out, commands in. State has a size limit |
| `host.native.*` | Host → shell | The native capabilities the services need: OS toasts, badges, the clipboard, snip configuration, capture. Accepted only from the host |

**Rules for the interface**

- **The host's own preload is the only one with `host.*`.** Tabs' preload has `services.*` and never `host.*`. Main checks the sender of every `host.*` message against the host window. This follows the shell's existing posture: separate preloads per surface, nothing trusted by origin alone.
- **Main does not allowlist commands.** A command can do nothing that the tab could not already do with the user's own token against the same API, so routing it widens nothing. The host validates every command, as an API route validates its body. Native capabilities are the opposite: each one is a named channel in main, checked against the host window.
- **Each host channel has exactly one subscriber.** Today's preload removes listeners with `removeAllListeners` (`power:event`, `snip:captured`, `notification:*` and others). That works only while one component listens, and `CLAUDE.md` already records two failures from it. The host is the one subscriber for every channel it claims.
- **Both sides announce what they support.** The host and the shell are updated separately, so either can be older. The snip bridge's `supportsRecording` and `acceptsBinaryCapture` flags are the pattern: the host's `claim` names its capabilities, and the shell answers with its own. Neither side may assume the other's version.
- **Old shells.** On a shell without the host, `services.*` is absent and every service runs in the page exactly as today. Each service is written once and can mount in either place, as §2.8 does for tracking.

### 5.7 Hardwired channels that build A must reroute

These main-process channels send only to `mainWindow` today. If build A (§0.3 step 4) does not make each one routable to the host or to a chosen tab, moving notifications or snips would need another native build.

| Channel | Goes to, once the service is claimed |
|---|---|
| `snip:captured`, `snip:recorded`, `snip:failed`, `snip:shutter`, `snip:rec-started`, `snip:upload-progress`, `snip:pending-changed`, `snip:audio-prefs` | Host |
| `snip:navigate` | Broker, which opens or switches to the Snipping Tool tab |
| `notification:activated`, `notification:navigate`, `notification:action`, `notification:reply`, `notifications:play-sound` | Host decides, then the broker routes to a tab |
| `deeplink:route` | Broker |
| `power:event`, `app-closing` | Host (tracking), plus each tab where it already listens |
| `updater:*` | Host decides if it is safe, the active tab draws it |
| `oauth-callback`, `oauth-error` | Unchanged. Sign-in happens before the host exists |

Each reroute is **conditional**: until the host claims the service, the channel goes to `mainWindow` as it does today. So build A changes nothing until a switch is turned on.

### 5.8 Rollout

- **Build A is the host, the broker and the reroutes in §5.7**, with tracking as its first service (§2.8 step 2). It does nothing until a page asks for the host.
- **Each later service is a web deploy** with its own switch, read over HTTP (rule 9c). It is enabled by cohort, as tracking is in §2.8 step 3: one user, one group, everyone.
- **The shell decides where a service runs, and holds that until a safe point**, the same rule as §2.4. For tracking the safe point is clock-out. For the others it is the next host restart. A page never starts its own copy of a service the host has claimed.
- **Removing the in-page copies** happens with §2.8 step 5, once no shell older than build A remains.
- **Simplify pass (§0.1)** after build A, before the tag, and after each service moves.

### 5.9 What does not change

- **API routes, Firestore rules and indexes** (§0.2). The host calls the same endpoints with the same payloads.
- **Notification content and delivery rules** (`notifications.md`, rules 5 and 15). Only where the listener runs changes. Telegram delivery is server-side and is untouched.
- **The Snipping Tool's capture design** (`snipping-tool.md`): the transparent surface, main's crop, the recorder window, the signed upload slot. Only the renderer side of the hand-off moves.
- **Presence semantics.** **Presence now means one ping per machine, not per window.** The cost section in `CLAUDE.md` estimates open windows from presence pings, so it needs a new method once presence moves. Note this in `CLAUDE.md` in the same change.

### 5.10 Acceptance criteria

- With five tabs open: one notifications listener, one OS toast and one sound per notification, one presence ping per interval, one snip upload per capture, one heartbeat.
- Closing, reloading or crashing any tab, including the one that started a snip upload, loses no notification, snip or tracked time.
- Killing the host restarts it. While it is down, tabs show which services are interrupted, with Retry once the restart limit is reached. Nothing fails silently.
- A notification click opens or switches to the action's tab.
- A shell older than build A, and a host older than the shell, both behave as specified in §5.6.
- No service's switch, turned off, takes effect mid-shift for tracking or mid-upload for snips.

### 5.11 To verify before building

1. **A hidden window can play the notification sound** without a user gesture. Electron's `autoplayPolicy` on the host's `webPreferences` should allow it.
2. **Firestore with the host and several tabs.** How `persistentMultipleTabManager` picks its primary client when the host is one of them, and what the reads cost with ten tabs open.
3. **Memory** of the host with every service running, on the lowest-spec machine (extends §2.10 item 2).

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
| 9 | 2026-12-21 | §0.1: a simplify pass closes every critical iteration (the embed bar, §2 code rollout steps, each §3.8 phase); §1.8, §2.8 and §3.8 point to it |
| 10 | 2026-12-21 | §0.2: read the relevant `documentation/` spoke before touching code, and preserve functionality (behaviour inventory per page, no silent removals); linked from §0, §3.8 and §3.10 |
| 11 | 2026-12-22 | Refreshed after OF Manager was removed from the codebase: §1.7 question 7, §2.3, §2.4 and its diagram, §3.6 (upload row and custom-component register), §3.8 Phase 7 (recounted: 18 files, 5.7k lines), §4.2 sidebar note. No new requirements |
| 12 | 2026-12-22 | §1.7 question 7 decided: GoLogin becomes a tab in the embed bar, not a separate window, with the consequences listed there. §3.8 Phase 7 and §4.2 note that it stays a window until the bar ships |
| 13 | 2026-12-22 | Final review before the build. Status changed to build plan; out-of-scope areas named (§0). Added §0.3 (build order) and §0.4 (open decisions with proposed defaults). GoLogin-as-tab now also needs §2 step 4, and its 0.12.0 gate has a named home. §3.4 CSS made final for dark mode (danger 58.5%, `--scrollbar-thumb`, `--tooltip-delay`, danger-as-text selectors), and `class="dark"` made required. §3.5: both toast systems run until Phase 10; the frame's overlays over Radix pages are tested. §3.6 gains EmptyState, InputOTP, Kbd, TagGroup, AvatarGroup, ListBox. §3.8: Done-when filled in, Password Manager out of Phase 3, Phase 10's theme-switch line corrected, counts refreshed. §4.8 lists what `AppLayout` and `(main)/layout.tsx` must keep doing. Acceptance criteria no longer drafts |
| 14 | 2026-12-22 | §0.4 D1 decided: the embed bar is part of the shell and replicates the reference (`documentation/redesign/embed-bar-reference.png`) in look and function, with the renderer below. One view per tab. D3 decided for the sidebar: a click opens the page in a new tab, or switches to it if open. §1.2, §1.3, §1.6, §1.7 and §4.5 updated, and the bar is about 44px tall. §1.4 adds the per-tab duplication that must run once per shell. New defaults: D15 (`+`), D16 (utility icon), D17 (tab limit) |
| 15 | 2026-12-22 | §5 added: critical processes (notifications, snips, presence, session checks, deep-link routing, prompt decisions) move into one shell-owned service host, generalising §2's engine. Three layers: main holds capability, the host holds stateful work and rules, tabs hold the interface. Generic `services.*` / `host.*` interface so later services ship as web deploys; §5.7 lists the `mainWindow`-only channels build A must reroute. §1.4's lead-tab idea replaced by §5. §0.3 build A widened and step 5a added. New decisions D18 to D20 |
| 16 | 2026-12-22 | §3 audited against the installed HeroUI 3.2.9 and its theming rules.<br>• §3.4: tokens moved into `@layer theme` and overrides into `@layer components`, with a shared block for mode-independent tokens. The danger-as-text list is completed from the package, and contrast figures are re-measured (danger text 3.80:1). Field edges raised to WCAG 1.4.11 through `--field-shadow` (D21), and the secondary-field-in-Card rule dropped.<br>• §3.5: the `globals.css` clean-up is now a table of what goes and what stays until Phase 10. Aliases pair each background with its `-foreground`.<br>• §3.7: the z-index stack is set rather than tested (D22). `react-aria-components` and `@internationalized/date` become direct dependencies.<br>• Also: §3.8 Phases 0 and 10 updated (`tw-animate-css`, embla, the `shadcn/tailwind.css` import, why `next-themes` waits), §3.8a's 44px rule settled, *Go to*'s keyboard wiring named (§4.2), §1.6's active-tab outline moved to the 58% edge, §0.3 step 1 synced, and §3.10 adds 1.4.11, layering and dependency checks. D21 is open for the user. Rule 4 added to §0.2: the HeroUI skills are invoked first for all HeroUI work |
| 17 | 2026-12-22 | §0.2 Rule 6: every set of redesigned pages gets `/impeccable polish` on those surfaces, after the per-page steps and before the simplify pass. §0, the "How to use it" line and §3.8 point to it |
| 18 | 2026-12-22 | §0.2 Rule 5: the same-app pass test. A redesigned page is done only when its screenshots, beside the four references, convince a viewer that all of them come from the same app. §0 and §3.8 step 4 point to it |

Future iterations append numbered sections (§5, §6, …) above this log and add a row to it.
