# OnlyMonster

OnlyMonster is Bluu's source of OnlyFans data; it replaced BuddyX, which is retired ([buddyx.md](buddyx.md)). **The migration plan of record is `onlymonster-migration.md` (removed; in git history before `8700dbc`)**: decisions D1–D15, proposals P1–P7, invariants, phases and gates. This spoke documents **what is built**. It grows phase by phase, and each phase updates it in the same change.

**Status (2026-11-13): Phases 1–5 and 7 are built, and Phase 6 has removed BuddyX's code.** The cutover is set (`ONLYMONSTER_CUTOVER_AT`, 2026-11-06 01:00 SAST). BuddyX's rows before it are frozen pay history. **`config.salesWriteEnabled` was switched on 2026-11-13**: OnlyMonster writes `ca-sales/om-*` for every sale after the cutover, and the shadow rows remain as evidence. The analytics surfaces always read OnlyMonster. See [Switches](#switches) and [What is gated](#what-is-gated-and-on-what).

API spec: [`OnlyMonsterAPI.md`](OnlyMonsterAPI.md) (om-api-service v0.77.0). Webhooks ([`OnlyMonsterWebhooks.md`](OnlyMonsterWebhooks.md)) are not used (D14).

---

## Rules

1. **The API is called only through [`src/lib/onlymonster/client.ts`](../src/lib/onlymonster/client.ts), only from a sync, and GET only.** The client has no non-GET request and a path allowlist. **No chat endpoint is reachable**: reading a chat through the API marks it read on OnlyFans, exactly as if the creator had opened it. No `/proxy/` endpoint either; the statements permission those need can also create payouts. Pages read Firestore, never the API (CLAUDE.md rule 9l).
2. **Don't call the API by hand to explore.** Use the spec, the Phase 0 findings in the plan (§11), or [`scripts/onlymonster-probe.js`](../src/scripts/onlymonster-probe.js). The probe is GET-only, allowlisted, budgeted (150 calls) and hashes fan ids. The user authorised running it on 2026-11-11.
3. **Attribution is the shift schedule, never OnlyMonster.** OnlyMonster's `/users/metrics` revenue is display-only and admin-only (D13). Members feed activity analytics, never pay.
4. **Accounts map only to Bluu accounts on OnlyFans.** See [Identity mapping](#identity-mapping).

## Shape

```
 Vercel Cron 05:01 / 13:01 / 21:01 UTC ──► /api/cron/onlymonster-sync ──► runOnlyMonsterSync()
                                           lease (onlymonster-meta/lock, 6 min)
                                           stages in order (Phase 1: directory)
                                           run log (onlymonster-sync-runs, TTL 90 d) → incident alert
                                             │
                               src/lib/onlymonster/client.ts  (GET only, allowlisted, token buckets)
```

| File | Role |
|---|---|
| `lib/onlymonster/client.ts` | `server-only`. `omGet`, `omPaginateCursor` (the cursor field is `nextCursor` on `/accounts` and `cursor` on `/transactions` / `/chargebacks`), `omPaginateOffset` (`/members` ≤ 50, `/users/metrics` ≤ 100). `x-om-auth-token`. 429 → `Retry-After` (×3), 5xx/network (×2). Counts requests. |
| `lib/onlymonster/rateLimit.ts` | Token bucket at 25/s, plus one per endpoint shape at 15/s (`mass-messages` 5/s). |
| `lib/onlymonster/errors.ts` | `OnlyMonsterError`. **Fatal** (alerts and stops the run): key missing, 401, 403 `API_KEY_PERMISSION_DENIED` (the alert names the permission). |
| `lib/onlymonster/types.ts` | Wire types. `normaliseId` makes every id a string. A Fansly `platform_account_id` exceeds 2^53, so never pass it through `Number()`. |
| `lib/onlymonster/classify.ts` | Pure. `type` → `subscription · renewal · tip · message · post · stream · other`; exact match only, unknown → `other`. `payKindOf`: only `tip` and `message` can reach pay (D3). `statusClassOf`: `done` settled, `loading` held (the ~7-day payout hold), `pending_return`, else `unknown`. `netOf`: `round2(gross × 0.8)` **per transaction** (V3). |
| `lib/onlymonster/mapping.ts` | Pure identity resolution (below). |
| `lib/onlymonster/constants.ts` | Stages, schedule, lease, budget, collection names. Client-safe. |
| `services/onlymonsterMappingService.ts` | The `directory` stage and manual links. |
| `services/onlymonsterSyncService.ts` | Orchestrator, freshness, run log, incident. |

## Stages

| Stage | Phase | What it does |
|---|---|---|
| `directory` | 1 | `/accounts?withExpiredSubscriptions=true` + `/members` → `onlymonster-accounts`, `onlymonster-members`. 2–3 calls. |
| `transactions` | 2 | `/transactions` + `/chargebacks` per mapped OnlyFans account over the **whole payroll window** → `of-transaction-days`, `of-chargebacks`. Vanishing only on a complete window; chargebacks attach on a unique match. |
| `subscriptions` | 2 | `/subscriptions`, same window → `of-subscription-days` (includes free trials). |
| `massMessages` | 2 | `/mass-messages`, back 7 days (the backfill walks all history) → `of-mass-messages`. |
| `metrics` | 2/5 | `/users/metrics` for today + yesterday: team (`chatter-days`) and per account-day (`account-activity-days`). From 2026-11-01 only. |
| `rollups` | 2/5 | Firestore only. `account-days` for every touched account-day, recomputed from scratch; `creator-fans` for touched months (digest in `creator-fan-months`). |
| `derive` | 3/4 | Firestore only. The pay derivation (`payPlan.ts`) → `ca-sales-shadow`, or `ca-sales` after the cutover with writes on. |
| `links` | 8 | `/tracking-link-users` + `/trial-link-users` per mapped account, **incremental** on `collected_from` (watermark per account and kind in `onlymonster-meta/linkUsers`, re-read with a 1 h overlap, saved after each account; the first run walks all history) → the fan registry's synced name (`source: 'onlyfans-link'`), written through to `creator-fans.name` and `ca-sales.fanName` ([fan-base.md](fan-base.md#synced-names--onlymonster-link-users)). The **only** fan names OnlyMonster's API has. Runs **after `derive`**, so a first full-history walk never delays pay; a sale derived blank is renamed in the same run by the write-through. No account starts in the last 60 s of the budget. Counts: `links.named`, `links.rollupsUpdated`, `links.salesUpdated`, `links.unnamed`. [`onlymonsterLinkUsersService.ts`](../src/lib/services/onlymonsterLinkUsersService.ts). |
| `reconcile` | 2 | 21:01 run only. `/overview-metrics` net + gross per account per open month, Harare bounds → `account-reconciliation`. |
| `balances` | 7 | 21:01 run only, and only with `ONLYMONSTER_STATEMENTS_KEY`. Read-only payout balances → `account-balances`. |

Each stage is in `ONLYMONSTER_STAGES` with a branch in `runStage`, an exhaustive switch, so a stage with no runner fails to compile.

**Time budget and continuation (D21).** 240 s. A stage that runs out of budget throws `BudgetExceeded`. It and the stages after it (always including `rollups`) are saved as `onlymonster-meta/state.pendingStages`, **together with the touched account-days (`pendingTouched`)**. Without those, the continuation's rollup would have nothing to recompute, and later runs would find the buckets unchanged and never touch them again. `/api/cron/onlymonster-continue` runs every ten minutes: it resumes pending stages, then advances the **backfill**, and when there is nothing to do it costs one `getAll` of two docs and returns `idle`.

**Backfill (D9).** An ordered job list stored in `onlymonster-meta/backfill` (`jobs`, `next`, `done`), built once after the first successful directory run: each mapped account's ledger + subscriptions month by month from 2025-10-04 to the payroll window, its whole mass-message history, and activity days from 2026-11-01. It writes the account ledger and rollups only, never `ca-sales`.
- **Resumable per job:** each job is followed by its rollup and by saving `next`, and no job starts in the last 60 s of the budget, so a tick is never killed before it saves.
- **Failing jobs:** a job that fails is retried on the next tick and skipped after three attempts (`failures`, `skipped`). These are warnings, never an alert.
- **New accounts:** each scheduled run appends jobs for accounts mapped since the list was built.
- **Progress** shows on CA Admin → Sales → OnlyMonster mapping, to the admin claim (it sits beside the per-creator revenue reconciliation).

**Not configured is not failing.** Until `ONLYMONSTER_API_KEY` is set, a run returns `skipped: not-configured`, writes nothing and alerts nobody.

## Identity mapping

**Account → creator or sub-account** ([`mapping.ts`](../src/lib/onlymonster/mapping.ts)). The decisions are from 2026-11-11.

- **By handle (`OFID`, folded), against Bluu accounts with `platform: 'onlyfans'` only.** A creator's handle is often the same on every platform: Noah Ryder's Fansly sub-account carries `@itsnoahryder` too. Without the filter, his OnlyFans account matched two Bluu accounts and therefore mapped to nobody. The `platform` field is set on [creators and sub-accounts](ca-salary.md#sub-accounts-are-peers-and-cost-the-engine-nothing). A Bluu account with **no** platform is never a candidate, because that would be a guess.
- A handle two OnlyFans accounts claim maps to nobody. An admin's manual link wins and survives every sync (admin claim), and its target must be an OnlyFans Bluu account.
- **OnlyMonster accounts with no Bluu match are ignored for now.** Their doc is written with `match: 'none'`, so a later link works. No alert, no attention entry, and later stages skip them.
- Fansly accounts are recorded (`platform: 'fansly'`) and never matched or synced.
- The numeric `platformAccountId` is stored on every account doc; later stages key on it.

**Member → user** by email, with the login fold (`normalizeEmail`). An address two users share maps to nobody, and a manual link wins.

**Suspect empties.** An empty `/accounts` or `/members` list while stored docs exist keeps the stored mapping and records a run warning. The Phase 0 probe once got 0 members, then 9.

A doc OnlyMonster stops listing is kept with `listed: false`.

**UI:** CA Admin → Sales → **OnlyMonster mapping** ([`OnlyMonsterMappingSection`](../src/components/ca-admin/OnlyMonsterMappingSection.tsx), served by `GET/PATCH /api/admin/onlymonster/mapping`; GET needs `ca-admin`, PATCH the admin claim). It shows the passive [`DataFreshness`](../src/components/onlymonster/DataFreshness.tsx) label: *"Updated 13:01 · next 21:01"*, with **no refresh button** (D10).

The delete cascade clears manual member links to a deleted user (`clearManualMemberLinksForUser`, rule 6).

## Collections

All Admin SDK only (`allow read, write: if false`, `firestore.rules` §31a).

| Collection | Doc id | Notes |
|---|---|---|
| `onlymonster-meta` | `state`, `lock`, `backfill`, `linkUsers` | `state.stages.{stage}.{lastSuccessAt,lastAttemptAt,lastError}`, `runFailures`, `lastRunOk`. `lock` is the lease. |
| `onlymonster-sync-runs` | auto | One per run. `expireAt` is a **TTL** field (90 days), declared in `firestore.indexes.json`. `errors`, `warnings`, `counts` and `stages` are index-exempt. |
| `onlymonster-accounts` | OnlyMonster account id | `OnlyMonsterAccountDocument`. Names and labels are index-exempt. |
| `onlymonster-members` | OnlyMonster member id | `OnlyMonsterMemberDocument`. `manualUid` stays indexed (the delete cascade queries it). |
| `of-transaction-days` | `{platformAccountId}_{day}` | The account ledger (`txs` index-exempt). |
| `of-chargebacks` | chargeback id | `matchState`, `matchedTxId`; indexes `(platformAccountId, chargebackAt)`, `(creatorId, day)`. |
| `of-subscription-days` | `{platformAccountId}_{day}` | `subs` index-exempt. |
| `of-mass-messages` | mass message id | Index `(creatorId, day)`. |
| `account-activity-days` | `{platformAccountId}_{day}` | Per-account activity. |
| `chatter-days` | day | Per-member activity (`rows`) or BuddyX history (`breakdown`), both index-exempt. **Never pay.** |
| `account-days` | `{creatorId}_{day}` | The OnlyFans Analytics rollup; index `(creatorId, day)`. |
| `account-reconciliation` | `{creatorId}_{month}` | `om` vs `ledger`, `diff`. |
| `ca-sales-shadow` | `om-*` | Shadow pay rows; TTL `expireAt` 60 days. |
| `creator-fans`, `creator-fan-months` | `{creatorId}_{fanId}`, `{creatorId}_{month}` | Fan rollup and its per-month digest. |
| `fans` | fan key | The fan registry (since 2026-12-01). |
| `account-balances` | creatorId | Read-only payout balances (Phase 7). |

Deploy: `firebase deploy --only firestore:rules,firestore:indexes`.

## The account ledger (D20)

`of-transaction-days/{platformAccountId}_{day}` holds every transaction of one account on one Africa/Harare day as `txs[txId] = { t, fan, type, cat, status, gross, net, removedAt?, chargedBackAt?, chargebackId? }` ([`ledger.ts`](../src/lib/onlymonster/ledger.ts)). Bucketing by day keeps a run at ~400 doc reads instead of ~15k, and the bucket is exactly what the rollup, the pay derivation and chargeback matching read.

- **Vanishing is never trusted on a suspicious answer.** An empty `/transactions` list while live rows are stored, or more than half of an account's live rows (and more than 5) disappearing in one run, holds all vanishing for that account and run, and records a warning (`transactions.vanishHeld`). The same applies to an empty `/chargebacks` list. Vanishing removes pay rows.
- **Verified against live data (2026-11-11):** two accounts and 18 days, gross and net, every day matched OnlyMonster's own `/overview-metrics` **to the cent**.
- `account-days/{creatorId}_{day}` is shaped like `creator-stats-days` (plus net, posts, streams, other, holds, chargebacks, returning and trial subscribers), so OnlyFans Analytics swaps collections, not logic.
- **History stitching:** a creator's days before its OnlyMonster `firstTxDay`, and every Bluu account OnlyMonster does not cover, keep their archived `creator-stats-days` rows with their own source label ([`onlymonsterAnalyticsSource.ts`](../src/lib/services/onlymonsterAnalyticsSource.ts)).

## Pay (`payPlan.ts`, D2, D3, D8, D16, D17)

The pure planner [`payPlan.ts`](../src/lib/onlymonster/payPlan.ts), with its I/O in [`onlymonsterPayService.ts`](../src/lib/services/onlymonsterPayService.ts), keeps every BuddyX invariant: id by transaction (`om-{platformAccountId}_{txId}`), a transfer is never cleared, finalised months are frozen, and only changed rows are written.

- **Strict attribution:** exactly one agent scheduled on the account at the instant (half-open intervals, no grace). Otherwise the row is unassigned as `unscheduled`, `overlap` (with `scheduledUids`) or `departed`. Occurrences are clamped at their agent's departure.
- **Tips and PPV only.** `done` and `loading` count; `pending_return` counts and is flagged.
- **Chargebacks:** OnlyFans deletes the original, so a vanished transaction's row is **soft-removed**, and that removal is the deduction. A chargeback whose original predates the derivation's window is fact-matched to its `bx-*` / Infloww row **whatever its ledger match**, since the ledger usually never saw the original. A negative `om-cb-{id}` row lands on the chargeback day only where the original cannot be removed: in a month finalised for its holder (`vanishedAfterFinalise`), or when the original is a pre-cutover `bx-*` / Infloww row. Those are matched by facts: Infloww on the exact instant, `bx-*` within 120 s before it. A unique match is required.
- **Archived accounts (2026-11-17):** a tip or PPV on an account at/after its `archivedAt` (a sub-account inherits its creator's) is **not imported** when it has no row yet — counted as `derive.skippedArchived`. A row that already exists is still maintained, so a sale synced before the archive cannot disappear (rule 9j), and the account is **not** dropped from `ctx.accounts`: the ledger, analytics and chargebacks against pre-archive sales still need it. See [ca-salary.md §2](ca-salary.md#archiving-an-account-the-line-is-archivedat-2026-11-17).
- **Where it writes:** see [Switches](#switches).

The ledger UI (CA Admin → Sales, Sales Report) labels `om-*` rows **OnlyMonster**. There is no *Source credits* column and no *Differs from source* view (nothing to compare against). [`SaleHolderNote`](../src/components/salary/SaleHolderNote.tsx) says *Nobody on shift* / *Overlapping shifts* (naming the candidates) / *Agent had left* / *Pending return*. The attention band lists each.

**Cutover (§5.7).** `salesSourceFor` has three sides; `ONLYMONSTER_CUTOVER_AT` is 2026-11-06 01:00 SAST (D25). It must stay: it is what stops this derivation writing a sale the frozen BuddyX rows already hold (double pay). Disputes accept anything after the Infloww cutover.

## Analytics

All three read OnlyMonster's collections and the BuddyX archive (`ofAnalyticsService.ts`; the `analyticsSource` switch went with BuddyX):

- **OnlyFans Analytics:** earnings from `account-days` (stitched), subscribers from `of-subscription-days`, mass messages from `of-mass-messages`. Links stay on `buddyx-links` until the fan-registry move.
- **Chatter Analytics:** activity from `chatter-days`. **Revenue always comes from the `ca-sales` ledger.** Online time and reply-time medians are gone (D12; their keys stay null for stale renderers), and so is the `never-online` flag. 27 Sep – 31 Oct 2026 come from BuddyX's days, copied into `chatter-days` as `buddyx-historical` (D24, run 2026-11-11: 35 days).
- **The sales board never shows OnlyMonster's per-member revenue** (rule 9k): those rows are dropped from its unlinked list.
- **D13 cross-check:** the admin-only report shows *"OnlyMonster attributes $X"* under Sales, with *(check the schedule)* past 15% and $50. It is never pay.
- **Fan Analytics:** `creator-fans` (every category; `spendByMonth[month].{tips,ppv,subs,other,…}`); subscribers from `of-subscription-days`. Admin scope and the dispute picker use `mappedCreatorIds()` (`onlymonsterMappingService.ts`, via `/api/onlymonster/creators`).
- **Page headers** show `SyncFreshness` → `DataFreshness` ("Updated 13:01 · next 21:01") from `GET /api/onlymonster/status`. **CA Admin → Sales and the Sales Report** (agent dashboard and CA Admin → Salaries) also carry a **refresh** (D26, reversing D10's no-refresh rule): `POST /api/onlymonster/refresh` (`ca-dashboard` or `ca-admin`) runs the full sync now via `refreshOnlyMonster` (`trigger: manual:{uid}`; ~1 min), then the page clears its sales/salary session caches and reloads, and salaries follow because they are derived on read. Guards: the run's lease (`409` while the cron or another refresh runs), a 2-minute cooldown from the last successful `derive` stage (`fresh`, no API call), and the client's rate limiter. Every other page header stays passive.

## Switches

| Switch | Where | Effect |
|---|---|---|
| `ONLYMONSTER_CUTOVER_AT` | `salaryConstants.ts` (deploy) | **2026-11-06 01:00 SAST** (D25). BuddyX owns sales at or before it, OnlyMonster after. **No rollback any more**: BuddyX is gone, so nothing would re-pull its side. |
| `config.salesWriteEnabled` | `PATCH /api/admin/onlymonster/config` (admin claim) | Off → `ca-sales-shadow` only. On (refused while the cutover is unset) → `ca-sales/om-*`. |
| `FAN_REGISTRY` | `fanRegistryService.ts` (deploy) | **`fans` since 2026-12-01**: moved from `buddyx-fan-names` with `scripts/migrate-fan-registry.js` (`--copy`, `--verify` 13,041/13,041, then `--delta`). |

## Admin views (CA Admin → Sales)

- **OnlyMonster mapping:** mapping, freshness, the backfill's progress, the reconciliation per account-month (✓, or the difference), and payout balances (admin claim).
- **Shadow reconciliation:** removed 2026-11-13 once pay writes went live — it compared BuddyX's pay with the shadow ledger, and BuddyX is gone. `ca-sales-shadow` rows from before the switch expire by TTL.

## Scripts

| Script | Purpose |
|---|---|
| `onlymonster-probe.js` | GET-only probe (Phase 0, V-items). `--history-only`, `--coverage`, `--compare-bluu`. |
| `archive-collection.js` | Export / verify / confirmed delete; `--backup <label>` for the pay collections. |
| `backfill-account-platform.js` | The 2026-11-11 `platform` backfill (done: 18 docs). |
| `migrate-fan-registry.js` | `buddyx-fan-names` → `fans`. |

## What is gated, and on what

| Step | Waits for |
|---|---|
| Phase 1 gate | Deploy and the key; three clean scheduled runs. |
| Phase 2 sign-off | The backfill completes, and 7 days of the nightly reconciliation are clean or explained. (The analytics already read OnlyMonster.) |
| Phase 4: switch `salesWriteEnabled` on (the cutover is set, D25) | **Done 2026-11-13** on the user's instruction. |
| `FAN_REGISTRY` → `fans` | **Done 2026-12-01.** |
| Phase 6 remainder | **Code removed 2026-11-13** (ahead of the original precondition, on the user's instruction: the team had stopped using BuddyX). Left: remove `BUDDYX_API_KEY` and revoke it; the unread `buddyx-*` collections were exported and deleted 2026-12-01; `buddyx-fan-names` follows after the registry move has soaked, and the still-read ones stay until their readers move ([buddyx.md §8](buddyx.md#8-collections-archive)). |
| Phase 7 sending (mass messages, campaigns) | Not built. It needs a separate key and separate approval (§12). |

## Alerting

`notifications.onlymonsterSyncFailing(reason)` goes to `OPS_ALERT_RECIPIENT_UID`, once per incident (latch `onlymonster-sync-failing`, cleared on the next healthy run). It fires on a rejected key, a missing key permission, or three failed runs in a row. It never fires while the key is unset. Catalogued in `automatedNotifications.ts`.

## Environment

`ONLYMONSTER_API_KEY`: the core key, **read-only permissions**: `accounts.view`, `dashboard.view`, `team_metrics.view`, `traffic_metrics.view`, `mass_messages.view`. Set it in Vercel (Production).

`ONLYMONSTER_STATEMENTS_KEY` (optional, Phase 7): a **separate** key with `onlyfans.statements`, read only by [`statementsClient.ts`](../src/lib/onlymonster/statementsClient.ts), which is GET-only on the balances and payout-request listing paths. That permission can also create payouts, which is why it never shares a key or a module with the core client.

## What the Phase 0 probe established

Full answers are in plan §11. The facts later phases rely on:

- Transaction `start` and `end` are **both inclusive**. Timestamps are whole seconds. Lists are newest first.
- **Net is per transaction** and matched `/overview-metrics` to the cent.
- `loading` is the payout hold and becomes `done`.
- **A charged-back original disappears from `/transactions`.** `/overview-metrics` is net of chargebacks too. A chargeback's `transaction_timestamp` equals the original's OnlyFans timestamp exactly. Every chargeback's status is `undo`, which is the normal state, not a reversal.
- **BuddyX stamps a sale 18–55 s earlier than OnlyFans**, and keeps charged-back sales live.
- `/users/metrics` `creator_ids` takes the OnlyMonster account id. Its `total_*` fields repeat the filter-wide total on every row, so never sum them. Member activity exists from **2026-11-01** only.
- Transaction history reaches each account's first sale (back to Sep 2025 on the oldest accounts).
