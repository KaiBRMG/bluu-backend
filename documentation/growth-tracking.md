# Growth Tracking

> The `smm-growth-tracking` page: daily follower history for the managed Facebook pages and X accounts, collected by a nightly Apify scrape and seeded from two months of hand-collected spreadsheets. Replaces a Google Sheet two people were filling in by hand.

## RULE 0 — this subsystem has no relationship to `twitterx-accounts`

Not a shared id, not a join, not a lookup, not a shared normalizer. The accounts tracked here are chosen and managed independently, and [`src/lib/growth/platform.ts`](../src/lib/growth/platform.ts) is deliberately a **separate** identity module from [`src/lib/smm/linkUtils.ts`](../src/lib/smm/linkUtils.ts) — the two answer different questions (`normalizePostLink` identifies a *tweet*; `parseProfileUrl` identifies an *account*). Integrating the two is explicitly deferred; do not pre-empt it by wiring a reference between them.

## RULE 1 — cost is the governing constraint

| Actor | Unit price | Nightly volume | Nightly |
|---|---|---|---|
| `apify/facebook-pages-scraper` | $0.010 / page | 12 pages | $0.120 |
| `apidojo/twitter-user-scraper` | $0.004 / profile URL | 60 profiles | $0.240 |
| `xquik/x-tweet-scraper` | **$0.00015 / delivered row** | see [post analytics](#post-analytics) | ~$0.02–0.06 |

**Those unit prices are planning figures, not the invoice** — what Apify actually charged is read from its own billing records and shown in **Usage**, in the page header; see [usage & real cost](#usage--real-cost--what-apify-actually-billed). Check the measured number before trusting the table above.

**≈ $0.36/night, ≈ $10.90/month** at the full managed roster (72 accounts, imported 2026-09-09 — see [the roster import](#the-roster-import)), linear per account added. It was ≈ $0.078/night at the original twelve-account seed list. Four things hold that line, and each is easy to undo by accident:

1. **The X actor takes `twitterHandles` only.** `getFollowers` / `getFollowing` / `getRetweeters` are the **$0.016-per-query** paths. They are passed explicitly `false` in [`runTwitterScrape`](../src/lib/services/growthTrackingService.ts) as an assertion, not because `false` is the default — "tidying away" those three lines is how a $2/month job silently becomes a $400/month one.
2. **`maxItems` is pinned to the batch size.** The hard ceiling on what one run can bill.
3. **One run per platform per night**, batching every account. Never one run per account.
4. **`MAX_TRACKED_ACCOUNTS` (100) is a circuit breaker.** Past it the cron logs loudly and scrapes nothing, and the add route refuses with an explanation. Raise it deliberately, with the bill in mind — never to clear an error. It was 60; it moved to 100 for the 72-account roster import, with the ~5× bill above accepted as part of that change, and the headroom is for hand-added accounts rather than for another bulk import.

**Never call the Apify API by hand** to explore a payload or verify a field name — the same principle as rules 9e (GoLogin) and 9l (OnlyMonster). Use the actor pages, or ask the user for a payload; write the parse defensively instead (`num()` / `str()` in the service already probe for string-vs-number).

Both actors return extra fields **inside the same billed result**, so these cost nothing additional and are stored and shown: Facebook `likes` / `rating` / `ratingCount`; X `following` / `statusesCount` / `mediaCount` / `favouritesCount` / `isBlueVerified`. Anything needing a *separate* query is out of scope.

**The platform's own account id rides along too** and is stored as `platformAccountId`. `apidojo/twitter-user-scraper` reports the X rest id as `id`; the Facebook actor's page id is read from whichever of `pageId`/`facebookId`/`id` it populates. **Neither spelling has been verified against a live payload** — checking would mean calling the API, which rule 9d forbids — so `pickId` probes the plausible keys, the value is optional everywhere downstream, and a night that omits it leaves the stored id alone rather than blanking it. It is written only on a successful scrape, so an account imported in bulk has `null` until its first reading.

## Dependencies / Interacting Files

| Layer | Location |
|---|---|
| Page | `src/app/(main)/(app)/smm-portal/growth-tracking/page.tsx` |
| Components | `src/components/growth/*` |
| Client hook | `src/hooks/useApifyUsage.ts` (fetches only while the Usage dialog is open) |
| Cron | `src/app/api/cron/growth-tracking/route.ts` + the entry in `src/vercel.json` |
| Cron | `src/app/api/cron/growth-posts/route.ts` — the post refresh cycle, `0 */6 * * *` |
| API routes | `src/app/api/smm/growth/{accounts,accounts/[id],accounts/[id]/refresh,refresh-all,series}` |
| API routes | `src/app/api/smm/growth/posts`, `posts/[tweetId]`, `posts/[tweetId]/sync` |
| API routes | `src/app/api/smm/growth/usage` — the measured-cost report behind the **Usage** dialog |
| Service | `src/lib/services/growthTrackingService.ts` (follower scrape; owns the two profile actors) |
| Service | `src/lib/services/growthPostsService.ts` (**the only module that calls the tweet actor**) |
| Service | `src/lib/services/apifyUsageService.ts` (**measured** cost — reads Apify's own billing records; never runs an actor) |
| Pure logic | `src/lib/growth/{platform,metrics,signals,postLink,postMetrics,category,refreshAll}.ts` |
| Client hook | `src/hooks/useGrowthTracking.ts` (roster, series **and the category registry**) |
| Client hook | `src/hooks/usePinnedGrowthAccounts.ts` — the home-widget pins, on `users/{uid}.pinnedGrowthAccounts` |
| Home widget | `src/components/growth/GrowthHomeWidget.tsx`, mounted in `src/app/(main)/(app)/page.tsx` |
| Categories | `src/lib/services/growthCategoryService.ts`, `src/app/api/smm/growth/categories`, `CategorySelect` / `CreateCategoryStep` / `GrowthCategoriesProvider` / `categoryContext` in `src/components/growth/` |
| API route | `src/app/api/smm/growth/pinned` — the widget's projected payload |
| Pure logic | `src/lib/growth/access.ts` — `GROWTH_PAGE_IDS` (shared by `checkGrowthAccess` and the home page) and `MAX_PINNED_GROWTH_ACCOUNTS` |
| Client hook | `src/hooks/useGrowthPosts.ts` |
| Types | `src/types/firestore.ts` (`GrowthAccount`, `GrowthSeries`, `GrowthSnapshot`, `GrowthPost`, `GrowthPostSnapshot`, `GrowthSpendLedger`, `ApifyUsageReport`) |
| Import script | `src/scripts/import-growth-tracking.js` (`--dry-run`, `--wipe`) — the hand-collected *history* |
| Import script | `src/scripts/import-growth-accounts.js` (`--dry-run`, `--file=`) — the *roster* + categories |
| Migration (one-off) | `src/scripts/recategorise-facebook.js` (`--dry-run`) — splits the retired `FACEBOOK` category into `GENERAL` / `CREATOR`. Delete once run |

Registered in `src/lib/definitions.ts` as `smm-growth-tracking` under the `smm-portal` teamspace. **Invisible until an admin shares it** — see [permissions.md](permissions.md). `APIFY_API_KEY` and `CRON_SECRET` must be set in Vercel.

## Firestore

| Path | Purpose |
|---|---|
| `growth-accounts/{platform}_{handleNormalized}` | A tracked account. `isActive` (false = stopped, history kept), `latest`/`previous` denormalized readings, `lastScrapeAt`/`lastScrapeStatus`/`lastScrapeError`, `lastManualRefreshAt` (the manual-refresh cooldown gate; index-exempted), `consecutiveFailures` (the [Stopped](#stopped-after-repeated-failures) streak; index-exempted) |
| `growth-categories/{slug}` | A category created in the app: `name`, `platforms`, `tone`, `createdBy`, `createdAt`. The five built-ins are **not** stored — they ship in `category.ts`. Every field index-exempt |
| `users/{uid}.pinnedGrowthAccounts` | Up to 5 `growth-accounts` ids on that person's home widget, in pin order. Index-exempt |
| `growth-accounts/{id}/series/{YYYY}` | `days: { 'YYYY-MM-DD': { followers, …extras } }` — **one document per account per year** |
| `growth-posts/{tweetId}` | One tracked X post: metadata, `latest`/`previous`, and `history: { 'YYYY-MM-DDTHH:mm': {…} }` — readings live **on the document**, no subcollection |
| `growth-spend/{YYYY-MM}` | The rolling cost ledger the refresh breaker reads. `results`/`usd`/`runs` are our own **estimate**, incremented as we spend; `actualUsd`/`actualTotalUsd`/`actualRuns` are what **Apify billed**, written back by `apifyUsageService` |
| `apify-usage/{YYYY-MM}` | A month's measured spend, read from Apify: per-actor and per-day totals plus the last 60 runs. Index-exempt — fetched by id only |
| `apify-actors/{actId}` | Immutable `actId` → `username/name` mapping, so a run row can be named without a lookup every time |

Both denied in `firestore.rules` (the subcollection match is explicit — rules don't cascade).

**The document id is deterministic** (`facebook_adamtwinkx`), which is what makes the duplicate check a single `get()` instead of a query and the importer idempotent for free. It is built from `parseProfileUrl` output, so **changing that function changes the identity of every account** — history would be written under ids the app never looks up, and the import would silently appear to do nothing.

**A `category` is a label, not identity.** Each account carries the name of one category, or `null` for an unfiled account. Because it is not part of the document id, it can be corrected freely (the manage view has a per-row picker, and re-running the roster import re-files in bulk) without orphaning a single reading.

**Five categories are built in; the rest are created by the people who run the roster.** The built-ins ship in [`src/lib/growth/category.ts`](../src/lib/growth/category.ts) (`BUILT_IN_CATEGORIES`). Every category picker — the per-row picker on Accounts, the add dialog and the account drawer, all one shared [`CategorySelect`](../src/components/growth/CategorySelect.tsx) — ends in **New category…**, which opens [`CreateCategoryStep`](../src/components/growth/CreateCategoryStep.tsx) (a dialog of its own, or a step inside the add dialog): a name (2–20 characters, stored upper-case), a colour, and the platforms it is for (defaulting to the account being filed, which lands in the new category on creation). `POST /api/smm/growth/categories` validates all three again and writes `growth-categories/{slug}` with `create()` on a deterministic id, so a duplicate name is refused atomically. Capped at 20 (`MAX_CUSTOM_CATEGORIES`). **There is no rename or delete yet** — a mistaken category has to be removed in the console, after re-filing its accounts.

**The registry is a `CategoryDef[]`, merged server-side.** `listCategoryDefs()` ([`growthCategoryService.ts`](../src/lib/services/growthCategoryService.ts)) returns the built-ins, then created categories oldest first. It rides on the `/series` payload as `categories` (the page cannot draw a chip without it, so a separate request would only serialise first paint) and reaches every chip, dot and picker through [`categoryContext`](../src/components/growth/categoryContext.tsx) rather than props. The context's default is the built-ins with creation unavailable, so a component rendered outside the page still colours a shipped category. Every function that interprets a category takes the registry: `categoriesFor(defs, platform)`, `normalizeCategory(defs, …)`, `normalizeCategoryFor(defs, platform, …)`, `toneFor(defs, name)`.

**Why a created category may still carry a hue.** Hashing an open-ended label onto N colours would be unlearnable. That never happens here: a category's colour is **chosen when it is made**, from the fixed, contrast-measured palette `CATEGORY_TONES` (purple · orange · green · blue · pink · teal · lime · indigo · grey), and stored with it. The dialog preselects the first hue nothing uses yet and says which category already wears each colour, so a repeat is a decision rather than an accident. Yellow and red are deliberately absent — they mean *attention* and *error* on this page. The colour is only ever a dot beside the name, so a hue added to the palette needs 3:1 against the dark surfaces.

**The vocabulary is scoped to the platform.** Every definition carries the platforms it may be assigned on, and `categoriesFor` — never the whole registry — is the menu. The built-ins:

| Platform | May be filed under |
|---|---|
| X | `TWXNK` · `BONUS` · `CREATOR` · `SFW REPOST` |
| Facebook | `GENERAL` · `CREATOR` |

The whole registry is only for rendering chips for values already present in the data (the overview's filter row counts what the roster actually uses) or for checking a stored value is still known; **never offer it as a picker**, or a Facebook page gets an X grouping in its menu.

**`CREATOR` is deliberately shared by both platforms.** A creator's X account and that same creator's Facebook page are one grouping seen twice, so filtering by `CREATOR` returns both. Splitting it into an `FB CREATOR` would put one grouping behind two chips and make "how are the creators doing" a question you have to ask twice.

**Two normalisers, and the difference is the direction of travel.** `normalizeCategory(defs, …)` is platform-blind and is applied on the way *out* — by the `/series` route, since knowing a name needs the registry (`serializeGrowthAccount` only tidies the string) — and the question there is "is this still a category the app knows", and rejecting a value for being wrong *for its platform* would blank a filed account instead of showing the misfiling. `normalizeCategoryFor(defs, platform, …)` is the **write** path, used by `POST /api/smm/growth/accounts` and the `PATCH` route (which must therefore read the document *before* validating, to know the platform). Both read the registry only when a category is actually being set (rule 9). A picker that only offers the right options is an affordance, not a validation.

**Retired: `FACEBOOK`.** Until 2026-09-09 every Facebook page sat in a single `FACEBOOK` category — a "category" that only restated the platform mark already on the row. It is out of the vocabulary, so any document still holding it reads as **unfiled** rather than as a sixth colour, which is a state the manage view can fix. The one-off [`src/scripts/recategorise-facebook.js`](../src/scripts/recategorise-facebook.js) (`--dry-run` first) re-files every Facebook page as `GENERAL`, or `CREATOR` for the handles listed in `CREATOR_HANDLES`. It writes **only** `category`, is idempotent, and should be deleted once it has run.

**An account is named by its `handle` and nothing else.** There is no display name: every surface renders the handle, sorting is by handle, and the avatar fallback is seeded from it. People are seeded by `displayName`; here the handle is the stable identity, so one account keeps one colour everywhere. Consequently `PATCH` accepts only `isActive`, `trackPosts` and `category` — platform, handle and profile URL are the document id, so changing one would orphan the history rather than move it. Documents created before this may still carry a stray `displayName` field; nothing reads it.

### Why a day-keyed map and not a document per day

A full page load is **one collection query plus one `adminDb.getAll()`** — about 24 reads at the seed list, and *flat* as history deepens because a year is a single document. A document per day would be thousands of reads for the same chart (rule 9).

The cost of that choice is paid in `firestore.indexes.json`: **`series.days` is index-exempt** (`"indexes": []`), along with `growth-accounts.latest`, `.previous`, `.category` and `.platformAccountId` — the last two are filtered in the client, never queried. Without the exemption Firestore writes one index entry per recorded calendar day, per write, forever, on documents nothing ever queries. **Deploy with `firebase deploy --only firestore:indexes`.**

## The nightly job

`GET /api/cron/growth-tracking`, scheduled `0 0 * * *` in `src/vercel.json`. Vercel Cron rather than a Cloud Function so it can import the service, the parser and the shared types instead of carrying a second copy in `functions/index.js`.

- `maxDuration = 300`. The actors take 10–30s; `run-sync-get-dataset-items` blocks and returns the items in one call, so there is no polling or run-id bookkeeping.
- `CRON_SECRET` bearer, **fail-closed** when unset. Read via `headers()` — with `cacheComponents` on, a route touching no request-scoped API prerenders and every invocation would receive the build-time 404. Same reasoning as the other cron routes.
- **`Promise.allSettled`, not `all`.** A Facebook outage must not discard X readings already paid for.
- **A failed account keeps its old `latest`.** A night with no reading is a *gap*, which is true; overwriting with 0 would draw a collapse that never happened. A run can also succeed while omitting individual accounts (renamed, private, deleted) — those are stamped `failed` with a reason the manage tab shows.

## Adding an account

`POST /api/smm/growth/accounts` fires **one immediate single-account scrape** (~$0.01) and is all-or-nothing: a URL the actor cannot resolve **writes nothing**. That matters because a typo would otherwise become a document that fails, and bills, every night forever while showing an empty chart. The same scrape doubles as day zero.

### Refreshing one account by hand

`POST /api/smm/growth/accounts/[id]/refresh` — **spends on two bills in one click.** One profile-actor run for followers (~$0.004 X / ~$0.010 Facebook) *and* one tweet-actor run for that account's tracked posts ($0.00015 a post). About a cent a click against a subsystem that runs at ~$11/month. Five things hold that line:

1. **The cooldown is server-side.** `lastManualRefreshAt` on the account document, 15 minutes, the same window as a post's `MANUAL_SYNC_COOLDOWN_MS` so nobody has to learn two waits. The constant lives in [`metrics.ts`](../src/lib/growth/metrics.ts) (pure, so the button can render its own disabled state without importing `firebase-admin`) and the service re-exports it — exactly the arrangement `MANUAL_SYNC_COOLDOWN_MS` already uses. A timer in the renderer is a suggestion anyone can skip from a console, and every skip is two actor runs.
2. **The stamp lands whether or not anything resolved.** The actors ran; the call was billed. A failure that left the cooldown unset would be a free retry loop over a paid API.
3. **A stopped account is refused, 409.** Stopping *is* the instruction to stop spending — the whole difference between stopping and deleting — so a button that spent anyway would quietly undo the one thing the user asked for. Disabled in the UI **and** refused by the route; a disabled button is an affordance, not a rule (rule 10).
4. **The post call asks only for this account's posts**, and `MAX_REFRESH_PER_RUN` caps it so an account with hundreds of tracked posts cannot turn one click into a hundred-result bill.
5. **The posts it read are stamped too**, so none of their own Refresh now buttons can buy the same reading again.

**The two calls run concurrently and settle independently.** Different actors, different collections, nothing shared — so `Promise.allSettled` keeps the wall clock at the slower of the two rather than their sum (hence `maxDuration = 120`, headroom for one call and not for two in series). It also makes partial success first-class: followers can land while the post read fails, or the reverse, and the response says which. A single try/catch would have discarded the half that worked.

**The spend ceiling stops the posts, not the followers.** `checkSpendCeiling` guards the tweet actor's monthly ledger specifically; the profile actors are a different bill with no ledger. A month that has hit its post ceiling still refreshes followers and says why the posts were skipped — refusing the whole request would withhold something the ceiling was never protecting.

**An account's posts are found by `accountId` OR author handle**, the same union the panel filters on, via two equality queries on the automatic single-field indexes ([`listPostsForAccount`](../src/lib/services/growthPostsService.ts)). `listGrowthPosts` would have read every post on the roster to find a dozen (rule 9).

### Refreshing everything by hand

**Refresh all**, in the page header, is `POST /api/smm/growth/refresh-all`: followers for the roster and every tracked post, in **one run per platform plus one tweet run**, never one per account. It costs about what a night does (~$0.36 at 72 accounts, plus at most $0.05 for posts), so the button always confirms first and states the counts and the estimate.

- **The choice and the price are one pure module**, [`refreshAll.ts`](../src/lib/growth/refreshAll.ts), used by the dialog and the server alike. The route takes no input and re-derives the list.
- **The roster is claimed in a transaction before anything is bought** (`claimAccountsForRefresh`), which stamps each account's `lastManualRefreshAt`. Two people pressing together cannot both pay: the second gets a 429. Posts are stamped before their run too.
- **It skips** accounts that are not tracked, accounts and posts read by hand in the last 15 minutes, and anything **Stopped**. Restarting a Stopped item is a decision about that item, made on its own Refresh now.
- **It does not search for new posts.** Discovery reads up to 20 posts per account and stays with the cron.
- `MAX_TRACKED_ACCOUNTS`, `MAX_REFRESH_PER_RUN` and the monthly post ceiling all apply; past the ceiling only followers are read, and the toast says so.
- The follower half is `readFollowers`, shared with the nightly cron.

### Stopped after repeated failures

**A failed read still costs.** The X profile actor charges per handle requested, and every run carries Apify platform usage on top — so an account that was renamed or deleted used to cost money every night, forever, to report the same failure. (That is the subsystem's own cost model; it was not re-verified against the API, per rule 9d. The Usage dialog's run log shows what each run actually billed.)

So after `MAX_CONSECUTIVE_FAILURES` (**3**, in [`metrics.ts`](../src/lib/growth/metrics.ts)) failed reads in a row, an account or a post is **Stopped**: the schedulers skip it, and every surface marks it with a red **Stopped** badge (a stop glyph, deliberately a different shape from "Read failed"'s alert — both are red, so hue cannot separate them).

- **The streak** is `consecutiveFailures` on `growth-accounts` and `growth-posts`, reset to 0 by any successful read.
- **Only the item's own failures count.** A run that succeeded but left this account/post out increments it; a whole run that fell over (an Apify outage, exhausted credit) does not — counting it would stop the entire roster after three bad nights. The cron keeps the two kinds as separate lists and passes `recordScrapeFailures` an explicit boolean for each.
- **Accounts:** the follower cron and post discovery skip them (`isReadHalted`). They stay on the overview (they are still tracked) and are collected by a **Stopped** filter, which only renders when something is Stopped.
- **Posts:** `nextRefreshFor(postedAt, readAt, streak)` — the one function that sets `nextRefreshAt` — parks a Stopped post on the frozen sentinel, so the refresh queue (ordered by that field) stops reaching it with no new index. `selectPostsForRefresh` also filters them in memory.
- **The way back is always a person.** *Refresh now* (account) or *Refresh now* on a post card is not refused for a Stopped item — clicking it is exactly the decision to spend one more read; a success clears the streak and the item rejoins the schedule, a failure extends it. Stopping and resuming tracking also resets the streak (the PATCH routes, on a real `isActive` flip; a resumed Stopped post is made due immediately). The cooldowns still apply, so "retry until it works" stays bounded.
- **One derivation, one set of words.** `readProblemOf(item)` in `metrics.ts` returns `'stopped' | 'failed' | null` (nothing for an untracked item, Stopped outranks failed), `ReadProblemBadge` renders it, and `STOPPED_SUMMARY` / `STOPPED_HINT` are the only copy. Every card, row, panel header and the home widget goes through them.
- **"Stopped" is reserved for this state.** A post switched off by a person reads **Not refreshing**; an account, **Not tracked** — two different states must not share a word.

**Remove is `isActive: false`, not a delete.** Stopping ends the cost and takes the account off the active roster while keeping every reading, and it is one click to resume. `DELETE` exists but only from the stopped list, behind a confirm that names what it destroys — `recursiveDelete` takes the `series` subtree with it, and the scrapers only ever return *today's* number, so deleted history cannot be re-collected.

**Stopping cascades to the account's posts. Resuming does not.** Stopping is the instruction to stop spending, and an account's posts are a line on the *same* bill — so `PATCH` sets `isActive: false` on every one of them ([`stopPostsForAccount`](../src/lib/services/growthPostsService.ts)) on the true → false edge only, and returns `postsStopped` so the UI can state the number instead of guessing it. It is a batched write over the same `accountId` OR handle union as above, and posts already stopped are skipped — writing `false` over `false` is a billed write that changes nothing (rule 9). The asymmetry is deliberate: resuming an account buys one cheap follower read, while resuming twenty posts would restart twenty billed refreshes nobody asked for, so posts come back one at a time from the account drawer that still lists them. **This is the one cascade — `DELETE` still never touches posts** (see the route comment: their engagement history is exactly as unrecoverable as the follower history).

**Both surfaces that stop an account share one handler** (`handleSetTracking` in `page.tsx`), because what stopping costs is the thing the user is deciding about, and two surfaces stopping an account by different amounts is the drift this subsystem's shared `useTrackPosts` already guards against elsewhere. It is also the third seam between the two independent hooks: the posts payload is refetched only when `postsStopped > 0`.

**Access is one tier.** `checkGrowthAccess(uid)` = `smm-growth-tracking || smm-admin` for reads *and* writes: anyone holding the page may add and remove (confirmed with the user). Page permission, not the admin JWT claim — these routes touch no part of the auth graph.

## The page

**Three tabs — Overview, Posts, Accounts — plus one account in a drawer over whichever is showing.** The tabs are page state, not routes: both hooks already hold their whole payload, so switching costs no Firestore read (rule 9). `view`, `period`, `filter` and `q` are written to the address, so a view can be linked. `?account=<id>` opens that account once and then leaves the address, so a reload does not reopen a drawer that was closed. **Usage** and **Add account** are in the page header on every tab.

Focus stays on the chosen tab, which is the tab pattern's own behaviour; the panel is announced from it. (The page used to move focus to its heading because its views replaced each other.)

**The charts and the Usage dialog are `next/dynamic`.** [`HistoryChart`](../src/components/growth/HistoryChart.tsx) and [`UsageDialog`](../src/components/growth/UsageDialog.tsx) are the only recharts users here. The sparklines are hand-drawn SVG so the overview never loads the library.

### The overview

**One period drives everything on it**: the figures, Signals and the cards. `7d · 30d · 90d · All`, 30 days by default. Beside it is the newest read across the roster, in the viewer's timezone.

**The overview is the active roster; Accounts is everything.** `roster` in `page.tsx` is `accounts.filter(a => a.isActive)`, so the totals always describe what is on screen. The drawer looks its account up in the **whole** list, because it has to keep showing one that was just stopped.

**The four figures** ([`KeyFigures`](../src/components/growth/KeyFigures.tsx)) are followers (with the split by platform beneath, because an X follower and a page follower are not the same unit), change over the period, accounts tracked, and the fastest growing account. They ignore the filter and the search. Only growth qualifies as fastest growing: when every account slipped, it is a dash.

**Each card is on its own scale.** Accounts differ by two orders of magnitude, so no two share an axis. Comparison across accounts is the job of the figures and Signals.

**A failed read is marked on the card.** The last good reading stays in place, so the figure still looks current and the badge is the only thing that says otherwise. An account nobody is tracking never shows one.

**The card opens; its star pins.** A button cannot hold another, so the open target is an `inset-0` overlay under the content and the star sits above it. Pins live on `users/{uid}.pinnedGrowthAccounts` (at most 5, enforced in `/api/user/update`) and feed the [home widget](#the-home-widget).

**The filter is one choice, not two.** All, the platforms, the categories, Stopped. Categories are already platform-shaped, so two controls would mostly produce empty intersections. Only filters that would find something are shown, and a chosen filter that disappears falls back to All. A category's colour is a dot beside its name, never the text or the fill.

**The search narrows the cards only.** It matches the handle anywhere and `platformAccountId` from its start: the id is the one key a renamed account keeps. `/` focuses it.

**Staleness is roster-wide.** One account going private is that account's failure; *nothing* read for 36 hours means the job stopped, which is worth a banner. It is 36 rather than 24 so one late run does not cry wolf.

### Signals

**A signal is derived, never stored.** The Overview filters the changes it has already worked out for its cards; [`src/lib/growth/signals.ts`](../src/lib/growth/signals.ts) holds only the threshold's limits.

- **It follows the page's period**, as in the approved design. (It was fixed at seven days until 2026-12-23, when the period moved to the top of the page and began to drive everything under it.) The band says which period it means.
- **The threshold is a slider on the band, 12% by default.** There is no correct value: 12% is ordinary for a repost farm and extraordinary for a page with 684k followers. It is view state; nothing is written. The band never disappears, because a control whose surface vanishes as you drag it reads as broken.
- **It ignores the filter**: its job is to show something the reader was not already looking at.
- **Only growth counts.** Stopped accounts are not signals. They have their own section under the band, **Cannot be read** ([`UnreadableAccounts`](../src/components/growth/UnreadableAccounts.tsx)), collapsed on every visit and absent when there are none. Each one opens its drawer, where it can be tried again or stopped.
- A card's badge uses the **same** threshold, over the same period, so the two always agree. The cards take it through `useDeferredValue`, or each step of a drag would redraw every sparkline.

### The account drawer

[`AccountDrawer`](../src/components/growth/AccountDrawer.tsx). It is a drawer and not a page so the roster stays behind it.

- **The header holds what is true of the account**: category, **Pin to home**, **Remove / Resume tracking**. The star is repeated here because the overview lists only tracked accounts, so a pinned one that was stopped could not otherwise be unpinned.
- **The refresh line** says when followers were read, when the next read is, what **Refresh now** will read and that it is billed. The price is in the text, not a tooltip, which reaches neither a keyboard nor a glance. It counts the posts still being refreshed, the only ones the server reads.
- **The followers chart has its own window**, `1d · 3d · 7d · 30d · 90d · All`, starting from the page's period and never writing back to it.
- **Posts ignore that window** and always cover the time they have been tracked. A post does almost all of its moving in its first day or two, so follower-sized steps either clipped its rise or drew nothing.
- **Posts are newest first, and nothing re-sorts them.** Engagement is cumulative, so ranking by it lists the oldest posts for ever.
- **A post opens inside its own card**, one at a time, so its neighbours stay in view for comparison and there is never a second drawer.

**An account's posts are matched by `accountId` OR author handle** (`postsOf` in [`useStopTracking.tsx`](../src/components/growth/useStopTracking.tsx)). A post pasted by hand carries no `accountId`, and filing by that alone would hide it from its own author.

**There is no cadence control to offer.** A post's cadence is set by its own age (see [post analytics](#post-analytics)). The one choice is **Find new posts automatically** (`trackPosts`), a separate line on the bill.

### Accounts

[`AccountsTab`](../src/components/growth/AccountsTab.tsx) lists every account: category, followers, last read, the Track posts switch, and **Remove** (which stops tracking and keeps the history; **Delete** is the permanent one). Facebook rows show a dash instead of a switch, because the platform has no such reader; a disabled switch would suggest it could be turned on. `postsWindowSaturated` is a warning beside the switch. Accounts not being tracked are in a second table, with **Resume** and **Delete**.

**Stopping confirms, here and in the drawer, through one dialog** ([`useStopTracking`](../src/components/growth/useStopTracking.tsx)). It says how many posts stop with the account and that the history is kept, and it is not styled as destructive, because nothing is destroyed. Resume needs no confirmation: it costs one nightly read.

The category picker ([`CategorySelect`](../src/components/growth/CategorySelect.tsx)), its save (`useSetCategory`) and the Track posts switch (`useTrackPosts`, which owns the wording about cost) are shared by every place that offers them.

### Shared behaviour

**Gaps are the normal case, and nothing may invent a value for one.** The imported months skip most weekends and a scrape can fail, so the charts connect over gaps, `deltaFor` returns `change: null` (shown as a dash) until there are two readings, and a sparkline with one point draws a dashed line rather than a flat one implying a measurement. A new account reads "First reading tonight".

**A period is N days of *change*, not N readings.** `rangeStart` starts `7d` seven days back, so it holds last week's reading *and* today's. That is what makes `1d` usable at all.

## The historical import

`src/scripts/import-growth-tracking.js` reads the two sheets in the repo root and creates both the twelve account documents and their history. Run `--dry-run` first; it prints a reading count and date span per account.

- **The day columns sit at a different offset in each file.** JULY has `1st` at index 4; AUGUST has an extra carry-over column and puts it at 5. Columns are located by **matching the ordinal strings in row 1**, never by a fixed offset. Column 3 is the row label; column 1 is a sheet-computed `GROWTH` summary and is not data.
- **Facebook rows are `<Name> (Followers)`; Twitter rows are a bare handle** whose value *is* the follower count.
- **`TwinkUniversity` appears twice** — an empty Facebook page row and the real Twitter row. Rows are matched inside their platform section (delimited by the `FACEBOOK` / `INSTAGRAM` / `TWITTER` markers in column 0), not by label alone.
- **Blanks and literal zeros are skipped, never written as 0.** They mean "not recorded"; a zero would draw a cliff to the axis.
- **The Facebook `(Engagement)` rows are not imported.** The Apify actor cannot produce that metric, so the series would stop dead the day automation took over and appear to show engagement collapsing. Followers is the only metric that survives the handover.
- **Idempotent**, and a re-run **never clobbers** an `isActive` flag changed in the UI since — only the history is authoritative. `--wipe` `recursiveDelete`s every account first.
- It carries a **hand-copied mirror of `parseProfileUrl`** (a `.js` script cannot import the TS module). **Keep the two in lockstep.**

Current seed: 453 readings across 12 accounts, 2026-07-03 → 2026-08-31 (Facebook 50 readings each; X 29 each, its section only starting 29 July).

## The roster import

`src/scripts/import-growth-accounts.js` loads `accounts.txt` (repo root) — the managed roster, grouped under `Category:` headings — into `growth-accounts`. Run `--dry-run` first; `--file=<path>` reads a different roster. A heading alone is not enough: an account listed under a category **its platform cannot hold** (a Facebook URL under `Category: TWXNK`) is reported and skipped rather than coerced, because guessing which grouping was meant is how a creator's page ends up filed as general. Its category mirror must stay in lockstep with `BUILT_IN_CATEGORIES` in `category.ts` — and it knows **only the built-ins**: a category created in the app cannot be used as a `Category:` heading until the script learns to read `growth-categories`.

- **The label before the URL is ignored.** It is a hand-typed nickname ("💌 TWINKLOAD"); the handle comes from the URL, which is the only authoritative field on the line. An account is named by its handle and nothing else.
- **It never overwrites tracked data.** An account that already exists gets exactly one field written — `category`, merged. `latest`, `previous`, `isActive`, `trackPosts`, the scrape stamps and the whole `series` subtree are untouched. About a dozen accounts in the file already carry two months of hand-collected history, and the scrapers only ever return *today's* number.
- **It never calls Apify.** The single-add route pays for a validating scrape because a typo would otherwise bill every night forever; ~60 billed profile reads to learn what tonight's cron learns for free is not the same trade. New accounts start with `latest: null` ("First reading tonight"), and a handle that does not resolve surfaces as a `failed` status on the Accounts tab after one night.
- **It refuses to exceed `MAX_TRACKED_ACCOUNTS`** and prints the projected nightly/monthly bill for the accounts in the file before writing anything. Past the breaker the cron scrapes *nothing at all*, so importing anyway would stop the whole job.
- **Idempotent**, and re-running after editing a category in the file is the bulk way to re-file. Duplicate lines pointing at one account are reported; the first listing wins.
- It carries a **hand-copied mirror of `parseProfileUrl`/`growthAccountId`** and of `MAX_TRACKED_ACCOUNTS`/`UNIT_COST`/the category list. **Keep them in lockstep.**

Current roster: 72 accounts — 60 X, 12 Facebook (TWXNK 8, BONUS 9, CREATOR 23, SFW REPOST 20, FACEBOOK 12).

---

## Post analytics

> Individual X post engagement, layered on top of the follower scrape without
> touching it. The follower job keeps its own actors, its own cadence and its own
> cost line; nothing below changes what it does or what it spends.

**The main entry point is a pasted link.** Someone drops an X post URL into the
paste bar — on an account's page, or on the roster-wide Tracked posts view — and
that post is tracked from that moment. The per-account **Track
posts** toggle is the secondary path: it turns on a nightly discovery pass that
finds that account's newest posts and starts tracking them automatically.

### What switching Track posts on actually does

It is **not** limited to posts published after the toggle. Discovery runs a
`from:handle` search and takes the account's **~20 most recent posts, whenever
they were published**, dropping replies and retweets. So the toggle is a one-off
catch-up *plus* an ongoing feed.

- Posts **under 30 days old** join the refresh ladder normally.
- Posts **over 30 days old** are frozen straight after their first refresh — one
  data point, no curve. There is no backfill (see below), so that single figure
  is all that post will ever have from before it was tracked.

**The search fires immediately on the toggle**, not on the next cron run.
`PATCH /api/smm/growth/accounts/[id]` calls the same
`discoverPostsForAccounts` the cron does, so flipping the switch shows posts
within the same interaction instead of appearing to do nothing for up to six
hours — the same reasoning as the account-add route, which also scrapes on the
spot. Three things about that path:

- **The toggle is saved first and is never rolled back by a failed search.** The
  intent is "track this account"; a scraper hiccup must not refuse it, and the
  nightly pass retries on its own. The route reports the outcome so the UI can
  say what actually happened rather than claiming success.
- **The spend breaker still applies.** Over the ceiling, the toggle saves and the
  search is skipped with an explanation.
- **It only fires on `false → true`, and only for an active X account.** Toggling
  an already-opted-in account, or switching off, searches nothing.

`discoverPostsForAccounts` is shared between the cron and this route
deliberately: the result reconciliation, the roster breaker and the saturation
check are each load-bearing, and a second copy would drift on all three. The
caller decides *who* is due; the function decides nothing about scheduling.

### RULE 1 — the tweet actor bills per delivered row

`xquik/x-tweet-scraper`: **$0.15 per 1,000 delivered rows**, no minimum, no start
or query fee, plus Apify platform usage. A post it cannot find is no row and no
charge. `maxItems` caps the **whole run** and `maxItemsPerTarget` caps each search
term; both are always sent, because leaving them empty hands the cap to a default
of the actor's own.

**It needs a paid Apify plan.** On the free plan a run finishes "successfully"
with only a notice and no posts (see RULE 4).

**Why this actor.** It replaced `kaitoeasyapi/twitter-x-data-tweet-scraper-…` on
2026-12-24, which its vendor permanently discontinued (410 Gone, around 19 Dec).
Chosen from the store listings because it is the only candidate with both bulk id
lookup and per-row pricing: `apidojo/tweet-scraper` does not allow single-tweet
lookup, `apidojo/twitter-scraper-lite` charges $0.05 per tweet URL, and
`altimis/scweet` costs about twice as much, plus a start fee. The input and output fields were read
from its documentation, never observed (rule 9d), so the parser probes several
spellings of each.

### RULE 2 — two call shapes, and the difference between them is the design

| Shape | Input | Bills | Job |
|---|---|---|---|
| **Search** | `searchTerms: ["from:handle", …]`, `queryType: "Latest"`, replies and reposts excluded | up to 20 per term | **Discovery** — finding posts that exist |
| **Id lookup** | `tweetIds: [...]` | one per post found | **Refresh** — re-reading known posts |

The load-bearing consequence: **a discovery result is also a full reading.** The
engagement numbers ride inside the same billed row as the post text, so a post
inside an account's newest-20 window must never also be sent to the id batch.
Recording any reading advances `nextRefreshAt`, which is what makes that
automatic — and the cron excludes ids discovery just touched.

### RULE 3 — ask only for what is due, in one run

There is no floor to fill, so every extra id is real money spent on a number
nobody asked for. (The old actor billed at least 20 results, so short batches were
padded with other posts. That padding is gone; do not bring it back.) Still never
one run per post: each run pays its own platform start cost.

### RULE 4 — an empty run is a failed run, not twenty deleted posts

The actor can finish successfully with nothing in it. Read literally, that says
every requested post was deleted, and `MAX_CONSECUTIVE_FAILURES` such runs would
mark the whole roster Stopped. `assertUsable` throws instead, so no post's failure
streak moves and the queue retries next cycle. A single missing post in a run that
returned others is still that post's own failure.

**Every returned item is also reconciled against what was requested** — by id for a
lookup, by author handle for a discovery — and anything unmatched is dropped and
logged, never stored. Nothing on this page may invent a value.

### RULE 5 — the manual sync cooldown is server-side

`lastManualSyncAt` on the post document, enforced in
`POST /api/smm/growth/posts/[tweetId]/sync`, 429 with the remaining wait. A
client-side timer is a suggestion anyone can skip from a devtools console, and
every skip spends money (cross-cutting rule 10).

### RULE 6 — three circuit breakers, because one is not enough

| Breaker | Bounds | Where |
|---|---|---|
| `MAX_TRACKED_POSTS` (300) | the roster | add route **and** discovery creation |
| `MAX_REFRESH_PER_RUN` (200) | one cycle | `selectPostsForRefresh` |
| `MONTHLY_SPEND_CEILING_USD` (15) | **the money** | `growth-spend/{YYYY-MM}`, checked first in every spending path |

The ledger is the only one that catches volume nobody chose: post *volume*, not
post count, drives this bill, and a tracked account going viral passes every
count-based check while multiplying it.

### RULE 7 — the post-link parser stays independent of SMM

`src/lib/growth/postLink.ts` duplicates what `normalizePostLink` in
`src/lib/smm/linkUtils.ts` does. **That duplication is the point** — RULE 0 above
forbids a relationship between the two subsystems, and a shared normalizer is
exactly such a relationship: the SMM one could then never change without
silently re-identifying every tracked post here.

### The refresh ladder

`REFRESH_TIERS` in `postMetrics.ts` — **this ladder is the bill.** Cost is per
reading, so halving an interval doubles the spend for that band.

| Post age | Re-read every | State |
|---|---|---|
| < 24h | 6h | `live` |
| < 3d | 12h | `hourly` |
| < 7d | 24h | `daily` |
| < 30d | 7d | `weekly` |
| ≥ 30d | never | `frozen` |

About **15 readings ≈ $0.002 over a post's whole life.** A frozen post's
`nextRefreshAt` is a year-9999 sentinel, **not `null`** — a null sorts before
every timestamp in Firestore, so it would make frozen posts the first thing every
"what is due?" query returned.

The cron fires every 6 hours but **spends only what the ladder says**: a run with
nothing due makes no scraper call at all. Changing the cron schedule changes
latency, not cost.

### Follower counts from a post payload

Every tweet result carries `author.followers` free, and the refresh cycle runs
four times a day against a profile scrape that runs once. For a tracked X account
with tracked posts, that is the **fresher** number at no additional cost, so
`applyAuthorFollowers` writes it through to `growth-accounts/{id}.latest` and to
that day’s entry in the follower series.

**The profile scrape is NOT replaced, and must not be.** It is the only
guaranteed daily reading — it covers Facebook, X accounts with post tracking off,
accounts that posted nothing, and nights the tweet actor fails. Making it
conditional on post tracking would mean one bad tweet run leaves a permanent hole
in a series that cannot be re-collected, to save $0.028/night. Keep both.

**Within a day, the last write wins.** A day’s recorded figure for such an
account therefore becomes the final refresh of that day rather than the 00:00
profile reading — a fuller day of growth, and internally consistent per account,
which is all a day-over-day delta needs. `previous` still shifts only on a real
day change, exactly as `recordSnapshots` does it.

Three guards, because this writes into the subsystem’s primary dataset:

1. **Only tracked X accounts.** A handle with no `growth-accounts` document is
   skipped — an ad-hoc pasted post from a stranger’s account never creates one.
2. **`FOLLOWER_SANITY_MULTIPLE` (10×).** Deliberately loose: it catches a bad
   parse or a stray row that slipped the handle reconciliation, not real
   growth. An account doubling overnight passes; one reporting ten times or a
   tenth of yesterday did not grow, it broke. A rejected value is logged and
   skipped, and the profile scrape still supplies that day’s number — so the
   failure mode is “no fresher than before”, never a corrupted series.
3. **Every reading is stamped `src`** — `'profile'` or `'post'` — on both `latest`
   and the series day entry. Set at the point each scraper builds its snapshot.
   **This is load-bearing**: Firestore’s `merge` deep-merges maps, so a field one
   path never sets is a field it never clears; without the profile scrape
   stamping `'profile'`, a single post-derived write would leave `src: 'post'` on
   that account forever. Absent on the two months of hand-collected history,
   which predate both feeds.

It is written in a **second batch**, committed after the engagement readings and
wrapped in its own try/catch: those readings are already paid for and must not be
rolled back by a failure on the follower side. It also keeps either batch clear
of the 500-write ceiling however large a refresh cycle grows.

### High-volume accounts

A discovery asks for the newest 20 posts per account, so
an account posting more than ~20/day cannot be fully seen by one daily discovery
— and *silently* missing posts is the problem, not missing them. The cron detects
it (`isWindowSaturated`: a full window whose oldest post is under a day old) and
stamps `postsWindowSaturated` on the account for the Accounts tab to surface. Fix
it per-account; do not raise the cadence for the whole roster.

### Gaps, failures and backfill

Identical to the follower rules, for the same reasons:

- **There is no backfill.** Engagement is only ever readable as its value *now*,
  so a post tracked from day 10 has nothing for days 0–9 and no amount of money
  buys it back. A newly tracked post reads "first reading" rather than showing an
  empty chart.
- **A failed read keeps the previous numbers** and stamps `lastReadStatus:
  'failed'`. A missed reading is a gap, which is true; a zero would draw a cliff
  to the axis and read as engagement collapsing.
- **A metric the scraper omitted is absent, never 0.** X reports `viewCount` and
  `bookmarkCount` inconsistently.
- **A failed post still advances `nextRefreshAt`**, so one deleted post cannot
  pin the batch and be re-requested on every single run.
- **Stop ≠ delete.** `isActive: false` drops a post out of the refresh queue and
  keeps every reading; `DELETE` is permanent and reachable only from the stopped
  list behind a confirm that says so.

### Where tracked posts are read

Two surfaces in the same page and permission: the account drawer, and the Posts tab.

**In the drawer, posts are cards** ([`PostCard`](../src/components/growth/PostCard.tsx)), because a table of five columns does not fit. The author is left out: every post there has the same one.

- **The line is the rate, not the running total** ([`ratePointsFor`](../src/lib/growth/postMetrics.ts), from zero). A total only ever rises, so its line has the same shape on every post, and `Sparkline` scales to its own range, so a post that gained 3 and one that gained 1,600 would look the same. The rate shows whether a post is still moving. It is a rate rather than a raw increase because the ladder's intervals are unequal (6h → 12h → daily → weekly).
- **`Sparkline`'s `zeroBased` exists for exactly this and must not become the default.** On follower counts a zero baseline flattens a good month into a straight line.
- **The line stays grey.** Engagement essentially cannot fall, so a green line would be green on every post, every day.
- **The strip is X's own five metrics** (replies, reposts, likes, views, bookmarks) in fixed columns, so they line up from card to card. A metric X did not report is a dash, never 0. `quotes` is only in the opened card.
- **The opened card adds what each metric gained since it was tracked**, the refresh log, and stop / resume / delete. It has no chart: the log states every moment a number was taken, and a recharts instance per open card is what the hand-drawn sparklines avoid.

[`PostDetail`](../src/components/growth/PostDetail.tsx) is that detail, shared with [`PostDrawer`](../src/components/growth/PostDrawer.tsx), which adds the author, the metric choice and the chart. It is mounted only while open, because it holds a clock: a list of twenty posts runs one timer, not twenty.

**The Posts tab** ([`PostsTab`](../src/components/growth/PostsTab.tsx)) is the only home of a pasted post whose author is not a tracked account.

- **Pasting a link is a permanent bar, not a dialog.** The add runs a live scraper call, so it takes 10–30 seconds and says so. A link the actor cannot resolve writes nothing.
- **It lists only what is being refreshed.** Every column describes movement. A stopped post keeps its readings and stays in its account's drawer, which lists posts in every state and is where one is resumed.
- **Posts are grouped by account**, one `<tbody>` each under a `scope="colgroup"` heading. The sort applies inside each group and between groups, which are ordered by their best row. A value that was never measured sinks in both directions: it is unknown, not the worst.
- **One metric choice** sets the number, the rate and the trend columns together.
- **The month's cost is on the same line as the next refresh**, because whoever turns tracking on should see the price.

**How it feels live without inventing anything.** Readings land every 6, 12 or 24 hours, so nothing here can claim to be current. Exactly two things move, and both are true: the **countdown** to the next reading (`RefreshCountdown`; the server already committed to that time), and a number moving from one **measured** reading to the next when a refresh lands (`AnimatedCount`).

**Permanently banned: extrapolating a counter forward from a rate.** Engagement slows sharply, so the projection overshoots, the next real reading looks like lost data, and a screenshot of an invented number cannot be told from a measured one.

**Both write to the DOM, not to React state.** A `setState` every second is CLAUDE.md's navigation known issue 2. `useSlowNow`, the one that *is* state, for relative times, runs at 30 seconds.

## The home widget

[`GrowthHomeWidget`](../src/components/growth/GrowthHomeWidget.tsx) shows the accounts a person starred, in Home's side column under Pinned resources. It mounts only for holders of `GROWTH_PAGE_IDS` — the same list `checkGrowthAccess` uses, so it never renders for someone the API refuses.

- **Pinning.** The star on each overview card (revealed on hover/focus, Action Blue while pinned) and **Pin to home** in the account drawer's header — the latter because the overview lists only *tracked* accounts, so a pinned account whose tracking is stopped would otherwise have nowhere to be unpinned from. At most 5, checked in the hook for the toast and enforced in `/api/user/update` (distinct, well-formed ids via `isGrowthAccountId`). The page owns the only instance of `usePinnedGrowthAccounts`; cards and panel get its state as props. The hook content-compares the server list (presence rewrites the user doc every ten minutes) and keeps `togglePin` stable, so a star click re-renders one card, not the grid. Pins whose account has been **deleted** are pruned silently when the page loads, or they would hold a slot forever.
- **What a row is.** `AccountCard` compressed, not redesigned: identity with its read badge, the follower figure with its 30-day change, a 24px sparkline on the account's own scale. No category line, no range picker — **one fixed window, 30 days** (the page's default), stated in the header. Rows sit on the overlay's list-item step inside the widget card, never a card inside a card.
- **Clicking a row** follows a `<Link prefetch={false}>` to `/smm-portal/growth-tracking?account=<id>`. The page seeds `openAccountId` from that param in its state initialiser (no `useSearchParams`, no Suspense boundary; no hydration risk, because the panel only opens once the roster has loaded) and strips it from the URL.
- **Data.** `GET /api/smm/growth/pinned?ids=…` reads only the pinned documents and their series (two `getAll`s, in parallel) and ships each account's last 30 days projected to the follower count. The ids are in the URL so it can be browser-cached: `private, max-age=900` + `Vary: Authorization` — fifteen minutes, the manual-refresh cooldown, bounds how long a Refresh now takes to show. The fetch is keyed on the pin ids as a string, never on the user-doc snapshot (rule 9i).
- **States.** The first load holds the boot screen (`home-growth`, see [boot-loading-screen.md](boot-loading-screen.md)); a pin added later shows a row-height skeleton while the other rows stay. No pins is one quiet line linking to the page. A failed load says so with Try again — as the whole body when nothing is on screen, or as a line under the rows that did load. Each row's accessible name is one sentence ("@handle, 12,340 followers, up 210 in 30 days, stopped after 3 failed reads") rather than the row's text run together.

## Usage & real cost — what Apify actually billed

> Every figure above this line is an **estimate**. This section is the measured
> one. Both exist on purpose, and confusing them is the mistake this feature was
> built to end.

### Why the estimate was never the bill

`growth-spend/{YYYY-MM}` counts billed results and multiplies by
`UNIT_COST_PER_RESULT`. That number was wrong in three structural ways, none of
them fixable by correcting the arithmetic:

1. **It only counted the tweet actor.** The nightly Facebook and X profile
   scrapes — the larger half of the bill — were never recorded at all, so the
   figure on Tracked posts was a fraction of a fraction.
2. **The unit price was a guess.** It was read off a store page. The store
   page and the invoice do not have to agree, and nothing inside our own code
   could tell.
3. **Apify does not only bill per result.** Platform usage rides on the same run
   — compute units, dataset writes, data transfer, proxy. Two runs returning
   twenty rows each cost different amounts if one of them ground for four
   minutes.

So the estimate was replaced rather than repaired. It is still written, and still
what the breaker falls back on, because it is the only figure that exists the
*instant* a call is made — the measured one arrives minutes later.

### The ground truth is the run list

[`apifyUsageService.ts`](../src/lib/services/apifyUsageService.ts) reads three
endpoints, **all of them free account metadata**:

| Endpoint | Gives |
|---|---|
| `GET /v2/actor-runs` | one row per run, with the real `usageTotalUsd` — per-call granularity, bucketable by calendar month |
| `GET /v2/users/me/usage/monthly` | Apify's own **billing-cycle** total, for context |
| `GET /v2/acts/{actId}` | the `username/name` behind a run's opaque `actId` |

The run list is the report; the monthly endpoint is only context. **They are
different windows and the UI says so** rather than reconciling them: a billing
cycle need not start on the 1st, and a gap between the two is itself information
— it means runs are being started by something other than this app.

### RULE 8 — this does not weaken rule 9d

Cross-cutting rule 9d bans calling the Apify API by hand, and it is unchanged.
What it protects against is **actor runs**, which bill per result. Everything
this module calls is metadata and is free and unmetered. Two consequences:

- **Never add a call to this module that starts a run.** It is the one module in
  the subsystem that talks to Apify without spending anything, and that property
  is why it is allowed to be called from a cron and from a dialog's Retry
  without a cooldown.
- **It is still not a licence to `curl` `api.apify.com` yourself.** Use the
  actor pages and the API reference, or ask the user.

### Where the numbers surface

- **Usage**, in the page header ([`UsageDialog.tsx`](../src/components/growth/UsageDialog.tsx)):
  a wide centred dialog, month-stepped. Three tiles (billed, runs, against last
  month), Apify's cycle line, a chart of spend per day, the per-actor
  breakdown, and a log of the last 60 individual runs with a cost on each.
- **The month-on-month tile compares like for like.** `comparison.toDateUsd` is
  last month summed *only as far into it as we have got into this one*, and that
  is what the percentage is against; `comparison.totalUsd` (last month complete)
  is shown beside it as the record. Seventeen days of September set against all
  of August reads as a 45% saving nobody made, and a cost surface that cries
  wolf once is never read again. It is computed at sync time from the previous
  month's stored snapshot — one document read, no API call — and is `null` when
  no such snapshot exists, which renders as "no record of last month yet" rather
  than as growth from zero.
- **The Posts tab** shows `actualUsd` when it has been synced and falls back to
  the figure marked **estimated**. The bare unlabelled figure is what let a
  guess be read as the bill.

Three details are load-bearing:

- **The month picker is UTC, and is deliberately not `components/filters/MonthPicker`.**
  That control looks identical and steps months in `Africa/Harare` because a
  salary day does (rule 9f). Runs are bucketed by UTC day, so a picker two hours
  out from the aggregation is a bug that appears once a month at the worst
  moment.
- **Nothing is projected.** A month in progress reads as what it has cost *so
  far*, never extrapolated. This is the surface that replaced a made-up number;
  it must not introduce a different one.
- **A run still going counts as a run at $0**, not as a dropped row, so the run
  count matches the log. Its cost lands on the next sync — which is why a month
  is re-synced rather than frozen the first time it is read.

### The breaker now measures money, not predictions

`ledgerSpendUsd()` is `Math.max(estimate, actualUsd)`, and the ceiling is checked
against that. Neither figure alone is safe: the estimate **under-counts** (it
prices results and ignores the platform usage on the same run), and the measured
one **lags** (it is written by a background sync, so a burst of calls reads as
free until the next one). Taking the larger means neither blind spot passes
spending through.

`actualUsd` is the **tweet actor alone**, because that is what the post-tracking
ceiling governs; `actualTotalUsd` is every actor, because that is what a person
means by "what are we paying". Charging the follower scrape against the post
ceiling would trip a breaker over spending it does not control.

### When it syncs

- Both crons call `syncApifyUsageQuietly()` after their work — free, and
  **non-fatal by construction**: the money is already spent by that point, so a
  failed reconciliation must not turn a successful cycle into a 500 the cron
  retries.
- The route serves a stored snapshot for 15 minutes; `refresh=1` (the dialog's Retry
  after a failed load) forces a live read.
- A live read that fails falls back to the stored snapshot **with the reason
  shown on screen**. A cost dialog that cannot open because Apify blinked is
  worse than a figure labelled with when it was taken.

### Deployment notes

- **`0 */6 * * *` is a third Vercel cron.** The Hobby plan allows two, daily
  only. On Hobby this must become `0 0 * * *` (a one-line change) — the ladder is
  driven by `nextRefreshAt`, not by the schedule, so it degrades to daily
  readings rather than breaking.
- Firestore **rules** (`growth-posts`, `growth-spend`, both denied) and
  **indexes** (one composite on `isActive`+`nextRefreshAt`, plus field exemptions
  for every map/array/free-text field) both changed — see the deploy commands in
  cross-cutting rule 1.
- **`growth-accounts.lastManualRefreshAt` added a field exemption** when the
  manual account refresh shipped. Nothing queries it (rule 9), so it is
  `"indexes": []` like the other non-queried fields on that collection.
  `firebase deploy --only firestore:indexes`.
- **Usage tracking changed rules and indexes.** `apify-usage` and `apify-actors`
  are both denied to clients (the usage document holds spend for the whole Apify
  account), and every field on them — plus the three new `growth-spend.actual*`
  fields — is exempted, since nothing queries either collection by anything but
  document id. `firebase deploy --only firestore:rules,firestore:indexes`.
- **Categories, Stopped and pins (2026-09-30) changed rules and indexes.** `growth-categories` is denied to clients; every field on it, `growth-accounts.consecutiveFailures`, `growth-posts.consecutiveFailures` and `users.pinnedGrowthAccounts` are index-exempt. `firebase deploy --only firestore:rules,firestore:indexes`.
- **No new env var.** `APIFY_API_KEY` already had to be set; the usage endpoints
  authenticate with the same token, sent as a `Bearer` header rather than a
  query parameter so it never lands in a log line or an error message.
