# Resources (app-resources collection)

> `/applications/apps-resources` is **one page for reading and for managing** documents in the Firestore `app-resources` collection. What a viewer may do is decided by their group, not by which page they are on. Server-filtered, client-cached.
>
> It is a **universal page** — org-wide like Home, sitting directly under it in the sidebar, with no page permission and no Sharing row.
>
> Historic note: this data originated in a Notion database and was migrated into Firestore. The `notionPageUrl` / `isNotionPage` fields are retained so a row that references a page (rather than an external link) still resolves to a URL. There is no longer any live Notion API dependency.

**There is no `/admin-portal/resource-management` any more.** It was merged into the app page on 2026-08-26 — the management table *is* the Resources page, with the "New" button, the Status filter and the per-row options menu gated by the access matrix below. Do not reintroduce a second surface for this collection.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/types/resource.ts` | Shared `ResourceDocument` / `ResourceIcon` types (client-safe) |
| **`src/lib/resourceAccess.ts`** | **The access matrix — single source of truth, imported by both the API and the UI** |
| `src/lib/services/resourceService.ts` | Server-only Firestore read/write for `app-resources`; 60s in-process cache + `invalidateResourcesCache()` |
| `src/app/api/resources/route.ts` | GET (everything the caller may see) + POST (create) |
| `src/app/api/resources/[id]/route.ts` | PUT (update) + DELETE |
| `src/hooks/useResources.ts` | Client cache (sessionStorage, 5 min, key `bluu_resources_v2`) **+ CRUD + the caller's permissions** |
| `src/hooks/usePinnedResources.ts` | Pinned-resource state (drives the home-page widget) |
| `src/app/(main)/(app)/applications/apps-resources/` | The page (HeroUI, a v2.0 finished page): `ResourceFilterBar`, `ResourceIndex`, `ResourceFormDialog`, `OptionMultiSelect` |

## Firestore

- **Collection:** `app-resources`. All reads/writes go through the Admin SDK in API routes.
- **Rule:** `match /app-resources/{id} { allow read, write: if false; }` — defence-in-depth; no direct client access. (firestore.rules #19)
- No composite indexes required (single unfiltered `.get()` in the service, filtered in memory).

## Document schema

| Field | Type | Notes |
|---|---|---|
| `name` | string | |
| `url` | string \| null | External link; when null the row is a page reference. **http(s) only** — see *The link rule* below |
| `isNotionPage` | boolean | True when there is no external `url` |
| `notionPageUrl` | string | Fallback link for page-reference rows |
| `groups` | string[] | Group ids (`CA`, `SMM`, …) — **must match** `users.groups`. **Also decides who may edit the row** |
| `types` | string[] | Free-form type labels |
| `status` | string | `Active` (shown to readers) or `Unlisted` (**only ever returned to someone with write access to that resource**) |
| `users` | string[] | UIDs granted visibility **in addition to** group access. Grants read only, never write |
| `icon` | `{type:'emoji'\|'url', value}` \| null | |
| `lastEditedTime` | string (ISO) | Set server-side on create/update |
| `createdAt` / `updatedAt` | Timestamp | Audit fields |

---

## The access matrix (`src/lib/resourceAccess.ts`)

```
group   reads                writes
CA      CA                   —
SMM     SMM                  —
OFAM    CA, SMM, OFAM        CA, SMM
admin   everything           everything
```

A group not named in the matrix (`unassigned`, or any group added later) keeps the pre-merge behaviour: it reads its own group's resources and writes nothing. Multi-group users get the **union** of each row.

`resourceAccess.ts` is deliberately **client-safe** — no server-only imports — so the page gates its controls with the identical functions the route authorises with. **The client copy is cosmetic; the server check is the real one.**

### RULE: writes use the strict subset rule

A non-admin may write a resource only when **every** group on it is inside their writable set:

| `groups` on the doc | OFAM |
|---|---|
| `['CA']`, `['SMM']`, `['CA','SMM']` | may edit |
| `['CA','OFAM']` | read-only |
| `['OFAM']`, `['admin']`, `[]` | read-only |

An untagged resource (`groups: []`) is therefore **admin-only** — there is no scope to check it against. That is why the form dialog marks Groups required for a non-admin manager (`groupsRequired`), and why the group picker only ever offers the caller's writable groups.

On an **update the rule is applied twice** — against the stored groups *and* against the incoming ones. Without the second check a manager could re-tag a resource they legitimately hold (`['CA']` → `['CA','OFAM']`) and keep editing it, escalating their own scope one save at a time.

### Read visibility

- An **Active** resource is visible if any of its `groups` overlap the caller's **readable** set (matrix row, not raw group membership — this is what gives OFAM its CA/SMM reach) **or** the caller's uid is in the doc's `users[]`.
- **RULE: write access is the only thing that reveals an `Unlisted` resource** (`canSeeUnlistedResource`). Read access never does — not group overlap, not an explicit `users[]` grant. So an OFAM user sees Unlisted CA/SMM resources (they manage those) but **not** Unlisted OFAM ones (they only read those). This is how the old management view's status filter survives the merge, and why a manager's `/api/resources` payload differs from a reader's — hence the `bluu_resources_v2` cache-key bump.
- **Admins** (`token.admin === true` or `admin` group) bypass all filtering, at every status.
- **The page has no page permission at all.** As of 2026-08-26 it is a *universal page* (`UNIVERSAL_PAGES` in `definitions.ts`) — org-wide like Home, rendered in the sidebar directly under Home, with no `page-permissions` doc and no row on `/admin-portal/sharing`. See [permissions.md](permissions.md#universal-pages-outside-the-permission-system).
- That makes the group filtering above **the whole authorization story**: every authenticated employee can open the page, and what they see inside it is decided entirely by `/api/resources`. Any future route serving this collection must filter for itself — there is no page gate upstream to lean on.

**`filterVisibleResources` runs on both sides.** The server call is the real gate; `useResources` re-applies it to whatever came back — including a **cache hit** — because `bluu_resources_v2` is not namespaced by uid and nothing clears sessionStorage on logout. Without the second pass, a second user signing in to the same tab could read the first one's Unlisted rows straight out of the cache. The client pass is gated on the user-doc snapshot having *finished loading* (not on `userData` being non-null): filtering against an empty identity would blank the list, and waiting on a doc that resolves to nothing would hang `useBootPhase('home-resources')` forever.

### Showing `Unlisted` without a Status column

Status is **not a column** — it is a property of a handful of rows, not a dimension of the list, and readers can never see a non-Active row anyway. A manager gets the signal inline on the name instead: **muted text plus an `EyeOff` icon** labelled *"Unlisted — hidden from everyone who cannot manage it"*. The Status **menu** in the filter bar stays (managers only); it is the thing that makes Unlisted rows findable in bulk.

---

## The page shape (v2.0, 2026-12-22)

The page is the **Index pattern** of REDESIGN.md §4.4, and one of the two v2.0 pilot pages (with Settings): it is built only from `@heroui/react` and is in the `FINISHED` lint list. It replaced the 2026-08-26 faceted index (a 12rem filter rail beside the list); the functionality, the access matrix and every user flow are unchanged. Four decisions are load-bearing — treat them as the contract, not as styling:

1. **One filter bar, and its counts are faceted.** `ResourceFilterBar` puts search, then one menu per facet (Type, Shared with, Status), in one row above the results. Every menu item carries a count computed against every *other* active filter, so the number beside a type is how many rows choosing it produces. Computed in `page.tsx` via `matches(doc, filters, …)` called with one facet cleared. If you add a facet, count it the same way — a count that ignores the other filters is a lie that leads users into empty lists. *Shared with* only appears for someone who reads more than one group; *Status* only for managers. Active filters sit under the bar as removable tags (HeroUI `TagGroup`) beside the match count and *Clear filters*, so whatever is hiding rows is always on screen.
2. **Search and filters live in the URL** (`?q=`, `?type=` repeated, `?group=` repeated, `?status=`; REDESIGN.md §4.7), so a reload, Back or a shared link returns the same view. They are read once on mount and written back with `history.replaceState`, both through [`lib/urlParams.ts`](../src/lib/urlParams.ts) — no server round trip, so typing in search never fetches. The page deliberately does not read `useSearchParams`: Next keeps that hook in step with `replaceState`, so a page that reads it re-renders on every keystroke. **`/` focuses search** from anywhere on the page unless focus is already in a text field.
3. **`ResourceIndex` sorts pinned-first, then A–Z, with letter sections.** Not by `lastEditedTime` — this is a link directory, and a known name is found by position. This is also what makes the pin meaningful: pinning **promotes a row into the Pinned section** rather than lighting an icon in a column. Letter sections are suppressed while a search is running (`grouped={false}`), and in that mode the row shows an inline pin mark instead, because the section is not there to carry the state.
4. **Colour carries meaning only.** Types are default `Chip`s — there is no per-type palette (the old `typeColors.ts` hash was decoration); the filter bar is the type navigator. The pin is the theme's `accent`, Unlisted is muted text plus `EyeOff`, and everything else is theme tokens. **Do not reintroduce a per-type palette.**

Row mechanics worth knowing before editing `ResourceIndex`:
- The whole row is one link — a plain anchor with `target="_blank"`, deliberately **not** a HeroUI/React Aria `Link`, so it opens outside the app instead of going through the client router (`RouterProvider`).
- The meta line shows the link's **host**, not a truncated URL.
- The type chips and the pin/copy/manage cluster **crossfade in the same lane** on `:hover` *and* `:focus-within` — dropping the focus half makes the actions keyboard-unreachable. The cluster is a **sibling** of the link, not inside it, so pressing an action never opens the resource (React Aria's `onPress` does not bubble like `onClick`).
- Each action button is its own `Tooltip` trigger. Wrapping it in `Tooltip.Trigger` adds a second focusable element — two tab stops per action.
- **Pinning keeps focus on the row.** A pin moves the row into another section (a new element), so `ResourceIndex` puts focus back on the same row's pin button (`data-pin-for`): scrolled into view from the keyboard, left in place after a mouse press.
- At most **two type chips** show; the rest fold into `+N`, and a screen reader still hears every type.
- The pin toasts (the 10-pin cap, a failed save) come from `usePinnedResources`, which uses **HeroUI** `toast` — Home shares the hook and sits inside the same frame `Toast.Provider`.

### The link rule (`lib/resourceUrl.ts`)

A resource links to a web page: **`http:` / `https:` only**, one client-safe function (`normaliseResourceUrl`) used by the form, the row and the API.
- A bare host (`docs.google.com/…`) gets `https://` — the form shows it on blur. Stored as typed, it would render as a *relative* href and open a path inside the app.
- `POST` and `PUT` return **400** for anything else (`mailto:`, `javascript:`, …) in `url` **or** `notionPageUrl`, rather than nulling it, which would silently turn a link into a page reference.
- The row renders an anchor only for a link that passes the same check, so a row stored before the rule shows *No link* instead of a broken or unsafe href.
- Home's pinned-resources widget opens links through the same function, so the rule holds wherever a resource link appears.

**Form validation.** Save is never disabled without a reason on screen: pressing it with a missing name, a missing group (non-admin managers) or a bad link shows the field's error instead. Edit still waits for a change. A user grant to someone since archived shows their name with *(archived)*; archived people are never offered as a new grant.

**States** (REDESIGN.md §4.6), all through the shared `PageEmptyState`: loading is a list-shaped skeleton under the filter bar, which stays in place; a failed load says so with **Retry** (`refresh()` from `useResources`) and is never shown as an empty list; "nothing shared yet" offers *New resource* to managers; "filtered to nothing" offers *Clear filters*.

**Dialogs.** Create and edit are a HeroUI `Modal` (a short task; §4.7). Its form state lives in an inner component that mounts each time the modal opens, so it always starts from the resource as it is now, and the modal cannot be dismissed mid-save. Delete is an `AlertDialog` that names the resource, stays open through the request and closes only on success — a failure leaves the user looking at what they were deleting. *New resource* sits in the page header's action slot (`PageActions`), managers only.

---

## API

| Route | Who |
|---|---|
| `GET /api/resources` | Any authenticated employee; the response is filtered per the matrix |
| `POST /api/resources` | Caller must be able to write every group in the payload |
| `PUT /api/resources/[id]` | Caller must be able to write the stored groups **and** the incoming ones |
| `DELETE /api/resources/[id]` | Caller must be able to write the stored groups |

`updateResource` / `deleteResource` take an **`authorize` predicate** and run it against the live document inside the same read they already did — so the check never runs on the 60s service cache, and a write costs no extra Firestore read.

There is no `/api/admin/resources/*` and no `/api/resources/types`. Types are derived client-side in `useResources` from the documents the caller can see, which is both cheaper (one round trip instead of two) and more correct (the filter offers only types that are actually present in their list).

## Client cache

`useResources.ts` — sessionStorage, 5-min TTL, key `bluu_resources_v2`. Every write calls `refresh()`, which invalidates the key and refetches, so the list always reflects what the server stored. See the caching pattern in [data-layer.md](data-layer.md#client-side-data-hooks-srchooks).

`useBasicUsers(enabled)` takes an **`enabled` flag** here: the user/group lists feed only the management dialog, so readers never pay for that fetch.
