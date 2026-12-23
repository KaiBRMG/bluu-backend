# Auth & Access Control

> Covers three layers, outermost first: (1) **Browser access middleware** (edge rewrite), (2) **OAuth login flow**, (3) **API route auth middleware + authorization tiers**. Page-level permission resolution is a separate concern — see [permissions.md](permissions.md).

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/middleware.ts` | Edge middleware: blocks non-Electron browser access |
| `src/app/auth/google/` | Server component: builds OAuth URL, redirects to Google |
| `src/app/auth/callback/` | Client component: hands `code` back to Electron via deep link |
| `src/app/api/auth/google-url/route.ts` | Generates OAuth URL (for Electron direct use) |
| `src/app/api/auth/exchange-code/route.ts` | Code → Firebase custom token, sets claims, **enforces the allowlist** |
| `src/app/api/auth/migrate-email/route.ts` | One-time company → personal email switch |
| `src/app/api/admin/users/route.ts` (POST) | **Registration** — the only path that creates a user |
| `src/lib/authEmail.ts` | `normalizeEmail` (the comparison key), `isLegacyWorkEmail` |
| `src/lib/emailMigrationConfig.ts` | Phased-rollout gate for the migration card |
| `src/app/api/auth/session-token/route.ts` | Browser login + "link this browser": registers a **web** device session; allowlist check on the browser path |
| `src/lib/deviceId.ts` | Client half of device identity: mint/read `bluu_device_id`, device kind and label |
| `src/lib/services/sessionService.ts` | Device-keyed sessions, the `device-sessions` reverse index, eviction and revocation |
| `src/components/AuthProvider.tsx` | Internal-employee auth context (`isActive` enforced) |
| `src/components/CreatorAuthProvider.tsx` | Creator auth context |
| `src/components/AuthWrapper.tsx` | Gates the app during auth resolution (boot phase `'auth'`) |
| `src/components/TermsUpdateSignOut.tsx` | Ends a clocked-out, idle session when the Terms were updated since the user's last sign-in — see [onboarding.md](onboarding.md#updating-the-terms-signs-the-organisation-out) |
| `src/lib/middleware/withAuth.ts` | API guard: verifies the Firebase Bearer token **and** that it belongs to an active employee |
| `src/lib/middleware/withCreatorAuth.ts` | API guard: token + creator doc existence + `isActive` |
| `src/app/api/creator/telegram/session/route.ts` | **The creator portal's sign-in**: Mini App `initData` → Firebase custom token. See [telegram.md](telegram.md) |
| `src/lib/middleware/apiHelpers.ts` | `checkPageAccess`, notification batching helpers |
| `src/lib/firebase-admin.ts` | Admin SDK (`adminDb`, `adminAuth`) |

---

## Browser Access Middleware

`src/middleware.ts` blocks all non-Electron browser access. The matcher covers every **page** route (excludes `_next`, `api`, static assets — so API routes are unaffected).

**Decision order:**
```
1. path startsWith BROWSER_ALLOWED_PREFIXES entry  → allow (unconditional)
2. User-Agent contains "Electron/"                 → allow (desktop app)
3. otherwise                                        → rewrite to /desktop-only
```

**`BROWSER_ALLOWED_PREFIXES` (currently):**
- `/auth` — OAuth flow pages run in the system browser during login; must be reachable without Electron.
- `/creator` — external creator interface. It runs inside **Telegram's webview**, whose user agent is not Electron, so the allowlist entry is what makes the Mini App resolve at all. Note that reaching the page is not the same as getting in: without a valid `initData` the shell renders "Open in Telegram" and no session is minted.
- `/desktop-only` — the public **front door** (DESIGN.md §10). Every rewritten browser request lands here, the bare domain included, and it routes three audiences: creators to `@BluuRockBot`, applicants to `/model-submissions`, staff to `/download`, and anyone else out to bluurock.com.
- `/download` — public installer/download page; users need it before they have the desktop app. `APP_UPDATE.downloadUrl` points here too, and a pre-1.0 Windows update prompt opens it in the system browser. Its buttons hit `/api/download/[platform]`, which is outside the middleware matcher like all of `/api`. (`/update` was removed on 2026-10-22; `next.config.ts` 307s it to `/download` before middleware runs.)
- `/training` — **candidate training sittings** (DESIGN.md §11). Prospective staff are neither employees nor creators and hold no Firebase Auth account: an admin-added email proves itself with an emailed 6-digit code and then carries a signed httpOnly cookie. This is a **third identity system**, deliberately separate; see [training.md](training.md#identity-a-third-system-deliberately).
- `/p` — **shared prompts.** The whole point of the link is that it resolves for someone without the desktop app; a recipient rewritten to `/desktop-only` would make sharing useless. Read-only, and reachable only with the 160-bit share token in the path. See [prompt-library.md](prompt-library.md#sharing-a-prompt).
- `/raffle` — browser-accessible raffle page.

**RULE:** A new route that legitimately needs browser access must have its prefix added to `BROWSER_ALLOWED_PREFIXES`. API routes are already excluded from the matcher.

---

## The login page and signed-out screens

The login is [`Login`](../src/components/Login.tsx). It has no route of its own: `AuthWrapper` renders it in place of any internal page when there is no Firebase user. Staff see it in the desktop app, whose window opens at 1430×870.

### Screens

| Screen | Route | When it shows | Action |
|---|---|---|---|
| Login | any internal page | No session | Sign in with Google |
| Signed out | `/auth/displaced` | The account signed in on another device | Back to sign in |
| Access ended | `/auth/revoked` | The account is no longer allowed in | Back to sign in |
| Terms updated | `/auth/terms-updated` | The terms changed while the user was clocked out ([onboarding.md](onboarding.md#updating-the-terms-signs-the-organisation-out)) | Sign in with Google |
| Setup error | `/auth/google` (system browser) | The Google client ID is missing. Otherwise this route redirects straight to Google | None |
| Returning to the app | `/auth/callback` (system browser) | Google has sent the user back | None; it opens `bluu://callback` |

`/auth/*` renders without a session.

### What happens on Sign in

Both buttons use [`useGoogleSignIn`](../src/hooks/useGoogleSignIn.ts). **Only one consumer may be mounted at a time**, because its cleanup removes every OAuth listener.

1. The desktop app opens `/auth/google` in the system browser.
2. Google returns to `/auth/callback`, which passes the code to the app through the `bluu://callback` link.
3. The app sends the code to `/api/auth/exchange-code`, which checks [the allowlist](#the-allowlist-the-authorisation-gate).
4. The app stores the session token **before** it signs in to Firebase. The other order flags the new session as displaced.

A plain browser uses a Firebase popup and `/api/auth/session-token` instead. The middleware sends most browser visitors to `/desktop-only`, so staff do not normally take this path.

| State | What the user sees |
|---|---|
| Waiting | The button shows a spinner and "Signing in…" |
| Address not registered | "Login blocked", and to contact their team leader |
| Any other failure | "Sign-in failed", the message, and the button ready again |

### Design

All six screens use [`AuthScreen`](../src/components/auth/AuthScreen.tsx): flat Midnight, no card and no background image. The wordmark, heading, reason and action sit in a column at most 352px wide.

- **The two u's** ([`BluuMark`](../src/components/brand/BluuMark.tsx)) are large, static and decorative, in the logo's azure (`#00b8ff`). They sit to the right from 1024px wide and above the text below that.
- **`/auth/callback` has no u's** (`showMark={false}`): the words are centred.
- **The Google button is neutral** (`tertiary`), with a 20px mark. On an azure button the blue in Google's "G" disappears.
- **Shared parts:** the button and the error notice are in [`SignInParts`](../src/components/auth/SignInParts.tsx).

Colours and type are in [`DESIGN.md`](../DESIGN.md).

### Known limitations

- **An abandoned sign-in stays on "Signing in…"** until the app is reloaded. Closing the Google tab sends nothing back to the app.
- **`/auth/callback` always says "Signed in"**, including when Google returned an error, and before the allowlist has been checked.

---

## OAuth Login Flow (internal employees)

Authentication is **Google OAuth only**.

> **Google authenticates; Firestore authorises.** Staff sign in with their own
> personal Google accounts — there is no company domain any more. Google only
> proves the caller owns an address; whether that address may enter, and as which
> uid, comes solely from the `users` collection. **An admin must register someone
> before they can ever log in.**
>
> This replaced a single `email.endsWith('@bluurock.com')` test that was silently
> doing three different jobs — authenticating, authorising, and telling employees
> apart from creators. Each now has its own mechanism; see *The allowlist* below.

Sequence:

```
Electron (Login)
   │ opens system browser
   ▼
/auth/google  (server component)
   │ redirect with OAuth params
   ▼
accounts.google.com
   │ redirect back
   ▼
/auth/callback?code=...  (client component, in browser)
   │ redirect to deep link
   ▼
bluu://callback?code=...   ── hands code back to Electron ──►  Electron
                                                                  │ POST
                                                                  ▼
                                                       /api/auth/exchange-code
                                                          • code → Google email
                                                          • ALLOWLIST GATE (below)
                                                          • records login on users/{uid}
                                                          • sets custom claims (admin: true/false)
                                                                  │ returns custom token
                                                                  ▼
                                                       Electron signs in to Firebase
```

**API routes:**
- `/api/auth/google-url` — generates OAuth URL (used by Electron directly; `/auth/google` builds its own URL server-side). Neither sets `hd` any more.
- `/api/auth/exchange-code` — exchanges code for a Firebase custom token, **enforces the allowlist**, sets custom claims, records the login, and (in `after()`, best-effort) **emails the user a sign-in alert** at the address they signed in with — time in their timezone, device label, approximate location and IP from Vercel's edge headers, and a **Report** button for a sign-in that wasn't them. See [creator-onboarding.md](creator-onboarding.md#every-automated-email).

### The allowlist (the authorisation gate)

`exchange-code` resolves the caller in this order, and **refuses at the first miss**:

1. `normalizeEmail(googleEmail)` → the comparison key ([`authEmail.ts`](../src/lib/authEmail.ts)).
2. `auth-emails/{key}` → `uid`. An O(1) doc get; falls back to a `workEmail ==` query which **heals** the index (for docs predating it).
3. The `users` doc must exist and pass `isAccessBlocked` ([`userAccess.ts`](../src/lib/userAccess.ts)): not deactivated, not archived, and not past `accessExpiresAt`.

**RULE — this route must never create a user.** It used to auto-provision an Auth account and a `users` doc for any unknown address. With the domain check gone that would hand an account to any Google user on earth. Registration is an admin action ([`POST /api/admin/users`](../src/app/api/admin/users/route.ts)) and nothing else.

**RULE — resolve the uid from the `users` doc, never from `adminAuth.getUserByEmail` alone.** This is what makes a migrated user's old `@bluurock.com` address genuinely stop working: no doc holds it, so it is refused regardless of what any lingering Auth provider record says.

All three refusals return **the same body and status** (403 `USER_NOT_REGISTERED`). Distinguishable responses would let anyone with a Google account enumerate who works here and who has been let go. Keep them identical.

The route is also **rate limited** (10 attempts/min per normalised email, in-process) — since it lost the domain check it is reachable by anyone, and each call costs a Google token exchange plus a Firestore read.

#### Email normalisation
`normalizeEmail` lower-cases everything, and on `gmail.com`/`googlemail.com` also strips dots and any `+suffix`. Gmail treats `j.doe@`, `jdoe@` and `jdoe+work@` as one account; without folding them, an admin typing the address a different way from Google's canonical form registers an account nobody can sign into. Non-Gmail domains get case folding only — `first.last@company.com` is a different mailbox from `firstlast@company.com` everywhere else.

The normalised form is the **key** (index doc id, comparisons). The address as Google returned it is what gets **stored and displayed**.

### Email uniqueness — the `auth-emails` index
Doc id = normalised email, body = `{ uid, email }`. Server-only (`allow read, write: if false`).

The `users` collection has no uniqueness constraint on `workEmail`, and email is now the authorisation key — so a duplicate is an account-takeover risk, not a tidiness problem, and a check-then-write loses the race between two concurrent registrations. **The index doc is the lock:** `claimEmailInTransaction` (`userService.ts`) creates it inside a transaction and throws `EMAIL_TAKEN` if another uid holds it.

- Backfill for pre-existing users: `cd src && node scripts/backfill-auth-emails.js` (`--dry-run` supported). It **reports and refuses** duplicate or unusable emails rather than guessing.
- The delete cascade releases the claim — see [user-management.md](user-management.md#2-deleting-users-hard--destructive-cascade).

### Auth account reconciliation
The `users` doc is the source of truth; the Firebase Auth account is downstream. `exchange-code` repairs two states on every login:
- **Account missing** → recreated under the *same* uid, so all existing data reattaches (this is the old duplicate-prevention guard, kept).
- **Email stale** → updated to match. This is the repair pass for a migration whose Firestore half committed and whose Auth half failed.

### Google Cloud configuration
The OAuth consent screen must be **External + Published** (an Internal/Workspace app rejects personal accounts with `org_internal` before any of our code runs). Scopes are `openid email profile` only — non-sensitive, so no Google verification review and no user cap.

### Admin claim
- Admin status is a **JWT custom claim** (`token.admin`), **not** a Firestore read.
- Set at login; **refreshed when group membership changes**.
- The `isAdmin()` Firestore security rule reads `request.auth.token.admin` → **zero Firestore reads**.

### The email migration (temporary)
A one-time move of existing staff off `@bluurock.com`.

**RULE — the Firestore write commits before the Auth write, never the reverse.** Login keys off the `users` doc, so a doc-committed/Auth-failed migration still works (and self-heals next login), whereas Auth-committed/doc-failed locks the user out of *both* addresses.

- **What/why:** staff are moving off `@bluurock.com` addresses onto their own Google accounts. The permanent half of that change (allowlist auth, admin registration) is **not** temporary and stays. This section covers only the one-time migration of *existing* users.
- **The gate is [`src/lib/emailMigrationConfig.ts`](../src/lib/emailMigrationConfig.ts)** — the single thing deciding who is prompted, modelled on `appUpdateConfig.ts`. `enabled: false` = nobody, and is the kill switch. Arm cohorts by `uids`, `groups`, or `allUsers`, each in its own commit.
- **Currently DISARMED (2026-08-26).** All three gates — `EMAIL_MIGRATION`, `EMAIL_MIGRATION_REVERSAL`, `EMAIL_MIGRATION_CORRECTION` — are `enabled: false`, so nothing prompts. The cohort/uid entries are kept in place on purpose as the record of what ran; the machinery is intact and re-arming is a one-line commit. **Do not delete the subsystem yet** — see "To remove" below for when that becomes appropriate.
- **Mechanism:** [`EmailMigrationDialog`](../src/components/migration/EmailMigrationDialog.tsx) (mounted in `(main)/layout.tsx`) shows a non-dismissible card → opens the system browser at `/auth/google?mode=migrate` via `window.open` (`setWindowOpenHandler` → `shell.openExternal`) → the existing `bluu://callback` deep link returns the code → posts it to [`/api/auth/migrate-email`](../src/app/api/auth/migrate-email/route.ts).
  - **No Electron build is needed** — nothing under `electron/` changed, so rule 14's two-push dance does not apply. This ships as a plain Vercel deploy.
  - **Self-clearing:** the gate tests `workEmail` for the company domain, so a migrated user stops matching. No "already done" flag to keep in sync.
  - **Never interrupts a shift:** the dialog only arms while `displayState === 'clocked-out'`, re-checked for the whole app session (not latched once at boot) — so a user who leaves the app running across shifts is still caught the moment they clock out, instead of needing to fully quit and relaunch while already clocked out. `UpdateAvailableBanner` now follows the same pattern.
  - **Enforcement is soft** (a renderer dialog). Deliberate — this is a cooperative rollout.
  - **Reversal (undo) — same machinery, pointed backwards.** A user swept into a cohort by mistake (wrong group membership) is moved *back* onto `@bluurock.com` by listing their uid in `EMAIL_MIGRATION_REVERSAL` in the same config file. uid-only by design — no groups, no `allUsers`. It is **the same dialog with a `direction`**, not a second component, because two components would both listen on the `oauth-callback` channel and `removeOAuthListeners` is `removeAllListeners`. The two gates are mutually exclusive: `shouldPromptEmailMigration` returns false for any uid in the reversal list, which is what stops revert → CA cohort → migrate → revert ping-ponging. Server side, `POST /api/auth/migrate-email` takes `mode: 'revert'`, **403s any uid not in the reversal list**, inverts the domain gate (the new address must now be `@bluurock.com`), and swaps `emailMigratedAt` for `emailRevertedAt`. Fix the underlying group membership separately — the reversal only corrects the address.
  - **Correction (redo) — the third direction, personal → a different personal.** For a user who migrated while signed into the wrong personal Google account. Same dialog, same route, `direction: 'correct'`. Armed by adding `{ uid, wrongEmail }` to `EMAIL_MIGRATION_CORRECTION` in the same config file. **The pairing is the once-off guarantee, not the uid**: `getEmailCorrectionEntry(uid, workEmail)` only matches while the user still holds the named wrong address, and `POST /api/auth/migrate-email` re-checks it against the **server's** `workEmail` before honouring `mode: 'correct'` — so the flow fires exactly once and a second attempt 403s. A uid on its own would be a standing licence to re-point a login. The destination is not pinned (OAuth proves ownership; a typo here would strand the user) — it need only be a non-company address that isn't the one they already hold. Writes `emailCorrectedAt` and **leaves `emailMigratedAt` untouched** — the user is still migrated; only the account changed. `wrongEmail: ''` is disarmed, so the entry ships inert. Mutually exclusive with the other two gates by construction.
  - The dialog listens on the **same** `oauth-callback` IPC channel as `Login`. Safe only because the two never coexist (Login renders without a session, the card only with one); `removeOAuthListeners` is `removeAllListeners`, so overlapping them would tear out each other's handlers.
- **To remove** (once no `users` doc has an `@bluurock.com` `workEmail`): delete `src/lib/emailMigrationConfig.ts`, `src/components/migration/`, `src/app/api/auth/migrate-email/`, the mount in `(main)/layout.tsx`, the `RE_CONSENT_MODES` set (`migrate`, `revert`, `correct`) in `src/app/(main)/auth/google/page.tsx`, and `isLegacyWorkEmail`/`LEGACY_WORK_EMAIL_DOMAIN` in `src/lib/authEmail.ts`. Keep `normalizeEmail` — that is permanent.

### Auth contexts
- **`AuthProvider`** — internal employees. Enforces the `isActive` check.
  - **The employee/creator discriminator is `users/{uid}` existing**, not the email domain — staff use personal addresses now, so a domain test would sign out every employee. The provider already read that doc for `isActive`, so this costs zero extra reads.
  - **A doc that is genuinely absent now denies** (it means "not an internal user"). A read that *threw* still fails open — "we couldn't ask" is not "the answer is no", and failing open there only grants an empty shell, since every API route re-authorises server-side.
  - Creators have a `creators` doc and no `users` doc. They are **ignored, not signed out** — the creator portal owns that session.
- **`CreatorAuthProvider`** — external creator accounts, used only in the creator portal. **Creators sign in with Telegram, not with a password.** The portal is a Telegram Mini App: `CreatorPortalShell` exchanges Telegram's signed `initData` for a Firebase custom token at `POST /api/creator/telegram/session`, and `/creator/login` has been deleted. `CreatorAuthProvider` itself and every `withCreatorAuth` route are unchanged — only how the Firebase session starts moved. The full mechanism, including why persistence is in-memory, is in [telegram.md](telegram.md#creators-the-mini-app-is-the-whole-front-door).

  Creators are still managed at `/creator-portal/creator-management`, a completely separate path that the Google/allowlist flow above does not touch. **New creator Auth accounts are created with no email and no password** (`POST /api/admin/creators` → `createUser({ displayName })`) — a credential would be one nothing can use, and it keeps creators out of the email namespace staff share. The Add dialog instead hands the admin the creator's Telegram link with a Copy button. The one remaining place the two identity systems interact is the **legacy** creators from the password era, who still hold an Auth email: an email can only belong to one Auth account, so **employee registration refuses an address held by a creator.** Never merge the two onto one uid — that would give a single identity both a `users` and a `creators` doc, i.e. two auth contexts. The portal has no landing page: `src/app/creator/page.tsx` server-redirects `/creator` → `/creator/dashboard`, and there is nowhere to bounce a signed-out visitor to any more — the shell signs them in from `initData` or explains in place why it could not.

  **Creators added before the Telegram cutover still carry their old email/password credential — and that is now harmless.** (Newer ones have none; the admin UI can no longer set or reset a creator password.) A password sign-in produces a valid Firebase token with **no `tg` claim**, and both `withCreatorAuth` and the Firestore rules refuse it, so such a session reaches nothing. Clearing the credentials remains an open decision, but it is no longer load-bearing.

### Device identity & session enforcement

The unit of a session is the **device**, not the user.

`lib/deviceId.ts` mints a random UUID per browser profile / Electron install and keeps it in `localStorage` (`bluu_device_id`). It is minted **lazily on first read**, not only at login — the public share page needs one to ask "is this browser ours?" from a visitor who has never signed in here. **Minting one grants nothing**: an id only means anything once the server has bound it to a uid, which only ever happens behind a completed Google sign-in. It is an identifier, never a credential.

Login binds it: `registerSession` (`lib/services/sessionService.ts`) writes `users/{uid}.sessions[deviceId] = { token, kind, label, createdTime, lastSeenTime }` **and** an O(1) reverse-index doc at `device-sessions/{deviceId} → { uid, kind }`. The index exists for the same reason `auth-emails` does: Firestore cannot ask "which user owns this map key", and the share page resolves that on every render.

**The policy:**

| | Rule |
|---|---|
| Desktop | **Exclusive.** A desktop login evicts every *other* desktop entry — preserving the guarantee the old mechanism actually existed to give: nobody is clocked in on two machines. |
| Web | **Concurrent** with the desktop session and with each other. A web client cannot clock in, so nothing about time tracking is at risk. |

**RULE — a web login must never rotate `sessionToken`.** The legacy single token is still written on every *desktop* login and is still the fallback comparison, because a renderer open for weeks is running a bundle that knows nothing else ([rule 9c](../CLAUDE.md#cross-cutting-rules-do-not-violate)). Rotating it on a web login would displace every long-lived Electron renderer the moment anyone linked a browser — a user who did nothing but click a link, kicked out mid-shift. `recordSuccessfulLogin` takes `kind` for exactly this, and defaults to `'desktop'` because that is what every bundle predating device identity is.

**How the client decides it has been displaced** (`useUserData`), in order:
1. `sessions[deviceId]` exists → compare **its** token. This is the authority.
2. Otherwise → compare the legacy `sessionToken`.

Step 2 must stay. A session established before device identity shipped has no map entry, and a client that cannot mint an id (storage blocked, private window) never will — treating either as "revoked" would sign out a user who did nothing wrong.

**RULE — revoking rotates, it never deletes.** `revokeSession` replaces the entry's token and drops the index doc. Deleting the *entry* would send that client back to step 2, where the legacy token may still match — i.e. the user would not actually be signed out. Deactivation (`PUT /api/admin/users/[uid]` with `isActive: false`) needs **both** halves for the same reason: it rotates `sessionToken` *and* deletes the whole `sessions` map, so new-bundle clients fall through to a comparison that now fails.

**RULE — that rotation is the client-side half only.** It signs out a renderer that cooperates; it does nothing to someone holding a copied refresh token. The server-side half is `syncAuthAccountState`, called by `userLifecycleService.ts`: on deactivate **or** archive it disables the Firebase Auth account, revokes its refresh tokens and sets `admin: false`; on restore it re-enables (driven by the doc's resulting state, so restoring one flag never re-enables an account the other still blocks). It is best-effort because `withAuth` already refuses from the doc; `exchange-code` re-enables a still-disabled account for a user whose doc is active, so a failed restore heals on the next login. `firestore.rules`' `hasPagePermission()` applies the same active/unarchived/not-expired test on the doc it already reads, so permission-gated collections are refused at once too. Residual window, on an already-issued ID token (≤1h): the person's **own** docs (their user doc, time entries, notifications…), and — for an ex-admin — anything behind `isAdmin()`, which is a JWT claim with no read to check against. Closing the latter would cost a `get()` on every admin rule evaluation; deliberately not done.

The delete cascade calls `releaseAllDeviceSessions` — without it the index keeps resolving a deleted employee's browser to their old uid, which is exactly the lookup the public share page performs. See [user-management.md](user-management.md).

**RULE — a displaced logout must clock the timer out first.** `AuthWrapper`'s displaced effect `await`s `clockOutAndFlush()` (from `TimeTrackingContext`) *before* `auth.signOut()`. A displaced user is signed out without ever reaching the Clock Out button, so skipping this leaves the session open server-side until the daily stale-session Cloud Function closes it — and leaves a buffer with no `clock-out` event, which renders as a phantom live session. See [time-tracking.md](time-tracking.md#3-crash--restart-robustness).

#### A fourth way a session ends: the terms were updated

Besides revocation, displacement and deactivation, `TermsUpdateSignOut` signs a user out when `users/{uid}.acceptedTermsVersion` (stamped by every login) is behind `TERMS_VERSION`. It is deliberately the gentlest of the four: **clocked-out only, and only after 20 minutes of inactivity** in the window, so it never ends a shift and never catches someone who has just clocked out. Unlike a displaced logout it needs no `clockOutAndFlush()` — the state is already `clocked-out`. Full rules in [onboarding.md](onboarding.md#updating-the-terms-signs-the-organisation-out). **Any new login path must stamp the version** (`recordSuccessfulLogin` / `session-token` do).

#### Web sessions (the groundwork for web access)

`POST /api/auth/session-token` is the browser login path. It takes `{ deviceId, deviceLabel }`, runs the same allowlist check, and registers a **web** session. With no usable `deviceId` it falls back to the original behaviour (rotate the single token) rather than refusing the login.

That is what makes browser access *possible* — a browser can now hold a real, server-recognised session without evicting the user's desktop app. **No surface exercises it yet**: the internal portals are still Electron-only behind `src/middleware.ts`, and the public share page shows its "Open in Bluu Backend" button to everyone rather than gating on recognition (see [prompt-library.md](prompt-library.md#the-button-is-not-gated)).

`lookupDeviceOwner` exists for the reverse question — "which registered, still-permitted user owns this device?" — and re-checks the user doc rather than trusting the index, so a deactivated or archived user's device resolves to `null`. It currently has no HTTP caller. **If one is ever added it must not be an open endpoint that leaks identity**: answer a bare boolean, never a name, email or uid, and rate limit it.

See also [data-layer.md](data-layer.md).

---

## API Route Auth Middleware

Every API route wraps its handler in one of:

- **`withAuth`** — verifies the Firebase Bearer token, refuses a `tg` (creator) token, then requires a `users` doc behind the uid that is **active, unarchived and not past its end date** (`isAccessBlocked`; cached `getUserById`), and injects `DecodedIdToken` (as `token`). Refusals are a 403 with the same generic `USER_NOT_REGISTERED` body as `exchange-code`.
- **`withCreatorAuth`** — same, **plus** requires the token's `tg: true` claim (the Telegram session lock — checked first, so a non-Telegram token costs no Firestore read), then verifies the caller exists in the `creators` collection and `isActive !== false`.

**RULE — a valid Firebase token is not an employee.** Three kinds of valid token exist that must never reach an employee route: Telegram creator sessions; **any Google account** (the browser login's `signInWithPopup` makes Firebase Auth create an account and issue a token *before* `/api/auth/session-token` consults the allowlist, and the client-side sign-out does not invalidate it); and offboarded employees (an ID token outlives a refresh-token revocation by up to an hour). `withAuth` refuses all three on the `users` doc. The same reasoning applies to `firestore.rules`: `isSignedIn()` alone must never gate a read — pair it with ownership, `isAdmin()`, `hasPagePermission()` or `isTelegramCreator()`. Never verify a token by hand in a route (`verifyIdToken` directly) and treat it as staff; `/api/app-update` does so only to pick a rollout cohort, which grants nothing.

**RULE — the creator session lock is a token claim, enforced server-side in two places.** Only `POST /api/creator/telegram/session` can mint `tg: true`, and only after verifying Telegram's `initData` signature. It is checked in `withCreatorAuth` **and** in `firestore.rules` (`isTelegramCreator()`), because the portal reads Firestore directly through live `onSnapshot`s — enforcing it in one place only would leave the whole data path open. See [telegram.md](telegram.md#the-session-lock--three-parts-one-of-which-is-the-real-one).

### Authorization tiers (least → most privileged)

Authorization layers **on top of** the middleware inside handlers.

| Tier | Check | Use for | Examples |
|---|---|---|---|
| 1. Any employee | `withAuth` alone (active `users` doc) | General reference data needed across many pages where a single page-permission check would block legitimate callers | `/api/creators`, `/api/users/display-names`, `/api/disputes/users` |
| 2. Page permission | `checkPageAccess(token.uid, '<pageId>')` (`apiHelpers.ts`) or inline `caller.permittedPageIds.includes(...)` | Most admin/feature endpoints | Most of `/api/admin/*`, `/api/shifts/*` |
| 3. Admin claim | `token.admin !== true` guard | Actions gating access to the **system itself** or the **authorization graph** | see below |

**Tier 3 (admin claim) is required for:**
- **Ending or restoring someone's access** — revoke, archive, restore, delete, end date, convert to employee, and a freelancer's pages. See [user-management.md](user-management.md#0d-who-may-change-access).
- **Admin group membership writes** — `/api/admin/groups/admin/members` POST/DELETE. Also blocks self-promotion: `uids.includes(token.uid)`.
- **Page-permission map writes** — `/api/admin/pages/[pageId]/permissions` PUT. Editing this map is the root of all other authorization decisions, so it requires admin **even though** `'sharing'` page permission still gates the read on `/api/admin/pages` (GET). This asymmetry is intentional: anyone with `'sharing'` could otherwise grant themselves any page and chain into account-level changes.

### Freelancers on tier-1 routes

A freelancer holds a valid employee token, so "any employee" would hand them the staff list and creator roster. `withAuth(handler, { freelancers })` closes that:

| Option | A freelancer |
|---|---|
| omitted | is allowed. Right for their own data, and for routes with their own page check |
| `'deny'` | is refused |
| `['page-a', …]` | is allowed only if they hold one of those pages |

The page lists are in [`userAccess.ts`](../src/lib/userAccess.ts) (`STAFF_DIRECTORY_PAGES`, `CREATOR_ROSTER_PAGES`, `CA_SELF_PAGES`). When a page starts using one of these routes, add the page to its list, or a freelancer given that page sees it fail.

**RULE — a new tier-1 route that returns anyone else's data must set `freelancers`.** Clock-out and the heartbeat stay open on purpose, so a running session can always end.

**RULE:** When adding a new admin-action route, decide which tier applies. **Do not** default to "page permission" if the action affects the auth graph or account state (`isActive`, admin membership, the permission map).
