# Onboarding

> Covers the internal-employee first-run flow: what happens between a fresh install and the first time a user reaches the real app — download, login, terms acceptance, OS permission grants, and personal-details collection. Login itself (OAuth, custom claims, session token) is [auth.md](auth.md); this spoke covers what happens **after** a successful login but **before** the user is treated as fully set up.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/app/download/page.tsx` | Public (browser-accessible) installer download page — pre-login, pre-Electron |
| `src/app/api/admin/users/route.ts` (POST) | **Registration** — an admin creates the `users/{uid}` doc *before* the user can log in |
| `src/lib/services/userService.ts` (`buildNewUserDoc`) | The doc template registration writes: `hasAcceptedTerms: false`, `hasCompletedOnboarding: false`, `lastLoginAt: null` |
| `src/lib/services/userService.ts` (`recordSuccessfulLogin`) | Records each login; fires the welcome notifications on the first one |
| `src/app/api/auth/exchange-code/route.ts` | Allowlist gate + calls `recordSuccessfulLogin` |
| `src/components/AuthWrapper.tsx` | Owns the **onboarding guard** — redirects a logged-in user into the flow based on Firestore flags |
| `src/app/(main)/onboarding/steps.ts` | `getOnboardingFlow(user)` — the ordered steps **for this person**; the source of truth for the progress rail |
| `src/app/(main)/onboarding/name/page.tsx` | A freelancer's one form: display name |
| `src/app/api/user/onboarding/freelancer/route.ts` | Writes that name and completes onboarding, in one update |
| `src/app/(main)/onboarding/resume.ts` | Per-step **resume** (localStorage, per uid) + the screen step's per-machine state: the remembered prompt and the once-per-machine TCC reset claim |
| `src/app/(main)/onboarding/_components/OnboardingCard.tsx` | Shared step chrome: logo, Sign out, step label and progress bar, identity, scrolling body, footer |
| `src/components/settings/PersonalInfoSections.tsx` | The personal-details fields, shared with Settings → Personal information |
| `src/app/(main)/onboarding/layout.tsx` | Centering shell on the near-black canvas |
| `src/app/(main)/onboarding/welcome/page.tsx` | Step 1 — terms of use acceptance |
| `src/app/(main)/onboarding/permissions/page.tsx` | Step 2 — explainer for the two OS permissions about to be requested |
| `src/app/(main)/onboarding/permission/screen/page.tsx` | Step 3 — screen-recording permission (+ temporary macOS TCC repair) |
| `src/app/(main)/onboarding/permission/notifications/page.tsx` | Step 4 — OS notification permission |
| `src/app/(main)/onboarding/profile/page.tsx` | Step 5 — personal details form; **this is the step that completes onboarding** |
| `src/app/(main)/onboarding/done/page.tsx` | Step 6 — terminal confirmation; explains the unassigned-group wait |
| `src/lib/terms.ts` | `TERMS_VERSION` / `TERMS_EFFECTIVE_DATE` — **the single bump point** — and `termsAcceptanceIsStale`. Bumping it signs the org out (below) |
| `src/components/TermsUpdateSignOut.tsx`, `src/app/(main)/auth/terms-updated/page.tsx`, `src/app/api/terms/version/route.ts` | The sign-out mechanism, its landing page (itself a sign-in screen), and the HTTP-served required version |
| `src/app/terms/page.tsx` | The Terms of Use **& Privacy Policy** (single source, all surfaces — staff, creators, and external individuals: applicants, recruits, training candidates, enquirers, shared-link recipients) — opened in the **system browser**, not in-app |
| `src/middleware.ts` | `/terms` is in `BROWSER_ALLOWED_PREFIXES` so the external browser can reach it |
| `src/app/api/user/onboarding/route.ts` | The only write path for `hasAcceptedTerms` / `hasCompletedOnboarding` — one-way (true only) |
| `src/app/api/user/update/route.ts` | Writes the profile-step payload (same allowlisted route Settings uses) |
| `src/lib/validation.ts` | `validateOnboardingProfile` — Settings' rules plus onboarding's required-field set |
| `electron/main.js` | Native handlers: `permissions:requestScreenAccess`, `permissions:requestNotification`, `permissions:resetScreenCapture`, `app:getPlatform` |
| `src/lib/notificationContent.ts` | `welcomeToTeam()`, `adminNewUserAlert()` — fired on doc creation, not per onboarding step |

---

## 1. Before login: getting the app

`/download` is a public, browser-accessible page (`BROWSER_ALLOWED_PREFIXES` in `src/middleware.ts` — see [auth.md](auth.md#browser-access-middleware)) with one direct-download button per platform: `/api/download/[platform]` 302s to the newest installer on GitHub Releases (see [electron.md](electron.md#the-download-page-direct-links-to-github-releases)). There is no certificate step — Windows builds are Azure-signed from 1.0. This step is entirely outside the app and outside Firestore.

> **`/download` is the only installer page.** `/update` was deleted on 2026-10-22 (it 307s here): updates install in-app on both platforms from 1.0, and `APP_UPDATE.downloadUrl` — opened only by a pre-1.0 Windows shell — points at `/download`. Hand a new colleague `/download`. Registration (§2) emails them that link automatically, with the setup steps (`staffWelcomeEmail`) — keep those steps in line with the flow below.
 The user installs and opens the Electron app, which lands on `Login` (`src/components/Login.tsx`) since there is no Firebase user yet. Login and every signed-out screen (`/auth/displaced`, `/auth/revoked`, `/auth/terms-updated`, and the system-browser `/auth/google` error and `/auth/callback`) render through one frame, [`AuthCard`](../src/components/auth/AuthCard.tsx) (v2.0, HeroUI); the Google button and the refusal notice are shared from `components/auth/SignInParts.tsx`.

**Onboarding itself only exists inside Electron.** `/onboarding/*` lives under the `(main)` route group and is *not* in `BROWSER_ALLOWED_PREFIXES`, so a browser hitting it gets rewritten to `/desktop-only`.

## 2. An admin registers the user — login no longer creates anything

**The flow now starts before the user does.** An admin opens the registry → **Add person**, and enters full name, nickname, login email and (optionally) a group. (A freelancer needs only the email — see [Freelancers](#freelancers).) That writes the `users/{uid}` doc:

```
hasAcceptedTerms: false
hasCompletedOnboarding: false
screenshotBugFixed: true   // new users are born on the signed build — see CLAUDE.md TCC section
lastLoginAt: null          // ← this is what the registry renders as "Invited"
groups: [chosen group, or 'unassigned']
```

Only then can that person sign in at all: login is an allowlist check against exactly these docs ([auth.md](auth.md#the-allowlist-the-authorisation-gate)). Someone who has not been registered is refused with *"your account is not in the system — contact your team leader"*.

**RULE — `/api/auth/exchange-code` must never create a user document.** It used to; with the company-domain check gone, that would provision an account for any Google user. See [auth.md](auth.md#the-allowlist-the-authorisation-gate).

On **every** login `recordSuccessfulLogin` sets `lastLoginAt`, rotates `sessionToken` and records `googleSub`. It **no longer touches an unfinished onboarding run** — see *Onboarding resumes where it was left* below. Once `hasCompletedOnboarding` is `true` it stays true forever; there is no re-onboarding for a completed user.

On the **first** login only, the welcome notifications fire (see §Notifications below).

### Onboarding resumes where it was left

**An unfinished run is kept, not discarded.** Closing the window, macOS's *Quit & Reopen* after granting Screen Recording, a crash, or signing out and back in all land the user on the step they left — not on the login screen, and not back at the terms step. (Until 2026-11-12 the flow was all-or-nothing: `recordSuccessfulLogin` reset `hasAcceptedTerms`/`photoURL` and `AuthWrapper` signed out any restored session with incomplete onboarding. On macOS that turned the Screen Recording grant — which *requires* a relaunch — into a forced re-login and a full re-walk, so both halves were removed, along with the `sessionStorage` login marker that gated the client half.)

The position lives in [`onboarding/resume.ts`](../src/app/(main)/onboarding/resume.ts):

- **`OnboardingCard` records its step on mount** (`saveOnboardingStep(uid, path)`); the `done` step clears it. Every step renders through the card, so a new step is picked up with no extra wiring.
- **The guard reads it back** (`getOnboardingRedirect(uid, user)`) when an incomplete user re-enters — see §3.
- **localStorage keyed by uid, on purpose.** The permission steps are per-*machine* facts, so device-local is the right granularity, and it costs no Firestore write per step (rule 9). A second account on the same machine has its own entry.
- **It is a convenience, never a gate.** Only a step in this person's own flow is accepted back; anything else (or unreadable storage) falls back to the flow's first unfinished step. It cannot skip a step that writes a flag — `hasAcceptedTerms` and `hasCompletedOnboarding` are still decided by the user doc alone, and the registry still shows the user as *Invited* until the details step completes.

**RULE — `Login` must write `sessionToken` BEFORE `signInWithCustomToken`.** Signing in triggers `onAuthStateChanged` and the `users/{uid}` snapshot that follows reads it immediately. Writing the token afterwards meant the first snapshot of any *second* login compared the freshly rotated token against the previous one, flagged the session as **displaced**, and left `userData` null permanently — the doc never changes again, so no later snapshot corrects it. The symptom was an onboarding step stuck on skeleton avatars with a sign-out button that appeared inert.

### Notifications on first login

Both fire from `recordSuccessfulLogin` on the **first** login — not at registration, which may be days earlier, and a welcome sitting in an account the person cannot yet reach is not a welcome.

| Notification | When |
|---|---|
| `welcomeToTeam` | Always. Names the group when one was assigned at registration (the normal case); falls back to "you will be assigned to a group soon" otherwise. |
| `adminNewUserAlert` | **Only when the user is still `unassigned`** — i.e. an admin registered them without picking a group. In the normal flow there is nothing to action, so admins are not pinged about every new hire. |

**There is deliberately no "go fill in your personal information" nudge**: that data is collected by step 5 of this flow. The old `onboardingActionRequired()` factory was deleted when the profile step shipped; do not reintroduce it.

## 3. The onboarding guard (`AuthWrapper`)

`AuthWrapper` is the sole place that decides *whether* to send a logged-in user into onboarding:

```ts
// Renders with no internal session at all — OAuth pages, creator portal.
// The `/creator` test is segment-bounded on purpose: a bare
// startsWith('/creator') would also swallow the internal `/creators/*` pages.
const isUnauthenticatedRoute =
  pathname?.startsWith('/auth/') ||
  pathname === '/creator' ||
  pathname?.startsWith('/creator/');

// An authenticated surface, but the onboarding guard must skip it.
const isOnboardingRoute = pathname?.startsWith('/onboarding/');

useEffect(() => {
  if (!user || userDataLoading || isUnauthenticatedRoute || isOnboardingRoute) return;
  if (!userData || mayBeOnShift) return;

  const target = getOnboardingRedirect(user.uid, userData); // null = nothing to do
  if (target) router.replace(target);
}, [userData, userDataLoading, user, isUnauthenticatedRoute, isOnboardingRoute, mayBeOnShift, router]);
```

`getOnboardingRedirect` (`resume.ts`) holds the decision: which flow applies, and where in it to land. `mayBeOnShift` holds the redirect back only for someone with `hasCompletedTrackingSetup` — a freelancer converted to an employee while clocked in, the one case that could otherwise interrupt a shift.

**RULE — keep these two predicates separate.** They were once a single `isAuthRoute` that lumped onboarding in with the OAuth pages, which had two bugs: session enforcement (revocation, displacement) silently never ran during onboarding, and the render path returned children *before* the `!user` check — so signing out from an onboarding step cleared the session but kept rendering the step, making the button look inert. Onboarding is an authenticated surface; only `/auth/*` and `/creator` are not.

**Key nuance:** the guard bails on `isOnboardingRoute`. It only *pulls* an incomplete user **into** onboarding when they try to reach anywhere else in the app; once inside `/onboarding/*` it steps back and lets each page's own `router.push` drive navigation. Two consequences:

- **Reloading anywhere inside the flow keeps you there** — the guard never fires on an onboarding route, so a refresh on step 5 stays on step 5.
- **Re-entering from outside** (quit and relaunch, *Quit & Reopen*, sign out and back in, or navigating to `/`) lands on `/onboarding/welcome` if terms were never accepted, otherwise on **the exact step you left** (`getOnboardingRedirect`, falling back to `/onboarding/permissions`) — see *Onboarding resumes where it was left*. The form step re-hydrates from the user doc.

Because `isAuthRoute` also covers `/auth/` and `/creator`, the mid-session kill-switch (`isActive === false`) and the displaced-session check are both skipped while inside `/onboarding/*`.

## Freelancers

A freelancer ([user-management.md](user-management.md#0c-freelancers)) has their own flow, chosen by `getOnboardingFlow(user)` in `steps.ts`:

| Freelancer | Steps |
|---|---|
| Doesn't clock in (default) | `/onboarding/name` |
| Clocks in | `/onboarding/name` → `permissions` → `permission/screen` → `permission/notifications` |

- **`name` completes onboarding.** `POST /api/user/onboarding/freelancer` stores the display name and `hasCompletedOnboarding` together. `PATCH /api/user/onboarding` refuses that flag from a freelancer, so the name cannot be skipped.
- **No terms step.** Signing in records acceptance and `Login` says so. The permissions step links to the monitoring terms (Part B) instead.
- **`hasCompletedTrackingSetup`** marks the permission steps done. It is separate because clock-in can be switched on weeks later: the guard then sends them through those steps once.
- A flow of one step shows no progress bar.
- Converting to an employee sets `hasCompletedOnboarding: false`, which starts the six steps below.

## 4. The six steps (employees)

`getOnboardingFlow` in `steps.ts` returns the ordered list; each page passes its own `path` to `OnboardingCard`, which finds its place in the flow and shows "Step n of N · label" with a progress bar. **Adding a step means adding one entry there** — nothing else reads the order.

| # | Route | Writes | Advances to |
|---|---|---|---|
| 0 | `/onboarding/welcome` | `hasAcceptedTerms: true` | `permissions` |
| 1 | `/onboarding/permissions` | — | `permission/screen` |
| 2 | `/onboarding/permission/screen` | — | `permission/notifications` |
| 3 | `/onboarding/permission/notifications` | — | `profile` |
| 4 | `/onboarding/profile` | profile fields + `hasCompletedOnboarding: true` | `done` |
| 5 | `/onboarding/done` | — | `/` |

### Shared chrome (`OnboardingCard`)
Every step renders inside it, so the flow reads as one object, a HeroUI `Card` over the login backdrop: the wordmark and **Sign out** at the top, the step label beside the user's name and avatar, a `ProgressBar` (none for a single step), the body (which scrolls if the window is short) and the step's actions in a pinned footer. Props: `path`, `width` (`default` | `wide` — the form step is wide), `identity` (`strip` | `none`) and `footer`. Onboarding sits outside the app frame, so its layout mounts its own toast region (`OnboardingToasts`, at the top so a message never covers the buttons).

Also exports two hooks that must not be confused:

- **`useFullName()`** — `firstName lastName`, falling back to `displayName`. For **display text only**. Use it rather than reading `displayName` directly: `ensureUserExists` sets `displayName` to the **first name only**, so it renders as a partial name.
- **`useAvatarSeed()`** — `displayName || auth displayName || 'User'`, byte-identical to `AppFrame`'s `userData.name`. **Every avatar seeds from this.** `getAvatarColor` hashes its argument, so seeding from the full name instead produced different initials *and* a different colour, and the user visibly changed avatar crossing from onboarding into the app.

Avatars are the shared [`UserAvatar`](../src/components/people/UserAvatar.tsx), with a `Skeleton` until the user doc arrives, so no step flashes a `?` avatar or reflows when the name lands.

A **Sign out** control sits at the top-right of the header on **every** step (absolutely positioned so the wordmark stays optically centred). Onboarding is the only authenticated surface with no sidebar, so without it a user who signed in with the wrong account has no way out.

**It is built as an escape hatch, and must stay one.** If any part of the flow wedges — a permanently-null `userData`, a hung provider, a stuck effect — this button still has to reach the login screen. Three deliberate properties, none of which should be simplified away:

1. **The clock-out flush is time-boxed** (`SIGN_OUT_FLUSH_TIMEOUT_MS`, 2.5s) via `Promise.race`. It awaits a Firebase token refresh and a network call, both of which can hang offline. Bookkeeping must never block the exit.
2. **Local session state is cleared before `signOut()`, and no failure short-circuits the rest.** The onboarding resume position is deliberately *kept* (it is keyed by uid), so signing back in picks the flow up where it was.
3. **It finishes with `window.location.assign('/')`, not a router push.** A full document load rebuilds the tree from scratch, so nothing stuck in the React state can pin the user to the step.

### Page locking and scroll (do not regress this)

**The onboarding page never scrolls.** Three things enforce it together, and all three are needed:

1. **The shell is `fixed inset-0`** — out of normal flow, so it contributes no document height and cannot itself cause a scroll.
2. **[`LockPageScroll`](../src/app/(main)/onboarding/_components/LockPageScroll.tsx) pins `html`/`body` to `overflow: hidden`** while onboarding is mounted, restoring the previous values on unmount.
3. **The card is `max-h-full` and a flex column** — header and footer `shrink-0`, body `min-h-0 flex-1`. Short steps size to their content; the details step hits the cap and scrolls *inside* its own form, which is `min-h-0 flex-1 overflow-y-auto`.

Point 2 exists because the onboarding shell is **not the only thing in the tree**. `(main)/layout.tsx` mounts providers, update banners and analytics as siblings; any of them rendering in normal flow grows the document past the viewport. Locking the document is the only fix that doesn't depend on auditing every current and future sibling.

Three earlier attempts failed and should not be retried:
- **A `vh` calc** (`max-h-[calc(100vh-32rem)]`) has to guess the card's chrome height. Guess low and the card outgrows the viewport, leaving a long empty scroll region under it. Flex sizing needs no guess. (This one also shipped with `calc(100vh-32rem)` — invalid CSS, since `calc()` needs whitespace around the operator — which dropped the max-height entirely and defeated the submit gate along with it.)
- **`alignItems: 'safe center'`** was a workaround for a card taller than the viewport. With `max-h-full` that can no longer happen, so it's gone — plain centring is correct now.
- **`h-screen overflow-hidden` on the shell** bounds the shell but *not the document*: sibling content outside it still scrolled the page, which is why the dead space kept coming back.

The frozen block on the details step (heading, compliance note, progress bar) is marked `shrink-0`; without it those compress instead of the form absorbing the squeeze.

### The submit gate

**Submit details** stays disabled until the user has scrolled the form to the end (`hasReadThrough`, a one-way latch so scrolling back up to fix a field doesn't re-lock it). `handleSubmit` re-checks it too, because Enter in a text field submits natively and would otherwise walk past the disabled button.

The progress bar is the only visible indication — the helper text under it is `sr-only`, so a screen-reader user still learns why Submit is disabled.

`updateScrollProgress` **ignores a measurement taken while `clientHeight === 0`.** An unlaid-out element reports `scrollHeight === clientHeight`, which reads as "nothing to scroll" and latches the gate open before the user has seen a thing. This is exactly how the broken `vh` calc above defeated the gate: with no valid max-height the form never became a scroll container, so the gate unlocked on mount every time.

### Background

Every step sits on `/backgrounds/2_blur.png` — the same ground as `Login`, so signing in and setting up read as one surface. `bg-background` stays underneath as the fallback if the image fails.

The card is HeroUI's opaque surface, so the photo never shows through body text.

### Step 0 — `welcome` (terms of use)
Sets `identity="none"` and renders identity itself, as the heading **"Welcome to Bluu Backend"** with the user's avatar inline, name underneath — so there is exactly one avatar on the step, not two.

The terms link points at **`/terms`** with `target="_blank"`. In Electron that goes through `setWindowOpenHandler` → `openExternalSafe` → `shell.openExternal`, i.e. **it opens in the user's system browser, not in the app**. That is why `/terms` must stay in `BROWSER_ALLOWED_PREFIXES` — the external browser sends no `Electron/` user agent, so without the allowlist entry it would be rewritten to `/desktop-only`.

[`src/app/terms/page.tsx`](../src/app/terms/page.tsx) is the **single source** of the legal text, and since v2.0 it is **one document for every surface, not just this one** (v3.0 added the external-individual audience, Part E). `src/app/terms/terms.md` used to hold a second, drifting copy; it is now only a pointer at the page.

Its six parts and their audiences:

| Part | Covers | Binds |
|---|---|---|
| **A — Terms of Use** | acceptance/changes, accounts, acceptable use, IP & confidentiality, warranties, **liability cap**, indemnity, governing law (England & Wales), general | everyone |
| **B — Staff & Bluu Backend** | "Clocked In", the **monitoring disclosure** (what is captured, what is explicitly *not*, lawful basis, deletion requests), Google sign-in scope, devices/sessions, offboarding | employees + contractors |
| **C — Creator Portal** | the portal is *not* the management agreement (signed agreement prevails), displayed amounts are tracking figures only, **18+ and content warranties**, the content licence, Drive uploads, acting on the creator's behalf | creators/clients |
| **D — Privacy Policy** | controller + contact, collection by audience, lawful-basis table (incl. explicit consent for orientation/sex-life answers), sharing, named subprocessors, international transfers, security, data-subject rights | everyone |
| **E — Applicants, Candidates & Other Visitors** (v3.0) | using a public page without an account (18+, accuracy, abuse limits), the **application form and `/join` onboarding** (photos upload before Submit, the link is the credential, answers autosave, sensitive-data consent), **hello@ triage**, **training candidates** (emailed-code sign-in, compulsory whole-screen recording — video only, test-material confidentiality, work copied to Drive, a test is not a job), **`/p` and `/s` share links** | people with no account |
| **F — Freelancers** (v3.1) | clauses 34–36: a freelancer account is temporary, limited access and not employment; only granted pages; which Part B clauses reach them (clauses 10–11 only when time tracking is switched on for them; clause 14 is replaced by 36); what is collected (clause 35, incl. the access-history record); the end date, restore and convert (clause 36) | freelancers |

> **No retention periods are published, deliberately.** The policy states no schedule and no per-category periods; do not add any without checking first — a published period the system does not actually enforce is worse than silence.

Clause 2 (Part A) and clause 12 (Part B) cover the access model: admin registration, personal Google sign-in, and what Google does and does not share with us; clause 16 (Part C) covers the creator's Telegram sign-in. Keep them accurate when the auth model changes — see [auth.md](auth.md#the-allowlist-the-authorisation-gate) and [telegram.md](telegram.md). Clause 25's provider table must be kept in step with the actual stack.

**RULE — Part F must stay true to the freelancer flow.** When the freelancer onboarding (one display-name step), the page-grant model, the end-date mechanics (end of day in the admin's timezone, hourly cron, `isAccessBlocked`), the per-freelancer time-tracking switch or the access-history log change, update clauses 34–36 in the same change. See [user-management.md](user-management.md#0c-freelancers).

**RULE — Part E was appended, not inserted, and clause numbers are cited by number.** The staff welcome step, the creator welcome page and the spokes cite Parts B/C/D and clauses by number, so a new audience or clause goes at the **end** and nothing is renumbered. Part E's clauses must stay true to what the surfaces actually do — when `/training`'s recording (audio, camera, what is captured), the application form's fields, the `/join` question model or the hello@ triage change, update clauses 30–32 and the matching entries in clause 20/21 in the same change. Part E's clause 32 is the only place a candidate is told about the screen recording in legal terms; see [training.md](training.md#screen-recording).

**RULE — bump `TERMS_VERSION` *and* `TERMS_EFFECTIVE_DATE` in [`src/lib/terms.ts`](../src/lib/terms.ts) on any substantive edit** (`page.tsx` imports them and prints them in the header and footer). **A bump signs every employee out** — see [Updating the terms signs the organisation out](#updating-the-terms-signs-the-organisation-out) — so it is not for typos. Clause 1 also commits us to notifying users in-app or by email before a material change takes effect.

**Note — the onboarding flag does not re-prompt anyone; the sign-out does.** `hasAcceptedTerms` is a one-way flag ([§5](#5-write-path-guarantees)) with no version attached, so a user who has already accepted never sees the onboarding step again, and that is still true. What brings an updated text in front of an existing user is **signing in again**: `Login` carries *"By signing in you agree to our Terms of Use & Privacy Policy"* directly above the sign-in button, and every login now stamps `acceptedTermsVersion`. Because a renderer can stay open for weeks and never pass that screen, a version bump ends the stale sessions — see the next section. The explicit onboarding step exists to make a new user read it once; it is not the only point of acceptance.

#### Updating the terms signs the organisation out

Bumping `TERMS_VERSION` ([`lib/terms.ts`](../src/lib/terms.ts)) is the whole trigger. Every login (`recordSuccessfulLogin`, `/api/auth/session-token`) writes `users/{uid}.acceptedTermsVersion` + `acceptedTermsAt` **server-side** (client writes to `users` are denied by the rules). [`TermsUpdateSignOut`](../src/components/TermsUpdateSignOut.tsx), mounted in `(main)/layout.tsx`, compares that stamp to the version the deployment publishes and signs the user out → `/auth/terms-updated`, a dedicated sign-in screen: the notice is the headline, it links `/terms`, and its **Sign in with Google** button goes straight to Google (Electron: system browser + `bluu://callback`; browser: popup) with no detour through the generic `Login` card. It redirects to `/` once the sign-in it started lands. The exchange is the shared [`useGoogleSignIn`](../src/hooks/useGoogleSignIn.ts) hook — `Login` uses the same one, and **never mount two consumers at once** (`removeOAuthListeners` is `removeAllListeners`; `AuthWrapper` renders neither `Login` on `/auth/*`). Signing back in stamps the new version.

It fires only when **all** hold:

| Condition | Why |
|---|---|
| `displayState === 'clocked-out'` | An allowlist of one, like `DeploymentRefresher`. `idle`/`paused`/`on-break` are open shifts — never ended. |
| **No input in this window for 20 min, and clocked out for 20 min** (`IDLE_MS`) | A user who has *just* clocked out and is still working in the app is never signed out — clock-out is itself input, and an automatic clock-out starts the same timer. Pointer/key/wheel/touch/focus count; a sleep gap counts as inactivity. |
| Not onboarding / `/auth/*`, no desktop update in flight, online, no unsaved typing | Same safety gate as the deployment reload (`unsavedTyping.ts` is shared). |
| Time tracking has finished hydrating (`!isHydrating`) | `clocked-out` is the provider's *default* until it has asked the server; before that it proves nothing. **Known gap:** if hydration *fails* (offline at boot) the provider stays `clocked-out` with a live server session — the same blind spot every `clocked-out` gate in the app (e.g. `DeploymentRefresher`) has. |
| No satellite window open (`electronAPI.window.listSatellites`) | GoLogin shares the origin's Firebase session and their input never reaches the main window, so an operator working there while clocked out would look idle. **Limitation:** shells that predate `listSatellites` give no signal, so they are not protected. |
| Stamp is strictly older than the published version (or absent) | `termsAcceptanceIsStale` — equal or *newer* is fine, so a rolled-back deployment does not sign anyone out; a malformed answer never does. |
| Not already signed out for this version on this device | Loop guard: a `localStorage` marker per `uid + version`, written before the sign-out. If a login path ever failed to stamp, the user is bounced once, not every 20 idle minutes. |

**RULE — the required version is read over HTTP (rule 9c), never from the bundle.** `GET /api/terms/version` (unauthenticated, CDN-cached `s-maxage=300`), asked **only at the moment the component would act** and then remembered for 15 min — a user clocked in all day makes no request. Do not import `TERMS_VERSION` into client code to compare against.

**Expect these:**
- **Users with no stamp (everyone, the first time this ships) count as stale** and are signed out once, after 20 idle clocked-out minutes. That is intended — none of them has signed in under a published version.
- A renderer on a pre-mechanism bundle has no such code; `DeploymentRefresher` reloads it onto the new bundle while clocked out, and the mechanism then applies.
- **Soft enforcement**, like the email-migration card: it ends the session of a cooperating client, does not revoke refresh tokens, and a modified client can skip it. Employees only — creators (Telegram `initData` re-proved every launch) and training candidates (their own cookie) have no equivalent, and Part E reaches them by other means.
- A new login path must stamp `acceptedTermsVersion`, or its users are bounced once (the loop guard bounds it).

**The creator portal has no acceptance step at all** — creators are given notice, not a gate. `/creator/dashboard/welcome` ends with a Terms & Privacy section linking out, and it is load-bearing for the same reason `Login`'s notice is; keep it if you touch that page.

⚠️ **One notice was lost when Telegram sign-in replaced the login screen** (and v3.0 of the terms rewrote clauses 16 and 18 to describe the Telegram sign-in rather than email/password and a home-screen install). `/creator/login` used to carry a by-signing-in notice under its button, seen at *every* sign-in; the portal now signs creators in silently from Telegram's `initData`, so the welcome page is the only surface left carrying it — and a returning creator never sees that page. If the point-of-sign-in notice matters, it needs a new home (a persistent Terms link in the portal chrome is the obvious candidate).

**Who is shown the document, by audience:** staff — `Login` + onboarding step 0; creators — the welcome page; applicants — the application form's submit step. **Training candidates (`/training`) and `/join` recruits are not shown a link yet** — Part E covers them, but nothing points them at it. See [training.md](training.md) and [creator-onboarding.md](creator-onboarding.md).

**RULE — that notice on `Login` is load-bearing.** It is what makes updating the terms possible without a re-acceptance flow. Do not remove it, and keep it linked to `/terms`.

On **Next**: `PATCH /api/user/onboarding { hasAcceptedTerms: true }`, then push to `permissions`. A failed write toasts and stays put.

### Step 1 — `permissions` (explainer)
Static two-item explainer (screen capturing, notifications). No writes, no Electron calls.

### Step 2 — `permission/screen`
A **disclosure panel** sits above the prompt button: capture happens only while clocked in and working, only to check work against the agreement, and nothing else from the screen is collected, with a link to Part B of `/terms`. It is the only place the permission is requested, so the statement lives here; keep it true to clause 11.

Reads the platform via `electronAPI.app.getPlatform()`. **macOS only, TEMPORARY** (see [CLAUDE.md](../CLAUDE.md#temporary-screenshot-tcc-repair-remove-after-fleet-migrates-off-pre-signing-builds) and [electron.md](electron.md#screen-capture-permission-repair-macos-tcc-temporary)): fires `permissions.resetScreenCapture()` so the grant registers against the signed identity — **at most once per machine**, claimed in localStorage (`claimOnboardingTccReset`) *before* it runs. It used to fire on every mount; since a macOS grant needs a relaunch that lands the user straight back on this step, the reset wiped the grant they had just made, the app vanished from the Screen Recording list, and Next re-locked — an endless loop.

**Prompt screen capture** → on macOS, a real `captureScreenshot()` first (a capture attempt is what makes the app appear in System Settings → Screen Recording at all), then `permissions.requestScreenAccess()`, which on macOS just opens System Settings; on Windows it calls `desktopCapturer.getSources(...)`. Prompting only *unlocks* **Next** — the grant is never verified (there is no screen-status IPC; adding one needs an Electron build). The unlock is remembered per machine (`markScreenCapturePrompted`), so returning after the relaunch does not re-lock it. A very small **"Having issues?"** link under the actions skips straight to the notifications step, so a machine where the prompt misbehaves can never strand the user.

### Step 3 — `permission/notifications`
`permissions.requestNotification()` shows a real silent OS notification, which is what triggers the macOS permission prompt on first fire. Prompting unlocks **Next** → `profile`.

### Step 4 — `profile` (personal details) — **completes onboarding**
Renders the same fields as Settings → Personal information (`PersonalInfoSections`, so the two cannot drift apart), stacked in the card and scrolling above a pinned footer. Passing its `onboarding` prop marks the required fields, adds the read-only login email, renames the personal email to *Alternative email*, and limits the date picker to ages 16–100. The fields render only once the user doc has arrived: the read-through latch is one-way, and measuring a loading placeholder would open it at once. It opens with one line on why the company keeps personnel records.

Validation is `validateOnboardingProfile` (`src/lib/validation.ts`), which layers a required-field pass over `validatePersonalInfoForm`:

- **Required:** nickname, phone, DOB, full address (street/city/state/zip/country), emergency contact name + email.
- **Optional but format-validated:** gender, **alternative email**, emergency contact email, payment method/info, comments, photo.

**Its own "Link Telegram" section, separate from the required-field form.** Duplicates the mint-and-`window.open` flow from `AnnouncementCard`/`AppSettingsForm` (see [telegram.md](telegram.md#employees-an-extra-channel)) rather than sharing it, and has its own "Skip for now" — it never gates the step's Submit button. That holds for chat agents too, though linking is compulsory for them: the blocking dialog from `announcementConfig.ts` appears once onboarding is done. On submit, `hasCompletedOnboarding` and `telegramPromptedAtOnboarding` are set together on `/api/user/onboarding`, whether the user linked or skipped: either way they've been asked, so `announcementConfig.ts`'s optional telegram card must not repeat the ask later — see `announcementConditionMet`.

**`personalEmail` is deliberately no longer required.** Since staff sign in with personal Google accounts, `workEmail` already *is* their personal address for almost everyone — requiring it a second time was a blocking field with no information in it. It survives as an optional "Alternative email" for the minority who keep a separate contact address. The read-only login field above it is labelled **"Login email"**, not "Company email", for the same reason.
- **DOB** additionally runs `validateDateOfBirth` (not future, age 16–100). The picker's `startMonth`/`endMonth` are bound to the same range so it cannot offer a date the form then rejects.

**Address no longer sets the timezone.** It used to — `resolveTimezoneFromAddress` mapped the typed country through a hand-maintained ~60-country table, which is why an unmappable country was a *validation error* on a form about where someone lives, and why anyone who never reached this form had no timezone at all. The zone now comes from the request IP (`POST /api/user/timezone`, header `x-vercel-ip-timezone`) via `TimezoneReporter`, which is mounted on the `(main)` layout and therefore already running during onboarding. The address stays required, for the employee record.

On success: `POST /api/user/update` (profile) → `PATCH /api/user/onboarding { hasCompletedOnboarding: true }` → push to `done`.

**RULE — the completion flag belongs to this step, not the notifications step.** It is set only after the details are stored, so an interrupted flow re-enters onboarding rather than leaking a user into the app with an empty record.

### Step 5 — `done`
Terminal confirmation: "Your information has been received!" `Go to my workspace` → `/`.

**Two variants, because two things can now be true.** Users are registered by an admin before they can log in, so a group is normally already assigned — there is nothing to wait for, and the old "an admin still has to review you" copy would invent a block that does not exist.

| State | Message | Status rows |
|---|---|---|
| Group assigned (normal) | "You're all set up and your workspace is ready." | *Details submitted* (green) · *Team assigned* (green, names the group) |
| Still `unassigned` | The original "an admin will review you" copy | *Details submitted* (green) · *Admin review* (orange, in progress) |

**This is the only place the full waiting message lives.** Home states the fact in one warning line ("You are not in a group yet", v2.0 — the old orange group card is gone and the group name is in the user menu), shown only while the user is unassigned and only once their doc has loaded. The "Admin review" row notes that managers have been notified, which is true in exactly this case: `adminNewUserAlert` fires on the first login of a user with no group. The warning-coloured dot carries this screen's only looping animation.

**Do not add a "Workspace access — pending" row.** The user can reach their workspace immediately; group assignment only affects what's *in* it. Listing access as pending would state something false and imply a block that does not exist.

This is also the app's **one celebratory moment** — a success seal and a drawn tick, ~660ms total, reduced-motion safe. The motion is the `onboard-*` classes in `globals.css`; it is deliberately scoped to this screen and must not be reused elsewhere.

Reloading here drops the user into the app, which is correct: the flag is already set and the screen is informational, not a gate.

## 5. Write path guarantees

`PATCH /api/user/onboarding` (`withAuth`-gated, tier 1 — see [auth.md](auth.md#authorization-tiers-least--most-privileged)) is deliberately narrow:

```ts
if (body.hasAcceptedTerms === true) updates.hasAcceptedTerms = true;
if (body.hasCompletedOnboarding === true) updates.hasCompletedOnboarding = true;
```

`hasCompletedOnboarding` is refused for a freelancer, and for an employee whose stored record is missing a required field (`hasRequiredOnboardingFields`). `hasCompletedTrackingSetup` is accepted the same way.

Only `true` is ever accepted — **the client can never clear a flag.** There is no reset path at all any more (the login-time reset was removed with the all-or-nothing discard — see *Onboarding resumes where it was left*). Keep it that way. The route follows [data-layer.md](data-layer.md#firestore-read-optimization-rules)'s cache rule: `invalidateUserCache(token.uid)` runs in the same handler.

The profile step writes through the existing allowlisted `/api/user/update` route — **no new fields, no new endpoint**, so onboarding and Settings cannot drift apart in what they are permitted to store.

## 6. Failure / edge-case notes

- **Write failure**: every step toasts the error and leaves the user where they are to retry. There is no offline queue — this differs from time-tracking's crash-robust buffering (see [time-tracking.md](time-tracking.md)).
- **Invalid form**: errors render per-field, the first offending field is scrolled into view, and a summary toast fires. Nothing is written.
- **Photo upload** is independent of the form submit — it writes immediately via `/api/user/upload-photo`, so it survives a later validation failure.
- **Non-Electron access**: all `electronAPI` calls are optional-chained, so the pages don't hard-crash without Electron — defense-in-depth, since `/onboarding/*` is desktop-only at the middleware layer.

## Maintaining this spoke

Update this file when: a step is added, removed, or reordered (`steps.ts` + the table in §4), the guard logic in `AuthWrapper` changes, `buildNewUserDoc`'s default flag values change, the registration form's fields change, the required-field set in `validateOnboardingProfile` changes, the terms text in `src/app/terms/page.tsx` changes materially, or the temporary macOS TCC repair (step 2) is removed.
