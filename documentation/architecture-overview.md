# Architecture Overview

> System-wide facts: repo layout, toolchain, commands, environment, portal topology, and the shared UI stack. Component-level behavior lives in the sibling spoke files (see [CLAUDE.md](../CLAUDE.md) index).

## 1. Product Context

- Internal management platform for **Bluu Rock MGMT**.
- Serves two audiences: **internal employees** (via a desktop Electron app only) and external **creators** (via a browser portal).
- **RULE:** Always notify the user when changes touch **Firestore rules** or **Firestore indexes**.

## 2. Repository Structure (monorepo)

| Path | Project | Notes |
|---|---|---|
| `src/` | Next.js 16 web app | App Router, TypeScript, React 19. **Primary codebase.** Run all Next.js commands from here. Services all employees. |
| `electron/` | Electron wrapper | Embeds the Next.js app as a desktop app. Employees access the system **only** through this. |
| `src/app/creator/` | Creator interface | Client-facing. Separate from the main system, separate auth flow. |
| `functions/` | Firebase Cloud Functions | Node.js, plain JS. Two functions: `generateThumbnail` (Storage trigger) + daily scheduled stale-session cleanup. |
| `tests/firestore-rules/` | Rules tests | Requires Firebase Emulator on port 8080. |

## 3. Commands

**Next.js (run from `src/`):**
```bash
cd src
npm run dev          # Start dev server
npm run build        # Production build (uses 4GB Node heap)
npm run lint         # ESLint
npm run analyze      # Bundle analyzer (sets ANALYZE=true)
```

**Firestore rules tests (Emulator on port 8080):**
```bash
cd tests/firestore-rules
npm test             # Run all rules tests
npm run test:watch   # Watch mode
```

**Electron (run from `electron/`):**
```bash
cd electron
npm run dev          # Run in dev mode
npm run dist:mac     # Build macOS distributable
```

## 4. Environment Variables

Required in `src/.env.local`:

```
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID
NEXT_PUBLIC_GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
FIREBASE_SERVICE_ACCOUNT   # JSON string of service account key
TELEGRAM_BOT_TOKEN         # the bot: employee alerts, the creator Mini App — see telegram.md
TELEGRAM_WEBHOOK_SECRET    # authenticates every /api/telegram/webhook delivery; unset = refuse all
GL_API_TOKEN               # GoLogin MASTER workspace token — folder/share admin only, never leaves the server
GL_TOKEN_ENC_KEY           # 32 bytes base64 — encrypts operators' personal GoLogin keys (see gologin.md)
RESEND_API_KEY             # Resend, SENDING-ONLY key — every email the app sends (see creator-onboarding.md)
RESEND_INBOUND_API_KEY     # Resend, FULL-ACCESS key — only reads a received email's body; falls back to RESEND_API_KEY
RESEND_WEBHOOK_SECRET      # whsec_… — verifies the email.received webhook at /api/email/inbound; unset = 503
ONLYMONSTER_API_KEY        # OnlyMonster API, READ-ONLY permissions — sales + analytics sync (see onlymonster.md)
GOOGLE_DRIVE_SERVICE_ACCOUNT # JSON of the service account that is a Manager of the shared Drive (see below)
GOOGLE_DRIVE_ROOT_ID       # the id of the shared drive "Bluu-Backend" — its root folder id IS the drive id
```

- `NEXT_PUBLIC_*` are client-exposed by Next convention. Everything else is **server-only**.
- `GOOGLE_DRIVE_SERVICE_ACCOUNT` and `GOOGLE_DRIVE_ROOT_ID` describe **one shared Google Drive, "Bluu-Backend", for every subsystem** — not a Training setting. The generic client is [`src/lib/google/drive.ts`](../src/lib/google/drive.ts) (server-only; it knows no subsystem), and each subsystem owns a **top-level folder** in the drive and its own paths on top of that client. Today that is Training (`Training/…`, see [training.md](training.md#google-drive)); other subsystems add their own folder beside it. `GOOGLE_DRIVE_ROOT_ID` is both the parent of those top-level folders and the `driveId` every list is scoped to. The service account must be a **Manager** of the drive and the **Drive API** enabled in the `bluu-backend` Cloud project; both variables must also be set on Vercel. Never print the service-account key, and never use it for anything but the Drive API.
- The `TELEGRAM_*` pair is read **only** by `src/lib/services/telegramService.ts` and `telegramLinkService.ts` (server). Never import either from a client component — `src/lib/telegramConfig.ts` holds the public names a component may need. `TG_BOT_TEST_ID` was retired when real account linking landed; see [telegram.md](telegram.md).
- `GL_API_TOKEN` and `GL_TOKEN_ENC_KEY` are read **only** under `src/lib/gologin/` and `src/lib/services/gologin*` (server) — `src/lib/gologin/types.ts` is the client-safe half. The master token **never leaves the server**; what `/api/gologin/launch-token` hands to the Electron main process is the *calling operator's own* GoLogin key, decrypted per launch and never written to disk or sent to a renderer. See [gologin.md](gologin.md#the-token-still-has-to-reach-the-desktop--but-it-is-a-much-smaller-token-now).
- `ONLYFANSAPI_API_KEY`, `ONLYFANSAPI_WEBHOOK_SECRET`, `ONLYFANS_ACCOUNT_ID` and `ONLYFANS_DEBUG_TIPS` are **no longer read** — the OF Manager was removed (2026-12-21). Remove them from Vercel (every environment), and unregister the webhook / revoke the key at the OnlyFans provider.
- The `RESEND_*` keys are read **only** by `src/lib/email/resend.ts` and `src/app/api/email/inbound/route.ts` (server). Two keys on purpose: the sending-only key is the one most code paths hold, and the full-access key lives in exactly one — see [creator-onboarding.md](creator-onboarding.md#email).
- `ONLYMONSTER_API_KEY` is read **only** by `src/lib/onlymonster/client.ts` (`server-only`, GET only). Create it in OnlyMonster with the read permissions listed in [onlymonster.md](onlymonster.md#environment) and nothing else. Until it is set, the OnlyMonster cron skips without alerting.
- `BUDDYX_API_KEY` is **no longer read** — BuddyX is retired ([buddyx.md](buddyx.md)). Remove it from Vercel (every environment) and revoke it in BuddyX.
- Resources are served from the Firestore `app-resources` collection (no external integration) — see [resources.md](resources.md).

## 5. Portal Topology

```
                 ┌─────────────────────────────────────────┐
   Electron ───► │  Internal portals (employees)           │
   (desktop)     │  /admin-portal/  /ca-portal/            │
                 │  /creator-portal/  /applications/       │
                 │  AuthProvider  +  withAuth               │
                 └─────────────────────────────────────────┘
                 ┌─────────────────────────────────────────┐
   Browser  ───► │  Creator portal (external creators)     │
   (system)      │  /creator/                              │
                 │  CreatorAuthProvider  +  withCreatorAuth │
                 └─────────────────────────────────────────┘
```

| Portal | Route prefix | Auth context | API middleware |
|---|---|---|---|
| Internal (employees) | `/admin-portal/`, `/ca-portal/`, `/creator-portal/`, `/applications/` | `AuthProvider` | `withAuth` |
| Creator | `/creator/` | `CreatorAuthProvider` | `withCreatorAuth` |

Browser access to internal routes is blocked by `src/middleware.ts` — see [auth.md](auth.md#browser-access-middleware).

## 6. UI Stack (strict constraints)

One library (the v2.0 migration finished 2026-12-24; [`REDESIGN.md`](../REDESIGN.md) §3):

- **Components:** **HeroUI 3.2.9** (`@heroui/react`, `@heroui/styles`). `react-aria-components` (1.23.0) and `@internationalized/date` (3.12.4) are direct dependencies pinned to the versions HeroUI resolves; import from them only what HeroUI does not re-export. Custom parts shared across pages live in `src/components/` (`CornerCard`, `BlockingDialog`, `tables/PlainTable`, `states/*`). The lint rules in `eslint.config.mjs` cover every UI file.
- **Theme:** the §3.4 HeroUI theme in `src/app/globals.css` (`@layer theme` / `@layer components`, never unlayered). **Dark only** — `<html class="dark">` is static. Never hardcode theme colours; use semantic tokens (`bg-surface`, `text-muted`).
- **Font:** Google Sans (variable, `opsz` + `GRAD` axes) via `next/font` (`--font-google-sans`); `body` sets `font-optical-sizing: auto` and `"GRAD" 0`. Replaces REDESIGN.md §3.4's Inter by the user's choice (2026-12-22).
- **App frame (v2.0 Phase 1):** one frame for every internal page, mounted **once** by [`app/(main)/(app)/layout.tsx`](../src/app/(main)/(app)/layout.tsx) (a route group — URLs are unchanged; `auth/*` and `onboarding/*` stay in `(main)/` and get no frame). [`components/frame/`](../src/components/frame/) holds it: `AppFrame` (route guard, `app-data` boot phase, `TimezoneNotice`), `AppSidebar` (built from the route list `lib/routes.ts`; Quick Access lists the five pages opened last, from `recentPages.ts`, kept on the device; ⌘/Ctrl+B collapses, tooltips carry full names), `PageHeader` (48px: a breadcrumb trail from the route list — portal (plain text), parent page (link) on a child route, then the title as the `<h1>`; pages outside a portal show the title alone, `usePageTitle({ record })` for record pages, `PageActions` slot; its lower edge carries the navigation progress line — `NavigationProgress` stays mounted in `(main)/layout.tsx` at `--z-banner` and reads the edge from `hooks/usePageHeaderEdge.ts`, falling back to the window's top where there is no frame), `GoTo` (⌘/Ctrl+K; no network), `HeaderTimer`, `NotificationsButton`, `UserMenu`, and `useOpenRoute` (satellite windows + shell-version floors). **Pages no longer draw their own title** and no longer wrap themselves in a layout. Portal icons are distinct (Admin `ShieldUser`, CA `Headset`, SMM `Megaphone`, Creator `Clapperboard`, Apps `LayoutGrid`) — proposed under Q-13, awaiting approval.
- **Providers:** `src/components/HeroProviders.tsx` (root layout) mounts `I18nProvider` (fixed locale) and `RouterProvider` (Next router + `watchNavigation`).
- **Icons:** `lucide-react` only.
- **Toasts:** HeroUI `toast` (`toast.success` / `toast.danger`). The only regions are in [`AppToasts`](../src/components/AppToasts.tsx), mounted in the root layout, so every window and public page has one; `toast()` draws nothing without it. A toast that must be replaced by name uses `lib/keyedToast.ts`.
- **Avatars:** a person renders through `src/components/people/UserAvatar.tsx`, a creator through `CreatorAvatar`/`CreatorChip`. Never a raw `<img>`. See [user-management.md](user-management.md#profile-pictures).
- **Shared parts (v2.0 Phase 2)** — reuse before writing a new one; a composition is extracted only once a second page needs it (REDESIGN.md §3.3, principle 10): `components/states/PageEmptyState.tsx`; `components/settings/FormSection.tsx` (`FormSection`, `SaveBar`, `FormSkeleton` — the Form pattern, §4.4); `components/settings/useServerDraft.ts` (a form's draft against the server copy, synced by **content**, so a presence write to `users/{uid}` never wipes an unsaved edit); `lib/urlParams.ts` (page state in the address, §4.7 — read once on mount, written with `replaceState`, never via `useSearchParams`); `isTypingTarget` in `lib/unsavedTyping.ts` (single-key shortcuts stand down in a text field).
- **Layers:** HeroUI overlays sit at z 100000; the app's banners (`--z-banner`) are 100010 so they stay above them.

## 7. Where things live (quick map)

| Concern | Location |
|---|---|
| Server services | `src/lib/services/` |
| Client data hooks | `src/hooks/` |
| React contexts | `src/contexts/` |
| API route handlers | `src/app/api/**/route.ts` |
| Auth middleware | `src/lib/middleware/` (`withAuth.ts`, `withCreatorAuth.ts`, `apiHelpers.ts`) |
| Page definitions | `src/lib/definitions.ts` |
| Firebase Admin SDK | `src/lib/firebase-admin.ts` |
| Shared UI | `src/components/` |
