# Permissions System

> Page-level access control: code-defined pages, the Firestore permission map, and denormalized resolution. This is **tier 2** of the three authorization tiers — tiers 1 and 3 and the API-guard mechanics live in [auth.md](auth.md).

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/lib/definitions.ts` | **Code-defined** page list (source of truth for what pages exist) |
| `src/lib/services/pageService.ts` | Page permission resolution (server) |
| `src/lib/services/permissionResolver.ts` | Resolves groups/users → `permittedPageIds` |
| `src/lib/permissionsCache.ts` | Client localStorage cache (4-hour TTL) |
| `src/hooks/usePermissions.ts` | Client permission hook |
| `src/lib/middleware/apiHelpers.ts` | `checkPageAccess(uid, pageId)` |
| `src/app/api/admin/pages/route.ts` | GET permission map (gated by `'sharing'` page permission) |
| `src/app/api/admin/pages/[pageId]/permissions/route.ts` | PUT permission map (**requires admin claim**) |
| `src/app/api/permissions/pages/route.ts` | Page permission read for the client |

## Firestore

- `page-permissions/{pageId}` — maps each page to allowed **groups** and **users**.
- `users/{uid}.permittedPageIds` — **denormalized** resolved access, for fast sidebar rendering.

---

## Model

```
definitions.ts (pages exist here, NOT Firestore)
        │
        ▼
page-permissions/{pageId}  ── groups[] + users[] allowed
        │  resolved by permissionResolver.ts / pageService.ts
        ▼
users/{uid}.permittedPageIds   ── denormalized, read by sidebar + checkPageAccess
```

- **Pages are code-defined** in `src/lib/definitions.ts`, not stored in Firestore.
- `page-permissions/{pageId}` maps each page → allowed groups/users.
- Resolved access is **denormalized** onto `users/{uid}.permittedPageIds` for fast sidebar rendering.
- Client caches permissions in **localStorage** via `permissionsCache.ts` (**4-hour TTL**), and `/api/permissions/pages` adds a 60s `private, max-age` browser cache on top (rule 9i — the frame fetches it when it mounts, which since v2.0 Phase 1 is once per app session; the old per-page `AppLayout` re-fetched it on every navigation). Neither is how a permission *change* travels: that is pushed down the `users/{uid}` snapshot as `permittedPageIds` and derived locally, which is why both caches are safe.

---

## Relationship to the 3 authorization tiers

Page permission is **tier 2** (see [auth.md](auth.md#authorization-tiers-least--most-privileged)). Some actions **cannot** be granted through page sharing and require the `token.admin` JWT claim (tier 3):
- Admin group membership writes
- `isActive`, archive, end date and delete; a freelancer's pages
- The page-permission map itself

### The one other writer: `setDirectPageGrants`

`pageService.setDirectPageGrants(uids, { grant, revoke })` adds or removes specific users' **direct** grants, writing only their own key in each page's `users` map (field-path update, never the whole map), then recomputes `permittedPageIds` for those users and invalidates their cache (rule 2). Group grants are never touched. It has two callers. **Freelancers' pages** (registration and `POST /api/admin/users/[uid]/access`) need the admin claim, and are a freelancer's whole access because they join no group ([user-management.md](user-management.md#0c-freelancers)). The other is GoLogin's Members panel — a seat grant shares `apps-gologin`, a seat removal revokes it and the four capability sub-items — gated on the `members` capability rather than the admin claim, because the write is pinned to those page ids and to the uid whose seat is changing. See [gologin.md](gologin.md#members). Anything new that wants to write `page-permissions` without the admin claim needs the same kind of pinning, not a general grant.

### The read/write asymmetry (intentional)
- **GET** `/api/admin/pages` — gated by the `'sharing'` **page permission**.
- **PUT** `/api/admin/pages/[pageId]/permissions` — requires the **admin claim**.

**Why:** the permission map is the root of all other authorization decisions. If write were gated only by `'sharing'`, any user with `'sharing'` could grant themselves any other page and chain into account-level changes.

---

## Drift repair: `src/scripts/repair-permissions.js`

`users/{uid}.permittedPageIds` is denormalized, so it can drift from what `page-permissions` actually says. The symptom is always the same: **the Sharing page shows a page as shared, but it is absent from the sidebar** — Sharing reads `page-permissions`, the sidebar reads `permittedPageIds`.

```bash
cd src
node scripts/repair-permissions.js        # dry run — audit only, read-only
node scripts/repair-permissions.js --fix  # batch-write corrections
```

**`--fix` is a wholesale overwrite, not a merge.** It writes `permittedPageIds: expected` over the whole array, so any page the script does not know about is classified `EXTRA` and deleted from every user in one batch. It bumps `permissionsVersion` too, so clients pick the change up immediately via the `users/{uid}` snapshot.

That made it dangerous while it carried a **hardcoded mirror of `PAGES`**. The copy went stale by 8 pages (the whole SMM teamspace, plus `apps-resources`, `apps-ofmanager`, `apps-model-submissions`, `apps-prompt-library`, `admin-resource-management`) and a `--fix` run stripped all 8 from all 24 users. Two guards now prevent a repeat, and **neither may be removed**:

- The page list is **parsed out of `src/lib/definitions.ts` at runtime** (`loadPagesFromDefinitions()`), never restated in the script. It exits non-zero if the file is missing or parses to 0 pages.
- A `page-permissions` doc whose `pageId` the script does not recognise is a **hard abort**, not a warning — that condition means the parsed list is incomplete and `--fix` would delete real grants.

**Adding a page to `definitions.ts` is all that is required** — the script follows automatically. Do not add a page list back into it.

### The nightly sync is the same overwrite, unattended

**`syncPagePermissions` in [`functions/index.js`](../functions/index.js) does the identical wholesale overwrite on a cron — `0 3 * * *` UTC, every night, across the whole `users` collection.** It is the safety net that catches drift the cascade logic misses, and it is the more dangerous of the two precisely because nobody triggers it.

This is the trap that cost two incidents. On 2026-08-26 a manual repair restored the fleet; the cron re-applied its own stale list at 03:00 UTC and wiped the pages again overnight, which read as the bug "randomly coming back". **Repairing `permittedPageIds` without checking this function only lasts until 03:00 UTC.**

It no longer carries a page list. `resolvePageIds()` iterates the **`page-permissions` collection itself** — the thing the job is reconciling against — so a page it could delete is by construction a page the collection does not have. Cloud Functions cannot read `definitions.ts` at runtime (it is not deployed with `functions/`), which is why this one derives from Firestore rather than parsing the source like the script does. It also **aborts without writing if `page-permissions` reads back empty**, since an empty map resolves every user to `[]`.

Consequences worth knowing:

- **`page-permissions` is the page registry for anything under `functions/`.** A page in `PAGES` with no `page-permissions` doc grants nobody — fail-closed, and `seedDefaultPagePermissions()` is what creates the doc.
- **Retiring a page means deleting its `page-permissions` doc**, not just removing it from `PAGES`. Leave the doc and the cron keeps re-adding that id to `permittedPageIds` nightly, bumping `permissionsVersion` for everyone forever. `src/scripts/remove-retired-pages.js` does both halves.
- **Never reintroduce a hardcoded page list in `functions/`.** There is no test that would catch it going stale; the failure is silent, nightly, and fleet-wide.

## Sub-item pages: a capability *inside* a page

Some things an admin needs to grant are not destinations. GoLogin's management capabilities are the first: they live inside the GoLogin window, they are a different authority from using GoLogin, and until 2026-09-19 the only way to delegate them was to make someone a Bluu admin — which also hands over user management and the permission map itself. (Until 2026-09-30 this was one sub-item, `apps-gologin-management`; it is now four — Members, Profiles, Folders, Sharing — so each authority can be granted on its own. See [gologin.md](gologin.md).)

A **sub-item** is the narrower instrument. `PageDef.parentPageId` marks it:

```ts
{ pageId: 'apps-gologin',          title: 'GoLogin',                        …, href: null, order: 6 },
{ pageId: 'apps-gologin-members',  title: 'Add & Remove Members',           …, href: null, order: 7,
  parentPageId: 'apps-gologin' },
{ pageId: 'apps-gologin-profiles', title: 'Create, Edit & Delete Profiles', …, href: null, order: 7.1,
  parentPageId: 'apps-gologin' },
// … -folders (7.2) and -sharing (7.3) likewise
```

**It is an ordinary tier-2 page in every mechanical respect** — a `page-permissions/{pageId}` doc, an entry in `permittedPageIds`, a row on the Sharing page, the nightly sync, `repair-permissions.js`, all unchanged. What differs follows entirely from it not being a destination:

| | Sub-item |
|---|---|
| `href` | **`null`**, always — there is nowhere to go |
| Sidebar | **skipped** (`!p.parentPageId` in `Sidebar.tsx`); it also does not count toward whether a teamspace section renders, in `usePermissions.ts` |
| `/admin-portal/sharing` | a row **indented under its parent**, sorted next to it rather than by `order`. Announced and toasted as "GoLogin → Management", since "Management" alone names nothing |
| Enforcement | the parent page's own code, not a route guard |

**Three rules, all load-bearing:**

- **Gate on both, server-side.** Holding the sub-item without the parent is meaningless, and nothing enforces the pairing automatically. GoLogin's routes read `requireGoLoginAccess(uid)` **then** `requireGoLoginCapability(token, cap)` — the pair is `requireGoLoginAccessAnd`.
- **Decide what the escape hatch is.** A sub-item that can be revoked from the only people who can fix the thing it gates is a lockout. GoLogin lets admins through `requireGoLoginCapability` unconditionally, because they are the ones who administer the workspace.
- **A grant is not a role.** The sub-item unlocks a surface; it does not confer the other things admins get. A GoLogin manager is still an ordinary operator everywhere else — notably `usesMasterGoLoginToken` still reads the `admin` group, so the master API token never reaches their desktop. Widen deliberately or not at all.

Adding one: the `parentPageId` field, an icon registered in `ICON_MAP` ([`PageIcon.tsx`](../src/components/PageIcon.tsx)), and the check in whatever renders the surface. Nothing else — the resolver, the sync and the Sharing page all follow.

## Universal pages (outside the permission system)

Some pages are org-wide, like Home: **every** authenticated employee reaches them and there is nothing for an admin to grant. Those live in `UNIVERSAL_PAGES` in `src/lib/definitions.ts` and are deliberately **not** in `PAGES`.

Not being in `PAGES` *is* the mechanism, and it cascades everywhere on its own:

| | Effect |
|---|---|
| `page-permissions/{pageId}` | none exists — nothing to resolve |
| `users/{uid}.permittedPageIds` | never contains it |
| `/admin-portal/sharing` | no row (the route returns `pages: PAGES`) |
| Sidebar | rendered next to Home from `universalPagesFor(freelancer)`, which drops `employeesOnly` pages (Resources) for a freelancer |
| `AppFrame` route guard ([`components/frame/AppFrame.tsx`](../src/components/frame/AppFrame.tsx)) | href is added to `ALWAYS_ACCESSIBLE`, or every user would be bounced to `/` |

Current members: **Resources** (`/applications/apps-resources`), moved out of the Apps teamspace on 2026-08-26; **Tasks** (`/applications/apps-tasks`), which filters by assignee inside `/api/tasks` — see [tasks.md](tasks.md).

**A page moving in either direction leaves orphans.** Removing one from `PAGES` strands its `page-permissions` doc and every `permittedPageIds` entry — and a stranded `page-permissions` doc makes `repair-permissions.js` **hard-abort**, so the drift-repair tool stops working entirely until it is cleaned up. `src/scripts/remove-retired-pages.js` does that cleanup (dry run by default; it refuses to touch any pageId `definitions.ts` still declares).

Access is still real for a universal page — it is just enforced by the page's own data layer rather than by page permission. Resources filters its contents by group inside `/api/resources`; see [resources.md](resources.md).

## Analytics pages (2026-10; OnlyMonster since 2026-11)

Three pages, each its own permission, granted on Sharing like any other:

| pageId | Teamspace | What `ca-admin` adds |
|---|---|---|
| `ca-chatter-analytics` | CA Portal | the team's sales and the named sales board (sales only) for everyone; `ca-admin` adds the per-agent reports and integrity flags |
| `ca-fan-analytics` | CA Portal | every creator and the acquisition table (agents otherwise see creators they are rostered on this month) |
| `creators-of-analytics` | Creator Portal | — (internal page; not in the Telegram Mini App) |

The "what `ca-admin` adds" column is enforced server-side by `lib/analytics/analyticsAuth.ts` — holding the analytics page is what lets you in; holding `ca-admin` as well (or the admin claim) is what widens the view. See [buddyx.md](buddyx.md).

## Rules for new pages

- Add the page to `src/lib/definitions.ts` (that's what makes it exist) — `PAGES` for a permissioned page, `UNIVERSAL_PAGES` for an org-wide one, `PAGES` with a `parentPageId` for a capability inside another page (see above).
- Gate its route with `checkPageAccess(token.uid, '<pageId>')` (tier 2) — or an array, `checkPageAccess(uid, ['a', 'b'])`, for an action offered from several pages that already expose the same record (any one grants access) unless it's general reference data (tier 1) or auth-graph/account-state (tier 3).
- The sidebar renders from `users/{uid}.permittedPageIds` — no extra client wiring needed once resolution runs.
