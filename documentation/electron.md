# Electron Desktop Shell

Spoke for the `electron/` desktop wrapper. Read this before changing anything in `electron/main.js`, `electron/preload.js`, the build config, or any renderer code that calls `window.electronAPI`.

## What it is

A **thin Electron shell that loads the hosted Next.js web app** (`https://app.bluurock.com` — see [Two domains, one deployment](#two-domains-one-deployment)). It bundles almost no app code — the web app itself is served from Vercel. The shell exists to give employees a desktop app with native capabilities the browser can't offer (OS idle detection, screen capture, native notifications, deep-link OAuth) and to gate the app to desktop-only (`src/middleware.ts` admits requests whose UA contains `Electron/`).

### Two domains, one deployment

The same Vercel project serves **two hosts**. **`app.bluurock.com` is the official domain**; `bluu-backend.vercel.app` is legacy and being phased out (2026-10-08).

| Host | Who uses it |
|---|---|
| `app.bluurock.com` | **Everything new.** `PUBLIC_APP_ORIGIN` in [`src/lib/publicOrigin.ts`](../src/lib/publicOrigin.ts) builds every user-facing link from it, and the Electron shell loads it from build **0.16.0** (`BASE_URL` in `electron/main.js`). |
| `bluu-backend.vercel.app` | **Legacy — kept answering for backwards compatibility.** Shells older than 0.16.0 are pinned to it; old links, emails, Telegram menu buttons and provider webhooks still name it. Exported as `LEGACY_APP_HOST`. |

**How the legacy host stays compatible** ([`src/middleware.ts`](../src/middleware.ts)):

- **A browser page request on the legacy host gets a 308 to the same path + query on `app.bluurock.com`** — old shared snips (`/s`), prompts (`/p`), `/join` emails, `/download` links and bookmarks all land on the official domain.
- **Exempt from that redirect:**
  - **Electron user agents** — a pre-0.16 shell must never be redirected (see below).
  - **`/auth`** — `NEXT_PUBLIC_REDIRECT_URI` still names the legacy host, so Google returns there.
  - **`/creator`** — Telegram Mini App menu buttons set before the move name the legacy host, and a webview drops the `initData` fragment across a redirect.
- **`/api` never reaches the middleware**, so old shells' API calls, the Resend / Telegram / OnlyFans webhooks, and old `/api/public/snip/*` image URLs all keep answering in place. Static files (anything with an extension, e.g. the email logo) are likewise served directly.
- A **0.16+ shell** that is navigated to a legacy URL (an old notification `actionUrl`, a pasted link) rewrites it to `BASE_URL` in `will-navigate` and loads it in place, instead of handing it to the system browser.

Rules:

- **Never redirect Electron traffic on the legacy host.** Pre-0.16.2 shells compare `BASE_URL` with `startsWith` in `will-navigate`, `did-fail-load` and `did-finish-load` (0.16.2+ compare by origin via `isAppUrl()`); a pre-0.16 shell landing on a foreign origin kicks its own navigations out to the system browser and silently skips the offline-retry reset and the 0.9 zoom default. The same holds in reverse for any future domain move.
- **Never build a user-facing link from `window.location.origin`.** A pre-0.16 shell resolves it to the legacy host. Use `PUBLIC_APP_ORIGIN`.
- **The 0.16.0 origin switch logs every desktop user out once.** Auth state, `deviceId`, `sessionToken` and the time-tracking IndexedDB buffer are all per-origin (the app sets no cookies), so the first launch on the new origin starts clean and the user signs in again. The old origin's data stays on disk in the same Electron partition (a rollback build pointed at the legacy host would find it). The one hazard is an **unflushed time-tracking log** (see [time-tracking.md](time-tracking.md)): macOS is covered — `quitAndInstall` runs only after the renderer clocks out and flushes, and the old renderer has already booted and recovered any crashed session before the update dialog can be clicked. A Windows user who crashes mid-shift and reinstalls *before* relaunching would orphan that log; the stale-session cleanup closes the server side.
- **To finish retiring the legacy host:** add `https://app.bluurock.com/auth/callback` to the Google OAuth client's authorised redirect URIs and set `NEXT_PUBLIC_REDIRECT_URI` to it on Vercel (then drop `/auth` from the passthrough); register `app.bluurock.com` for the bot in BotFather and run `scripts/fix-creator-menu-buttons.js` (then drop `/creator`); re-point the Resend and Telegram webhooks (`scripts/set-telegram-webhook.js` now defaults to the official domain). The legacy host must keep serving until no pre-0.16 shell remains.

### The core constraint: two update channels
- **Renderer (the web app) updates instantly** via Vercel — but only reaches a user **on a full page load**, which a desktop app does not perform on its own. See [Renderer staleness](#renderer-staleness-the-app-that-is-never-closed).
- **The native shell updates in-app on both platforms.** **macOS** builds are Developer ID signed + notarized; **Windows** builds are signed through **Azure Artifact Signing from 1.0.0**. On both, `electron-updater` installs in place. **From 0.16.1 the shell never checks GitHub on its own** — the check runs only when `appUpdateConfig.ts` targets the user (or they use Check for Update); 0.16.0 and older Macs still check at launch and every 4 hours. **Windows shells older than 1.0.0** were self-signed and carry no updater, so they reinstall by hand **once** (onto 1.0.x) — the banner sends them to `downloadUrl`. Pushes are rare either way, and a mac user only picks one up when they **restart the app while clocked out** — so **never assume a given native version is deployed**.

**Implication for every change:** put capability + robustness in the native shell (`electron/`), keep *policy* in the renderer (`src/`). New native APIs must be **feature-detected** on the renderer side (`window.electronAPI?.x?.y`) so the renderer keeps working on older installed builds and can light up new behavior as users update. See the version-gated update nudge below.

## Files

| File | Purpose |
|---|---|
| `electron/main.js` | Main process: window creation, IPC handlers, deep-link OAuth, crash recovery, offline fallback, power events, lifecycle. |
| `electron/preload.js` | `contextBridge` — exposes `window.electronAPI` to the app's windows. |
| `electron/broker.js` | Where each service runs, and supervision of the hidden host. See [The service host](#the-service-host). |
| `electron/tabs.js` | The main window's tabs, as plain state. See [The embed bar](#the-embed-bar). |
| `electron/shell-bar.*`, `shell-bar-preload.js` | The embed bar's own local page and bridge. |
| `electron/sidebar.js` | The shell's sidebar, as plain state. See [The shell's sidebar](#the-shells-sidebar). |
| `electron/shell-sidebar.*`, `shell-sidebar-preload.js` | The sidebar's own local page and bridge. |
| `electron/shell-theme.css`, `heroui.min.css` | Theme and component styles for the shell's local pages, bundled so they work offline. |
| `electron/host-preload.js` | `window.bluuHost`, for the hidden service host **only**. |
| `electron/loading.html`, `loader.webm` | The start-up cover: a view over everything below the bar that plays the loader while the app loads underneath. See [boot-loading-screen.md](boot-loading-screen.md). |
| `electron/page-spinner.{html,css}` | The spinner over a new tab or satellite until it first paints. A child of that page's own view. |
| `electron/offline.html` | Local retry screen shown when the Vercel app can't load (bundled theme, logo and font + "Try again" button → `app:retry-load`, shown as "Connecting…" while the attempt runs). |
| `electron/widget.html` | The **Windows** timer HUD page (see [Session timer widget](#session-timer-widget-tray-title--docked-hud)). Renders nothing on its own — main sends it a finished string each second. |
| `electron/widget-preload.js` | Preload for `widget.html` **only** — exposes `onTick` plus the four drag channels (`setInteractive`/`dragStart`/`dragEnd`/`resetPosition`), and nothing else. Deliberately not the app preload; the drag channels carry no coordinates, and main accepts them only from the HUD window. |
| `electron/public/tray/*.png` | Timer-state glyphs (`*Template.png` + `@2x`), black + alpha. macOS template images; the Windows HUD uses the same files as a CSS mask. |
| `electron/snip.html` | The **Snipping Tool** selection surface (requires build **0.13.0+**; the page and the sidebar both gate on it) — one **fully transparent** window per display. It draws nothing but the rectangle being dragged: the desktop stays live underneath and there is no scrim. See [snipping-tool.md](snipping-tool.md). |
| `electron/snip-preload.js` | Preload for `snip.html` **only** — commit/cancel, a microphone **status read** and a settings hand-off, and **no image or media channel by design**. There is deliberately no `requestMic`: a permission prompt would take focus, and on a single display that cancels the snip. Not the app preload: that window is invisible, always-on-top and watching the mouse. |
| `electron/snip-record.html` | The **snip recorder** (build **0.14.0+**): the control bar shown while a recording runs, and the page holding the `MediaRecorder`. Opened only once the selection surfaces are destroyed, and marked **content-protected** so it is not in the recording it controls. See [snipping-tool.md](snipping-tool.md). |
| `electron/webm-remux.js` | Not a window — a pure-Node module `snip:rec-done` requires lazily to add a `Duration` and `Cues` to a finished recording. Must stay in `build.files`. See snipping-tool.md. |
| `electron/snip-record-preload.js` | Preload for `snip-record.html` **only**. Chunks go **out**; nothing sends this page anything. The desktop stream lives here and never reaches the app window, which loads remote content. |
| `electron/snip-frame.html` | The **recording frame** — a click-through border marking the region being recorded, shown for the life of a recording. No script and **no preload at all**: it has nothing to say to main. Sized to the rectangle grown by 3px per side, so its ink sits outside the crop. |
| `electron/public/tray/snip*.png` | Snipping Tool tray glyphs. `snipTemplate.png` (+`@2x`) is black+alpha for the macOS menu bar; `snip-win.png` is **white**, because Windows draws a tray icon as-is. |
| `electron/update-window.html` (+ `.css`, `.js`) | The **update window** (1.2.0+): the download and install progress. Its preload, `update-window-preload.js`, only receives what to draw. See [the update window](#the-update-window-120). |
| `electron/package.json` | App version, npm scripts, and the full `electron-builder` config (incl. the `build.files` allowlist). |
| `electron/public/logo/*` | App icons (`icon.icns`, `icon.ico`). |
| `electron/public/*.mp3` | Notification sound (played in the renderer). |
| `electron/build-assets/` | NSIS installer background. Signing key/cert are **gitignored** (see Security). |

> **`build.files` is an allowlist.** Any local file the main process loads at runtime (e.g. `loading.html`, `offline.html`) **must** be listed there or it won't be in the packaged `app.asar`. A missing file → `loadFile` fails silently. This has bitten us before.

## IPC surface

All renderer↔main communication goes through `preload.js` → `window.electronAPI`. Types live in `src/types/electron.d.ts` (new/optional APIs are typed `?:` because older builds lack them). Renderer must always feature-detect.

> **Every IPC handler checks its sender (0.16.2+).** `ipcMain.handle/handleOnce/on/once` are wrapped at the top of `main.js`, before any handler is registered, so a handler cannot be added without the check: the sending frame must be the app's origin (official or legacy) or one of our bundled `file:` pages. Anything else — a foreign page that got into a window — gets a rejected promise (`handle`) or a dropped message (`on`). The preload hands a page desktop screenshots, input events, the clipboard and the GoLogin launcher, so this is the second guard behind `will-navigate`, at the point the capability is used. Nothing uses `sendSync`; if something ever does, its dropped message would hang the renderer, so return a value instead.

> **Everything under `window.*` is sender-scoped** — see [Multi-window](#multi-window-the-main-window-and-its-satellites). A handler resolves its window with `senderWindow(event)`, so a satellite that calls `setSize` resizes *itself*.

| `electronAPI.*` | Direction | Main handler | Notes |
|---|---|---|---|
| `auth.startGoogleOAuth()` | invoke | `auth:start-google-oauth` | opens `/auth/google` in the external browser |
| `auth.onOAuthCallback/onOAuthError` | main→renderer | — | fired from the `bluu://` deep-link handler |
| `window.setResizable/setSize` | send | `window:set-*` | resize the calling window (login vs app); `setSize` **clamps to the work area** then re-centers |
| `window.getSize()` | invoke | `window:get-size` | current **outer** window size `[w,h]`; used to persist user resizes without title-bar drift |
| `window.getState()` | invoke | `window:get-state` | `{ width, height, isMaximized }` — outer size **plus** maximize state (optional; absent pre-fix) |
| `window.getWorkArea()` | invoke | `window:get-work-area` | work area of the display the calling window is on, in **DIPs** (optional; absent pre-fix) |
| `window.maximize/minimize/focus()` | send | `window:*` | (optional) |
| `window.close()` | send | `window:close` | **satellites only** — main ignores it for the main window, which must close through the clock-out flush (v0.10.0+) |
| `window.setAlwaysOnTop(bool)` / `isFocused()` / `setZoom(f)` / `getZoom()` | both | `window:*` | per-window, except `setZoom`: Chromium keeps zoom per origin, so it applies to every app page, and is remembered so a reload keeps it (v0.10.0+). `isFocused` is false for a tab that is not showing |
| `window.setOverlayIcon(dataUrl, desc)` | send | `window:set-overlay-icon` | **Windows** taskbar badge. The *renderer* draws the image, so the badge restyles without a native build. No-op elsewhere (v0.10.0+) |
| `window.flashFrame(bool)` | send | `window:flash-frame` | Windows/Linux taskbar attention (v0.10.0+) |
| `window.onUserResized(cb)` | main→renderer | `window:user-resized` | **user-initiated** resize/maximize only — never the programmatic auto-size (optional; absent pre-fix) |
| `window.onFocusChange(cb)` | main→renderer | `window:focus-changed` | focus/blur of *this* window — decide whether a message deserves a notification (v0.10.0+) |
| `window.openSatellite(idToken, opts)` | invoke | `window:open-satellite` | the generalised spawner (v0.10.0+). `closeSatellite(key)` / `listSatellites()` alongside it |
| `services.status()` / `getState(name)` | invoke | `services:status` / `services:get-state` | where each service runs, and its last published state (v1.1.0+). Open to satellites |
| `services.acquire(name, { preferHost })` | invoke | `services:acquire` | **ask before starting a copy in this page** → `{ owner, resume }`. Main window only, like the three below |
| `services.command(name, op, args)` / `retry(name)` | invoke | `services:command` / `services:retry` | run an action in the host; resolves `{ ok, value?, error? }` when it has finished |
| `services.report(name, { hold })` | send | `services:report` | the page's own copy says whether it is mid-something |
| `services.onStatus/onState/onNotice/onNavigate(cb)` | main→renderer | `services:*` | each returns its own unsubscribe function |
| `shellTabs.report({ pageId, title })` | send | `shell-tabs:report` | names this page's tab (v1.2.0+, like the three below). Main window only |
| `shellTabs.setMode({ signedIn, onboarding, maxTabs? })` | send | `shell-tabs:set-mode` | what the bar shows; see [The embed bar](#the-embed-bar) |
| `shellTabs.open({ pageId, path })` | invoke | `shell-tabs:open` | open or switch to a tab. `path` is validated like a satellite's. `{ handled: false }` = navigate here |
| `shellTabs.onGoTo(cb)` | main→renderer | `shell-tabs:go-to` | `+` or Cmd/Ctrl+T; returns its own unsubscribe function |
| `bluuHost.*` | both | `host:*` | the host's side: claim, publish, commands, events. Refused from every other window |
| `gologin.launch(idToken, profileId, deviceId)` | invoke | `gologin:launch` | Runs the GoLogin SDK **in main** to open a profile in **Orbita — a separate application window, not an Electron one**. In order: claims the server-side session lock (refuses with `in-use` + the holder if someone else has it), fetches **the caller's own** API token from `/api/gologin/launch-token`, instruments the Orbita downloader, then starts. Heartbeats the lock every 60s. Idempotent per profile; capped at 5 live sessions. **v0.12.0+** |
| `gologin.stop(profileId)` | invoke | `gologin:stop` | Two-step teardown: kill Orbita, **then** commit the profile back to GoLogin. The SDK's `stop()` does NOT close the browser — see [gologin.md](gologin.md). Bounded, re-entrant, and shared with the manual-close watcher and the quit path |
| `gologin.getSession(id)` / `listSessions()` | invoke | `gologin:get-session` · `gologin:list-sessions` | Serialisable snapshot only — never the SDK instance, never the token |
| `gologin.onSessionChanged(cb)` | main→renderer | `gologin:session-changed` | Broadcast to every window. Its remover is `removeAllListeners`, so **one subscriber per window** (see [gologin.md](gologin.md)) |
| `gologin.orbitaStatus()` / `ensureOrbita(v)` | invoke | `gologin:orbita-status` · `gologin:ensure-orbita` | Orbita is a separate Chromium build (hundreds of MB) from GoLogin's CDN. Only `downloadBrowserArchive` is replaced on the SDK's checker — extraction and hash verification stay the SDK's. v0.12.0+ |
| `gologin.busyProfiles()` / `closeDecision(d)` | invoke | `gologin:busy-profiles` · `gologin:close-decision` | Profiles open or still uploading, and the answer to the guard dialog (`cancel` / `force` / `after-completion` / `stop-and-close`). v0.12.0+ |
| `gologin.onCloseBlocked(cb)` | main→renderer | `gologin:close-blocked` | Main held the window open because sessions are live — either a commit in flight (`gl.stop()` uploads cookies and logins) or an open Orbita the window close would **not** close. Main draws no UI; the renderer owns the dialog. Same `removeAllListeners` caveat |
| `gologin.onOrbitaChanged(cb)` | main→renderer | `gologin:orbita-changed` | Download/install progress, throttled to 250ms. Fires **during a launch too**: the Orbita version a profile needs comes from its own user agent, so an update can start mid-session and the window blocks on it. Same `removeAllListeners` caveat |
| `timeTracking.getIdleTime()` | invoke | `timeTracking:getIdleTime` | `powerMonitor.getSystemIdleTime()` |
| `timeTracking.getInputIdleTimes()` | invoke | `timeTracking:getInputIdleTimes` | `{ any, keyboard, mouse }` seconds since last input of each kind; a per-type field is `null` where unmeasurable. Optional — v0.15.0+. See [Per-input idle](#per-input-idle-keyboard-vs-mouse) |
| `timeTracking.getActivitySince(sinceMs)` | invoke | `timeTracking:getActivitySince` | 5s idle-time samples (45-min rolling buffer) for accurate activity %. From v0.17.0 each sample also carries `keyboardIdle` / `mouseIdle` (null where unmeasurable) |
| `timeTracking.setInputMonitoring(bool)` | invoke | `timeTracking:setInputMonitoring` | Starts/stops the input-quality collector. Driven by the resolved `inputMonitoring` setting. Optional — v0.17.0+. See [Input-quality monitor](#input-quality-monitor-v0170) |
| `timeTracking.getInputEvents(sinceMs)` | invoke | `timeTracking:getInputEvents` | `{ source, permission, startedAt, keys: [t, kind, …] }` — key timings and **kinds**, never keys. Optional — v0.17.0+ |
| `permissions.inputMonitoringStatus()` / `requestInputMonitoring()` / `relaunchApp()` | invoke | `permissions:*` | macOS Input Monitoring: status (`IOHIDCheckAccess`), the one-time OS prompt (`IOHIDRequestAccess`) or the settings pane once refused, and a relaunch (macOS applies a new grant on restart). Optional — v0.17.0+ |
| `timeTracking.captureScreenshot()` | invoke | `timeTracking:captureScreenshot` | `desktopCapturer`, all screens → base64 PNGs |
| `timeTracking.setPowerSaveBlocker(bool)` | invoke | `timeTracking:setPowerSaveBlocker` | keep display awake while working |
| `timerWidget.update(payload)` | send | `timer-widget:update` | Always-visible session timer. Carries an **anchor**, not a time; **main-window only**. Optional — feature-detect. See [Session timer widget](#session-timer-widget-tray-title--docked-hud) |
| `notifications.show(opts)` | invoke | `notifications:show` | native `Notification` + optional renderer sound/navigate. **Routed to a window** via `opts.target` — see [Notifications](#notifications-routed-to-a-window) |
| `notifications.close(id)` | invoke | `notifications:close` | dismiss a banner shown with that `id` (v0.10.0+) |
| `notifications.onActivated/onReply/onAction(cb)` | main→renderer | `notification:*` | click (with `id`), macOS inline reply text, action-button index (v0.10.0+) |
| `clipboard.readImage()` | invoke | `clipboard:readImage` | `{dataUrl,width,height}` or null. The **only** clipboard read path — `clipboard-read` stays denied (v0.10.0+) |
| `files.save(opts)` | invoke | `dialog:saveFile` | native save dialog + write. Renderer supplies bytes, never a path (v0.10.0+) |
| `files.download(opts)` | invoke | `download:start` | streams an http(s) URL to disk with a save dialog — for large media. Progress via `onDownloadProgress`/`onDownloadDone` (v0.10.0+) |
| `files.showInFolder/open(path)` | invoke | `shell:*` | **only** paths this session wrote (v0.10.0+) |
| `permissions.requestScreenAccess/requestNotification` | invoke | `permissions:*` | OS permission prompts |
| `app.getPlatform()` | invoke | `app:getPlatform` | `process.platform` |
| `app.getVersion()` / `getVersions()` | invoke | `app:getVersion` / `app:getVersions` | fleet version reporting + update nudge |
| `app.setBadgeCount(n)` | invoke | `app:setBadgeCount` | macOS/Linux dock number. Windows has none — use `window.setOverlayIcon` (v0.10.0+) |
| `app.bounceDock(type)` / `cancelBounce(id)` | both | `app:bounceDock` / `app:cancelBounce` | macOS dock bounce (v0.10.0+) |
| `app.getPendingDeepLink()` / `onDeepLink(cb)` | invoke / main→renderer | `app:getPendingDeepLink` / `deeplink:route` | **non-OAuth** `bluu://` URLs, parsed but uninterpreted — see [Deep-link OAuth](#deep-link-oauth-bluu) (v0.10.0+) |
| `app.signalReady()` | send | `app:ready` | renderer signals React mounted |
| `app.closingFlushed()` | send | `app:closing-flushed` | renderer acks it finished flushing on close (see Clock-out flush) |
| `app.retryLoad()` | send | `app:retry-load` | offline screen "Try again" — reloads the **calling window's own** route |
| `power.onEvent(cb)` | main→renderer | — | native `suspend`/`resume`/`lock`/`unlock` (see Power events). Main window only |
| `updater.getPending()` | invoke | `updater:getPending` | result of the last check (`{version}` or null); **v0.8.0+ — feature-detect** |
| `updater.download()` | send | `updater:download` | begin download; only ever from an explicit user click. **v0.8.0+** |
| `updater.showWindow()` | send | `updater:show-window` | Brings the update window back to the front (1.2.0+). **Its presence tells a page that the shell draws the progress**; without it the page draws its own bar |
| `updater.isSupported()` | invoke | `updater:isSupported` | Can this shell install in place? The one `updater:*` handler registered on every platform (v1.0.0+). Read it through `canAutoUpdate()` in [`appVersion.ts`](../src/lib/appVersion.ts), never raw |
| `updater.onAvailable/onProgress/onStatus/onBeforeInstall`, `readyToInstall()` | both | `updater:*` | live on macOS and on Windows ≥1.0.0; on an older Windows shell the methods exist but no handler is registered |
| `clipboard.writeText(text)` | invoke | `clipboard:writeText` | writes from **main**. `navigator.clipboard.writeText` needs the document focused, and a snip completes while this window is hidden. Feature-detect |
| `snip.configure(config)` | invoke | `snip:configure` | arms/disarms the global shortcut + tray item. Main-window only, and **never cached to disk** — see [snipping-tool.md](snipping-tool.md). Returns `{ok, shortcutRegistered}`; `false` there means another app owns the combination. Also carries **`supportsRecording`**: capability negotiation running the opposite way to a version floor, so a new shell does not offer Video to an old page bundle that has no `onRecorded` listener |
| `snip.start()` | invoke | `snip:start` | the in-app "New Snip" button. Main-window only |
| `snip.onCaptured(cb)` / `removeCapturedListeners()` | main→renderer | `snip:captured` | the **cropped region only** — raw PNG bytes (`data`) when the renderer declared `acceptsBinaryCapture`, base64 (`dataBase64`) otherwise. The full screen never reaches a web context |
| `snip.onFailed(cb)` | main→renderer | `snip:failed` | the capture runs *after* the box is drawn, so a failure is otherwise silent — the user selected a region and nothing happened. Feature-detect |
| `snip.onNavigate(cb)` / `removeNavigateListeners()` | main→renderer | `snip:navigate` | the tray's "My Snips" — main asks the renderer to route, so the App Router transition is a normal client-side one |
| `snip.onRecorded(cb)` / `removeRecordedListeners()` | main→renderer | `snip:recorded` | a finished recording is waiting. Carries an opaque **token**, never a path — the bytes are in a temp file main owns. Feature-detect |
| `snip.uploadRecording(opts)` | invoke | `snip:uploadRecording` | **main streams the temp file to Cloud Storage** over the signed URL this window fetched. The one place in the app where main uploads; see [snipping-tool.md](snipping-tool.md) for the four reasons. Main-window only |
| `snip.discardRecording(token)` | invoke | `snip:discardRecording` | delete a queued recording for good — the slot was refused, or the user said so. A failed *transfer* keeps its file. Main-window only |
| `snip.listPendingRecordings()` | invoke | `snip:listPendingRecordings` | recordings still waiting to upload, failures included. The queue is a directory in `userData`, so this survives a quit, a crash and a reboot |
| `snip.onPendingChanged(cb)` / `removePendingListeners()` | main→renderer | `snip:pending-changed` | the queue changed; the page never polls |
| `snip.onUploadProgress(cb)` | main→renderer | `snip:upload-progress` | bytes **confirmed by the bucket** during a resumable upload, never bytes written to the socket |
| `snip.savePendingRecording(token)` | invoke | `snip:savePendingRecording` | the escape hatch — native save dialog + `copyFile` for a recording that will not upload. Does NOT clear the queue entry |
| `snip.onAudioPrefs(cb)` / `removeAudioPrefsListeners()` | main→renderer | `snip:audio-prefs` | the System audio toggle changed on the selection surface, which has no session. This window persists it |
| `updater.check()` | invoke | `updater:check` | run the GitHub check — **from 0.16.1 the only way a check starts**: `UpdateAvailableBanner` calls it when the config targets the user and they are behind, plus the "Check again" button and `CheckForUpdateDialog`. **v0.10.3+** — feature-detect; on an older shell the renderer falls back to re-reading `getPending()`, which there really can only change on a relaunch |

## Renderer staleness: the app that is never closed

"Vercel deploys in seconds" is true of the *server*. The **client bundle** only changes on a full page load, and the shell never performs one on its own:

- `main.js` reloads a window on exactly three events, all failures — `render-process-gone` (crash), `did-fail-load` (offline screen), and the offline screen's retry button. Nothing else.
- **Sleep/wake is not a page lifecycle event** (but `DeploymentRefresher` now treats a sleep as session staleness — below). The renderer keeps its process (`backgroundThrottling: false` keeps its timers alive), Firestore listeners reconnect silently, and `TimeTrackingContext` patches the sleep gap into the session log. All three paths are built to *survive* without a reload, which is exactly why none causes one. Clocking out doesn't reload either.
- There is no service worker and no `location.reload()` in app code.

The only other refresh path is Next's own: the App Router hard-navigates (`doMpaNavigation`) when an RSC response's build id differs from the client's. That fires only on a navigation that actually reaches the network, so a user who moves around the app picks up a deploy within minutes — and a user parked on one page (clock out → leave the app open → sleep → wake → repeat) picks it up **never**. Weeks-old client code against a current backend.

**Two mechanisms address this, and they are not alternatives:**

1. **Read policy over HTTP, not from the bundle.** Anything that decides whether a user is blocked, prompted or gated must not be a compiled-in constant, because a stale renderer never sees the new value. `fetchAppUpdateConfig()` → `GET /api/app-update` is the worked example: it is what makes "arm the config → the fleet is prompted" true for the never-quits user. Apply the same shape to any future kill switch.
2. **[`DeploymentRefresher`](../src/components/DeploymentRefresher.tsx)** (mounted in `(main)/layout.tsx`) forces the page load itself. It reloads on **two kinds of staleness**: a newer deployment (`GET /api/deployment` returns the id of the deployment serving production; the client learns its own id on first check), and a **stale session** — the machine slept, or the window was put away for a long stretch after real use. The second matters most on macOS, where the X button only hides the window: without it, a user "closes" the app at night and reopens the same page days later with dead router-cache entries (sidebar clicks that do nothing) and fetched-once data that never refreshed.

### DeploymentRefresher's rules

| | |
|---|---|
| **Stale = deployment** | `/api/deployment` id differs from the one this bundle first saw. Latched until the reload lands; not rate-limited. Checked on focus, blur, a clock-out transition and a 30-min backstop, at most once a minute. Open tabs and the service host share the answer; only a page's first check always asks for itself, because it learns which deployment the page came from. |
| **Stale = resume** | (a) a **wall-clock gap ≥ 5 min** in a 30s tick — the process was suspended (sleep); or (b) the window has been **unfocused ≥ 30 min after the user had focused it at least once since load**. Clause (b)'s "used since load" is the loop guard: a page reloaded in the background has never been focused, so it can't requalify until someone comes back and leaves again. |
| **Why focus/blur, not `visibilitychange`** | With `backgroundThrottling: false` — set on every window — Electron keeps `visibilityState` at `visible` even while hidden/minimised/occluded, so `visibilitychange` **effectively never fires** in the shell. Hiding a focused window blurs it, so blur is the "put away" signal. The native `power:event` wake signal is off-limits: `TimeTrackingContext` calls `power.removeEventListener()` (= `removeAllListeners`) in its effect cleanup, so a second listener would be torn out — hence the tick gap. |
| **Reloads in the background first** | While the window is unfocused, the tick reloads as soon as the page is stale and the gate allows — so reopening the app shows a fresh page immediately, not a frozen one. |
| **Graceful on return** | If the user comes back first, the frame's skeleton is painted **before** the reload is issued (two frames, with a 150ms timer fallback because a hidden window may never get a frame), and the new page paints the same skeleton — one continuous cover instead of a frozen page that suddenly blanks. A 15s failsafe lifts the cover if the reload was somehow cancelled. |
| **Mid-shift resume → `router.refresh()`** | A resume that cannot reload is **consumed on the focus return** with `router.refresh()`: it drops the client router cache (the stale prefetches behind dead navigation) and re-renders server components in place, without touching client state. Deployment staleness stays latched for clock-out. |
| **Not while a session is being created, resumed or closed** | `displayState` reads `clocked-out` for the whole of a Clock In request (server `start` → `initBuffer`) and for startup hydration, so the gate also requires `!isLoading && !isHydrating`, and re-tests `canReload` immediately before `location.reload()` (the cover takes frames to paint and a click can land in that gap). A reload in that window left the server session started with no local buffer → "clocked in on another device", timer never running, hours missed. Ending the busy period releases a deferred reload. |
| **A reload that does land mid-shift is lossless** | The watchdog's rescue and Next's own build-id hard-navigation reload clocked-in users on purpose / out of our control. `TimeTrackingContext` stamps `sessionStorage` on `pagehide` ([`sessionReloadStamp.ts`](../src/lib/sessionReloadStamp.ts)) and hydration resumes a stamped session (≤ 5 min old, matching sid) **regardless of `lastUpdated`**. Without it the 15-min freshness test — equal to the heartbeat period, and heartbeats run only while `working` — ended any session reloaded during a break/idle/pause or late in a cycle, leaving the user clocked out unnoticed. A crash fires no `pagehide`, so crash recovery is unchanged. |
| **Reloads only while `clocked-out`** | An **allowlist of one state**, not "not `working`" — `idle`, `paused` and `on-break` all mean the session is still open and are all excluded. Nor is it deferred to a quiet moment mid-shift; it simply does not happen. Every later trigger re-tests the gate, and clock-out is itself a trigger. Same gate, same form, in `UpdateAvailableBanner`. |
| **Never reloads** | over a desktop update that is downloading/installing ([`updateInFlight.ts`](../src/lib/updateInFlight.ts), set by `UpdateAvailableBanner`), while the focused input/textarea/contenteditable **holds unsaved text** (an empty focused field loses nothing — blocking on it let an autofocused search box pin a stale page forever), anywhere under `/onboarding`, or while the network is not usable — `navigator.onLine` false, **or a live probe of `/api/deployment` (8s timeout) failing** (an offline reload lands on the shell's offline screen instead of the user's page). `navigator.onLine` alone is not enough: right after a wake it is true while Wi-Fi/DNS are not up, and that background resume-reload is what stranded the window on the offline screen. A failed probe keeps the staleness latched and does not write the reload stamp; `online`, the 30s tick, focus and blur re-try. |
| **Rate limit** | Resume reloads are capped at one per 30 min, stamped in `sessionStorage` so the cap survives the reload itself. A reload is a burst of origin requests (rule 9i); no combination of timer behaviour may turn this into a poll. |
| **Fail-safe** | `/api/deployment` returns `{ id: null }` when it can't determine one (local dev). Null is treated as "don't know", never as "changed" — a per-request-varying id would put every client into a reload loop. |
| **Main window only** | It lives in `(main)/layout.tsx`; a satellite window has its own layout and must never reload under an operator mid-task. |
| **Renderer-only** | Nothing under `electron/` is involved, so it reaches every shell version with a plain deploy — once a user's renderer has loaded the new bundle. |

## Multi-window: the main window and its satellites

The shell owns **one main window and zero or more satellites**. A satellite is a co-equal top-level window loading an app route (today: GoLogin); it is *not* an Electron child window — a parented window is pinned above its parent on macOS forever, which makes the main window unusable.

**The rule that makes this work: no handler may close over `mainWindow`.** Every window-scoped IPC resolves its target with `senderWindow(event)`. Before v0.10.0 they were all hardwired to the main window, so a satellite calling `setSize` silently resized the *main* window. Per-window state (geometry) lives in the `winRecords` map by `win.id`, and per-page state (offline backoff, crash counters) in `views` by `webContents.id`, not in module-level variables.

`attachWindow(win, …)` and `attachView(win, wc, …)` apply one identical posture to every window and every page in it: navigation (app origin in-window, everything else to the system browser), `did-fail-load` → offline screen with backoff, `render-process-gone` → auto-reload with a 3-per-60s loop guard, unresponsive reporting, manual-resize reporting, focus reporting, the 90% zoom default, and the context menu. Each window's offline screen retries **its own route**, not the app root.

### Routes are a prefix allowlist, not an enum

`openSatellite(idToken, { path, key, … })` accepts **any path under an allowlisted prefix**:

```js
const SATELLITE_PREFIXES = [
  { prefix: '/gologin', accessPath: '/api/gologin/access', title: 'GoLogin' },
];
```

So `/gologin` and `/gologin/session/abc` both work — a popped-out console or a viewer ships as a **renderer-only change**. Adding a whole new *prefix* is the only thing that needs a native build, because each prefix names the access route that guards it.

The path is treated as untrusted input: same origin, under a prefix, no `..`, no `\`, no protocol-relative host. `key` identifies the window instance (defaults to the path) — a repeat call with the same key **focuses** the existing window rather than spawning a second. Capped at `SATELLITE_MAX` (8) windows.

**Permission is verified server-side before the window is created:** main POSTs the renderer's Firebase ID token to the prefix's `accessPath` and only proceeds on a 200. Hiding the sidebar item is a convenience; this is the gate a determined renderer cannot skip.

Satellites are destroyed on the main window's `closed` (hooked to `closed`, not `close`, so the clock-out flush veto still runs). Without that, `window-all-closed` never fires and the app never quits. Satellites themselves have **no** close flush — they hold no time-tracking state.

## The embed bar

One 44px row of the shell's own chrome at the top of the **main window** (build **1.2.0+**): back, forward, reload, the open pages as tabs, and the shell version. Satellites keep their native title bar.

**Structure.** The main window is a `BaseWindow`, which has no page of its own. It holds one local view for the bar and one `WebContentsView` per tab.

- `mainWindow.webContents` **does not exist**. Use `sendTo(mainWindow, …)` or `contentsOf(mainWindow)`, which mean the active tab.
- `winRecords` holds what belongs to a window (geometry). `views` holds what belongs to a page (offline backoff, crash counters), by `webContents.id`.
- A `BaseWindow` does not close its views' pages, and its `id` cannot be read after `closed`. Both are handled where the window is created.

| Piece | Job |
|---|---|
| [`electron/tabs.js`](../electron/tabs.js) | The rules: open or switch, close, sign-in modes. No Electron import; tests: `cd tests/electron-tabs && npm test` |
| `electron/main.js`, "The embed bar" | The views, layout, history, shortcuts, sender checks |
| `electron/shell-bar.{html,css,js}` + `shell-bar-preload.js` | The bar page. Local and sandboxed; it receives what to draw and sends a named action, never a URL |
| `electron/shell-theme.css` | A copy of the `.dark` theme in `globals.css`. **Change both**: a test fails if they differ |
| `electron/heroui.min.css` | `@heroui/styles`' own dist file. Copy it again after a HeroUI upgrade |

**Rules.**

- **One tab, until a page says otherwise.** `shellTabs.setMode({ maxTabs })` raises the limit, so allowing a second tab is a web change. Even then none opens unless the host runs time tracking, and a hosted service stays in the host while several tabs are open, because each page would otherwise run its own copy.
- **Who may have tabs is `SHELL_TABS`** in [`shellServicesConfig.ts`](../src/lib/shellServicesConfig.ts), **a rollout list in production, on for everyone under `npm run dev`** (`/api/shell/config`). It turns on the shell's sidebar and every hosted service for that person too, so no tab runs its own copy. `AuthWrapper` reads it on every page load and sends `maxTabs`.
- **Go anywhere in the app through [`openPage`](../src/lib/openPage.ts)** from the sidebar, *Go to*, a notification or a deep link: it switches to the page's tab, opens one, or navigates here when there are no tabs. `exact` also moves a tab that is already open to the address, for a notification about one request. A link inside a page stays a plain link and navigates its own tab.
- **`Cmd/Ctrl`+click in the sidebar always opens a new tab**, in front, even when the page already has one. With a page open twice, a plain click stays on the one in front, or goes to the one used last. Both return at the next launch. While a second tab is not allowed it is a plain click.
- **Sign-in shows no bar**, only the empty strip that moves the window; onboarding shows the controls and one tab that cannot be closed. `AuthWrapper` reports this. A web version that never reports gets the full bar.
- **Reload on the offline screen or a crashed page loads the app** instead of reloading that page. The offline screen is removed from history once the app loads, so Back never reaches them. Signing in or out clears history.
- **A new tab is a full page load, but not the app starting.** It shows a spinner drawn by the shell until the page first paints, then the frame's skeleton, never the boot animation: [boot-loading-screen.md](boot-loading-screen.md#two-kinds-of-page-load).
- **A tab that is not showing runs at full speed.** It keeps `visibilityState` at `visible`, and `setBackgroundThrottling(true)` was measured to change nothing once the window has been shown. Count its polling before raising `maxTabs`.
- **At most ten tabs** (`MAX_TABS` in `shellServicesConfig.ts`, so changing it is a web change). Opening another closes the tab longest out of use: the one that was in front longest ago, starting with restored tabs not opened since launch. Never the tab showing, and a tab with a dialog open only if every other one has one too.
- **A single tab cannot be closed.** It has no close button, and `Cmd/Ctrl+W` does nothing in the main window then. (At sign-in it still closes the window.)
- **The open tabs come back at the next launch**, once a page has allowed more than one (`maxTabs` ≥ 2). Until then the app opens on Home and saves nothing.
  - Saved in `userData/open-tabs.json`: page id, title and app path of each, and the position of the one in front, one second after any change and again when the window closes. Paths go through `normalizeAppPath` when read.
  - The tab that was showing opens first. The others return when a second tab is allowed and the host runs time tracking, and each loads its page when it is first shown.
  - Signing out deletes the file, and so does a page sending `maxTabs: 1`.
  - A page that crashes twice in a row is left for Home, so it cannot return at every launch.
- **Zoom applies to pages, never to the bar.** Window sizes are outer sizes, so a page is 44px shorter than its window.
- **Keyboard focus returns to the page** after any click on the bar and whenever the window gains focus.
- **Only the bar may have a drag area (`-webkit-app-region: drag`).** Chromium keeps a page's drag area after the view navigates away, so when the splash page and `offline.html` had one, the app that loaded after them received no clicks and macOS logged `Window move completed without beginning`. A test checks both files.
- **macOS** puts the traffic lights in the bar (`titleBarStyle: 'hidden'`). **Windows** uses a custom frame with the caption buttons over the bar (`titleBarOverlay`) and shows no menu bar; the shortcuts still come from the application menu.

**Shortcuts** (application menu, both platforms): `Cmd/Ctrl+[` and `]` back and forward, `R` reload, `T` *Go to*, `W` close the tab. In a satellite, `R` reloads it and `W` closes it.

## The shell's sidebar

The sidebar as a view of its own, left of the page and under the bar, so a page that reloads, crashes or is offline leaves it standing. It is on for whoever `SHELL_SIDEBAR` or `SHELL_TABS` names in [`shellServicesConfig.ts`](../src/lib/shellServicesConfig.ts); it needs a shell with `electronAPI.shellSidebar`. A browser, an older shell and anyone outside the switch get the page's own [`AppSidebar`](../src/components/frame/AppSidebar.tsx).

| Piece | Job |
|---|---|
| [`electron/sidebar.js`](../electron/sidebar.js) | The rules, and the check on everything a page sends. No Electron import; tests: `cd tests/electron-tabs && npm test` |
| `electron/main.js`, "The sidebar" | The view, its width, sender checks |
| `electron/shell-sidebar.{html,css,js}` | The page drawn. **A copy of `AppSidebar`'s look: change both** until no older shell is left |
| [`useShellSidebar`](../src/components/frame/useShellSidebar.ts) | The web half: sends the list, opens what is clicked, reports dialogs |
| [`shellIcons.tsx`](../src/components/frame/shellIcons.tsx) | Turns each `PageIcon` into shape data |

**Rules.**

- **The page decides what is listed and does the opening.** The shell draws the list and passes the row's id back, so a new page or a permission change needs no desktop release. The list is only what to show: the page guard and the server still decide access.
- **Quick Access is the page's too.** [`recentPages.ts`](../src/components/frame/recentPages.ts) keeps the pages opened last in `localStorage`, per person, and the page sends the five to show as `list.quick`, each with its `teamspace` (name and icon, from `teamspaceMark` in `lib/routes.ts`). A tab records its page when it navigates and when it gets the focus, since switching tabs navigates nothing. One teamspace is open at a time, in both sidebars: opening one collapses the rest. All are collapsed at every app start-up (which one is open is never saved to disk), and `sidebar.js` collapses one when a page in it is opened.
- **It appears with the page, never beside the start-up animation.** `BootLoaderProvider` calls `reveal()` when its cover lifts, and nothing shows before the first call after a launch. A later reload leaves it standing.
- **The view is made once it is switched on**, before it shows, so it costs nothing while off and is drawn by the time it appears. The list travels on its own channel, only when it changes.
- **Exactly one sidebar.** A page asks `isShown()` before its first paint. It is the one synchronous call in the preload, and main must always answer it. A page that reports itself without having asked is an older web version, which draws its own, so the shell turns its sidebar off.
- **A click always arrives.** The page answers each one. If it is loading, offline or crashed, or has not answered in 4 seconds, main loads the address itself. An action with no address (sign out, GoLogin) waits up to 30 seconds for a page that can do it. **Sign-out is only ever done by a page**, because only a page clocks out first.
- **A dialog in the page covers the sidebar**, so nobody leaves a half-filled form. Found by the dialog's backdrop (`BACKDROPS` in `useShellSidebar`): **a new kind of dialog must be added there**. It is cleared whenever the page is replaced, so it cannot stay locked.
- **The account menu is drawn in this view**, a copy of [`UserMenu`](../src/components/frame/UserMenu.tsx): change both. A view cannot draw outside itself, so while the menu is open over a collapsed sidebar, main widens the view over the page with a see-through background; the page does not move.
- **Signing out wipes the list.** `userData/shell-sidebar.json` holds only the switch and whether the sidebar is collapsed. The page's saved layout is taken over once, on the first run.
- **The zoom is CSS, not Chromium's**, which is kept per origin and would change the bar with it.
- **Tab crosses between the two views** through a hidden button at each edge (`ShellSidebarLink`, and `#end` in the sidebar). `Cmd/Ctrl+B` works in both.
- **The page's viewport is 256px narrower** (56px collapsed), so `lg:` and `xl:` layouts start at a wider window than with the page's own sidebar.
- The photo is the only thing this view loads from outside, from the two hosts named in its Content-Security-Policy. Anywhere else shows initials.

## The service host

One hidden window, `/shell/host`, for work that must run exactly once per machine whatever tabs or pages are open (build **1.1.0+**). It can run time tracking, notifications, snips and presence, each with its own switch. **Inert until a page asks for it**: with the rollout switch off no window is created and every channel behaves as before.

| Piece | Job |
|---|---|
| [`electron/broker.js`](../electron/broker.js) | Decides where each service runs and supervises the host. Pure logic, no Electron import; tests: `cd tests/electron-broker && npm test` |
| `electron/main.js`, "Service host" | The window, sender checks, where a channel is delivered |
| [`electron/host-preload.js`](../electron/host-preload.js) | `window.bluuHost`, the host's own bridge: no sign-in, window, satellite, GoLogin or file surface |
| [`src/app/shell/host/`](../src/app/shell/host/) | The page: auth + user doc, then one error boundary per service ([`hostServices.ts`](../src/lib/services/hostServices.ts)) |
| [`shellServicesConfig.ts`](../src/lib/shellServicesConfig.ts) → `GET /api/shell/config` | The rollout switch, by uid / group / everyone. **Ships off** |

**The services.** Every one is written once and runs in the page or in the host.

| Service | In the host | Stays in the page |
|---|---|---|
| `tracking` | The engine ([time-tracking.md](time-tracking.md)) | The clock and its commands |
| `notifications` | The listener, desktop banner and sound; publishes the unread count and the latest 50 | The tray, Home's card, the in-app toast, following a link |
| `snips` | Shortcut and tray item, uploads, clipboard ([snipping-tool.md](snipping-tool.md)) | The Snipping Tool page, through [`snipClient.ts`](../src/components/snips/snipClient.ts) |
| `presence` | Presence, app version, timezone | Nothing |

- **Page side:** `useServiceOwner(name, uid, label)` says where it runs (`undecided`, `page`, `host`, `stopped`); start nothing while `undecided`. `usePublishedState` reads what the host publishes. A browser and an old shell always answer `page`.
- **Host side:** add the component to `SERVICES` in `hostServices.ts`. Call `useHostClaim` **after** the effects that subscribe, because the shell replies with whatever was held while no copy ran. `installHostBridge` gives the host a `window.electronAPI`, so page code runs there unchanged.
- **When a host gives up,** a single tab takes the work back. With several tabs it stays stopped and the page offers Retry.
- **Not services:** each page handles displacement itself, since each has its own `users/{uid}` listener. Prompts are drawn by every page, but only the front tab is visible. What must hold across tabs (a dismissed prompt, recent input, unsaved typing) goes through [`tabShared.ts`](../src/lib/tabShared.ts). **A request every page would make at the same moment goes through [`askOncePerMachine`](../src/lib/tabRequests.ts)** (update policy, announcements, deployment id), so ten tabs send one. Deep links already go to the front tab only.

**Ownership.**
- A page calls `services.acquire(name, { preferHost })` **before** starting its own copy. That is the only place the decision is made, so there is never a second engine.
- A service that is mid-something (`hold`, e.g. an open shift) stays where it is, whatever the switch says. Turning the switch off therefore takes effect at each person's next clock-out.
- Commands come only from the main window; satellites may read state. `host:*` is accepted only from the live host window's top frame at `/shell/host`.

**Supervision.**
- A crash restarts the host and hands the service back its `resume` value. Power events that arrive meanwhile are kept with their original timestamps.
- More than 3 restarts in 60s, or 3 starts that never produce a service → `stopped`: the page says so, with **Retry**. It never fails silently.
- A failed page load is not a crash: it is retried with backoff (2s → 30s) for as long as it takes, and at once on wake or unlock.
- The host reloads itself for a new deployment only while every service is idle.
- Signing out closes it. A signed-in page asks for a new one.

**Routing.** `sendToService(name, …)` delivers to the main window, or to the host if the service lives there. While the host restarts, messages are **held** and delivered after the claim, unless `queue: false` (a sound, a progress tick). Snips, notification clicks and deep links already go through it, so moving one of those is a **web deploy**.

**Letting go.** `RELEASE_NATIVE` lists what each service leaves switched on natively (the timer widget, the snip shortcut and tray item, the unread badge); it runs when the service's last copy is gone. **Quit and update-install** ask the main window *and* a running host to flush, and wait for both.

**The window.** Not in `winRecords`, so it is outside satellite limits and app-wide broadcasts: iterate `appWindows()`, never `BrowserWindow.getAllWindows()`. It refuses an ordinary close, because `app.quit()` closes every window and it would go before flushing; only `broker.shutdown()` ends it.

**Rolling back.** A web build from before the engine split does not ask the broker and would run a second tracker beside the host. **Turn the switch off and let people clock out before rolling the web app back past it.** Backstop: while the host holds a shift, main refuses `captureScreenshot` to any other window.

## Notifications: routed to a window

`notifications.show({ …, target })` picks the destination: omitted → **the calling window** (identical to the old main-window-only behaviour when called from the main window), `'main'` → the main window, any other string → that satellite key (falling back to main). Click focuses *that* window and sends `notification:navigate` to it — an alert raised by a satellite must not drag the operator out of it. The service host is hidden, so from there `target` is required (`'main'`).

- `id` — stable identity. A repeat `show` with the same id **replaces** the banner instead of stacking five alerts for one chat, and it is echoed back on click/reply/action. It is also the handle for `notifications.close(id)`.
- `hasReply` + `replyPlaceholder` — macOS inline reply. The text arrives on `onReply`; it deliberately does **not** focus the window, because replying inline exists precisely so the operator doesn't have to switch.
- `actions` — up to 3 macOS buttons; the index arrives on `onAction`.

## Unread badges

Three mechanisms, because badge support is per-platform and none of it has a web equivalent. The renderer picks:

- **macOS / Linux** — `app.setBadgeCount(n)`, a real dock number.
- **Windows** — no numeric badge exists. `window.setOverlayIcon(dataUrl, desc)` takes an image the **renderer** draws (canvas → data URL), so the badge can be restyled without shipping a native build. `null` clears it.
- **Attention** — `window.flashFrame(true)` (Windows/Linux) and `app.bounceDock()` (macOS).

## Session timer widget (tray title / docked HUD)

Keeps the live session clock on screen while the app is buried. Toggled per user in **Settings → App settings → Desktop app → Timer widget** (`users/{uid}.timerWidgetEnabled`, **default on** — absent means enabled, so read it with `!== false`).

| State | Widget shows |
|---|---|
| `working` | Session time, counting up |
| `on-break` | **Break allowance remaining**, counting down |
| `idle`, `paused` | The clock **stopped**, holding its last value |
| `clocked-out` | **Nothing — the widget is destroyed.** Not greyed out, not zeroed. |

### The anchor rule (the thing that makes it correct)

**The renderer pushes the inputs the display is derived from — never a formatted time.** `{ mode, baseSeconds, anchorMs }`, where `baseSeconds` was true at `anchorMs`. Main re-derives the number every second with the same arithmetic `TimeTrackingContext`'s own tick runs.

This is not a micro-optimisation, it is what makes "always in sync with the time tracking service" true rather than aspirational:

- **The two clocks are the same formula over the same anchor**, so they cannot drift. Pushing a per-second string instead would make the widget a *copy* of the timer, correct only as long as every message lands.
- **It survives a starved renderer.** The renderer's 1s tick freezes when the main thread blocks (the reason `TimeTrackingContext` has a `visibilitychange`/`focus` self-heal at all). A renderer-driven widget would freeze with it; an anchor-driven one keeps counting because main is a different process.
- **One IPC per transition, not one per second.**

`buildTimerWidgetPayload` ([`src/lib/timerWidget.ts`](../src/lib/timerWidget.ts)) is the only sanctioned way to build the payload, and the effect that pushes it lives **inside `TimeTrackingProvider`** — the one place holding `sessionBaseSecondsRef`, `entryStartTime` and `breakStartTime`. Its break countdown recomputes `allowanceAtStart` from the same two refs the tick's break branch reads, at the same commit, so the two agree by construction. **Don't move this push to a component or widen the context to feed it** — a consumer that only sees `elapsedSeconds` can push a *number*, and the drift is back.

### Per platform

- **macOS — `tray.setTitle()`** (a darwin-only API) with `fontType: 'monospacedDigit'`, so the digits don't jitter as they change width. `tray.setImage()` swaps the state glyph. Clicking the tray focuses the main window (`focusMainWindowFromWidget`, shared with the Windows HUD).
- **Windows — a frameless, transparent, always-on-top HUD** pinned to the bottom-right of the **work area**, which is precisely "just above the system tray" (`workArea` already excludes the taskbar, and follows it if the user moves it to another edge). It is `focusable: false`, `skipTaskbar: true`, `type: 'toolbar'`, shown with `showInactive()`, and held at the `'screen-saver'` always-on-top level because plain `alwaysOnTop` loses to a fair number of Windows shells. Repositioned from `registerDisplayListeners` — it has no window record, so the clamp loop does not cover it. It is **draggable, and clicking it focuses the main window** — see below.
- **Anything else** — ignored; there is no equivalent surface.

### The HUD is draggable, and clickable (Windows)

The tray corner is the **default**, not a fixture: the widget sits in the busiest corner of the desktop and sometimes covers the thing the user needs to read.

| Gesture | Result |
|---|---|
| **Left-click** (press that doesn't move) | Focuses the main window — same as clicking the macOS tray (`focusMainWindowFromWidget`) |
| **Left-drag** | Moves the widget; the new position is saved |
| **Right-click** | Snaps back to the tray-corner dock and forgets the saved position |

**Click vs drag is decided in main, not the page**, in the `timer-widget:drag-end` handler: main is what tracked whether the pill actually moved (`timerWidgetDrag.moved`), so `moved` → persist, `!moved` → focus. The page only reports that a press started and ended. **Reset is right-click and not double-click on purpose** — a left press that doesn't move is already a click, so a double-click gesture would raise the main window on its way through.

- **Click-through survives.** The resting state is `setIgnoreMouseEvents(true, { forward: true })` — clicks still pass to whatever is underneath, and `forward` keeps delivering mouse *moves* to the page, which is the only signal the HUD has that the cursor arrived. The page then asks main to make the window solid (`timer-widget:set-interactive`) and hands the corner straight back on exit. **Don't "simplify" this to a plain `setIgnoreMouseEvents(false)`** — that permanently swallows clicks in the corner, which is the thing the original click-through decision existed to prevent.
- **The drag is driven from main off the OS cursor**, not from renderer deltas. The page sends *no coordinates*: it reports grab start/end, and main translates `getCursorScreenPoint()` by a grab offset captured once. Renderer-reported deltas accumulate rounding error against a window that is moving under the pointer — the classic visibly-sliding hand-rolled Electron drag. It also means the HUD cannot ask to be put anywhere in particular.
- **The position persists** in `timer-widget-position.json` under `userData`, and survives every teardown/rebuild (i.e. every clock-out → clock-in). Best-effort: an unwritable file loses the position, never throws.
- **A press that never moves does not latch a position** (`timerWidgetDrag.moved`) — otherwise a stray click would silently opt the widget out of the default dock and it would stop following the taskbar.
- **Every origin is clamped** into the nearest display's `workArea`, so a saved position cannot strand the widget off-screen after a monitor is unplugged or the resolution changes. `positionTimerWidget` no-ops mid-drag rather than fighting the cursor.
- Renderer uses **pointer capture** so a fast drag that outruns the window still receives its `pointerup`; main additionally abandons a drag after 60s in case that release is lost entirely.

### Template images — verified

**The claim is true.** macOS treats an image whose filename ends in `Template` as a *template image*: it discards the colour, uses only the alpha channel, and re-tints it for the light/dark menu bar and for the pressed state. Electron mirrors AppKit's behaviour for `createFromPath`, and `nativeImage.setTemplateImage()` / `isMacTemplateImage` are typed `@platform darwin`. `trayIconFor()` relies on the suffix **and** calls `setTemplateImage(true)` explicitly, so a future rename can't silently turn the icon into a black-on-black blob.

**The trade-off this forces:** a template image is monochrome by definition, so the tray icon **cannot** carry the `STATE_CONFIG` hue. State is encoded by **glyph shape** instead — the same four lucide icons the time-tracking page uses (`ClockCheck` / `ClockAlert` / `Coffee` / `CirclePause`), which are distinguishable at 16px. Legibility in both menu bars was judged worth more than colour that is redundant with the shape. The Windows HUD has no such constraint and *does* take the hue — **which it receives in the tick payload, sourced from `STATE_CONFIG`, so no state hex is ever re-typed natively** (DESIGN.md §2).

The PNGs are black + alpha at 16px and 32px (`@2x`, auto-selected by `nativeImage`), rendered from the lucide paths at stroke-width 2.4 (lucide's 2 scales to a washed-out 1.33px at 16px; 2.4 lands at ~1.6px, matching the system weight). **One asset set serves both platforms** — Windows tints the same files through `-webkit-mask-image`.

### Failure behaviour

The widget is ambient: nothing depends on it, and it never blocks a session.

- A **stale anchor is worse than no widget**, so main tears it down on the main window's `render-process-gone` and on `did-fail-load` (offline screen). The provider re-pushes on its next mount, so it comes back by itself.
- The whole `ensure`/`render` path is wrapped in a `try`/`catch` that degrades to "no widget" — a tray asset missing from the asar must not surface as an uncaught exception.
- Payloads are validated as untrusted input (state/mode against fixed sets, finite numbers, `#rrggbb` colour, control chars stripped from the label) and **accepted only from the main window** — a satellite cannot paint the menu bar.
- Teardown on the main window's `closed` is also what lets the app quit: a live `Tray` (or the HUD window) would otherwise keep `window-all-closed` from firing.

## Right-click menu and spellcheck

Chromium's spellchecker is on by default, but **Electron renders no suggestion UI unless the main process builds the menu** — and without a `context-menu` handler there is no cut/copy/paste either. `attachContextMenu(win)` builds one from `params`: spelling suggestions + "Add to Dictionary" when `misspelledWord` is set, link open/copy, image copy/save, then the editing roles gated on `params.editFlags`, plus Inspect Element in dev. It is attached to every window.

## Saving files

Two paths, both consented through a native save dialog, and the renderer **never names a filesystem path**:

- `files.save({ suggestedName, filters, dataBase64 })` — main shows the dialog and writes the bytes. Capped at ~200 MB decoded.
- `files.download({ url, suggestedName })` — main calls `webContents.downloadURL` and a session-wide `will-download` handler sets the save-dialog default and forwards `download:progress` / `download:done`. Use this for large media so the bytes never sit in renderer memory. http(s) only.

`files.showInFolder(path)` / `files.open(path)` are restricted to the `savedPaths` set — paths this session actually wrote. An arbitrary path from the renderer is refused.

## Window sizing & persistence

> This section describes the **main** window. The same IPCs work for a satellite (they are sender-scoped), but the persistence policy below — the `bluu_window_size` key, login/logout triggers — is main-window policy in the renderer. A satellite that wants to remember its size needs its own key; do not reuse this one.

The window opens at `1430×870`, `resizable:false` for the login page (`minWidth/minHeight` `1024×720` guard once resizing is enabled). **Both the initial size and the min sizes are capped by the primary display's work area** — a 1920×1080 @150% Windows laptop has only `1280×672` DIPs, and an un-resizable window larger than that is unusable.

Sizing **policy lives in the renderer** — [`src/lib/windowSize.ts`](../src/lib/windowSize.ts) + the login/logout effect in [`src/components/AuthWrapper.tsx`](../src/components/AuthWrapper.tsx) — but **display geometry is owned by the main process**.

**The spec, in one line: auto-size by default; once the user resizes by hand that size sticks and auto-sizing never runs again — until they log in again.**

- **On login**, it restores the remembered size (fitted to the current work area), or — when there is none — sizes the window to **85% width × 80% height** of the work area returned by `window.getWorkArea()`. If the saved state was `maximized`, it calls `setResizable(true)` then `maximize()` instead of restoring bounds.
- **On a manual resize** (logged in), `window:user-resized` arrives from main and is saved to the single `localStorage` key `bluu_window_size` as `{ width, height, maximized }`.
- **On logout**, the key is cleared, so the next login re-runs the dynamic 85/80 sizing. The key is intentionally **not** per-uid: forgetting on logout is the spec, and a shared key cleared at logout is the exact implementation (this also covers the `revoked`/`displaced` forced sign-outs, which flip login state through the same effect).

**Sizing runs once per sign-in, not per page load** (1.2.0+). Only the sign-in window is locked, so `window.getState().resizable` means it is already sized, and the embed bar's Reload does not move it.

**The presence of the key is the entire "has the user chosen a size?" signal**, so it must only ever be written by a *genuine user resize*. Do **not** persist from the DOM `resize` event: it also fires for the auto-size itself, which writes the auto-sized value to storage and permanently disables auto-sizing (a relaunch then replays a stale hard number instead of fitting the current display). Main gates this with the window's `resized` / `maximize` / `unmaximize` events plus a short suppression window around its own `setSize` calls (`applyWindowSize`), and `setSize` passes `animate:false` because an animated setSize on macOS emits `resized` when it finishes.

Save and restore both use the **outer** window size (`getSize`/`setSize`), so no title-bar drift accumulates across launches. Only size is persisted, not position.

### Three rules that keep the window on-screen

Each of these was, on its own, enough to make the window open larger than the user's screen (observed on Windows):

1. **Never persist maximized bounds.** On Windows a maximized window's outer bounds include the invisible resize border — so saving them and replaying them via `setSize` on an un-maximized window yields a window wider than the display. Main tracks `lastNormalSize` and reports *that* (plus an `isMaximized` flag) in both `window:get-state` and `window:user-resized`, so un-maximizing on a later launch still lands somewhere sane.
2. **Never derive geometry from `window.screen.*`.** Those are CSS pixels — the forced 90% zoom skews them — and they describe whichever display Chromium considers current, not the one the window is on. Use `window.getWorkArea()` (DIPs, `screen.getDisplayMatching(...)`). The `window.screen` path survives only as a fallback for older installed builds.
3. **The main process clamps every `setSize`.** `window:set-size` fits the requested size into `screen.getDisplayMatching(win.getBounds()).workAreaSize` before applying it — where `win` is the **calling** window, and the floor comes from that window's record (the main window's `1024×720`, or the satellite's own minimums) — the renderer's numbers are never trusted verbatim, because a size persisted on a larger monitor, on an older build, or before a DPI change will otherwise reopen off-screen. `screen`'s `display-metrics-changed` / `display-added` / `display-removed` re-clamp mid-session (unplugging an external monitor, RDP at a lower resolution, a scaling change), skipping maximized/full-screen windows.

All four new IPCs are **optional** in `electron.d.ts` and feature-detected. On an older installed build the renderer falls back to `window.screen` for the auto-size and — lacking `onUserResized` — never persists a size at all, so it auto-sizes on every launch. That is the correct default rather than a regression: the authoritative clamp and manual-size persistence both arrive with the native update.

**Content zoom** is forced to **90%** (`webContents.setZoomFactor(0.9)`) in the app-URL branch of the `did-finish-load` handler in `main.js` — user screenshots showed screens overly zoomed in. It re-asserts on every full page load (boot, reload, crash-recovery) but not on Next.js client-side navigation (zoom is a webContents property and persists across SPA routing). A user's manual Cmd+/Cmd− is therefore reset to 90% on the next full reload, by design.

## Window load flow, offline fallback

- **Dev** (`ELECTRON_DEV=true`): loads `http://localhost:3000` directly.
- **Prod**: every page calls `loadAppUrl()` (Vercel) as soon as it is made. At launch the start-up cover view (`loading.html`) sits over it until the page sends `app:started`, and at least 3s.
- `did-fail-load` (main frame, non-abort) on the app URL → `showOfflineScreen(win)` (loads `offline.html`, schedules a capped exponential-backoff retry **to that window's own route**). Successful app load clears the backoff. The offline page's button and the `online` event call `app.retryLoad()`, which is sender-scoped.
  - **An untrusted certificate gets its own copy, not a different behaviour.** A main-frame failure with `ERR_CERT_AUTHORITY_INVALID` (`-202`) loads `offline.html?reason=network-intercepted`, which says the network is intercepting secure connections and to switch network/hotspot/VPN or ask the network's admin to allow `app.bluurock.com`. That is what a captive portal or a TLS-inspecting firewall (seen in the wild: a FortiGate re-signing `app.bluurock.com` while leaving `bluu-backend.vercel.app` alone) looks like — the offline screen used to say "you appear to be offline", which sent people debugging the wrong thing. Same backoff, same retry; the page is still refused. **Never add a `certificate-error` handler or `setCertificateVerifyProc` that accepts the certificate** — that would hand the session to whoever runs the network. The page honours only that exact `reason` value; anything else is the generic message. A fallback to the legacy host on this error was considered and deliberately not built: the origins' storage is separate (auth, `deviceId`, the time-tracking IndexedDB buffer), so a mid-shift reload would strand the running session's log on the other origin — see [Two domains](#two-domains-one-deployment).
  - **The retry chain must never depend on a load reporting back.** Every app load attempted while parked on the offline screen (`rec.offline`) arms a 20s **hang guard** timer; a real `did-fail-load` replaces it with the backoff step, and a successful load clears it. Before 0.17.x the chain relied on `did-fail-load` firing for every attempt, and `-3` (ERR_ABORTED) is ignored on purpose — so one attempt that hung on a socket killed by sleep, or ended aborted, left no timer and the window sat on "Cannot reach Bluu Backend" until someone clicked Try again.
  - **Backoff is real now** (2s → 30s cap): `loadAppUrl` cancels the timer but only a *successful* load resets the delay (it used to reset on every attempt, so it was a fixed 2s). The slower cap is safe only because of the next point.
  - **Coming back retries at once.** Window `focus` / `show` (covers `app.on('activate')` via `revealMainWindow`), `powerMonitor` `resume` (+2.5s, the network needs a moment) and `unlock-screen` (+1.5s) call `retryIfOffline`, throttled to one attempt per 3s. The offline page's own `online` listener only fires on a transition, which a wake often does not produce.
- `will-navigate` / `setWindowOpenHandler`: same-origin app navigation stays in-window — **same origin by `isAppUrl()` (`new URL(url).origin === BASE_ORIGIN`), never a string prefix**, which also accepted `https://app.bluurock.com.evil.example` and `https://app.bluurock.com@evil.example` before 0.16.2; everything else is opened in the external browser via `openExternalSafe()` (**http/https/mailto only** — never `file:` or custom schemes). Renderer-initiated `file://` navigation is allowed **only** to `offline.html` by exact URL — the previous blanket `file://` allowance was unnecessary and the OF window renders fan-supplied content. (`loadFile`/`loadURL` from main do not emit `will-navigate`, so this restricts pages, not us.)

## Deep-link OAuth (`bluu://`)

OAuth runs in the system browser (native `signInWithCustomToken` flow, not `signInWithPopup`). The browser redirects to `bluu://callback?code=…`; the OS hands it to the app via `open-url` (macOS) or `second-instance` argv (Windows; single-instance lock enforced). `handleDeepLink` parses the code and sends `oauth-callback`/`oauth-error` to the renderer (`src/components/Login.tsx`). If the window isn't ready, the URL is stashed and replayed on `did-finish-load`.

**Three intakes, not two — and the third is easy to miss.** `second-instance` fires only when the app was **already running**. A link that *launches* a cold app on Windows/Linux puts the URL in the first process's `process.argv` and fires no event at all, so `deepLinkFromArgv(process.argv)` is read once at start-up into `deeplinkUrl` (v0.10.2+). Without it a cold launch opened the app on its last route and silently dropped the link. macOS never populates argv this way, so that read is inert there.

The cold path then relies on `pendingDeepLinkRoute`, not on the IPC event: the replay happens at the first `did-finish-load`, which can be before React has mounted, so the send may land nowhere and the parked payload is what `DeepLinkRouter` collects on mount.

**Any other `bluu://` URL is a routing request the shell deliberately does not interpret.** It is parsed into `{ url, host, pathname, params }` and handed to the main window on `deeplink:route`; the renderer owns routing policy and can, for example, turn `bluu://gologin/session/123` into `openSatellite(token, { path: '/gologin/session/123' })`. New deep-link routes therefore never need a native build. The payload is also cached and readable once via `app.getPendingDeepLink()` — same pattern as `updater:getPending`, because the URL can arrive before React mounts and the event alone would be missed.

**The renderer-side consumer is [`DeepLinkRouter`](../src/components/DeepLinkRouter.tsx)**, mounted in `(main)/layout.tsx` outside `LazyProviders` (a link can launch a cold app, and must be honoured before the lazily-imported providers arrive). It reads the pending payload on mount **and** subscribes — both intakes are required, for the reason above.

| Host | Routes to |
|---|---|
| `prompt` (`bluu://prompt?id=<promptId>[&library=captions]`) | `/applications/apps-prompt-library?prompt=<id>`, or `/applications/visual-caption-library?prompt=<id>` — opens the prompt's detail dialog. Fired by the public share page's "Open in Bluu Backend" ([prompt-library.md](prompt-library.md#back-into-the-app)) |

Two rules for adding a host:
- **Arm the watchdog.** These navigations are imperative, and `NavigationWatchdog`'s own listener only sees anchor clicks — call `watchNavigation(to)` before `router.push`. Same category as notification `actionUrl`s ([notifications.md](notifications.md) RULE 3).
- **Ignore unknown hosts silently.** A shell installed for weeks can emit a route this bundle has never heard of, and vice versa; doing nothing is the correct handling of both.

## Robustness (crash recovery, unresponsive)

The renderer *is* the product, so a renderer crash must not leave a blank window. All of this is applied by `attachView` to **every** app page, satellites included — before v0.10.0 the OF window had none of it and a Vercel hiccup left the operator with a blank window and no retry:
- `render-process-gone` → logged, then auto-reload. A **per-page loop-guard** (max 3 reloads / 60s) parks on the offline screen if it keeps crashing. `clean-exit` is ignored.
- `unresponsive`/`responsive` and `child-process-gone` are logged.
- Main-process `uncaughtException`/`unhandledRejection` are logged. **The handlers must stay** even though nothing is reported any more (the `/api/bugs` pipeline was removed in 0.16.2) — without an `uncaughtException` listener a stray main-process error kills the app with a native dialog.

## Closing the window vs quitting the app

**On macOS, closing the window hides it — the app keeps running.** `HIDE_ON_CLOSE` (darwin only) makes the main window's `close` handler `preventDefault()` + `hide()`; the dock icon, Cmd+Tab and the timer widget all bring it back. Windows/Linux keep close-means-quit, which is what their users expect.

- **`isQuitting`, set by `app.on('before-quit')`, is the only thing that tells a real quit from the X button.** Cmd+Q, the app menu's Quit and `quitAndInstall` all go through `before-quit`; the X button does not. Both the `close` handler and `window-all-closed` read it.
- **`window-all-closed` no longer quits on macOS** unless `isQuitting`. That means the flush's own `mainWindow.close()` can no longer rely on it to finish a Cmd+Q, so `finish()` re-issues `app.quit()` when `isQuitting` — vetoing a close cancels the quit that caused it.
- **`activate` reveals rather than counting windows.** It used to `createWindow()` only when zero windows existed; a hidden main window plus a live OF satellite would have left the user with no way back in. `revealMainWindow()` (restore → show → focus) is now the shared path for the dock icon, `second-instance`, deep links and the timer widget — `focus()` alone is a **no-op on a hidden window**, so any new "surface the app" path must use it.
- **Full screen is exited before hiding** — hiding a full-screen window strands an empty black Space on macOS.
- **A hidden window goes stale, and `DeploymentRefresher` is what refreshes it.** Hiding blurs the window; after 30 min away (or a sleep) the page reloads in the background if clocked out, so the dock click reveals a fresh page — see [DeploymentRefresher's rules](#deploymentrefreshers-rules).
- **Hiding is not clocking out.** A hidden window's renderer keeps running (`backgroundThrottling: false`), so the open session, its heartbeat and the timer widget all continue untouched. `app-closing` is never sent on this path.
- **This is also why the auto-updater check is renderer-driven.** A start-up-only check never re-runs for a user who only ever uses the X button. The shell briefly added a 4-hour interval for that; 0.16.1 replaced both with a check the banner starts on clock-out when the (live, HTTP-read) config targets the user — see [macOS: signed, notarized, auto-updating](#macos-signed-notarized-auto-updating).

## Clock-out flush on app quit

Time-tracking data integrity depends on the renderer completing its clock-out POST before the process dies. The **window `close` event** is the choke-point (`before-quit` misses the Windows X path because the window is destroyed first). On a close that is *not* a macOS hide: `preventDefault()`, send `app-closing`, then complete the close only when the renderer calls `app.closingFlushed()` **or** a 4s hard timeout elapses. Every window that may hold work is asked (the main window, and the [service host](#the-service-host) when it is running something), and **each must ack for itself**: a page whose tracking runs in the host acks at once with nothing flushed. Renderer side: the engine's `clockOutAndFlush` runs then calls `closingFlushed()` in a `finally`. See [time-tracking.md](time-tracking.md).

So the flush now runs on: the **Windows** X button, and a real quit on either platform (Cmd/Ctrl-Q, app-menu Quit, update restart). On macOS the X button reaches it only via the quit path — which is the point.

## Power events → precise session boundaries

Main forwards `powerMonitor` `suspend`/`resume`/`lock-screen`/`unlock-screen` as a single `power:event` IPC (and to the [service host](#the-service-host) through the broker). The tracking engine transitions to **idle immediately** on `lock`/`suspend` while working (instead of waiting up to the user's idle timeout — default 6 min — for the idle poll); the idle-resume poll returns to `working` on unlock/resume. Feature-detected — no-ops on builds that don't forward power events.

## Version reporting & the update prompt

The shell exposes its version so the fleet can be tracked and nudged:
- `app.getVersion()` → attached to `active_sessions` (at clock-in, via `/api/time-tracking/start`). Gives a live view of who is on which build.
- **Persisted per user** → `users/{uid}.appVersion` / `.appPlatform` / `.appVersionUpdatedAt`, so the build survives clock-out and is visible for users who never clock in. Written by [`AppVersionReporter`](../src/components/AppVersionReporter.tsx) (mounted in `(main)/layout.tsx`) via `POST /api/user/app-version`. **Write-on-change only:** the reporter compares `getAppInfo()` against the `useUserData()` snapshot it already has and posts nothing on a normal start-up — no extra read, and one write per update. Machine-reported, so the field is deliberately *not* on the `/api/user/update` whitelist. Surfaced in User Management → user detail, under the email.

### Sign-out after a shell update

[`ShellUpdateSignOut`](../src/components/ShellUpdateSignOut.tsx) signs the employee out on the first start after the shell's version changes, clocking out an open shift first. It waits for `AuthProvider`'s `user` as well as `isHydrating`: with no user yet, time tracking reports a settled "clocked out", so `isHydrating` alone would sign out over an open shift. The last version is kept per machine in `localStorage` (`bluu:shell-version`); a machine on 2.0.0 or later with no record counts as just updated. Every release therefore costs everyone who installs it one sign-in.

### The v2.0 welcome window

A centred window, "Welcome to Bluu Backend v2.0", shown once to each person who updates from 0.x or 1.x to a **2.x shell**. It introduces the new look and the embed bar.

- **The server decides who updated.** `POST /api/user/app-version` compares the build being reported with the stored one, which that same write replaces, and sets `users/{uid}.updatedToV2`. No stored build counts as an old shell, unless the person is still onboarding: then they are new and never see it.
- **The page decides when.** [`useV2Welcome`](../src/hooks/useV2Welcome.ts) also requires this machine's shell to be 2.x. [`WelcomeV2`](../src/components/welcome/WelcomeV2.tsx) waits for the start-up cover to lift. The announcement card waits for the welcome to close.
- **Closing it is permanent, on every machine:** `welcome-v2` in `dismissedAnnouncements`. *Get started* and Esc close it; a click outside does not.
- It describes tabs only to someone allowed more than one (`shellTabLimit`).
- To see it again, remove `welcome-v2` from your user doc, set `updatedToV2: true`, and run a shell whose `electron/package.json` version is 2.x.

### The v2.0 blackout (TEMPORARY)

Nobody sees the new design before their shell is 2.0. In an older shell the whole window is black, with only the usual update card on it.

- **Black from the first paint.** [`V2ShellCover`](../src/components/V2ShellCover.tsx) is in the page's HTML. The version is only known later, so its inline script looks for `app.isSplashUp`, which no shell before 2.0 has.
- **The app is not mounted underneath**, only hidden would not do: another blocking dialog (the chat agents' Telegram one) could open unseen and take the clicks. [`V2ShellGate`](../src/components/V2ShellGate.tsx) wraps everything except `UpdateAvailableBanner` and `DeploymentRefresher`.
- **`UpdateAvailableBanner` decides.** It lifts the black for someone on a shift, and for someone no mandatory update is targeted at. Signed-out people are covered too. After 15s with no answer, a card offers Reload.
- **So the update must be armed in the same deployment as the redesign**, `compulsory` and `allUsers` on both platforms. With the config off, the black lifts and old shells show the new design. The installers must therefore be built and checked **first**, from a tag on the release branch: this one release cannot follow rule 14's order, but still obeys its reason.
- **Someone clocked in who reloads by hand, or whose page crashes, does see the new design** until they clock out. A shift is never blocked.
- **To remove**, once nobody runs a shell before 2.0: delete `lib/v2Gate.ts` and the three `components/V2Shell*.tsx` / `V2GateStalled.tsx` files, their lines in `(main)/layout.tsx`, and the lines marked TEMPORARY in `UpdateAvailableBanner` (with `decided`, `preV2`, `black`). Keep its `authLoading` and `isHydratingRef` checks: they stop the prompt opening over a shift the app has not read yet.

### Two surfaces, and the difference is push vs pull

There are **two** ways a user learns about an update, and they read different sources on purpose. Mixing them up is the failure this split exists to prevent.

| | **Push** — [`UpdateAvailableBanner`](../src/components/UpdateAvailableBanner.tsx) | **Pull** — [`CheckForUpdateDialog`](../src/components/CheckForUpdateDialog.tsx) |
|---|---|---|
| Question | "Is anybody being **told** to update?" | "Am I on the latest version?" |
| Trigger | automatic, clocked-out only | the **Check for Update** item in the user menu |
| Source of truth | `APP_UPDATE` ([`appUpdateConfig.ts`](../src/lib/appUpdateConfig.ts)) — a **policy** | the **GitHub releases feed** via `/api/app-update/latest` — a **fact** |
| Platform reach | only a platform with a non-`null` entry, only a matching cohort | always, both platforms, every user |
| Can be silent | yes — `null` is the resting state | never: it always answers |

**`APP_UPDATE` cannot answer the pull question, and this is why.** `win` is `null` most of the time, and `null` means "we are not nudging Windows" — never "there is nothing newer". A manual check answered from the config would tell a Windows user on v0.12.0 they are current while v0.14.2 sits on the releases page. So the dialog reads the releases feed, the same source `electron-updater` reads and the same place the installers are actually uploaded to.

**`electron/package.json` is not the source either**, despite being where the version is authored. That file is bumped *before* the tag is pushed and long before Actions finishes notarizing — the exact window rule 14 exists to protect. A release is real when its assets are on the releases page.

**What `appUpdateConfig.ts` is for, after this:** pushing — **forced** (`compulsory`) updates and **persistent dismissible** prompts, with cohort staging. That is still the only thing that can *block* a user, and rule 14's two-push ordering still governs it in full. It is not consulted by the dialog except for `downloadUrl`.

#### `/api/app-update/latest`

Unauthenticated, CDN-cached (`public, s-maxage=600, stale-while-revalidate=3600`) — the response is a public version number identical for every caller, so one origin hit serves the fleet (rule 9i). Its sibling `/api/app-update` is `no-store` and cohort-resolved; these are opposites for good reasons, both written into their headers.

Three brakes on GitHub's 60-requests/hour-per-IP unauthenticated limit: that CDN header, a module-level memo in a warm lambda, and an optional server-only `GITHUB_TOKEN` (5,000/hour). **A failure never guesses** — it answers `{ version: null, status: 'unavailable' }` and the dialog says it could not check, rather than reporting "up to date" when nobody actually looked.

#### The dialog's four outcomes

**Up to date** · **Update available** · **Couldn't check** (feed unreachable, *or* a build too old to report `app.getVersion()` — nothing to compare either way) · **Desktop app only** (opened in a browser).

Delivery on the "available" outcome follows the **same rule as the banner** (below): a shell that installs in place (`canAutoUpdate` — macOS always, Windows ≥1.0.0) asks the shell to re-check (`updater.check()`), polls `getPending()` for 45s and then offers a real **Download and install** with a progress bar — and is **never** shown a download link. A Windows shell older than 1.0.0 opens `downloadUrl`. Every `updater.*` call is feature-detected *and* `catch`-guarded, because on those old Windows shells the preload exposes the methods while `registerAutoUpdater` registers no handler, so the `invoke` rejects.

**Checking is always allowed, including mid-shift** — it is a read. **Installing** ends the shift: the shell's `updater:before-install` handler in `TimeTrackingContext` clocks the user out and flushes first, so no time is lost, and the dialog says so *before* the button rather than after.

`src/components/UpdateAvailableBanner.tsx` (in `(main)/layout.tsx`) owns every **pushed** update prompt. It separates **policy** (what the user is told) from **delivery** (what the button does) — the two are decided independently, and conflating them is the easiest way to break this component.

### Policy — `src/lib/appUpdateConfig.ts` is the only gate on a *pushed* prompt

```ts
APP_UPDATE = {
  mac: { latestVersion, compulsory } | null,   // null → macOS never prompted
  win: { latestVersion, compulsory } | null,   // null → Windows never prompted
  downloadUrl,                                 // manual-install landing page
  releaseNote: { version } | null,             // null → nobody gets a "what's new"
}
```

- `getPlatformUpdate(platform)` maps `darwin`/`win32` onto its entry. **`null` → nothing renders at all** — that's the resting state between releases, and how you ship a mac-only release without nagging Windows (v0.8.0 is exactly this). `null` does **not** mean "optional".
- **macOS is gated by this file too.** A published GitHub release prompts nobody on its own; `mac.latestVersion` decides who is asked, `electron-updater` only supplies the artifact. If the config targets a version the updater can't see (release not published yet), the prompt is suppressed rather than showing a button that can't work.
- `compulsory: true` → blocking `AlertDialog`, no cancel. `false` → dismissible `Card` (bottom-right). Same meaning on both platforms.
- **Old builds without `app.getVersion`** can't be compared, so they're forced — but only if their platform is targeted at all. Self-resolving; guarded by `isElectron`, so a browser is never blocked.
- **`releaseNote` is the same file's mirror image**: `mac`/`win` target people who have **not** updated; `releaseNote` sends a one-off "what's new" notification to each user once their installed build reaches `version`. Not per-platform — unlike the prompt, it asks nothing of anyone. It is the one field here that is **safe to arm in the same push as the code** — it cannot fire for a build that does not exist yet. Copy lives in `notifications.releaseNote()` and must be rewritten in the same commit that bumps the version. Full mechanism: [notifications.md](notifications.md#release-notes-whats-new--gated-on-the-installed-build).

### Delivery — asked of the shell, with one hard platform rule

> **A shell that can update in place is NEVER given the download link, and macOS always counts as one.** `canAutoUpdate(platform)` ([`appVersion.ts`](../src/lib/appVersion.ts)) answers `true` for `darwin` unconditionally and asks `updater:isSupported` everywhere else — **never infer it from the platform**: Windows splits on the build (≥1.0.0 yes, older no), and an old shell has no handler, so the rejected invoke reads as no. `electron-updater` is the only sanctioned way a Mac updates. A hand reinstall over a running signed app is how users end up on the wrong architecture (the x64 `.dmg` carries no arch suffix, so Apple Silicon users land on Rosetta and then take x64 updates forever) or on a build that quietly stops auto-updating.

| Delivery | When | What the user gets |
|---|---|---|
| **auto** | `updater.getPending`/`download` present **and** an update pending | `updater.download()` → progress in the [update window](#the-update-window-120) (before 1.2.0: a `Progress` bar in the page, from `updater:progress`) → flush → restart |
| **restart** | an auto-updating shell, targeted, nothing pending **yet** | "Bluu Backend is contacting the update server…" + a **Check again** button. **Provisional** — it polls `getPending()` and upgrades itself to `auto`. Still no download link |
| **manual** | **Windows shell older than 1.0.0** | Opens the config's `downloadUrl` for a hand reinstall — self-signed, no updater. The last one that machine needs |

The `restart` case is not an edge: any app that has been running since before the release shipped has nothing pending on its first look, and that is precisely the never-quits user this whole surface is trying to reach. It used to render nothing at all. It also used to be a state you could only leave by relaunching — the shell checked GitHub once at start-up and never again. Now the banner asks the shell to check the moment it lands here (0.16.1+; older shells re-check 4-hourly on their own), so this state resolves on its own even for a hidden, never-relaunched macOS app; **Check again** exists for the user who doesn't want to wait for the interval.

> ### `pending === null` is a "not yet", never a verdict
>
> **This is what stranded the fleet on v0.10.0 (Aug 2026).** The `restart` prompt originally *closed* the decision — it set `mode`, which is the latch — so the `updater:available` listener added for exactly this case hit the `mode !== 'none'` guard and was discarded. And a null read is the **expected** one on a slow link: the shell's check is two GitHub round trips (releases feed, then `latest-mac.yml` behind a redirect to `objects.githubusercontent.com`) racing a renderer that needs one warm Vercel call to hydrate. Every relaunch re-ran the same race at the same odds, which is why quitting and reopening — the only thing the dialog told users to do — never helped. With `compulsory: true` the app was unusable, permanently, for anyone the race went against.
>
> Worse, the advice was **untrue**: `autoDownload` and `autoInstallOnAppQuit` are both `false`, so a relaunch installs nothing on its own — it only re-runs the check. The prompt deliberately rendered **no button**, so a compulsory update on this path had no reachable action anywhere in the app.
>
> Three things now hold, all renderer-side:
> - **The restart path does not latch.** The decision effect's guard is `mode !== 'none' && delivery !== 'restart'`, so a late `updater:available` (or any clock-out) re-evaluates and can upgrade it.
> - **It polls itself out of existence** — `getPending()` every 2s for 60s, upgrading to `auto` in place; the dialog turns into a working Download button under the user. After the window expires the copy says so, and **Check again** now actually re-asks GitHub via `updater.check()` (v0.10.3+) rather than only re-reading a `getPending()` that couldn't have changed — on an older shell it still falls back to that re-read.
> - **A failed check is visible.** `updater:status` errors are registered on *every* delivery path now, not just `auto` — main only `console.error`s the check failure, so this is the only evidence a user ever gets. An app auto-launched at login before Wi-Fi is up lands here.
> - **Updater errors never reach a user raw.** `electron-updater` puts the entire HTTP response (URL, headers, `node_modules` stack) in `err.message`; during the v0.16.0 re-release a CA user saw it as a wall of red text. Every surface now goes through [`describeUpdateError`](../src/lib/updateErrors.ts) → one short sentence (`not-ready` / `offline` / `other`), classified from the message so it also covers shells already installed. The old global `UpdateBanner` — mounted for **every** user and printing any `updater:status` error — was **removed**: it is what showed an untargeted user the 404, because pre-0.16.1 shells check GitHub whether or not the config is armed. Errors now surface only in the two surfaces that own an update (the targeted banner, the manual dialog). Main (0.16.1+) also sends only the first line of the error.
> - **`updater:check`'s failure mode is a half-published release.** `electron-updater` asks GitHub for the *latest published release* regardless of what `appUpdateConfig.ts` says — the config only decides who is prompted. With `releaseType: "release"` a tag is public the moment the first artifact uploads, ~10–30 min before `latest-mac.yml` exists, and any Mac that checks in that window fails — on pre-0.16.1 shells that is every Mac, armed or not. Publishing releases as **drafts** (publish by hand after verifying the artifacts) closes that window. **Not yet adopted** — `electron/package.json` still says `"release"`.
>
> Disarming the platform entry in `appUpdateConfig.ts` is the **emergency lever** for a fleet stuck behind this prompt, and it now clears a visible prompt without a relaunch (`setMode('none')` on the `!cfg` path).

**Known limit:** a mac build old enough to expose **no updater API at all** (pre-0.8.0) also lands on `restart`, where reopening cannot help it — that user needs a support-assisted reinstall. Check `users/{uid}.appVersion` (User Management → user detail) before assuming this population is empty.

### The never-interrupt-a-session rules

- **The only trigger condition is `displayState === 'clocked-out'`**, and it is re-checked for the **whole app session** — not latched at boot. A user mid-session at launch sees nothing (compulsory or not) and is prompted the moment they clock out. `evaluatingRef` stops overlapping async runs.
- **Every clock-out re-opens the decision, so a dismissed optional card comes back.** `mode` is the latch *within* a shift gap only: a transition into `clocked-out` clears `dismissed`, resets a failed download's `error` phase back to `prompt`, and bumps `clockOutTick`, which the decision effect treats as permission to re-run past the latch. Without this, `dismissed` was app-session state on an app that is never quit — one X click silenced an optional update forever. Re-running (rather than just un-hiding the card) is what makes the re-prompt honest: it re-reads `/api/app-update`, so a bumped `latestVersion` refreshes the target and a **disarmed** platform entry clears the prompt instead of replaying a stale one. It deliberately does **not** fire while an auto download is in flight (`delivery === 'auto' && phase !== 'prompt'`) — that dialog owns the screen.
- **Both** delivery paths re-check live clock state (via a ref) after their `await`s, because a slow check can resolve after the user has clocked in. Bailing is cheap now — the next clock-out re-runs the decision.
- Nothing downloads until the user clicks (`autoDownload = false`) — a background download would burn a metered connection unannounced.
- **An in-flight auto download escalates to the modal even when optional.** The app is about to restart itself; leaving a dismissible card would let the user clock in and start working underneath it. An optional download that *errors* offers "Later" so the user isn't trapped in a modal over a non-critical update.
- The dialog **does not** call `updater.removeListeners()` on unmount: that's `removeAllListeners` on shared channels and would rip out TimeTrackingContext's before-install flush handler.

### Three ways users used to escape the prompt (all closed)

The rules above are about not *over*-prompting. These were the failure modes in the other direction — a targeted user who was simply never asked. All three are renderer-side; none needed a native build.

| Escape route | Why it happened | Fix |
|---|---|---|
| **Clocked in during the check** | The decision ran two `await`s (version IPC, updater IPC) after hydration settled; the auto path bailed if the user clocked in meanwhile, and because the decision also **latched**, bailing meant never prompted that launch. | De-latched — the next clock-out re-runs it. Both paths re-check, not just auto. The window itself is small: Clock In is disabled while `isHydrating`. |
| **Never quitting the app** | Two separate staleness problems. (a) The decision was boot-only, so someone who clocks in and out for a week off one launch was asked exactly once. (b) Worse, **the config itself was stale**: Electron only picks up a new Vercel bundle on a *full page load*, so that renderer keeps evaluating the `APP_UPDATE` constant from the day it launched — arming a release could not reach it at all. | (a) Re-evaluate on every clock-out. (b) `fetchAppUpdateConfig()` reads the live policy from **`GET /api/app-update`** (no-store, shape-checked, falls back to the compiled constant — narrowed to `allUsers` entries — when the request fails). |
| **The updater hadn't answered (macOS)** | `updater.getPending()` returns the result of the **start-up** check against GitHub. Null if that check hasn't resolved, or if the release was published after this app launched — and the code returned on null, showing nothing. The `updater:available` event *was* emitted, into a component that never listened for it. | Listen on `onAvailable` → re-evaluate when the late answer lands. And a null `pending` shows the **restart** prompt rather than silence: the version comparison has already established the user is behind. Not a download link — see the platform rule above. ⚠️ **The first version of this fix caused the v0.10.0 lockout** — the restart prompt latched, so the late answer had nothing to land in. See the callout above; the prompt is now provisional and polled. |

> **`/api/app-update` takes an optional Bearer token, and answers either way.** It returns a public version number and the public `/download` URL — the same facts as the GitHub release. `appUpdateConfig.ts` remains the single gate; the route just delivers it to a client whose bundle is older than the deploy.
>
> A token is what lets the route resolve a **cohort** (below) to the caller: it reads their `groups` off the cached `users` doc and returns only what is targeted at them. Without a token — or with one that fails to verify, which is treated as no token rather than a 401 — it falls back to `allUsers` entries only. Locking a stale renderer out of the update policy is how a fleet gets stranded on a broken build, so this route never refuses to answer.

### Cohorts: staging a release

Each entry in `appUpdateConfig.ts` (`mac`, `win`, **and** `releaseNote`) carries an `UpdateCohort` — `allUsers` / `uids` / `groups` — matched exactly like [`announcementConfig.ts`](../src/lib/announcementConfig.ts) and `emailMigrationConfig.ts`: a user matches when `allUsers` is true, **or** their uid is listed, **or** one of their groups is. So a release can be piloted on one person, then a group, then the fleet, each step a one-line commit.

- **`allUsers: true` is the historical behaviour** and the right end state for a real release. `allUsers: false` with both lists empty targets **nobody** — inert, not a wildcard.
- **The match runs server-side**, in the route, and only the caller's own answer crosses the wire. A platform the user is not targeted by arrives as `null`, indistinguishable from a disarmed platform — the renderer never holds a list of which colleagues are targeted.
- **A cohort only narrows; it does not relax [rule 14](../CLAUDE.md#cross-cutting-rules-do-not-violate).** Arming a cohort of one before the artifacts exist still blocks that one person on a build they cannot obtain.
- **The offline fallback narrows too.** `fetchAppUpdateConfig()` falls back to the compiled constant *resolved against an unknown user* — `allUsers` entries only. The renderer cannot evaluate a cohort it was never sent, and falling back to the raw constant would prompt (or, on `compulsory`, block) every user who briefly lost the network, including the ones a pilot was deliberately keeping clear. For an `allUsers` release the fallback is exactly what it always was.
- **The release note's cohort is `AND`ed with its version gate**, and a user outside it is left **unmarked** rather than marked-as-notified — so widening the cohort later still reaches them. `POST /api/user/app-version` is the authority; `AppVersionReporter`'s client-side check is only a pre-check that stops a non-targeted user re-posting on every app start.

## Security posture

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` (preload only uses `contextBridge` + `ipcRenderer`), `backgroundThrottling: false` (keeps renderer timers running when minimized — critical for time-tracking).
- `openExternalSafe()` restricts `shell.openExternal` to http/https/mailto.
- `setPermissionRequestHandler` + `setPermissionCheckHandler` deny every renderer permission request except **`clipboard-sanitized-write`** (`ALLOWED_PERMISSIONS` in `main.js`); screen capture uses `desktopCapturer`, not `getUserMedia`, so it's unaffected.
  - **Do not re-broaden this to a blanket deny.** `navigator.clipboard.writeText()` routes through these handlers, so denying it breaks every "copy link"/"copy" button in the app at once, app-wide — the failure surfaces only as a `Could not copy link` toast (or, where the caller has no `catch`, as nothing at all), which makes it easy to misread as a page bug. Regression history: the blanket deny shipped in v0.7.0 and broke copy everywhere until v0.8.3.
  - `clipboard-read` stays denied. Pasting a screenshot into a composer goes through the explicit **`clipboard.readImage()`** IPC instead: image only, never text, and only on a deliberate renderer call rather than a standing capability handed to every page.
  - **The camera remains denied, and so does the microphone for this window.** The Snipping Tool's narration (0.14.2) did not widen `media` here: the microphone is opened in the recorder window alone, gated on `snipRecording.audio.mic`. The app window loads the deployment, so voice messages would still need a native change — decide before shipping, not after.
- **Untrusted input from the renderer** — a satellite `path` is validated (same origin, allowlisted prefix, no traversal), `download.start` accepts http(s) only, `files.showInFolder/open` accept only paths this session wrote, and save targets always come from a native dialog rather than the renderer.
- **Signing material** — `electron/build-assets/**` is **deny-by-default gitignored**; only `*.plist` and `*.png` are allowed back. The folder holds the Developer ID `.p12`, its base64 export, and the App Store Connect `.p8` — none may ever be committed. A private key was historically committed — purge from git history + rotate the cert is a pending manual follow-up.

## Screen-capture permission repair (macOS TCC, temporary)

> **Temporary migration — remove once the fleet is off pre-signing builds.** The removal checklist is at the end of this section.

Builds before the app was Developer ID signed left a **stale ScreenCapture TCC record** keyed to the old (unsigned/ad-hoc) code identity. After signing + notarization, macOS sees a different identity for `com.bluu.app` and **re-prompts on every capture** even though the Screen Recording toggle still shows "on" — the toggle is displaying the stale record, so flipping it off/on does nothing. Only `tccutil reset` clears it.

**The renderer decides, the native side executes.** This split is deliberate — it keeps *policy* (which users, when) in the web app where the user identity lives, and *capability* in the shell:

1. **Who** — the `screenshotBugFixed` user-doc flag. Set `true` at creation in `ensureUserExists` ([userService.ts](../src/lib/services/userService.ts)); **absent/falsy on pre-existing users**, who are exactly the affected population. Read for free off the `useUserData()` snapshot (no extra Firestore I/O). New users are `true`, so they **never** trigger a reset — this is what stops a healthy install from re-granting for nothing.

   It is also **latched `true` the moment a reset fires** — from both the automatic path and the Settings button — via [`markScreenshotBugFixed.ts`](../src/lib/markScreenshotBugFixed.ts) → the `screenshotBugFixed` entry on the `/api/user/update` allowlist (server-validated as a **one-way latch**: clients may only ever set it `true`, never re-arm themselves). **This write is the once-ever cap on the automatic reset, and it is load-bearing** — see the prompt-loop regression below. It is fire-and-forget: a failed write costs at most one extra reset next session.
2. **When** — two trigger sites, both feature-detected (`?.`) so older installed builds no-op:
   - **Onboarding, macOS only** — [`onboarding/permission/screen/page.tsx`](../src/app/(main)/onboarding/permission/screen/page.tsx) fires the reset **once per machine** (a localStorage claim — never per mount, or the relaunch macOS requires after granting lands back on the step and wipes the fresh grant), before the user grants in the Screen Recording step, so their grant registers against the signed identity. New users (a clean machine) get a harmless no-op; the point is to guarantee a clean grant for anyone whose machine carries a stale record into onboarding. The step's button also triggers a real `captureScreenshot()` on macOS (not just opening System Settings) so the OS prompt fires and the app **re-registers** in the Screen Recording list — a reset removes it until the next capture attempt, and macOS lists an app only once it has tried to capture. (The old "just open Settings" behavior was a workaround from when the app was unsigned and couldn't hold a durable grant.)
   - **Existing users** — [`time-tracking/engine.ts`](../src/contexts/time-tracking/engine.ts) (behind `TimeTrackingContext`) fires on the **first `capture-failed`** screenshot failure (not a network failure — those are branched to a different toast), gated on `!screenshotBugFixed` and a once-per-session ref. Firing on failure **#1** (not the 3rd) lands the reset **before** the user is nudged to "enable it in OS settings" — enabling a stale record does nothing, so nudging first would send them in circles; after the reset the next prompt is clean and sticks. Already-onboarded users never revisit the onboarding step, which is why this second path exists.
   - **Manual escape hatch** — Settings → **App settings** → Desktop app → "Reset screenshot permissions" (button "Reset OS permissions") ([`AppSettingsForm.tsx`](../src/components/settings/AppSettingsForm.tsx)). Rendered **only when `app.getPlatform()` is `darwin`**, and only when the API exists (older builds toast "please update"). The automatic paths above did not stick for every user — this lets support tell an affected user to press one button, and it can be pressed repeatedly. Once it has run, the row's own text (not a toast, which is gone before it is read) tells them to allow access at the next macOS prompt and then quit and reopen the app.
3. **How** — `permissions:resetScreenCapture` in `main.js` runs `tccutil reset ScreenCapture com.bluu.app`. **darwin-only**; no root needed (verified); `execFile` (no shell). **No native gate beyond the platform check** — there was a `.screencapture-tcc-reset-done` marker in `userData`, removed because it silently swallowed the Settings button for anyone whose automatic reset had already burned the one allowed run (exactly the users still broken). `tccutil reset` is idempotent; the cost of an extra run is one fresh OS prompt on the next capture, which is what every trigger site already promises the user.

### The prompt-loop regression — why the flag write exists

Removing the marker without replacing the once-ever cap put affected users into an **OS permission prompt on every app start**. The mechanism: `tccResetAttemptedRef` is only **per-session**, and `screenshotBugFixed` never changed on its own, so each launch → first capture failure → reset → the grant the user gave last launch is wiped → macOS prompts again, forever.

The cap was restored in the **renderer** (latch the flag) rather than the shell (bring back the marker), deliberately:

- **It ships instantly.** Renderer + API route only — no `electron/` change, so no build, no tag, no waiting for the fleet to update. A marker file cannot reach a user who is being prompted *today*.
- **The Settings button stays re-runnable for free.** It simply never consults the flag, so no `force` flag has to be plumbed through IPC.
- **Trade-off:** the flag is per **Bluu uid**, the marker was per **OS user**. A user on two Macs auto-resets once per *account*, not once per *machine* — their second Mac needs the Settings button. Accepted given the size of the affected population.

The flag is latched when the reset **fires**, not when it succeeds: a reset that didn't take won't take on an identical retry either, and that user is precisely who the Settings button is for.

The reset repairs the **next** scheduled capture, not the one that just failed. Residual: an affected user may still see one stale prompt on the very first capture (before the reset fires) and then the clean prompt after — acceptable, and the common case resolves before the 3-failure "Screenshot Failed" notification ever shows.

- **To remove** (once effectively all users are on a signed build and have been fixed): delete the `permissions:resetScreenCapture` handler in `main.js`, its `preload.js`/`electron.d.ts` entries, the reset in `onboarding/permission/screen/page.tsx` plus its once-per-machine claim (`claimOnboardingTccReset` / `TCC_RESET_DONE_KEY` in `onboarding/resume.ts`), the `tccResetAttemptedRef` block in `contexts/time-tracking/engine.ts`, the Settings field in `AppSettingsForm.tsx`, `src/lib/markScreenshotBugFixed.ts` + its `/api/user/update` allowlist entry, and the `screenshotBugFixed` field (type + `ensureUserExists`). All lines are tagged `TEMPORARY`.

## Build & release

- Version lives in `electron/package.json` (`build.appId: com.bluu.app`).
- Scripts: `npm run dev` (localhost), `npm run pack` (unsigned `--dir` for local verification), `npm run dist` / `dist:mac` / `dist:win` (packaged installers). `dist:mac` now signs+notarizes, so it **only works with the signing env vars set** — use `pack` for local checks.

### macOS: signed, notarized, auto-updating

- **Signing/notarization** happens only in CI (`.github/workflows/build-mac.yml`), on `v*` tags. Developer ID cert via `CSC_LINK`/`CSC_KEY_PASSWORD`; notarization via the App Store Connect API key (`APPLE_API_KEY` file path + `APPLE_API_KEY_ID`/`APPLE_API_ISSUER`). `mac.notarize: true` + `hardenedRuntime: true` + the two entitlements plists in `build-assets/macos/`.
- **Both arches build in one job.** Each electron-builder run writes a `latest-mac.yml` listing only its own artifacts; splitting arm64/x64 across matrix jobs makes the second manifest clobber the first and breaks auto-update for that arch.
- **`zip` targets are required** alongside `dmg` — Squirrel.Mac downloads the zip. Dropping them silently disables auto-update.
- **Update flow** (`registerAutoUpdater` in `main.js`, darwin + win32, skipped in dev — the same flow on both): `checkForUpdates()` **only** on demand via `updater:check` (0.16.1+; the renderer calls it when `appUpdateConfig.ts` targets the user — older shells also check at start and every 4 hours) → `update-available` caches `pendingUpdate` + emits `updater:available` → *(user clicks Download in the dialog)* → `updater:download` → `downloadUpdate()` → `download-progress` → `update-downloaded` sends `updater:before-install` → the renderer clocks out and flushes ([`TimeTrackingContext.tsx`](../src/contexts/TimeTrackingContext.tsx)) → `updater:ready-to-install` → `quitAndInstall(true, true)` (silent + relaunch; the flags only affect the Windows NSIS installer — the renderer already told the user the app restarts, so a setup wizard would be a redundant second prompt). A 10s timeout installs anyway so a wedged renderer can't strand the update; `installUpdate()` is idempotent.
- **The interval exists because of `HIDE_ON_CLOSE`.** This used to be a once-at-start check on the reasoning that a user who leaves the app open for a week picks up the update on next launch — true only as long as "the app open for a week" eventually ends in a relaunch. Once the macOS X button started hiding the main window instead of quitting it ([Closing the window vs quitting the app](#closing-the-window-vs-quitting-the-app)), that stopped being true: a user who only ever uses the X button might never relaunch, so a start-up-only check would never re-run for them regardless of how long a release has been armed and waiting. `runUpdateCheck()` is coalesced (one in-flight check at a time) and skips entirely once `pendingUpdate` is already set, so the interval can't turn into a poll loop against GitHub for a fleet already sitting behind a known update.
- **Finding an update is not the same as interrupting one** — the mid-session-interruption concern the once-only check was guarding against doesn't actually apply to the *check* itself. A check only sets `pendingUpdate` and emits an event; `autoDownload` stays `false` and `UpdateAvailableBanner` only renders while `clocked-out`, so a background re-check reaching a working user's process changes nothing they can see.
- **A remembered release can be out of date.** Shells up to 2.0.0 stop checking once they hold one, until they restart. Both dialogs compare it with the version wanted (the policy's for the banner, the releases feed's for *Check for Update*); if it is older they show the newer number and ask for a quit and reopen, with no download button. Later shells check again, replacing it, unless a download is under way.
- `pendingUpdate` is cached because **the renderer mounts after the check resolves** — it reads the result via `updater:getPending` on mount rather than relying on catching the event. The event is still emitted for an already-mounted window.
- `autoDownload = false` (user-gated) and `autoInstallOnAppQuit = false` (installing on quit would bypass the flush) — both on purpose.
- The window `close` flush handler **bails out when an update install is in progress** (it already flushed); otherwise it would double-flush and its `preventDefault` can abort the install.

### The update window (1.2.0+)

`updater:download` opens a small window of the shell's own (`openUpdateWindow` in `main.js`), on macOS and Windows alike. It shows the download, then *Installing update* while the session is saved, and goes when the app restarts.

- **The page keeps its blocking dialog underneath**, without a progress bar and with a **Show update window** button. The dialog holds off a clock-in while the app is about to restart. Shells before 1.2.0 have no `updater.showWindow`, so there the dialog still shows the progress itself: do not remove that path while they are in use.
- **Closing the window only hides it**; the download goes on. It really closes on a quit, or once `updateInstallStarted` is set, because the installer waits for every window. The main window's `closed` handler destroys it, or a hidden one would keep `window-all-closed` from firing on Windows.
- **A failure closes it** and brings the main window forward: the page's dialog explains the error and has *Try again*.
- Auto-update is skipped in dev, so the window never opens there.

### Windows: Azure Artifact Signing, auto-updating (v1.0.0+)

- **Signing** happens only in CI (`.github/workflows/build-windows.yml`), on `v*` tags, through electron-builder's `win.azureSignOptions` (the `TrustedSigning` PowerShell module → `Invoke-TrustedSigning`). Inputs:
  - **Secrets** — `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`: an Entra ID app registration holding the *Artifact Signing Certificate Profile Signer* role on the signing account.
  - **Repository variables** — `AZURE_SIGNING_ENDPOINT` (the account's regional endpoint, e.g. `https://eus.codesigning.azure.net/`), `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_CERT_PROFILE`, `AZURE_SIGNING_PUBLISHER_NAME`. Variables, not secrets: none is sensitive, and a masked value is useless when debugging a signing failure. The job writes them into the runner's copy of `package.json` rather than passing `--config.*` flags, because a publisher name with spaces does not survive npm's cmd shim.
  - The job **fails before building** if any of the seven is missing. That is not tidiness: without `azureSignOptions` electron-builder ships an *unsigned* build with no `publisherName` in `app-update.yml`, and the NSIS updater **skips signature verification entirely** when that field is absent.
- **`publisherName` is the trust anchor.** electron-builder writes it into `app-update.yml`; on every update the NSIS updater checks the downloaded installer's Authenticode signer against it and refuses a mismatch (`ERR_UPDATER_INVALID_SIGNATURE`). It must equal the certificate's **subject CN exactly**. **Never change it casually** — an installed client verifies against the name *it* shipped with, so a rename strands the whole Windows fleet on the old build until each machine reinstalls by hand. If the validated identity ever changes, ship one release carrying both names first (`publisherName` accepts an array).
- After publishing, the job checks the `.exe`'s Authenticode status is `Valid`, that `app-update.yml` has a `publisherName`, and that `latest.yml` exists. It runs **after** publish, so it cannot un-publish — a red step is the **do-not-arm** signal for rule 14 step 3.
- **electron-builder uploads the assets itself.** GitHub turns spaces in an asset name into dots, while electron-builder uploads with dashes and writes *those* names into `latest.yml` — a hand upload (`gh release upload`) leaves the manifest pointing at nothing.
- **The migration is one hand reinstall.** Shells ≤0.16.x were self-signed and register no updater handlers, so the preload's `electronAPI.updater.*` calls **reject** there — every renderer call site must `catch`, not merely feature-detect — and `canAutoUpdate` reads them as `manual`. Arm `win` for 1.0.0 with `compulsory: false` (or a cohort) and those users land on `downloadUrl` once; from 1.0.0 on, Windows behaves exactly like macOS. Installing 1.0.0 over the self-signed build is an ordinary per-user NSIS upgrade (same `appId`).
- **Close-means-quit is not a hazard here.** On Windows the X button quits, but `quitAndInstall` sets `updateInstallStarted` first, and the window `close` flush handler bails on it — the renderer already flushed via `updater:before-install`.

### The download page: direct links to GitHub Releases

`/download` ([DESIGN.md §9](../DESIGN.md)) never names a file. Each button is `/api/download/{windows | mac-arm | mac-intel}`, which 302s to GitHub's own download URL for that platform's newest installer; `/api/download` returns just the versions, for the chip on each button. Both read [`installerReleases.ts`](../src/lib/installerReleases.ts). Nothing is bumped on release.

- **Not GitHub's `/releases/latest/download/<name>`.** That only works for an asset whose name never changes, and electron-builder puts the version in every name (`Bluu-Backend-Setup-1.0.2.exe`).
- **Newest release that carries the file, not the newest release.** The mac and Windows jobs publish to the same release independently, so a release can be public with one platform's files only (v1.0.1 shipped Windows only, and every release is half-published while the slower job runs). The lookup walks back through the last 15 non-draft, non-prerelease releases per platform, so a link is never dead — at worst one release behind.
- **Matching:** `.exe` → Windows; `-arm64.dmg` → Apple Silicon; any other `.dmg` → Intel (the x64 `.dmg` has no arch suffix). `.blockmap`/`.zip`/`.yml` match nothing.
- **The bytes never cross Vercel** (rule 9i), and both routes are CDN-cached (`public, s-maxage=300`) plus a 5-minute module memo, with the optional server-only `GITHUB_TOKEN` — same rate-limit brakes as `/api/app-update/latest`. A failed lookup is not cached: the redirect falls back to the GitHub releases page, and the page drops the version chip.

## Gotchas checklist

- [ ] New local runtime file (html/asset) → add it to `build.files` or it won't be in the packaged asar.
- [ ] New native IPC → type it **optional** in `src/types/electron.d.ts` and **feature-detect** in the renderer (older installed builds lack it).
- [ ] **Never close over `mainWindow` in a window-scoped handler.** Resolve the window from `event.sender`, and put per-window state on the `winRecords` record — not in a module-level variable. See [Multi-window](#multi-window-the-main-window-and-its-satellites).
- [ ] A new satellite **route** is renderer-only (any path under an allowlisted prefix). A new **prefix** needs a native build, because the prefix names the server-side access route that guards it.
- [ ] Sending to every app page → `sendToAppPages()`, which includes tabs that are not showing. Never `BrowserWindow.getAllWindows()`, which includes the hidden service host.
- [ ] A channel that belongs to a service goes through `sendToService(name, …)`, never straight to `mainWindow`. If it switches something on natively, add it to `RELEASE_NATIVE`.
- [ ] New satellite window → it inherits crash/offline handling from `attachWindow` + `attachView`. Don't hand-roll a second copy.
- [ ] A notification raised from a satellite must carry `target` (or default to the sender) — routing it to `'main'` drags the operator out of the window they were working in.
- [ ] Anything that must survive app close → route it through the `close`-event flush (`closingFlushed()`), not `before-quit`.
- [ ] **A new kill switch / gate must be read over HTTP, not from a compiled-in constant.** A renderer that is never closed executes the bundle it launched with — see [Renderer staleness](#renderer-staleness-the-app-that-is-never-closed). `DeploymentRefresher` shortens that window; it does not close it, and it deliberately never fires mid-shift.
- [ ] **Timer widget: push an anchor, never a time.** `buildTimerWidgetPayload` builds it and the push lives inside `TimeTrackingProvider`. A per-second string makes the widget a copy of the timer instead of the same clock, and it freezes whenever the renderer's tick does.
- [ ] Timer widget must render **nothing** when clocked out — destroyed, not zeroed — and must **stop** (not keep counting) on idle/paused.
- [ ] The Windows HUD stays **click-through at rest** (`setIgnoreMouseEvents(true, { forward: true })`), solid only while the cursor is on it. It is draggable, but the drag is main-driven off `getCursorScreenPoint()` — the page never sends coordinates.
- [ ] A new tray glyph must be **black + alpha** and named `*Template.png`, or macOS renders it black-on-black in a dark menu bar. Add it (and its `@2x`) to `build.files`.
- [ ] Window size persists via the single `localStorage` key `bluu_window_size`, cleared on logout — keep it **non**-per-uid (reset-on-logout is the spec). Save/restore via **outer** size (`getSize`/`setSize`) to avoid title-bar drift.
- [ ] Window geometry: never persist maximized bounds, never size from `window.screen.*`, always clamp in main. See [Three rules that keep the window on-screen](#three-rules-that-keep-the-window-on-screen). Verify on a **scaled Windows display** (1920×1080 @150%) — maximize, quit, relaunch, log in.
- [ ] `shell.openExternal` only via `openExternalSafe`.
- [ ] The Electron GUI **cannot be launched from a headless env** (`require('electron')` returns the binary path → `app` undefined). Verify runtime with `npm run pack` on a real machine; `node --check` is the only automated check available.
- [ ] **Release in two pushes** — code first (platform entry `null`), then tag + build, then arm the config. Vercel is instant, the build is ~10–30 min; arming in the same push blocks users against a release that doesn't exist yet. Full command sequence: **rule 14 in [CLAUDE.md](../CLAUDE.md)**.
- [ ] **Tag the commit you just pushed.** Actions runs the workflow *from the tagged commit*, and electron-builder names the release from `electron/package.json`, not the tag. Tagging an earlier commit rebuilds the old version and republishes it to the **old** release — the run goes green and no new release appears.
- [ ] After publishing, set the **per-platform** entry in `src/lib/appUpdateConfig.ts` (`mac` / `win`). Leave a platform `null` if the release doesn't affect it — that's how you ship a mac-only build without making Windows reinstall for nothing.
- [ ] Announcing the release? Set `APP_UPDATE.releaseNote` **and rewrite `notifications.releaseNote()`'s copy in the same commit** — a bumped version pointing at the previous release's wording is the failure mode. This one may ship with the code (step 1), not at step 5.
- [ ] Verify the release has `latest-mac.yml` + **both** `.dmg` and **both** `.zip` before arming. A missing zip or manifest = auto-update silently dead. The x64 `.dmg` has **no arch suffix** (`Bluu Backend-0.8.0.dmg` is Intel) — `/api/download` matches Intel as "a `.dmg` that is not arm64" for exactly this reason. Get it wrong and Apple Silicon users end up on Rosetta and stay on x64 updates forever.
- [ ] Verify the release has `latest.yml` + the signed `.exe` + its `.blockmap`, and that the Windows job's **Verify installer signature** step is green, before arming `win`. A missing `latest.yml` = Windows auto-update silently dead.
- [ ] For a release whose `win` target still includes shells **older than 1.0.0**, prefer `compulsory: false` — those users reinstall by hand, so blocking is a genuine interruption. Once the fleet is on ≥1.0.0, Windows installs in one click like macOS and compulsory is cheap on both.

## Per-input idle (keyboard vs mouse)

`powerMonitor.getSystemIdleTime()` only reports **combined** idle. The `idleInputMode` time-tracking setting ([time-tracking.md §3f](time-tracking.md#3f-time-tracking-settings-organization--group--user)) needs keyboard and mouse separately, so `timeTracking:getInputIdleTimes` measures them natively (v0.15.0+). Only last-input **times** are kept — never which key, never pointer position.

| Platform | Mechanism | Permission |
|---|---|---|
| macOS | `CGEventSourceSecondsSinceLastEventType` (CoreGraphics, HID system state) via **koffi** FFI. Keyboard = `keyDown`/`flagsChanged`; mouse = move/drag/down/scroll. Reads the HID system's last-event times — **not an event tap** | **None** (no Accessibility / Input Monitoring prompt) |
| Windows | **uiohook-napi** low-level hook on its **own thread** — an LL hook on Electron's main thread would lag system-wide input whenever main is busy. Started **lazily** on the first request, so users on `any` never install a hook. Seeded from combined idle at start | None |
| Other | none — fields `null` | — |

- **Every per-type value is clamped to `>= any`** — one input type cannot be more recent than "any input".
- **Any failure (native load, platform) yields `null` and the renderer falls back to combined idle** — the `any` behaviour. Never throw from this handler.
- **Packaging:** `koffi` is pinned to **2.x** because 2.x bundles every platform's prebuilt binary in one package. koffi 3 moved binaries to per-arch optional deps, and the mac CI job builds **arm64 and x64 on one arm64 runner** — `npm ci` would install only the arm64 binary and Intel Macs would silently fall back to `any`. Unused koffi platforms and both packages' sources are excluded via `build.files`. uiohook-napi ships N-API prebuilds for both targets. **The Windows CI job passes `--config.npmRebuild=false`** — @electron/rebuild doesn't recognise uiohook-napi's prebuild (named `uiohook-napi.node`, not `node.napi.node`) and falls back to node-gyp, which fails on the runner with "Could not find any Visual Studio installation". Every Windows native dep is N-API and already correct after `npm ci`, so skipping the rebuild is safe there. Never copy that flag to the mac job: it relies on the rebuild to swap in x64 binaries.
- **Windows caveat:** a global keyboard hook can attract antivirus heuristics — less so from 1.0.0, which is publicly signed, than from the self-signed builds before it. If AV reports surface, that is where to look first.

## Input-quality monitor (v0.17.0)

Collects key **timings and kinds** (typing / modifier / filler / unknown — never the key) for the integrity signals in [time-tracking.md §4b](time-tracking.md). Only collects; all analysis is renderer code (`src/lib/inputQuality.ts`) so thresholds ship with Vercel. Off unless the renderer pushes `setInputMonitoring(true)` from the `inputMonitoring` setting.

| Platform | Collector | Permission |
|---|---|---|
| Windows | the per-input-idle **uiohook** hook (now started by `ensureWinHook` whenever monitoring is on); key code → kind via `WIN_MODIFIER_KEYS` / `WIN_FILLER_KEYS` (libuiohook `VC_*` codes) | None |
| macOS | a **listen-only `CGEventTap`** (`kCGSessionEventTap`, head-insert, listen-only) on `CFRunLoopGetMain()`, callback registered with koffi; `flagsChanged` → modifier, `keyDown` → filler for F13–F20 else typing, autorepeat skipped | **Input Monitoring** |
| macOS, not granted | `CGEventSourceCounterForEventType` (HID state) polled each second: key-down and modifier-change deltas | None |

- **The tap is untested on a signed build.** It is the one piece that can only be verified on a real Mac: a koffi callback fired from the main run loop. Every failure path (binding load, `CGEventTapCreate` returning null, a throw) falls back to counters and logs to the console; the callback swallows its own errors because a throw there is a throw on the main thread. **Verify on a Mac before step 5 of the release** (arming `appUpdateConfig`).
- macOS disables a tap that times out; the callback re-enables it on `kCGEventTapDisabledByTimeout` / `…ByUserInput`.
- A 60s timer prunes the ring and upgrades counters → tap once the permission lands. A granted permission that still yields no tap sets `needsRestart`; the renderer offers `relaunchApp` only while clocked out.
- Ring: 45 minutes, hard cap 30k presses.

