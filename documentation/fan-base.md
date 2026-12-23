# Fan Base (fan registry, fan directory, fan report, wizard fan picker)

> One fan across every creator, bridging **sales** (Infloww, BuddyX, OnlyMonster) with the **custom-request** pipeline. A fan has one name everywhere, set by hand or learned from their customs.

## Dependencies / Interacting Files

| File | Role |
|---|---|
| `src/lib/fans/fanIdentity.ts` | Client-safe core: `parseProfileLink`, `fanKeyOf`, `pickCustomsName`, `resolveFanName`, `customMoney`. Unit-tested in `tests/salary-engine/fanIdentity.test.ts` |
| `src/lib/services/fanRegistryService.ts` | Registry **writes**: `resolveFanKeyForLink`, `refreshFanCustoms`, `setManualFanName`, `linkHandleFan`, `resolvedFanNames`, and the name write-through |
| `src/lib/services/fanBaseService.ts` | Registry **reads**: `getFanDirectory`, `lookupFans`, `getFanReport`, `canViewFan` |
| API | `GET /api/fans` (directory) · `GET /api/fans/lookup` (wizard) · `GET /api/fans/[fanKey]` (report) · `PUT /api/fans/[fanKey]/name` · `POST /api/fans/[fanKey]/link` |
| UI | `ca-portal/fan-analytics` (Insights / **All fans** tabs) · `ca-portal/fan-analytics/[fanKey]` (`FanReportView.tsx`) · `components/fans/FanDirectory.tsx` · `components/fans/FanField.tsx` (v2.0 pages) and `FanPicker.tsx` (unfinished pages), both on `fanPick.ts` |
| Writers that call `refreshFanCustoms` | `POST /api/campaign-tracking/create`, `PATCH` + `DELETE /api/campaign-tracking/[id]` |

## Identity — the fan key

- **A fan is one user on one platform, across every creator.** An OnlyFans fan is keyed by their numeric OnlyFans id (the `fanId` on every synced sale).
- A fan known only from a custom whose profile link carries a **handle** (`onlyfans.com/somehandle`) gets a provisional key **`h_<handle>`**. Numeric ids never start with `h`, so the spaces cannot collide.
- Profile links look like `onlyfans.com/u598208266?rec=123456789`. **`rec` is a referral code (whoever shared the link), never the fan** — it is ignored. Measured on 2026-10-13: 60% of customs carry a `/u<id>` link, 32% a handle, 8% are Fansly/empty/junk.
- **Other platforms (since 2026-12-14).** A Fansly fan is **`fansly_<username>`** (`fansly.com/<username>`, `fans.ly/<username>`, `@username`), a JustFor.Fans fan **`jff_<username>`** (`justfor.fans/<username>`). Same `fans` registry, not a collection per platform: every registry behaviour — customs rollup, name resolution, manual rename, directory, report — applies unchanged, and the prefixes keep the identity spaces disjoint (the same username on OnlyFans and Fansly is two fans). The entry carries `platform` (informational; the key prefix is the truth, `fanKeyPlatform`). They are **customs-only fans**: no sales, no `creator-fans` rollups, no synced names, no write-through, never "unmatched", never linkable. An account on platform `other` has no fan identity (`fanKey: null`).
- **The platform comes from the custom's account** (`campaign-tracking.accountPlatform`, [campaign-tracking.md](campaign-tracking.md#accounts-the-entry-is-the-creators-the-fan-is-the-accounts)). `parseFanLink(raw, bareAs)`: a URL names its own platform by host; a bare value is read on the account's platform (OnlyFans: id / `u<id>` / `@handle`; others: `@username` only — a bare word is a name search). `fanKeyForAccount` refuses a link to a different platform than the account. Use `onlyFansIdOf(key)` — never "not an `h_` key" — wherever a key is about to be joined to sales or rollups.
- Before 2026-12-14, 8 entries carried a Fansly/JFF link with `fanKey: null` (6 on Leo, 1 on Cole Bentley (JFF), 1 on Noah Ryder (Fansly)). `scripts/backfill-fan-platform-accounts.js` re-keyed them and set their account on 2026-12-14 (dry run by default, `--commit` writes, idempotent; delete it once no longer needed). It also lists any entry whose link mentions Fansly/JFF but can't be read — there were none.
- **Linking** (`POST /api/fans/[fanKey]/link`, `ca-admin` only): re-keys every custom of the `h_` fan to the id, moves a manual name across if the id has none, and keeps the `h_` entry as an alias (`mergedInto`) so a later custom pasted with the handle link lands on the id. The report follows `{ movedTo }` with a redirect.

## The registry — `fans/{fanKey}` (`FAN_REGISTRY`; moved from `buddyx-fan-names` on 2026-12-01)

Three owners, one document, disjoint fields (`FanRegistryDocument`):

| Owner | Fields |
|---|---|
| The OnlyMonster `links` stage (`source: 'onlyfans-link'`, plus `username`); before it the BuddyX link sync (**retired 2026-11-13** — existing synced names stay) and, until 2026-10-18, the Infloww import | `name`, `source`, `username`, `lastSeenAt` — written with `merge: true`; a wholesale `set` would wipe staff's name |
| Staff | `manualName`, `manualNameBy`, `manualNameByName`, `manualNameAt` |
| The fan's customs | `customsName`, `customsNameVotes`, `customsCount`, `customsByType`, `customsOutstanding{Count,Amount}`, `customsAbandonedCount`, `customsRejectedCount`, `customsCreatorIds`, `lastCustomAt` |

**Name resolution** (`resolveFanName`): manual → customs → synced (OnlyMonster link users; historically BuddyX link / Infloww) → none (the id renders, never "Unknown"). Labels: *Set manually*, *From customs*, *From OnlyFans*, *From BuddyX*, *From Infloww*.

- **Customs name** (`pickCustomsName`): the name most used across the fan's customs, case-insensitive, in its most recent spelling; a tie (including "nothing repeats") goes to the most recent.
- **A manual name sticks** — nothing automatic replaces it until someone presses *Revert*, which restores the automatic name.

**Names are written through, not resolved on read.** A rename/customs change updates `ca-sales.fanName` (every sale of that fan; cleared when no name is left) and `creator-fans.displayName`/`displayNameSource`/`salesName` (`summariseFan` maps those onto `resolveFanName`; `salesName` follows so a reverted manual name cannot survive in it). One query per collection for one fan; reads on ledgers stay free. The BuddyX sales sync stamps new sales via `resolvedFanNames`. Dispute snapshots keep the name they were filed with.

`refreshFanCustoms(keys)` runs on every custom create, on a PATCH that actually **changes** `fanName`/`profileLink`/amounts/`status`/`isArchived` (old **and** new key), and on delete — through `refreshFanCustomsQuietly` inside Next's `after()`, so it adds no latency and never fails the custom request (a failure is logged; the next edit recomputes). A fan picked in the wizard straight after a create may therefore show its previous rollup for a moment.

**One cache, owned by the registry.** `readCustomsFans()` (every entry with `customsCount > 0`) is cached 60s per instance in `fanRegistryService` and dropped by its own writers — routes never invalidate anything. Other instances, and `readFans`' 60s rollup cache, can lag up to a minute.

## Synced names — OnlyMonster link users

**OnlyMonster's API names a fan in one place only**: the users of a creator's tracking and trial links (`fan.name`, `fan.username`). Transactions, chargebacks and subscriptions carry the bare id, and there is no lookup by id, so **a fan who did not arrive through a link never gets a synced name**. They are named by hand or from their customs, as before. Chats would carry names but are off-limits (reading one marks it read on OnlyFans — CLAUDE.md rule 9l).

- The `links` stage ([onlymonster.md](onlymonster.md#stages)) passes each name through `syncedFanName`, which drops blanks, the id itself and OnlyFans' default `u<digits>`. It then calls `applySyncedFanNames`.
- **Writes only on change. The newest sighting wins** (`lastSeenAt`), so a fan seen on two creators' links does not flip-flop between runs.
- **Written through, unlike BuddyX's synced names.** The write-through covers:
  - `creator-fans.name`/`nameSource` on every rollup of the fan. The wizard's `FanPicker` and Fan Analytics read these.
  - `ca-sales.fanName` and `creator-fans.salesName`, but only where the *resolved* name moved. A manual or customs name still wins, and its sales are left alone.
  - Batched as `fanId in [30]` queries, so the cost is the matched rows.
- **A new `creator-fans` doc is seeded from the registry** (`rollupNameSeeds` in `rollupCreatorFans`). That way a fan named before their first purchase with a creator is not born nameless.
- **Lists read the rollup; the report reads the registry.** Fan Analytics and All fans take the name from `creator-fans` (`summariseFan`). The fan report resolves it from the registry. So a rollup without the name shows the id on the lists while the report shows the name. The OnlyMonster rollup created every doc without a name, and the write-through only fires when a name *changes*. As a result, on 2026-12-01, 21,797 of 21,799 rollups had no name. `scripts/backfill-fan-rollup-names.js` repairs them: it runs as a dry run by default, `--commit` writes, it is idempotent and prints totals only. The seeding above covers every rollup created after that.
- `username` is stored for the handle → id suggestion feed (plan §8). That feed is not built yet.

## Money on customs (`customMoney`)

- **Outstanding** — a live custom (not archived, not rejected; for campaigns, not `isArchived`) paid below its total.
- **Abandoned** — archived without being paid in full. Archiving rewrites the figures (a custom's total drops to what was paid; a campaign's paid rises to the total), so `PATCH` now stamps **`originalTotalAmount`** (custom requests) / **`originalAmountPaid`** (campaigns) on archive and clears it on unarchive. A custom request archived before this counts as abandoned with an **unknown** amount; a campaign archived before it counts as paid (what campaign archiving meant).
- **Rejected** — counted separately.
- **Collected** — what the fan actually paid: `amountPaid`, except an archived campaign with `originalAmountPaid` kept, where archiving raised `amountPaid` to the total. The report's customs strip shows the sum as **Lifetime value** beside Unpaid and Abandoned, and each order row's "paid" figure uses it.

## Scope & permissions

- Directory and report: `ca-fan-analytics` (`analyticsAccess`). Agent → creators rostered this month (sales, subscriptions, customs filtered to them); `ca-admin` → all. The report **404s** a fan with nothing in scope, exactly as a missing fan.
- Rename: anyone who can see the fan (`canViewFan` re-checked server-side).
- Link handle → id: `ca-admin` only (it re-keys customs and could merge two people).
- Wizard lookup: `ca-custom-requests` / `ca-campaigns` / `creators-custom-requests` — the people who already read every custom. Scoped to the chosen **account and its platform** (`?creatorId&accountId&platform`; no platform = OnlyFans, for old renderers). A pasted link/id is looked up directly (only on that platform); a name searches the account's sales fans (OnlyFans only) plus every fan of that platform with customs.

## The wizard rule — every new fan gets a name

All three create wizards (CA custom requests, CA campaigns, Creator Portal custom requests) use `FanField` (or `FanPicker` until their page is rebuilt), on the platform of the account chosen in the step before it (`CustomAccountField`; a pick made on one platform is dropped when the account moves to another): search the fan base first; a fan with a name prefills the name field; a fan without one leaves it empty and **Next stays disabled until a name is typed** (`isFanPickComplete`). "Add a new fan" asks for a profile link and a required name, and offers *Use this fan* when the pasted link is already in the fan base. The server re-derives `fanKey` from the link — never trusts the client — and refuses a blank name.

## Firestore

- `campaign-tracking.fanKey` — queried by equality (auto single-field index). `originalTotalAmount` / `originalAmountPaid` index-exempt.
- `fans` (and the archived `buddyx-fan-names`) — every new field index-exempt, including `source`/`username`/`lastSeenAt`/`platform`, **except `customsCount`** (`where customsCount > 0` lists fans with customs).
- `creator-fans.displayName` / `displayNameSource` — index-exempt (`buddyx-fans` is archived and no longer written).
- No rules change: the registry is server-only, `campaign-tracking` is server-written.

## Gotchas

- The edit dialogs on the customs pages still take free-text name/link — the server re-keys from the link on save.
- **BuddyX's and Infloww's synced names were never written through.** Those syncs wrote `name`/`source` directly. OnlyMonster link-user names *are* written through, batched (see [Synced names](#synced-names--onlymonster-link-users)), so the per-fan query cost that kept the old ones out does not apply.
- `FanLabel` links to the report only when the caller passes `linkToReport` (computed once per table from `usePermissions().canAccess('/ca-portal/fan-analytics')`).
