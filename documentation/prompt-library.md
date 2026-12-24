# Prompt Library (`prompt-library` collection)

> `/applications/apps-prompt-library` — a store of LLM prompts **owned by the organisation and shared per person or group**, each targeting one or more models, each with its own version history. Two routes share one fetch; search runs entirely on the client; **a prompt opens in a drawer, not on a page**.
>
> It sits in the **Bluu Labs** teamspace (`bluu-labs`; moved from Apps on 2026-12-24). The page id and URL keep their `apps` names: the id is the permission key, and renaming it would revoke the page from everyone who holds it.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/types/promptLibrary.ts` | Shared types, the `BUILTIN_MODELS` seed, `mergeModels`, `llmLogoCandidates` (client-safe) |
| `src/lib/promptHtml.ts` | The rich-text dialect: `sanitizePromptHtml`, `htmlToPlainText`, `promptBodyHtml` (isomorphic) |
| `src/lib/promptDiff.ts` | Version diffing — `summariseChange` (server, O(n)) and `wordDiff` (client, LCS) |
| `src/lib/promptSearch.ts` | The client-side fuzzy search engine (`PromptSearchIndex`, `searchPrompts`) |
| `src/lib/services/promptLibraryService.ts` | Server-only Firestore read/write; 60s in-process cache |
| `src/app/api/prompt-library/route.ts` | GET the whole library + taxonomy · POST create |
| `src/app/api/prompt-library/[id]/route.ts` | PATCH metadata/archive · DELETE (**admin claim**) |
| `src/app/api/prompt-library/[id]/versions/route.ts` | GET history · POST a new version · PATCH one in place |
| `src/app/api/prompt-library/[id]/share/route.ts` | POST mint/return the public share link · DELETE revoke it (**edit** access) |
| `src/app/api/prompt-library/[id]/access/route.ts` | PUT a delta to who a prompt is shared with (**edit** access) |
| `src/app/api/prompt-library/[id]/favourite/route.ts` | PUT the caller's own star (**view** access) |
| `src/app/api/prompt-library/_guard.ts` | **`withPromptAuth(label, 'view'|'edit', handler)`** — how every `[id]/*` route is built: sign-in → page permission → per-prompt role → error handling. A route that skips the check is one that doesn't use the wrapper (hard delete is the lone exception: admin **claim**) |
| `src/lib/promptAccess.ts` | Pure role resolver (`resolveRole`, `visibleAccess`) — client-safe. `buildPromptViewer` **is** `buildResourceActor`: one admin test (claim OR `admin` group) |
| `src/components/prompt-library/SharePromptDialog.tsx` | The Share dialog (people/groups picker, role per grant, public-link switch) + `AccessCount`. Mounted only while open — it carries the staff directory |
| `src/lib/promptShareUrl.ts` | `promptShareUrl` (public URL) and `promptDeepLink` (`bluu://prompt?id=`) |
| `src/app/p/[shareId]/` | The **public, unauthenticated** read-only page + its `_components` |
| `src/app/p/not-found.tsx`, `src/app/p/error.tsx` | A dead link (one message for every refusal) and a failed read |
| `src/components/DeepLinkRouter.tsx` | Turns `bluu://prompt?id=…` into a navigation that opens the prompt drawer |
| `src/app/api/prompt-library/taxonomy/route.ts` | POST coin labels **and models** · DELETE retire one |
| `src/contexts/PromptLibraryContext.tsx` | One provider for the whole route subtree; sessionStorage cache, 5 min, key `bluu_prompt_library_v4` |
| `src/components/prompt-library/` | **Every surface of both libraries**: the view, cards, search, drawer, dialogs and their helpers |
| `src/app/(main)/(app)/applications/{apps-prompt-library,visual-caption-library}/` | Only the routes: a layout that names the library, and pages that render `LibraryView` |
| `src/lib/promptLibraries.ts` | **The definition of each library** — page id, path, collections, cache keys, `hasImages`, `hasModels`, seed tags |
| `src/lib/services/libraryImageService.ts` | A prompt's image: signed upload, re-encode, signed reads, delete |
| `src/app/api/prompt-library/image-upload/route.ts` | POST sign a slot for one image (captions only) |
| `src/scripts/build-prompt-library-logos.js` | One-off asset normaliser (PNG → WebP marks) |

## The Visual Caption Library

`/applications/visual-caption-library` (page id `visual-caption-library`, Bluu Labs, 2026-12-24) is **this same code on its own data**. Everything in this document applies to both, except:

| | Prompt Library | Visual Caption Library |
|---|---|---|
| Image | none | **exactly one per prompt**, required on create, replaced from *Edit details*; not versioned |
| Card body | the opening five lines | the image's thumbnail, whole (never cropped); also on search results |
| Models | one or more | **none**: no picker, filter, marks or `/[llm]` route; `llmTypes` is stored as `[]` |
| Collections | `prompt-library`, `-meta`, `-favourites` | `caption-library`, `-meta`, `-favourites` |
| Starting tags | none | 26, from the team's image folders (`CAPTION_SEED_TAGS`) |

**How they are kept apart.** `PROMPT_LIBRARIES` in `src/lib/promptLibraries.ts` is the only place they differ. Requests carry `?library=captions`; **no parameter means the Prompt Library**, which is what an older renderer sends (rule 9c). `_guard.ts` resolves it and checks *that* library's page permission, and every service function takes the definition first. Because the collections are separate, an id from one is a 404 in the other. Categories and tags are separate for the same reason. In components, read `lib` from `usePromptLibrary()` and branch on `hasImages` / `hasModels`, never on the id.

**Shared on purpose:** `prompt-shares`, so `/p/[token]` stays one lookup. Its entries carry `library` (absent = Prompt Library). The deep link is `bluu://prompt?id=…&library=captions`.

**Seed tags** apply only while `caption-library-meta/taxonomy` does not exist. The first label anyone adds writes the document, seeds included, and from then on it is the list, so a removed tag stays removed.

**The image.**
1. The browser converts HEIC and shrinks large files (`src/lib/prepareImage.ts`), asks `image-upload` for a slot, and PUTs straight to Storage (rule 9i; needs the bucket's CORS policy).
2. The create or edit names the `uploadId`. The server looks only under the caller's own uid, checks the size, re-encodes to WebP (2048px and a 640px thumbnail, metadata stripped) and deletes the original. An upload that is never claimed stays under `caption-library/uploads/`; nothing sweeps it.
3. The head document stores `image: { id, width, height }`. Replacing the image or deleting the prompt deletes the old objects.
4. URLs are **signed, never download tokens**, so losing access or withdrawing a public link also ends access to the image. `projectPrompt` is the one place they are added. Signed-in URLs are the same all UTC day (so the browser cache and `stamp` hold) and last two days; the public page's last ten minutes.

## Firestore

- **`prompt-library/{promptId}`** — the head of a prompt. Carries the **current text** alongside its metadata, so the list, the search index and the drawer's default view are all served by one collection read.
- **`prompt-library/{promptId}/versions/{n}`** (subcollection) — the full text of every version. Document id is the version number as a string. **Lazy** — only read when a prompt is opened.
- **`prompt-library-meta/taxonomy`** — the managed `categories[]` / `tags[]` / **`models[]`** lists.
- **`prompt-shares/{shareId}`** — the public share-token index for both libraries, `{ promptId, library, createdBy }`. See *Sharing a prompt* below.
- **`prompt-library-favourites/{uid}`** — each person's starred prompt ids. See *Copying from the page*.
- **Rules:** all five deny `read, write` (firestore.rules #23, #23b, #24). Every access is Admin-SDK-only through the API routes.
- **No composite indexes.** The service does one unfiltered `.get()` and sorts in memory, exactly as `resourceService` does.

### Head document schema

| Field | Type | Notes |
|---|---|---|
| `llmTypes` | string[] | **Every** model this prompt is for. See the compatibility note below |
| `llmType` | string | **Legacy mirror of `llmTypes[0]`.** Still written, never the source of truth once `llmTypes` exists |
| `category` | string | Single value, drawn from the managed list |
| `title` | string | ≤160 chars |
| `tags` | string[] | ≤20, deduped case-insensitively |
| `text` | string | **Current** version's PLAIN text, ≤100,000 chars |
| `textHtml` | string \| null | Rich rendering of `text`. `null` for a prompt with no formatting |
| `version` / `versionCount` | number | Both equal the head version number |
| `basedOn` | number \| null | Which version the current one was edited from |
| `change` | `ChangeStat` \| null | `{added, removed, ratio, region, kind}` — still computed and stored, no longer displayed |
| `editNote` | string | The author's note for the current version. `''` when none |
| `image` | `{id, width, height}` \| null | Visual Caption Library only. Exempted from indexing |
| `isArchived` | boolean | Hidden from lists and search; recoverable. Also **stops the public share page resolving** |
| `share` | `{id, createdBy, createdTime}` \| absent | The public share token. Absent until someone turns the public link on; read back as `shareId` |
| `access` | `{users: {uid: Grant}, groups: {groupId: Grant}}` \| absent | Who may open the prompt, `Grant = {role: 'view'\|'edit', grantedBy, grantedAt}`. **Absent = no grants = admins only.** Exempted from indexing |
| `createdTime` / `lastUpdatedTime` | string (ISO) | |
| `createdBy` / `lastUpdatedBy` | string (uid) | |
| `createdAt` / `updatedAt` | Timestamp | Audit fields |

## Authorization

**The organisation owns every prompt.** There is no individual owner: admins (the `token.admin` claim or the `admin` group) are the implicit owner of all prompts, existing and future, and are never stored as a grant. Whoever creates a prompt is simply its first **editor** (`access.users[uid] = edit`). Existing prompts have no `access` field, so they are admin-only until someone shares them — **no migration was run**.

- **The page permission is the outer gate** (tier 2, `checkPageAccess`). **Inside it, every `[id]` route is built with `withPromptAuth`**, which reads the head doc *fresh* (not the 60s snapshot, so a revoked editor cannot keep writing for a minute) and resolves the caller's role:
  - **`view`** — read the prompt and its version history, copy text, copy an *existing* public link.
  - **`edit`** — everything else about the prompt: save/overwrite versions, edit metadata, archive/restore, **change who it is shared with**, turn the public link on/off. (Editors manage sharing by decision, not only an owner; every grant records `grantedBy`/`grantedAt`, shown in the Share dialog, as the check on access spreading.)
  - **admin** — `edit` on everything, whether or not it was shared with them. They see **every** prompt in the list; those that were not shared with them carry `viaAdmin: true`, which draws an *admin access* mark on the row and a chip in the drawer. (There is no "show all" switch: the existing library is admin-only until shared, so admins must always be able to reach it to share it.)
  - **none** — the prompt does not exist: **404, never 403**, so ids cannot be probed. A viewer attempting a write gets 403 (they can already see it).
- User and group grants are unioned, highest wins. **Group grants resolve at read time** — joining a group later grants access. `src/lib/promptAccess.ts` is the one definition.
- `GET /api/prompt-library` is **filtered per caller** (`getPromptLibraryFor`) and sends `Cache-Control: private, no-store`. The 60s server cache stays global and is filtered after the read. Each prompt carries `myRole`/`viaAdmin`; **a viewer's copy has `access: null`** — who else holds a grant is not theirs to know.
- `PUT …/access` takes a **delta** (`{set:[{kind,id,role}], remove:[{kind,id}]}`), merged in a transaction so two editors sharing at once both land. Grantees must be active, unarchived `users` docs (a creator or training-candidate id is refused) or a real group. The response says what the caller now holds (`myRole: null` → the client drops the prompt).
- Taxonomy (categories, tags, models) stays **global** — a label is not a prompt.
- **`/p/[shareId]` is the one unauthenticated read path** (the public link, unchanged — it is simply one row of the sharing model). It is gated by the share token alone, and projects a narrow read-only view — see *Sharing a prompt*.
- **Hard delete requires the `token.admin` claim** (tier 3). Archiving is the reversible act anyone can take; destroying a version history is not. See [auth.md](auth.md#authorization-tiers-least--most-privileged).

## Many models per prompt — and no migration

A prompt targets a **set** of models, not one. The compatibility story is the whole design:

- **Reading**: `readLlmTypes` prefers `llmTypes`, and falls back to the singular `llmType` when it is absent. Every document written before this change therefore reads correctly with **no backfill and no migration script**.
- **Writing**: both fields are written on every create and metadata update — `llmType` is set to `llmTypes[0]`. That is not belt-and-braces, it is [rule 9c](../CLAUDE.md#cross-cutting-rules-do-not-violate): a renderer that has been open for weeks is still running the single-model bundle, and dropping the field would make every new prompt modelless for that user.
- **An unregistered id is never dropped.** `cleanModelIds` validates the *shape* of an id, not its membership in the managed list, so retiring a model does not orphan the prompts on it.
- The `[llm]` page filters with `llmTypes.includes(slug)`, so a prompt on three models appears under all three. The Model filter's counts do the same — a prompt counts once per model.

## Model types are managed data

`prompt-library-meta/taxonomy.models` holds **user-added models only**. The original five stay in code as `BUILTIN_MODELS`, so the library still renders if the meta document is missing, and `mergeModels` merges the two at read time.

- **Ordering is by recency of addition, newest first.** `addedAt` is `Date.now()` for anything added through the UI and a non-positive seed (`-index`) for the built-ins — so a newly coined model always leads, and the built-ins keep their original relative order below it. The home screen's model strip is horizontally scrollable for exactly this reason: the list grows.
- **Adding one** is a name and nothing else (`AddModelDialog` → `POST /api/prompt-library/taxonomy` with `models: [{id, name}]`). The id is the slugified name and doubles as the URL segment.
- A custom entry sharing a built-in id only **renames** it; the built-in's mark is kept.

### Icons resolve from the id, at render time

There is no upload path and no code change involved in giving a model an icon. `LlmMark` walks `llmLogoCandidates(model)`:

1. the built-in's explicit normalised `.webp`, if it is a built-in; otherwise
2. `/prompt-library-llm-logos/<id>.webp`, then
3. `/prompt-library-llm-logos/<id>.png`,
4. and finally a **monogram** — the model's initial in a muted tile — when neither file exists.

So committing `src/public/prompt-library-llm-logos/<id>.png` is the entire job, and the model renders correctly (without a mark) until then. Running `node scripts/build-prompt-library-logos.js` afterwards is optional polish — it produces the `.webp` sibling that candidate 2 picks up.

## Rich text: two representations, one truth

The body is stored twice, on both the head and every version document:

| | What | Who uses it |
|---|---|---|
| `text` | The plain-text projection. **Canonical.** | Copy to clipboard, the search index, the version diff, every pre-formatting prompt |
| `textHtml` | The presentation layer, or `null` | The drawer's editor and viewer |

The dialect is **five marks and two lists** — `b/strong`, `i/em`, `u`, `mark`, `ul/ol/li`, plus the `p/div/br` the browser emits — and **exactly one attribute survives sanitisation**: the `class` on a `<mark>`, carrying the highlight colour. It is never copied from the input — the tag is re-emitted from the allowlist and the class is re-emitted from `HIGHLIGHT_COLORS`, so the only five strings that can ever appear are the ones that file defines. Everything else is stripped wholesale, which is what makes rendering it with `dangerouslySetInnerHTML` safe: there is no `href`, `style`, `src` or `on*` for anything to hide in. `sanitizePromptHtml` runs on the **server at write** and again in the **renderer at read**, from the same isomorphic function, so neither the client nor the database is trusted.

Three consequences worth knowing before touching `promptHtml.ts`:

- **When rich markup is supplied, `text` is DERIVED from it server-side** (`resolveBody`), never taken from the client. The two can't disagree about what the prompt says.
- **`textHtml` is only written once a mark is actually applied** (`hasRichFormatting`). Editing a plain prompt without formatting it leaves it plain in Firestore, exactly as before.
- **`htmlToPlainText` must not collapse blank lines, and must drop the `<br>` inside an empty block.** A browser writes an empty line in `contentEditable` as `<div><br></div>` — a `<br>` *and* a block close. Counting both doubles every blank line on each save, silently re-flowing prompts already in production. The ordering in that function is load-bearing.

### Highlight: two representations again, for the same reason

The five highlight colours (yellow, green, blue, purple, pink — defined in `HIGHLIGHT_COLORS`, styled once as `mark.hl-*` in `globals.css`) are stored as `<mark class="hl-…">` but **edited as `<span style="background-color: …">`**:

| | Form | Why |
|---|---|---|
| Storage / render | `<mark class="hl-blue">` | The dialect has no `style` attribute, and `<mark>` is what a highlight *is* |
| Inside the editor | `<span style="background-color: rgba(…)">` | It is what `execCommand('hiliteColor')` produces — and what it can **split, merge and clear** correctly |

`marksToStyledSpans` converts on the way in (in `setHtml` and the mount seed); `toStorageHtml` converts back on the way out, matching a span's background on the **rgb triple only** (the alpha the browser serialises back can differ in precision). A span whose colour is not one of the five — including the `transparent` that clears a highlight — is left for the sanitiser to unwrap, and **that is how clearing works**: there is no removal code.

This is why the highlight is not hand-rolled with `Range.surroundContents`. The hard cases are removing a highlight from the *middle* of an existing one, splitting one when half of it is selected, and merging adjacent runs — the browser already gets all three right, and keeps every step on the native undo stack. The one cost is that `styleWithCSS` must be enabled for that single command and turned off immediately after: left on, **bold would start emitting `<span style="font-weight:bold">`**, which the dialect strips, and bold would silently stop saving.

The shortcut is `Ctrl/⌘+Shift+H` (Notion's), and it **toggles** — it applies the last colour used, or removes the highlight when the caret is already inside one. The toolbar control opens a panel of named swatches rather than toggling, because a colour is a choice; its trigger still reports pressed state and shows the colour it would apply as a nib along its bottom edge. The panel renders **inside the toolbar**, not in a portal (v2.0): a portalled popover would sit outside a React Aria modal and be made inert there, and opening it must not move focus out of the editor. It closes on a press outside the toolbar and on Escape. Escape is caught on `window` in the capture phase while the panel is open, because focus stays in the text while choosing and both hosts close on Escape before the editor would see it: a React Aria overlay (the Prompt Library and Tasks drawers) listens on the way down. So Escape closes the panel and never the dialog around it.

The editor (`RichPromptEditor`) is `contentEditable` + `document.execCommand`. Deprecated, and chosen anyway: the four marks are exactly what it already implements correctly against a live selection, and this renderer is Chromium by construction. The consequence is that **the DOM owns the text while you type** — the body is written in once on mount, pushed in imperatively on a version switch, and read out on change. Pastes are forced to plain text.

**Shortcuts:** `Ctrl/⌘+B`, `+I`, `+U`, and `Ctrl/⌘+Shift+8` for the bullet list (the one Docs and Word use). Chromium implements the first three natively inside `contentEditable`, but `onKeyDown` intercepts them anyway so they run through the same path as the toolbar — that is what keeps the buttons' pressed state honest and publishes the draft on the same tick, and it is the only way the list gets a shortcut at all. The digit shortcut is matched on `e.code`, since Shift+8 reports `e.key` as `*`. Each shortcut is in the button's `aria-label`, not only its `title` — a tooltip is unreachable by keyboard, which is exactly the audience.

> **`Ctrl/⌘+B` collides with the sidebar toggle**, which `components/ui/sidebar.tsx` binds on the **window**. That is closed from both ends, and both halves are needed:
> - the editor calls `stopPropagation()`, which handles the ordinary case but **cannot be relied on alone** — the drawer is a portalled dialog, so the native event does not necessarily bubble through React's root container;
> - `sidebar.tsx` carries a **local modification** — it ignores a keystroke whose `event.target.isContentEditable` is true, and any already-`defaultPrevented` event. Plain inputs and textareas are deliberately not excluded, so the sidebar shortcut still works from a search box.
>
> That guard is the general fix, so a future rich-text surface inherits it. **`npx shadcn add sidebar --overwrite` would silently delete it** — it is commented in place as a local modification for that reason.

**The body sets `font-normal` explicitly, and marks render at 900 plus a text-stroke.** `globals.css` sets `body { font-weight: 500 }` app-wide, so prompt text left to inherit reads as already bold and only 500→700 separates it from an actual `<b>`. The editor drops its base to 400 and lifts `b`/`strong` to `font-black` + white. The `-webkit-text-stroke` alongside it is not decoration: Google Sans may ship no 900 face, and a missing weight is silently served as the nearest one available — so `font-black` alone can render identically to `font-bold`. Stroking the glyph thickens it whatever faces exist. Don't remove the `font-normal` as redundant either; it is doing work.

**The toolbar is one tab stop, not five.** It declares `role="toolbar"`, so it owes the interaction that role implies (APG): a **roving tabindex** — only the button at `toolbarIndex` is tabbable, `ArrowLeft`/`ArrowRight` wrap between them, `Home`/`End` jump to the ends, and `onFocus` re-seats the cursor so a click and the keyboard never disagree. Declaring the role without this is worse than omitting it, because a screen reader announces "toolbar, 5 items" and the arrow keys then do nothing. Don't "simplify" it back to five plain toggles.

**The toolbar belongs to the editor but is placed by the caller.** It reads `queryCommandState` off the live selection and acts on this editor's caret, so it cannot be a separate component — but it is portalled into a `toolbarHost` node the caller renders: the drawer puts it in the **version rail**, next to "First version" / "Edited from vN"; `NewPromptDialog` puts it on the Prompt field's own label row. The host is held in `useState` (not a ref) because the editor needs a re-render once the node exists.

**The same editor writes version 1.** `NewPromptDialog` uses `RichPromptEditor` too, so a prompt can be written with formatting rather than being created plain and marked up in a second save. It differs only in the props a blank form needs — a shorter `bodyClassName`, an `invalid`/`describedBy` pair for the form's error recovery, and a `placeholder` (a `::before` on `:empty`, since `contentEditable` has none — it is gone for good once Chromium drops a `<br>` in the box, which is why the field is also labelled).

## Versioning

`POST /api/prompt-library/[id]/versions` takes `{ text, textHtml, editNote, basedOn }` where **`basedOn` is the version the editor was actually looking at**, which may not be the head. The whole write runs in a transaction that reads the head and the `basedOn` version together, diffs against **that** version's text, and appends the result at `versionCount + 1`.

This is what makes the lineage truthful: edit v3 and you get v4 "Edited from v3"; then reach back and edit v2 and you get v5 "Edited from v2". An unchanged save returns **409** — and "unchanged" now compares **both** layers, so applying bold and nothing else is a real version. Metadata edits (`PATCH /api/prompt-library/[id]`) never cut a version — the history is the history of the prompt *body*.

### Saving over a version instead of after it

`PATCH /api/prompt-library/[id]/versions` takes `{ version, text, textHtml, editNote }` and writes **over** the version on screen. It is the correction path — a typo, a tightened sentence, a better-worded note — because cutting a version for those is how a history becomes unreadable. Same tier as the POST: overwriting a version is not a more privileged act than appending one.

Four things it does differently, each deliberate:

- **The head document is only rewritten when the target IS the head.** Correcting an older version must not resurrect its text as the current one. `lastUpdatedTime`/`By` move either way — the prompt *was* edited, and the list says so.
- **`change` is recomputed against the same `basedOn`** the version already carried, so the stored diff still describes that version's real distance from its parent.
- **`createdTime`/`createdBy` are untouched.** It is still the same version, first written by whoever wrote it.
- **A note-only edit counts as a change** (the POST path would 409 it), because that is the entire point of the button.

In the drawer the two saves sit side by side — *Save to vN* and *Save as vN+1* — with *Save as* **absent, not disabled**, when only the note changed: the server would 409 it, so offering it would be offering a dead end. `Ctrl/⌘+S` follows the same rule; it cuts a version while there is new text to put in one, and otherwise saves the note where it belongs.

### The note field opens on the note that is there

The edit-note box is **pre-filled with the stored note of the version being viewed**, and follows the version on a switch or a revert. Overwriting replaces that note rather than merging, so a blank box would make every correction a silent deletion of the previous author's explanation. It is seeded exactly once per open (a `noteSeeded` latch), so a re-run of the history effect cannot refill a note the author has deliberately cleared.

### Edit notes

Every version can carry an `editNote` (≤2,000 chars), written by the author at save time and displayed above the body on the drawer, in the version's own voice.

The note is **captured in the save bar**, beside the button that consumes it — taking every pixel the Revert/Save buttons do not, because it is prose and prose needs the width. It **only appears once the body is actually dirty** — a permanently visible note box reads as required on a surface mostly opened to read. It replaced the old one-line change summary (*"Rewrite · +4 words · near the end"*), which was removed on purpose: a word count and a rough position are not what anyone wants to know about an edit. `describeChange` and `changeKindLabel` are **gone** from `promptDiff.ts`; `ChangeStat` is still computed and still stored on every version, so nothing about the stored shape changed.

### The two-tier diff

| | When | Cost | Stored? |
|---|---|---|---|
| `summariseChange` | Server, at save | O(n) — prefix/suffix trim then a multiset difference | Yes, on the version doc |
| `wordDiff` | Client, on "Show changes" | LCS over the **trimmed** span only | No |

Comparison is **case-sensitive** — in a prompt, `must` and `MUST` are different instructions. `canRenderDiff` measures the trimmed span, not the prompt length, so a one-word fix inside a 5,000-word prompt still renders inline; only a genuinely large rewrite (>1M LCS cells) falls back to a message. The diff runs on `text`, never on `textHtml`.

## One view, three routes

`/`, `/[llm]` and the legacy `/[llm]/[id]` all render [`LibraryView`](../src/components/prompt-library/LibraryView.tsx); the route only says which model is chosen and which prompt starts open. Choosing a model in the filter updates the URL with `history.replaceState`, never a navigation, which would remount the view and lose search and filters. The chosen model's name is the header title. Route params are still read on the server under Suspense (never `useParams`), and `LlmPromptsFallback` covers that moment.

**The filter bar:** search (`/` focuses it), All · Created by me · Shared with me, Model (ends with *Add a model*), **Favourites N**, **Public links N** and **Archived N** (the latter only when there are some), and Clear filters.

**Category tabs:** All, then each category by name with its count, taken from what the other filters leave. If another filter empties the chosen category, the view falls back to All.

**Quick copy** ([`QuickCopy`](../src/components/prompt-library/QuickCopy.tsx)): the eight newest favourites, then the last five prompts copied on this computer, without repeats. One press copies. Shown only when nothing is searched or filtered.

**The cards** ([`PromptCards`](../src/components/prompt-library/PromptCards.tsx), 2026-12-24; replaced the grouped list): newest first, one to three columns by the width available. A card shows the title, the prompt's opening five lines, its category, model marks, version and last update, and *View only* / *Admin access* / *Public* only when they apply. The title is the button that opens the drawer and its `::after` covers the card; **Copy and the star are siblings raised above it, never inside it**.

**Public links** is a filter whose count is always shown, zero included: it answers "what have we put on the open internet?" across the whole library the caller can see. Archived prompts are left out even with a token (their links 404). While it is on, each card has **Copy link**, which builds the URL locally and makes no request.

## Copying from the page, favourites and freshness

- **Copy** on a card, a search result or in Quick copy takes the current plain `text` held in the client, with no request. All of them go through `useCopyPrompt.ts`.
- **So the held copy must be kept fresh.** `revalidate()` runs when the window regains focus and the copy is over five minutes old. It sends the copy's `stamp`, and the server answers `{ unchanged: true }` when nothing moved, so the library is not sent again (rule 9i). It never runs while a prompt or the New prompt form is open, because a draft is measured against the versions it opened with. An answer that overlaps a local change is thrown away.
- **Favourites** are private: `prompt-library-favourites/{uid}` holds `{ promptIds }`, oldest star first. `PUT …/[id]/favourite` needs only `view`. They are not on `users/{uid}`, which is streamed to every renderer. The GET leaves out ids the caller can no longer see. Part of the user delete cascade.
- **Recently copied** is `localStorage` (`bluu_prompt_recent:{uid}`), ids only. The drawer's Copy counts only for the saved, latest version.

## The drawer

[`PromptDrawer`](../src/components/prompt-library/PromptDrawer.tsx) slides over the library (72rem at most).

- **Every exit routes through one guard.** The draft lives in the drawer's body, so the body registers `registerGuard`; Escape, an outside press and the close button all reach the same "Close without saving?". The drawer is controlled, so refusing is just not changing the open id.
- **No drag-to-dismiss.** HeroUI starts a drag anywhere outside `Drawer.Body`, and a refused dismiss leaves the drawer where it was dragged, so pointer-down is stopped at a wrapper (the Tasks drawer does the same).
- **Focus must stay inside.** A focused control that is disabled or unmounted drops focus to `body` and Escape stops working: busy controls ignore input instead of being disabled, and focus returns to the editor after a save or revert.
- **`viewingRef` is written only by `show()`**, together with `viewing`, and before `setHtml` — the editor's synchronous echo becomes that version's baseline.
- Cmd/Ctrl+S is ignored while Share, Edit details or a confirm is open.
- A deep link to a deleted prompt shows "Prompt not found" with a reload.

## Search

`src/lib/promptSearch.ts` runs on the client over the cached list — **typing costs zero Firestore reads**. Fields and weights: title 6, category 4, tags 4, model 3, people 3, date 3, prompt text 2.

- Multiple words are **AND**-ed, but each word may match a different field.
- Per-term quality: exact 1.0 → word-prefix 0.85 → substring 0.7 → bounded edit-distance 0.45. Fuzzy is **skipped on prompt text**, where substring already covers partials and a long body would match almost any typo by chance.
- `"quoted phrases"` are treated as a single term.
- Dates are indexed in several written forms (`13 August 2026`, `13 Aug 2026`, `2026-08-13`, `13/08/2026`, weekday), so the search box handles a date with no separate filter.
- **All of a prompt's models are indexed**, by display name *and* id — a prompt on ChatGPT and Claude answers to either. Model names resolve asynchronously (they are managed data now), so `resolveModel` is part of the index cache stamp alongside `resolveName`.
- `PromptSearchIndex` memoises tokenisation per prompt; keystrokes re-run scoring only.

Search is always **library-wide**, and its results replace the cards with one ranked column. Enter opens a result and Ctrl/⌘+Enter copies it; the Copy button beside each is for the pointer and returns focus to the search field. A chosen model only changes presentation: hits from other models sort below, under *In other models*. Selecting a hit opens the drawer.

The input is a **combobox** (`role="combobox"` + `aria-activedescendant`) over a `role="listbox"` of result rows, so the arrow-key cursor is announced rather than being visual-only.

## Read/write budget

- **One** provider (`PromptLibraryProvider`, mounted in the segment `layout.tsx`) serves the home screen, every model page and every open prompt — navigating between them refetches nothing, and opening a prompt is now not even a navigation.
- Client cache: sessionStorage, 5-min TTL, key `bluu_prompt_library_v4` (v4 added `favourites`, `stamp` and `fetchedAt`). v3: **The key was bumped** because the shape gained `access`/`myRole`/`viaAdmin` *and the list is now per person* — a stale `_v2` entry would still hold prompts that are no longer theirs. (`_v2` itself replaced a `_v1` that predated `llmTypes`.) Server cache: 60s in-process, busted by every write.
- Mutations **patch state and the cache in place**; no write is followed by a re-read.
- Version histories are fetched per prompt on first open and memoised for the session.
- Coining a label or a model writes; reusing one does not (`mergeTaxonomy` skips the write when nothing is new).

## Sharing a prompt

> **Copy link** is now **Share**. The drawer's Share button (editors only) opens `SharePromptDialog`: one `TokenPicker` over people **and** groups, a role (Can view / Can edit, default view), then Add. Every change saves at once with an Undo toast — there is no Save button. The first row, **Bluu Rock admins · Owner**, is locked: it is the organisation's ownership, not a grant. A deactivated grantee shows muted with only *Remove*. Dropping your own access asks first. The public link is a switch in the same dialog and works exactly as below. The library has an **All · Created by me · Shared with me** filter, and rows you did not write say how they reached you (a viewer is told their own role, never the grant behind it).

> A public link mints a URL; the recipient gets a read-only page in an ordinary browser, with a button that hands the prompt back to the desktop app.

### The link

`POST /api/prompt-library/[id]/share` (tier 2, the page permission **plus edit access to the prompt**) mints a **32-character base32 token — ~160 bits** and records it twice: `prompt-library/{id}.share = { id, createdBy, createdTime }`, and a reverse-index doc `prompt-shares/{shareId} → { promptId, createdBy }`. Both writes are in one transaction over the head document, so two people hitting Copy link at the same moment cannot mint two tokens and orphan one index doc.

Three properties, each deliberate:

- **Minted on demand, not at creation.** A prompt with no `shareId` has no public URL *at all*. Turning the public link on (an **editor** act, in the Share dialog) is explicit.
- **Idempotent.** Copying twice returns the same link, so a URL already sent to someone keeps resolving.
- **Revocable, permanently.** "Stop sharing" (`DELETE`) destroys the token and the index doc; re-sharing later mints a *new* one. A revoked link is dead, not dormant.

The token is **not** the prompt's Firestore id. The public page is unauthenticated, so the token *is* the access control and has to be unguessable at internet scale — a 20-char id that also appears in internal URLs is not that.

The URL is built by `lib/promptShareUrl.ts` from `PUBLIC_APP_ORIGIN`, **never** from `window.location.origin` (which inside Electron is the host the shell is pinned to — see [electron.md](electron.md#two-domains-one-deployment)). The `/p` prefix is allowlisted in `src/middleware.ts`; without that entry every recipient is rewritten to `/desktop-only`.

### The public page (`/p/[shareId]`)

A server component that calls `getSharedPrompt` **directly** — no public API route, because there is no second consumer and a public HTTP endpoint returning prompt text is one more thing to rate limit.

Everything a visitor can ever see is what the `SharedPrompt` projection chooses to expose: title, category, tags, resolved model names + marks, the current version's body, the version number, and the updated date. **No uids, no author names, no edit notes, no version history** — the link may be forwarded anywhere, and nothing about *who works here* travels with it. Model names are resolved server-side by one extra doc get on the taxonomy, rather than pulling the whole library for one prompt.

Four refusals collapse into **one 404**: unknown token, deleted prompt, **archived** prompt, revoked link. Distinguishing them would tell a stranger which tokens once existed. Archiving stopping the public page is the point — a retired prompt must not keep serving itself to whoever still holds the link.

Two things about the render are load-bearing:

- **It must stay uncached.** The project runs with Cache Components, where a segment is uncached unless it opts into `"use cache"` — so a revoke or an archive takes effect on the next request. `export const dynamic` is *rejected outright* under that flag; don't add one, and don't mark the page or `getSharedPrompt` cacheable.
- **The data read lives inside a `<Suspense>` boundary**, in `SharedPromptContent`, not in the default export. Cache Components fails the build for uncached data read outside one. `params` is awaited in there too, for the same reason.

`dangerouslySetInnerHTML` is safe here for exactly the reason it is safe on the drawer — the dialect strips **every attribute** (see *Rich text* above). Widening that dialect would break this page's safety, not just the app's.

### Back into the app

The button fires `bluu://prompt?id=<promptId>`. `main.js` does not interpret it — it forwards the parsed parts on `deeplink:route`, and [`DeepLinkRouter`](../src/components/DeepLinkRouter.tsx) (mounted in `(main)/layout.tsx`) turns `host === 'prompt'` into `/applications/apps-prompt-library?prompt=<id>`, which opens the drawer over the library. **The library page strips `?prompt=` from the URL once it has opened the prompt** (`history.replaceState`) — left in place, a second click on the same link navigates to an identical URL, nothing refires, and the app comes to the front with nothing on screen. A prompt the caller cannot see opens the *not found* drawer ("deleted, or it isn't shared with you"). **No Electron build is needed** — nothing under `electron/` changed, so rule 14's two-push dance does not apply.

`DeepLinkRouter` reads `getPendingDeepLink()` on mount *and* subscribes to `onDeepLink`: a link that launches a cold app arrives before React exists. Its `router.push` is imperative, so it arms the watchdog with `watchNavigation` — `NavigationWatchdog`'s own listener only sees anchor clicks.

### The button is not gated

`OpenInApp` shows the button to **everyone**, unconditionally. There is no reliable way to tell from a cold browser whether the visitor has the desktop app, and gating on a guess is worse than a click that does nothing — a staff member on an unrecognised browser would be left with no route into the app at all.

**The unhandled-protocol dialog is the OS's and cannot be changed.** Chrome's "Open Bluu Backend?" and Windows' "You'll need a new app to open this link" are outside the page: not stylable, not re-wordable, not suppressible. What *is* ours is what the visitor reads on returning to the tab, so a one-line explanation — *Bluu Backend is an internal tool for Bluu Rock members only* — is **revealed by the click**, not standing permanently above the button.

Revealed on click rather than on a failure heuristic, deliberately. Detecting "nothing happened" means racing blur/`visibilitychange` against a system dialog that behaves differently per OS and browser, and a false positive would tell a staff member *with* the app that they have no access. Anyone the link worked for is already in the desktop app and never reads the line.

## Taxonomy

Categories, tags and models live in `prompt-library-meta/taxonomy` rather than being derived from prompts, so a label **persists while empty** — a category or a model can be created before anything uses it, and archiving the last prompt in a category does not delete the category. Retiring a label removes it from the pickers; prompts already carrying it keep it. Categories and tags create-or-choose in one control (`LabelPicker.tsx`); models are a multi-select chip group (`ModelPicker.tsx`).

## Logo assets

The five built-in sources are 1000×1000 PNGs in `src/public/prompt-library-llm-logos/`, and they are **not** uniform: ChatGPT and Grok are black-on-transparent (invisible on the canvas), WaveSpeed is white on an opaque black square, Higgsfield is a full-bleed lime tile, Claude is orange-on-transparent.

`src/scripts/build-prompt-library-logos.js` normalises them into `.webp` siblings — negating the black marks, lifting WaveSpeed out of its box via its own luminance as an alpha channel, then trimming and re-padding every mark to the same optical weight. Run it from `src/` after replacing any source PNG:

```bash
node scripts/build-prompt-library-logos.js
```

1.0 MB of PNG becomes 36 KB of WebP.

## Adding a model

**Through the UI** — the home screen's "Model Types" section, the *here* link. Nothing else is required; the model is immediately selectable everywhere and renders as a monogram.

**Giving it an icon** — drop `<id>.png` into `src/public/prompt-library-llm-logos/` and commit. It is picked up on the next load with no code change (see *Icons resolve from the id*). Optionally add it to `SOURCES` in the build script with a transform and an optical nudge, and re-run the script, to get the normalised `.webp`.

No Firestore migration is ever needed for either.
