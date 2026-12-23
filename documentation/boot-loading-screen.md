# Boot Loading Screen

> The boot animation covers the app **once per launch**, until a flicker-free first paint is ready. Every later page load — a new desktop tab, a reload — is covered by the frame's skeleton instead, and only until the frame is ready.

## Two kinds of page load

A desktop tab is its own page, so opening one loads the whole app again. It must not look, or wait, like the app starting.

| | App start | New tab or reload |
|---|---|---|
| Covered by | the animation (`LoadingScreen`) | [`FrameSkeleton`](../src/components/frame/FrameSkeleton.tsx) |
| Waits for | every phase, and at least 3s | `auth`, `route` and `app-data` only |
| The page itself | complete when the cover lifts | loads behind its own skeletons |

- **Which one it is** comes from the `bluu_started` cookie, set when the first cover lifts ([`pageLoad.ts`](../src/lib/pageLoad.ts)). It has no expiry, so all tabs share it and Electron drops it when the app quits.
- **The skeleton is in the page's HTML**, hidden until a small inline script sets `data-page-load` on `<html>`. That happens before any bundle has run. There is none at sign-in or under `/auth` and `/onboarding`.
- **`FrameSkeleton` copies `AppFrame`'s measurements** (sidebar widths, 48px header, page padding). Change both. It leaves the sidebar out when the shell draws it.
- **So a Home card needs a real loading state as well as its boot phase**: in a new tab nothing hides it. `ShiftCard` and `HeaderTimer` must never show "Clocked out" while `isHydrating`.
- **Nothing on this path may wait on the network if a cache can answer.** The "is this account active" check is remembered for 30 minutes in `localStorage`, shared by the tabs; `AuthWrapper`'s live user doc still ends access at once.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/components/LoadingScreen.tsx` | The loader UI (plays `src/public/loader.webm`) |
| `src/contexts/BootLoaderContext.tsx` | `BootLoaderProvider`, `useBootPhase`, `BootPhase`, `MIN_LOADER_MS`, `booted` latch |
| `src/lib/pageLoad.ts` | App start or not, and the skeleton's on/off switch |
| `src/components/frame/FrameSkeleton.tsx` | What a new tab or a reload shows first |
| `src/app/(main)/loading.tsx` | Reports phase `'route'` |
| `src/app/(main)/layout.tsx` | Mounts `BootLoaderProvider` **above** `AuthWrapper` |
| `src/components/AuthWrapper.tsx` | Reports phase `'auth'` |
| `src/components/frame/AppFrame.tsx` | Reports phase `'app-data'` |
| `src/app/(main)/(app)/page.tsx`, `src/components/home/` | Home's cards report `'home-*'` phases (`ShiftCard`, `NotificationsCard`, `PinnedResourcesCard`; tasks and growth from their own widgets) |

---

## Rules

### 1. Single persistent loader
Rendered in **exactly one place** — `BootLoaderProvider`, mounted in `src/app/(main)/layout.tsx` **above** `AuthWrapper`. It stays mounted for the whole boot so the `<video>` element **never remounts** (a remount restarts the animation → flicker).

**ANTI-PATTERN:** Do **not** render `LoadingScreen` anywhere else. [`DeploymentRefresher`](../src/components/DeploymentRefresher.tsx) covers the page before a stale-session reload with the frame's skeleton, which the incoming page paints too. See [electron.md](electron.md#deploymentrefreshers-rules).

### 2. Phase gating (report, don't control)
Components don't show/hide the loader directly — they **report** their loading state via `useBootPhase(key, loading)`. The loader stays up while **any** phase is pending.

| Phase key | Reporter | Cleared when |
|---|---|---|
| `'auth'` | `AuthWrapper` | Firebase auth resolves (returns `null` meanwhile; provider's loader covers screen) |
| `'route'` | `(main)/loading.tsx` | the route's layout has resolved, so there is a frame to show |
| `'app-data'` | `AppFrame` | the user doc and `usePermissions` have arrived (user groups + page permissions). Includes a one-commit `gatesSettled` bridge so home widgets mount and register their phases before this clears |
| `'home-resources'` | home page widget | its data resolves |
| `'home-notifications'` | home page widget | its data resolves |
| `'home-timetracking'` | home page widget | its data resolves |
| `'home-tasks'` | Tasks widget (`TasksHomeWidget`) — every user | the task list resolves (shares `useTasks`' uid-keyed cache with the Tasks page) |
| `'home-growth'` | Growth Tracking widget (`GrowthHomeWidget`) — mounted only for holders of `smm-growth-tracking`/`smm-admin` | its **first** load resolves (no pins = no request, resolves at once); a pin added later shows its own skeleton row rather than re-raising the loader |

**A phase that is never loading never reports.** The provider therefore checks once after mounting whether anything is pending. Without that, a page whose sign-in and permissions were already cached sat behind the loader until the 20s failsafe.

### 3. Lift timing
At app start the loader lifts at `max(all phases cleared, MIN_LOADER_MS)`.
- `MIN_LOADER_MS` = **3s** (in `BootLoaderContext.tsx`) — an aesthetic floor so the animation plays ≥1 full cycle; also bridges brief gaps between phases. It's a **minimum, not a fixed delay** — slower loads stay up longer.
- After first boot, a `booted` latch prevents the loader from ever reappearing for the session; in-app navigation relies on each view's own skeletons.
- A **reload** resets the latch, but is not an app start: it gets the skeleton. This includes `DeploymentRefresher`'s automatic reloads.

---

## RULE — Adding home-page widgets

Any new widget on the home page (`src/app/(main)/(app)/page.tsx`) that loads data **asynchronously MUST** gate the loader:

```ts
useBootPhase('home-<name>', isLoading);
```

Otherwise its skeleton/empty state flashes on boot before its data arrives. It also needs its own skeleton, for a new tab or a reload.

- Widgets that read only **already-gated** data (e.g. the live `useUserData` snapshot) do **not** need their own phase.
- This requirement is **home-page-specific** — other pages use normal in-place skeletons and must **not** add boot phases.
