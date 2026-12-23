# Chat-Agent Salary & Coverage

The money surface for CA Portal, plus the absence pipeline that feeds it. Replaces a per-agent Google Sheet with one sheet per month.

**Read this before touching anything under `src/lib/salary/`, `src/app/api/ca-salary/`, `src/app/api/ca-coverage/`, or the creator-assignment fields on `shifts`.**

---

## 1. The one rule

**Nothing stores a computed salary.** Every figure an agent or an admin sees is derived on read, by a pure function, from sales + shifts + the time ledger + admin overrides + the rate config.

That is what makes the rest of the subsystem behave:

- A **re-import** of overlapping sales flows through immediately.
- A **corrected shift** re-prices the day it belongs to.
- A **rate change** restates every open month.
- An **admin's edit survives all three**, because it is stored as an instruction, not a figure.

The single exception is `ca-salary-months`, which exists precisely to freeze a month at payout. A finalised month is served from that snapshot and never recomputed — otherwise "what we paid" would silently change.

---

## 2. The calculation

```
  gross ─→ net ─→ ┐
     └─→ cumulative ─→ tier % ─→ commission ─┐
                                             ├─→ salary
  tracked ─→ +grace ─→ capped hours ──┐      │
  accounts ─→ hourly rate ────────────┴─→ wage
```

All of it lives in [`salaryEngine.ts`](../src/lib/salary/salaryEngine.ts). It is pure and synchronous; the API, the payroll grid and the agent's dashboard all call it, so a rule can never be implemented twice and drift.

### Gross → net → commission

- **Gross** is the day's signed sales total. A **reversal is negative** and reduces the day it is dated on — the agent does not keep commission on refunded money. A day can legitimately go negative.
- **Net** is gross less the platform deduction (20% by default). The importer trusts the export's own `Net revenue` column when present, because that is the figure the agent's third-party dashboard shows them.
- **Commission** is net × the tier percentage.

### The ratchet

The commission tier is read from **month-to-date gross including the current day**, so the day a threshold is crossed earns the new rate. Days are walked in ascending order and each keeps the rate it was computed at, so earlier days are never restated.

| Month-to-date gross | Rate |
|---|---|
| $0 – $3,999 | 2.5% |
| $4,000 – $7,999 | 3.0% |
| $8,000 – $11,999 | 4.0% |
| $12,000+ | 5.0% |

**Do not reorder the day loop.** The ratchet depends on ascending order.

### Hours

`min(scheduled shift length, tracked + grace)`, per shift, where grace is 15 minutes.

- The grace is credited to **every worked shift**, not only one that nearly reached full length — a half day gets 15 minutes too.
- A shift with **no tracked time gets nothing**. Grace forgives a short shift; it does not pay for an absence.
- The cap is the **shift's own scheduled length**, not a fixed 8 hours, so a 4-hour overtime shift caps at 4.
- A shift still in progress is credited only up to `now`. Crediting to its scheduled end would pay for hours not yet worked and make today's figure fall as the day goes on.
- Hours come from `computeTimeWorked` in [`shiftAttendance.ts`](../src/lib/utils/shiftAttendance.ts) — the same function the Shift Management timesheet uses. Idle and pause are excluded; break is included.
- **Working time with no evidence the app was running is excluded at clock-out** (a heartbeat-less, screenshot-less span over 20 min becomes a pause) — see [time-tracking.md §3h](time-tracking.md). It reaches pay through the event log, not through anything in the salary engine.

### Accounts → hourly rate

| Accounts | $/hour |
|---|---|
| 1 | $1.50 |
| 2 | $2.50 |
| 3 | $3.50 |
| 4 | $4.50 |
| 5 | $5.50 |

Clamps rather than interpolates. **Zero accounts pays nothing** — a shift with no accounts assigned is not a shift that was worked, and paying it would quietly reward a missing assignment.

The count comes from the shift's `creatorIds` **minus its `overtimeCreatorIds`** — accounts the agent works inside that shift without extra pay — **unless every account is marked, in which case it is an overtime shift and counts all of them** (§6, `splitShiftAccounts`). For days recorded before creator assignment existed it falls back to **distinct creators with a sale that day**, and the cell is flagged as inferred (orange in the grid, `accountCountSource: 'sales'`).

### Sub-accounts are peers, and cost the engine nothing

A creator often runs more than one account — Cole on OnlyFans, "Cole (Fansly)" on Fansly. These are **assignable peers**: one agent can hold Cole while another holds Cole (Fansly), and each counts as one account toward whoever holds it.

The whole mechanism is one design choice: **a sub-account is just another id in `creatorIds`.** Creator ids are Firebase Auth uids; sub-account ids are Firestore auto-ids. The two spaces are disjoint, so the field needs no discriminator — and the salary engine, the per-shift rate, and the claimant load count all required **no change whatsoever**, because every one of them counts ids. `subaccounts.test.ts` pins that: the same agent on Cole + Cole (Fansly) earns exactly what they would on Cole + Adam.

`isSubAccount` exists only for *display* — grouping a picker, naming the parent on a roster. Nothing in the pay path reads it, and nothing should: weighting a sub-account as a fraction of an account is the bug this model was built to avoid.

**A sub-account is not a `creators` document.** A creator doc id *is* an auth uid — creators sign into the Telegram Mini App with it. A sub-account is an account somebody owns, not a person: no login, no Telegram binding, no portal. Modelling one as a creator would mint an auth identity that can never be used and put it in the creator portal's own roster.

| | Creator | Sub-account |
|---|---|---|
| Collection | `creators` | `creator-subaccounts` |
| Id | Firebase Auth uid | Firestore auto-id |
| Portal login | Yes | No |
| Assignable to a shift | Yes | Yes — as a peer |
| Counts toward the wage tier | 1 | 1 |
| Avatar | Its own | Inherits the parent's unless given one |

### AI creators — accounts with nobody behind them

Some OnlyFans accounts chat agents work are AI personas, not real creators. They are added in **Creator Management → Add creator → ☑ AI Creator**, which writes `isAiCreator: true` on an ordinary `creators` doc. The flag exists **only so the account's sales import**:

- **It is a full account for sales and pay.** It maps in OnlyMonster like any OnlyFans account (`platform: 'onlyfans'` + handle), its sales are credited to the agent on shift on it, it is offered by the shift assignment picker (`useAssignableAccounts`), it **counts as one account toward the wage tier** exactly like a real creator, and it appears on OnlyFans Analytics, Fan Analytics, Sales and disputes.
- **It has no way in.** Its Auth account is still created (a creator id must be an auth uid — the disjoint id space above) but **disabled**, and stays disabled on Reactivate; `mintTelegramLinkToken` refuses it (`SUBJECT_IS_AI_CREATOR` → 400); `withCreatorAuth` refuses it. The table shows a grey *AI creator* chip in the Telegram column and hides the Telegram and Deactivate/Reactivate actions.
- **It is not a creator-as-a-brand.** `useContentCreators()` (= `useCreators()` minus AI creators) feeds Custom Requests and Content Planning, and their create routes (`campaign-tracking/create` for `CR`/`Call`/`Item`, `content-planning` POST) refuse one server-side. **Campaigns are the exception — AI creators have them:** a campaign tracks a fan relationship the chat agents run, so the Campaigns page uses `useCreators()` and the campaign branch of `campaign-tracking/create` accepts an AI creator. It is never a notification recipient (admin broadcast picker and *All creators*). The form hides the Drive link and timezone for it.
- **Create-time only.** `isAiCreator` is not in the PUT allowlist, so it cannot be flipped either way afterwards — converting a real creator would strand their Telegram link and open content history against an account nobody fulfils.

**Archived creators are never filtered out of pay or sales history.** The shared store (`/api/creators` → `useCreators.ts`) holds every account, archived ones flagged `isArchived`: `useCreatorMap` — what every `CreatorChip`/`CreatorAvatar` resolves through — spans them all, so a shift, sale, dispute or payslip from before the archive still names the creator; only the pickers (`useCreators`, `useAssignableAccounts`) drop them. Editing a shift that already holds an archived account keeps it (`normaliseAccountIds(…, retained)`), since dropping it would re-tier the agent's wage for work already done; a *new* assignment of an archived account is still refused. The assignment field marks a retained one *Archived*.

### Archiving an account: the line is `archivedAt` (2026-11-17)

Archiving a creator (`PUT /api/admin/creators/[id]`) or a sub-account (`PATCH …/subaccounts/[id]`) stamps **`archivedAt`** once, on the transition — a repeat archive keeps the original instant, and a restore clears it. Everything below splits on that instant, in [`creatorArchiveService.ts`](../src/lib/services/creatorArchiveService.ts):

- **The schedule lets go of it.** Every shift that *starts* at or after `archivedAt` loses the account (and its overtime mark); every shift that started before keeps it, **including one under way at the archive instant** — that is worked time, and pay is priced on it. The decision is the pure [`archiveShiftPlan.ts`](../src/lib/creators/archiveShiftPlan.ts) (tested in `archiveShiftPlan.test.ts`):
  - A one-off or override is patched. A shift **coverage built** that is left empty is deleted (the `detachAccountFromShift` rule); a **rostered** shift left empty is kept and counted, and the archive toast tells the admin to re-assign it — deleting it would delete somebody's working day.
  - A recurring series not yet started is patched in place. One **under way** is **split** like "edit this and future" (§6, *A leave request is a pinned tuple*): truncated before the first raw occurrence at/after `archivedAt`, a new root carrying the rest without the account. It is the same split as the PUT path (see *Splitting a series* in §6), with one addition: overrides on/after `archivedAt` lose the account as they are re-pointed.
  - Open **overtime-board offers** for the account from `archivedAt` on are cancelled (`cancelOffer`, which also detaches it from the shift an assigned offer created).
  - **A creator's archive takes its sub-accounts with it** (pickers already treat them as archived); a sub-account's archive takes only itself.
  - The cleanup runs after the archive write and is **non-fatal**: on failure the archive stands, the route returns `scheduleError`, and the admin finishes it in Shift Management.
  - **Restoring does not put the account back on any shift.**
- **New sales stop importing.** The OnlyMonster pay derivation skips a transaction on an archived account at/after its `archivedAt` that has **no row yet** (`derive.skippedArchived`). Existing rows are untouched and still maintained — nothing is soft-removed for this (rule 9j) — and the account stays in the ledger, analytics and chargeback matching. See [onlymonster.md](onlymonster.md).
- **Sales before it stay visible and disputable.** Nothing filters an archived account out of sales, salary or the dispute search. The two **sale pickers** — New dispute and CA Admin → Sales — keep offering an archived creator until its **archive month is closed** (`GET /api/ca-sales/archived-creators` → `useOpenArchivedCreators` → `CreatorCombobox includeArchivedIds`). Finalisation is per agent-month, so "closed" means every agent holding a sale on it in that month has finalised it — and there is no **unassigned** sale on it that month (nobody can finalise one, and it is what agents claim most). A month with no sale at all stays open only while it is the current month (which also covers last month's sales, searchable exactly then); an archive month older than last month is closed outright, since the sale search cannot reach it. The list is cached 60 s per instance and 5 min in the browser; the month's holders (one read per sale) are cached 10 min, since only a dispute transfer changes them once nothing new imports; a sale in a finalised month is refused at claim time regardless.
- An account archived **before `archivedAt` existed** has none: never offered by a picker, still imported, its shifts untouched — exactly as before.

**Every account has a `platform`** (`onlyfans` · `fansly` · `justforfans` · `other`, [`lib/creators/accountPlatform.ts`](../src/lib/creators/accountPlatform.ts)), on creators and sub-accounts alike. It is required on create, validated on every write route, and editable in Creator Management (the creator form, and each row of the Sub-accounts dialog). **Pay does not read it**: the engine counts ids exactly as before. It is served on the roster (`/api/creators` → `Creator.platform`) because Custom Requests and Campaigns read it to decide whose profile links a fan step takes ([campaign-tracking.md](campaign-tracking.md#accounts-the-entry-is-the-creators-the-fan-is-the-accounts)). It also exists for the OnlyMonster mapping, which matches an OnlyFans account by handle **only against `platform: 'onlyfans'` accounts**, because a creator's Fansly sub-account often reuses the OnlyFans handle ([onlymonster.md](onlymonster.md#identity-mapping)). A document with no platform is never matched and shows a *No platform* chip in Creator Management. Every account that existed on 2026-11-11 was backfilled by `scripts/backfill-account-platform.js`.

**Any surface that adds, archives or deletes an account must call `useRefreshCreators()`.** The admin screens fetch `/api/admin/creators`, which is a *different data path* from the shared store every picker reads (`/api/creators` + a 5-minute `sessionStorage` cache). Refreshing only the admin list leaves a deleted sub-account still selectable in the shift picker — and the shift route then rejects it as an account that no longer exists, which is exactly how this was found. `useRefreshCreators` clears the `sessionStorage` entry as well as the timestamp, because that cache outlives a page reload.

Managed in **Creator Portal → Creator Management → ⋯ → Sub-accounts**. The table lists each creator's sub-accounts as indented rows beneath it — **expanded by default**, collapsible per creator by the chevron — from a `subAccounts` array that `GET /api/admin/creators` attaches to every creator (one extra collection read for all of them, never one request per row). Because that response is cached for 30s, every sub-account write route calls `invalidateAdminCreatorsCache()`. Archive rather than delete: the id is stored on every shift it was assigned to, and those shifts are what the engine prices, so deleting a used one leaves chips resolving to a raw id. The server refuses that delete (one `array-contains` on `shifts.creatorIds`) and says why.

> **The sales import still keys on creator *names*, not ids.** If the export reports a sub-account's revenue under its own name, the `accountCountSource: 'sales'` fallback counts it correctly; if it reports everything under the parent's, that fallback under-counts for multi-account creators. It only affects days with **no shift on record**, so it is a historical-data concern rather than a live one — but confirm which the export does before relying on a backfilled month.

> **1 and 5 were extrapolated, not observed.** The operated rates are 2/3/4. If payroll ever disputes a figure for a 1- or 5-account day, this is the first thing to check.

### `wageRateBasis` — the one genuinely ambiguous rule

When an agent works more than one shift in a day (a regular shift plus overtime), the source spec does not say whether the rate comes from that shift's accounts or the day's total. It is therefore a **setting**, not a constant, editable in CA Admin → Rates:

- `per-shift` **(default)** — a 3-account regular shift pays $3.50/h; a 2-account overtime shift pays $2.50/h.
- `per-day` — all accounts count toward one rate applied to every hour. Pays materially more.

### A multi-shift day's `accountCount` and `hourlyRate` are roll-ups, not rates

Under `per-shift`, a day with a regular shift *and* an overtime shift has **no single account count and no single rate**. The engine still has to put one number in each column, and both are summaries:

- **`accountCount` is the union** of the paying shifts' *paying* accounts (`creatorIds` less `overtimeCreatorIds`) — a `Set`, so a 4-account regular shift plus a 3-account overtime shift sharing two creators reads **5**, not 7.
- **`hourlyRate` is the hours-weighted blend** — `total wage ÷ total payable hours` whenever more than one shift pays. $3.50 and $4.50 across near-equal hours reads **$3.99**, a rate nobody was ever paid.

`wage` is unaffected: it comes from `wageFromShifts`, the sum of each shift priced at its own rate, **not** `hours × hourlyRate`. (The one exception is a day where `hours`, `hourlyRate` or `accountCount` is overridden — there the engine deliberately recomputes `hours × hourlyRate`, because an admin who edits hours should not have to restate the wage too.)

This is correct and it reads as an error, which is exactly how it was reported: *"5 accounts at $3.99/h"* on a day the agent worked 3 accounts of overtime and 4 of their own. **The fix is disclosure, not a different number** — a roll-up is still the right summary, and changing either column would break the reconciliation against `wage`.

[`SalaryDayTable`](../src/components/salary/SalaryDayTable.tsx) therefore **expands**: a chevron on the date opens one sub-row per shift (`SalaryShiftBreakdown`, already on the wire and already frozen into `ca-salary-months`), each carrying its own kind, window, creator chips, accounts, rate, hours and pay. Three details are load-bearing:

- **A blended rate is prefixed `~`.** One character, and it says "summary" before anyone multiplies by it. Suppressed on an overridden rate, which is an instruction rather than a blend.
- **Only days that hide something get a chevron** — more than one shift, an overtime shift, or in-shift cover. A chevron on all thirty rows is noise, and the one-row-per-calendar-date scan is what the table is for.
- **Gross, net, commission rate and commission are one `colSpan` on a sub-row, not four `—`s.** Commission is earned on the day's sales and genuinely is not attributable to one shift; four em-dashes would claim the shift earned nothing.

**A legacy in-shift cover shift (`paysWage: false`) gets a sub-row too**, reading `No extra pay`. It is otherwise invisible — the agent covered accounts and saw no change — and the row is where the §6 rule gets explained at the point someone asks. Cover now merges into the shift instead of creating one of these (§6), so on a current day the same disclosure is the `N overtime` note beside that shift's own chips; the row stays for the documents already written and for `forceInShift` assignments.

---

## 3. Overrides

An admin can replace any of eight fields on any day: `grossEarnings`, `hours`, `accountCount`, `hourlyRate`, `commissionPercent`, `commission`, `wage`, `salary`.

- Stored sparsely in `ca-salary-overrides/{userId}_{day}`, each with **who, when and why**. **The reason is required** (since 2026-10-10): the agent sees it beside the edited figure, and a pay number that moved with no stated cause is the moment a payslip loses trust. `PUT /api/ca-salary/override` refuses one under three characters.
- The engine recomputes everything **downstream** of an override unless the downstream field is itself overridden. Overriding `grossEarnings` therefore moves month-to-date gross and can re-tier **every later day**.
- Because of that, the override endpoints return the **recomputed month** and the client applies it wholesale. There is no optimistic patch, and there must not be — no client-side update can reproduce the ratchet.
- Every edited cell shows a pencil, its tooltip carries the calculated value (formatted as the grid prints it — `$1,204.50`, `7.75 h`), and reverting is a `DELETE`, not a restore.
- Writes use **dotted field paths** (`fields.hours`), so two admins editing different fields of the same day cannot clobber each other.

---

## 4. Where sales come from

**Sales come from OnlyMonster** after 2026-11-06 01:00 SAST — see [onlymonster.md](onlymonster.md). From 2026-10-04 08:50:31 SAST until then they came from **BuddyX**, now retired: those rows are frozen pay history ([buddyx.md](buddyx.md)). Everything before that is **Infloww history**: rows imported from the old CRM's `.xlsx` exports, identified by a SHA-1 of their facts. Both the `.xlsx` upload (`/api/ca-salary/import`) and the one-off historical import (`/api/admin/buddyx/historical-import`, with `inflowwImportService.ts`, `salesImport.ts`, `xlsx.ts` and the email map) are **deleted** (the latter 2026-10-18); nothing writes Infloww rows any more.

An Infloww row is an ordinary `ca-sales` document. It is paid, disputed and **reassigned** exactly like a BuddyX row (CA Admin → Sales; `reassignRefusal` no longer looks at `source`). A row written before `sourceUserId` existed reads its holder as its original attribution (`serialiseSale`), and the first move pins that value on the document so it survives the transfer.

**The salary views start at September 2026** (`SALARY_HISTORY_START_MONTH`). The Infloww history reaches back to October 2025 but was paid outside Bluu Backend, so every `/api/ca-salary/*` route refuses an earlier month (`refuseHiddenMonth`) and the month pickers stop there.

**A sale is dated by its own clock, not its shift.** A sale's `day`/`month` is its calendar day in the salary timezone — the day the CRM reports it on. A sale made at 02:00 on a 23:00–07:00 shift belongs to the *next* calendar day, even though the shift itself is paid on the day it starts. (Shift attribution was tried from 2026-09-30 to 2026-10-01 and reverted: the app's figures then disagreed with the CRM's.)

---

## 5. Month close

An admin with the **admin claim** finalises a month:

- Every derived figure is frozen into `ca-salary-months/{userId}_{month}`.
- Later sales imports for that agent-month are refused; no override can be written.
- **The agent is notified** (`salaryFinalized`) — see §11. Reopening is silent, deliberately.
- **Leave is not touched.** Until 2026-10-10 finalising also reset leave balances; balances are now derived per month and per year (§6, *Leave balances*), so there is nothing to reset.

Reopening keeps the frozen `days` — that is the record of what was paid — and appends to `history`. Again, nobody is notified automatically.

**Closing the month is one action.** Payroll → **Finalise N ready agents** finalises every open agent whose month has no day with sales but no shift (`missingShiftDays === 0`, the roster's own "figures are still wrong" signal). The dialog lists who is included — each can be unticked — and who is **held back and why**, takes one optional note recorded on every month, and runs the single-agent `/api/ca-salary/finalize` route once per agent, sequentially, so a failure names exactly who was not closed while the rest stand. The dialog stays open on a partial failure, because it is where the names are. An agent's detail view has **previous / next** in roster order, and the open agent lives in `?agent=` (with `?tab=salaries`) via `history.replaceState`, so Overview can open someone on Payroll and a link can point at one person's month.

---

## 6. Coverage (the overtime marketplace)

```
  leave approved ─→ occurrence tombstoned ─→ one offer per released creator
                                                     │
                           agent claims ─────────────┤  (first-come, many claimants)
                                                     ▼
                           admin assigns ─→ overtime shift created ─→ offer assigned
```

An offer is **one creator on one date**, not one shift, so two agents can split an absence.

### Approving leave releases automatically

`POST /api/shifts/leave/[leaveId]/approve` calls [`releaseOccurrenceForCoverage`](../src/lib/services/leaveCoverage.ts), which tombstones the occurrence and posts one offer per assigned creator. The **release** itself still notifies nobody — the accounts appear on every agent's calendar and the board is the signal; it is the *assignment* that reaches a person, and — if nobody is assigned by the day before — the chaser that reaches the approver, plus a nudge to the roster for anything nobody has claimed (§11). Withdrawing approved leave reverses all of it — see §11.

It runs **after the commit and is non-fatal**: the leave was approved and the agent has been told, so a failure to release must not 500 and make an admin approve twice. The response carries the outcome, and the approvals UI surfaces `noAssignments` — a shift with no creators assigned releases nothing, which is not an error but *is* something an admin needs to know.

### A leave request is a pinned tuple, and the roster moves under it

A request records `(shiftId, occurrenceStart)` at the moment it is submitted. **Every admin edit path re-homes that occurrence onto a different document** while the request waits in the queue:

| Edit in `PUT /api/shifts/[shiftId]` | What happens to the occurrence |
|---|---|
| `saveMode: 'single'` | A **new override doc** holds it, carrying the new `creatorIds`; the root keeps the old ones |
| `saveMode: 'future'` | The series is **split**: truncated before the chosen occurrence and a **new root** created, with a new id (see *Splitting a series* below) |
| delete + recreate | A new document id entirely |

The release used to read `shifts/{leave.shiftId}` directly, which after any of those reads the **stale** document. That produced both halves of a real failure: accounts added in the edit never reached the overtime board, and the tombstone landed on a series that no longer expanded that date, so the shift stayed on the calendar after the leave was approved.

**Three things hold the line now, and they are one mechanism, not three patches:**

1. **`resolveLiveOccurrence`** ([leaveCoverage.ts](../src/lib/services/leaveCoverage.ts)) expands the roster around the pinned instant and matches, rather than trusting the id. What gets released and tombstoned is whatever the roster says that occurrence is *now*.
2. **[`matchLeaveToOccurrences`](../src/lib/utils/leaveMatch.ts)** is that match, and it is **shared** — the release, the admin week view, and the agent calendar all use it, so what an admin sees badged and what approval releases cannot disagree. It degrades in tiers (exact tuple → same series, same day → the day's only shift) and **refuses to guess** when a day holds more than one candidate: badging or releasing the wrong shift is worse than showing nothing, because it pays the wrong person.
3. **A tombstone beats an override** in [`expandShiftsForWindow`](../src/lib/utils/recurrence.ts). Edit-then-release leaves *both* documents on the same `(seriesId, date)`; overrides used to be included unconditionally, which kept a released shift on the roster.

**The release records where it landed.** `releasedShiftId` / `releasedOccurrenceStart` are written onto the leave document by the approve route, and `revertOccurrenceCoverage` restores **that** document. Restoring the pinned one instead would un-delete a shift nobody released and leave the released one tombstoned. Both fields are index-exempt (rule 9); requests approved before this shipped simply fall back to the pinned pair.

> **Do not "fix" this by storing a creator → agent map.** It was considered and rejected: a map keyed by agent answers *which accounts does this agent work*, while release needs *which accounts was this agent covering on this occurrence*. Those differ whenever a roster is not identical day to day, and the difference is money — a released account the absent agent was not covering that day still creates an offer somebody gets paid to cover. The assignment is already on the shift; derive it from there on read (rule 9f's posture, applied to rostering).

### Splitting a series (2026-11-17)

"Edit this and future" and archiving an account both split a recurring series. Truncating the root and creating a new one is **not** a split on its own, and until 2026-11-17 that was all the PUT path did. Three more things are required, and both callers share them ([`seriesSplitPlan.ts`](../src/lib/shifts/seriesSplitPlan.ts) for the decisions, `commitSeriesSplit` in [shiftService.ts](../src/lib/services/shiftService.ts) for the write):

1. **`count` is the series' total.** The new root gets `count − occurrences the old root already emitted` (`findSeriesSplitAtDate` / `findSeriesSplit` count raw candidates, tombstoned ones included, because they consumed the count too). Without this, a 10-occurrence roster edited at its 5th ran 10 more. The PUT path applies this to the count the admin submits, so an admin who *lowers* the count to or below what has already run gets a 400 rather than an empty series.
2. **Overrides and tombstones dated on/after the split are re-pointed** to the new root (`seriesId`). They keep their own times, agent and accounts — an edit to one day survives an edit to the series. Left behind, an edited day showed twice (the stranded override plus the new root's copy) and a deleted or leave-released day came back.
3. **Approved leave that released one of those dates has `releasedShiftId` moved** to the new root, or a withdrawal looks for its tombstone under the old root and never restores the shift. Leave that released an *override* needs nothing: the override keeps its id.

**When the edit also hands the series to another agent (A → B)**, A's own overrides, tombstones and approved leave are *not* moved — they stay on A's truncated series. Moved, A's leave tombstone would hide a day of B's nobody released and A's edited day would replace B's. A day of A's already given to a third agent C (an override with `userId: C`) still moves, so C keeps it rather than sharing it with B. Leave moves exactly when its tombstone does (both carry the absent agent's `userId`).

The write is **one batch** (truncate, create, re-point, move leave) — half a split is worse than none — and refuses a split larger than a batch rather than writing it in pieces. The PUT path also refuses (409) an occurrence date the series no longer emits, i.e. a stale page.

### The two kinds of overtime pay differently

| | Inside the agent's own shift | Outside it |
|---|---|---|
| Extra hours paid | No | Yes |
| Counts toward the wage tier | No | Yes |
| Keeps the sales | Yes | Yes |
| How it is stored | `overtimeCreatorIds` on the shift the agent already works | A real shift, `isOvertime: true` |

**An agent on 3 regular accounts who picks up 2 more during those same hours is still paid the 3-account rate.** Working a *second* shift outside their hours is the other case entirely, and there the overtime accounts do pay — two shifts in a day, each priced on its own accounts.

Outside-shift assignments **merge** into an overtime shift the agent already has for that window. Two one-account shifts would pay the 1-account rate twice instead of the 2-account rate once, which is both wrong and worse for the agent.

Three rules make that merge safe, and each was a way of paying the wrong number:

0. **The finders expand recurrence.** They used to run a bare `startTime` range query, and a recurring root's `startTime` is its *first* occurrence — so a weekly roster created in January was invisible to a query for a day in September. An agent on a recurring roster therefore looked like an agent with **no shift at all**: cover landed on a brand-new *paying* overtime shift stacked on the shift they were already being paid for, and the day billed **16 hours instead of 8** — $40 where $28 was owed. Both finders now read `getShiftsByUserAndRange` + `expandShiftsForWindow`, the same read `resolveLiveOccurrence` does, because what the roster says on a date is the expansion and never a document. `getShiftsByRange` carries a second query for exactly this reason; a bare query does not.
1. **"Overtime shift" is one predicate, `isOvertimeShift`, not a flag read.** `isOvertime` means *created from an offer* — a shift an admin built by hand in Shift Management has no offer to point at and is overtime because every account on it is marked. Both `findCoveringShift` and `findOvertimeShift` ask the one predicate, so the same situation cannot be in-shift cover on one path and a merge on the other. It was: a hand-built overtime shift paid $10 where a board-built one in the same spot paid $14.
2. **The merge matches an exact window first, then a *containing* one.** Exact-only was sufficient while every overtime shift was minted from an offer's own window. A hand-built one almost never matches exactly (18:00–22:00 against an offer released from 19:00–23:00), and a missed merge does not fail quietly — it creates a **second paid shift overlapping the first**, billing the same hours twice at two low rates. A *partial* overlap is still not merged: those hours are genuinely extra.
3. **The merge preserves which kind of overtime shift it is.** The invariant is *an overtime shift pays on all of its accounts*, and the two kinds express it in opposite ways — a board-built shift marks **none** of its accounts, a hand-built one marks **all** of them. So the new id joins `creatorIds` alone on the first and **both fields** on the second. Adding to `creatorIds` only would make a hand-built shift *mixed*, which stops its original accounts counting toward the rate: a 2-account shift at $2.50 becomes a 1-account shift at $1.50, and the agent is **paid less for being given more work**.

### In-shift cover joins the shift — it is not a second shift

Both doors now write the **same thing**: the account is added to the shift the agent already works, and marked in `overtimeCreatorIds`.

| Door | What it writes |
|---|---|
| **Coverage board** (CA Admin → Coverage) — an offer released by someone's leave | The released account joins the covering occurrence, marked overtime |
| **Shift Management** — an admin editing the shift directly | The admin marks accounts **Regular / Overtime** on the shift itself |

The board used to write **its own zero-wage shift** (`paysWage: false`) instead, for one stated reason: appending the creator to the agent's real shift would have raised that shift's account count and therefore its rate — the exact raise this case must not produce. **`overtimeCreatorIds` is precisely the mechanism that removes that objection.** Once it existed the parallel document bought nothing and cost the agent a duplicate card on their calendar for a shift they work once, so the board merges too.

> **`paysWage: false` is now legacy, and the engine must keep honouring it.** Documents written before the merge still exist, still price correctly (the engine excludes such a shift wholesale), and still render their own row. One live writer remains: `forceInShift: true` on an assignment where no shift can be found — an admin asserting cover inside hours the calendar cannot see. There is nothing to merge into there, so a zero-wage record is still the only way to say *worked, pays no hours*.

**The two doors price identically**, which is the whole point, and a merged cover pays exactly what the parallel document did: a 3-account shift covering a 4th reads **3 accounts at $3.50**, not 4 at $4.50.

**Merging into a recurring occurrence writes a per-occurrence override, never the series root.** The root's `creatorIds` are the assignment for *every* occurrence, so appending there would turn an account borrowed for one Tuesday into a permanent one. `addAccountToOccurrence` writes the same kind of override document a single-occurrence edit produces.

**Revert deletes a shift only when coverage created it** (`coverageOfferId` set), not when it has no accounts left. `assignedShiftId` now routinely points at the agent's *own* rostered shift, and the old "nothing left, drop it" rule would have deleted a working day nobody released. One decision function, [`detachAccountFromShift`](../src/lib/utils/coverageDetach.ts), shared by all three revert paths — `cancelOffer`, `unassignOffer` and `revertOccurrenceCoverage` — and deliberately kept free of Firebase imports so it can be tested.

**One exception, and it is the one that matters most: a shift where *every* account is marked overtime pays on all of them.** That shift is not free labour — it is the outside-hours case, a second shift in a day, and subtracting its whole assignment would hand an agent **$0/hour** for honestly marking their overtime shift as overtime. So the marking means two things depending on what sits beside it:

| Shift | Marked | Pays on |
|---|---|---|
| 3 regular + 2 overtime | a subset | the 3 regular — the agent keeps the sales, not a raise |
| 2 overtime, nothing else | all of them | all 2 — an overtime shift like any other |

In the second case the marking is **display only**, which is what it is for there: the agent opens their calendar and sees at a glance that this one is overtime. Both readings live in [`splitShiftAccounts`](../src/lib/salary/shiftAccounts.ts) — one function, because five surfaces ask this question and a second copy of it is a second answer to "what does this shift pay". A fully-overtime shift therefore reads as **Overtime** on the admin grid, the agent's calendar and the salary breakdown even though it carries no `isOvertime` flag; that flag means "created from a coverage offer", and a hand-built overtime shift has no offer to point at.

Three constraints on the field:

- **It is always a subset of `creatorIds`, enforced server-side.** `intersectOvertimeIds` runs on every write, because this set is *subtracted* from money: an id left behind after an account was removed from the picker would dock the agent a tier for work nobody does.
- **It is written only alongside `creatorIds`, never on its own.** The two are one fact — which accounts, and which of them pay — and letting them drift is how a ghost id survives.
- **It is empty on an overtime shift created from the coverage board.** Those carry `isOvertime` instead, and their accounts pay either way — the two routes agree by construction rather than by the admin remembering which one they used.

**Marked on both schedules.** An overtime account renders with an orange ring on its avatar — on the admin grid ([`ShiftCard`](../src/components/admin/shift-management/ShiftCard.tsx)) and on the agent's own calendar ([`ShiftCalendar`](../src/components/shifts/ShiftCalendar.tsx)) — beside a count (`+2 OT` / `2 overtime`) that says what the ring means. **On the calendar that count is a label, not a hover target**, and must stay one: a day cell is ~90px with the faces directly above it, so a hover card opens on top of the week and hides what the agent came to read. The only thing worth hovering in that cell is an avatar, and the only question a hover is asked there is *which account is that*. The explanation lives in the screen-reader text and, in full, on the salary breakdown, where there is room for it. The ring alone would be colour encoding nothing, which DESIGN.md §2 forbids; the count is also the figure a reader is actually after, since it is the *difference* between the faces they can see and the rate the shift is on. `CreatorChipList` orders paid accounts first so its `max` truncates the overtime ones rather than the ones that set the rate.

### One surface: the calendar absorbed three pages

Everything an agent does with their own roster happens on the dashboard calendar. Two surfaces were deleted as redundant once it could:

- **`/applications/time-tracking` → "Upcoming Shifts" tab** existed only to host leave requests. Requesting time off is something you do *to a particular shift*, so the control is a `CalendarX2` button on the shift itself — beside the creator accounts that approving it would release.
- **`/ca-portal/shifts`** (My schedule · Overtime · Time off) duplicated the calendar, the overtime board and the leave balance. Its `page.tsx`, `CoverageBoard`, `MyLeavePanel`, `useUserShifts` and its `ca-shifts` entry in `definitions.ts` are all gone.

What remains on the dashboard, in order: salary card → leave balance → calendar. The balance sits **above** the calendar because it is the constraint you read before picking a day to request off.

### The salary card shows the month still owed, not the calendar month

[`SalarySummaryCard`](../src/components/salary/SalarySummaryCard.tsx) requests `GET /api/ca-salary/month?month=open`, and the server ([`buildDashboardSalaryMonth`](../src/lib/services/caSalaryService.ts)) picks: **the previous month while it is unfinalised and has any days in it, otherwise the current month.** On the 1st the calendar moves on but payroll has not, and a card that jumped to the new month's $0 would hide the figure the agent is waiting to be paid. That past-but-open month carries an orange **Not finalised** chip and reads "Month closed · awaiting payroll"; finalising it (§ month close) flips the card to the current month within the hook's 60s cache. Only one month back — an older open month is a payroll backlog, not something the dashboard rewinds to. The card labels and links from the response's `month`, never from the query. Cost: one month build before finalisation; one snapshot read plus the current build after.

**After finalisation, a recent-payout card for a few days.** Once last month is finalised the salary card moves on, so the same `month=open` response also carries `recentlyFinalized` (`{ month, salary, commission, wage, finalizedAt }`) while `finalizedAt` is within `RECENTLY_FINALIZED_WINDOW_MS` (**5 days**, server-side). [`RecentPayoutCard`](../src/components/salary/RecentPayoutCard.tsx) renders it under the disputes column, linking to that month's salary page. It costs nothing extra: the previous month's snapshot is already read to decide the card's month. The dashboard page owns the `useSalaryMonth('open')` call and hands it to both cards, so there is one request for the pair.

**CA Admin follows the same rule, roster-wide.** The admin page's shared Overview/Payroll month opens on `GET /api/ca-salary/payroll-month` ([`resolvePayrollMonth`](../src/lib/services/caSalaryService.ts), `ca-admin` page permission): the previous month while **any** active CA agent still has it open with days in it, otherwise the current month. Both panels render a skeleton until it answers rather than mounting on the calendar month and refetching; a failed lookup falls back to the calendar month. Cost: the CA roster query + one batched snapshot read; the previous month is only built for agents still unfinalised. Browser-cached `private, max-age=60` + `Vary: Authorization` (rule 9i).

### The dashboard shows a week; the month is a dialog

The calendar has **two views off one cell renderer** ([`ShiftCalendar`](../src/components/shifts/ShiftCalendar.tsx), `view="week" | "month"`), and the dashboard leads with the **week**:

- `view="week"` draws **seven full-width rows**, one per day, with its own **‹ › arrows** and a "This week" reset.
- **Full Schedule** (the one prominent button on the panel) opens [`FullScheduleDialog`](../src/components/shifts/FullScheduleDialog.tsx) — the same component with `view="month"`, `bare`, and a `MonthPicker` in the dialog header, at `sm:max-w-5xl`. The month is still a **7-column grid**.

**The week is rows and the month is a grid, and the split is the point.** Every hard constraint the old seven-column week imposed traced back to one number — a day cell is ~90px — which forced avatars without names, pushed all three overtime pay explanations into tooltips and `sr-only` text, truncated the start time, and drove pay-relevant labels to 10px, below the smallest step DESIGN.md allows to carry real content. A week has only seven days and the full panel width, so a row gives each one ~700px: names render, the pay consequence is visible prose, and the leave button rests visible instead of appearing on hover. The month keeps the grid because it is read for **shape** ("which weeks am I heavy") rather than for detail.

Three things about this are load-bearing:

- **It is still one component, and the shift body is still one renderer.** [`ShiftEntry`](../src/components/shifts/ShiftCalendar.tsx) takes a `dense` flag — avatars and 11px type for the grid, names and readable type for the row — and `OfferCell` and `LeaveBadge` are shared unchanged. `dense` is the *only* thing any of them branch on. That preserves what the original single-cell renderer was protecting (one definition of leave, in-shift cover and the claim popover) while letting the two layouts differ in the one way they genuinely do. **A change to what a shift means goes in `ShiftEntry`, never in a layout branch.**
- **The week arrows have no forward cap, and the dialog's `MonthPicker` has a raised one** (`latest`, 12 months out). The picker's default ceiling is the current month because a future *salary* month has no data by definition — a roster is the opposite, it is published ahead. Money surfaces keep the default; this is the only caller that raises it.
- **The overtime layer is fetched for the visible range plus one week**, not for a rolling window around today. `useCoverageOffers` defaults to `today-1 → today+45`, which was right while the only view was the current month and wrong the moment the arrows can leave it — a week three arrows out would draw the roster and silently claim no cover was going spare. The **+7** is the other half of the same failure and is not an approximation of the old default: scoping the fetch to the visible week made the panel say *"No overtime available this week"* while accounts sat on the board for the following Tuesday, with nothing on the screen giving the reader a reason to press the arrow. Those extra days are **fetched and summarised, never drawn** — the cells are built from the days in view, so an out-of-range offer has no cell to land in — and they surface as a second line under the grid: *"2 accounts available next week — the first on Tue 23 Sep"*, with a **View next week** button in week view (the month view's scope is a prop this panel does not own, so there the date is the whole affordance). It is deliberately a **separate sentence** from the in-view line rather than a clause on it: the two are claims about two different weeks, and someone about to claim something this week must not have to work out which half applies to them. One week, not the 47-day default — *"3 accounts available next week"* is a nudge to press an arrow, *"11 in the next seven weeks"* is a second board. When the lookahead has something to say, the empty-board explainer (*"Accounts appear here when someone's leave is approved"*) is dropped, because some already have. Suppressed entirely on an errored fetch: the count comes from the same request that just failed.

A week is also the only view that can **straddle a month boundary**, which is why [`useShiftCalendar`](../src/hooks/useShiftCalendar.ts) takes a *list* of months and merges them on `(shiftId, occurrenceStart)` (the padded windows of two adjacent months overlap). It still fetches and caches whole **months** rather than the seven days asked for: scrolling through September is then one request rather than five, and the dialog's month view reuses the entry the week view already warmed (rule 9).

### Keeping the dashboard current — one surface, one staleness policy

The calendar caches the roster in `sessionStorage` for two minutes; the overtime layer beside it caches **nothing**. Left alone, that asymmetry is visible as a bug: approving leave put the released accounts on the board instantly while the shift they came from stayed on the calendar. Same panel, same second, two answers.

Three rules keep them in step, and a new surface that changes a roster has to honour them:

1. **A write invalidates what it changed.** [`invalidateShiftCalendarCache(uid)`](../src/hooks/useShiftCalendar.ts) and [`invalidateLeaveRequestsCache(uid)`](../src/hooks/useLeaveRequests.ts) are exported for callers **outside** these hooks, because the writes live elsewhere: leave is approved from the CA admin queue (`useAdminLeaveQueue`) **and** from a card on the shift-management grid (`ShiftCard`) — two call sites, both of which must invalidate, and the second is the one that gets forgotten. Withdrawing approved leave invalidates too: it puts the occurrence *back*.
2. **`sessionStorage` is per-renderer, so invalidation only reaches the acting user's own tab.** That is what fixes approving your *own* leave. It can do nothing for the absent agent's dashboard, which is what rule 3 is for.
3. **The calendar revalidates on `focus` / `visibilitychange`, and carries a manual refresh.** Without it the roster is read once per mount and never again, and this renderer stays open for weeks (rule 9c) — an admin's schedule edit reached a dashboard that had been sitting on its answer since it was opened. The handler calls `load()`, not `load(true)`: a hit inside the TTL costs nothing, so the refresh is free for someone alt-tabbing and is one request for someone returning later. Staleness is bounded by the TTL rather than unbounded. The **refresh button** in the panel header covers what focus cannot: an agent *watching* this screen while a roster is published or a claim is decided never blurs the window, so nothing revalidates and the two-minute cache is all they get. It refetches **all three layers** — roster, overtime and leave — because the grid draws them together and a button that refreshed one of them would leave the other two stale behind an affordance claiming otherwise, and it uses `Promise.allSettled` so one failing read cannot abandon the others. Two details are load-bearing: the boot phase is gated `&& !refreshing` (`refetch` sets the hook's `loading`, which would otherwise re-arm a boot phase hours into a session), and the skeleton branch is gated the same way — `shifts` is only replaced on success, so the week being refreshed stays readable in place instead of collapsing and dragging the scroll with it. It is icon-only with an `aria-label` and deliberately **no tooltip**: the loading and error branches reuse the same header and neither sits inside the panel's `TooltipProvider`.

**The dashboard has no month picker any more, and must not regain one.** It used to have one governing the page, because a picker that moved only the calendar could put August's roster above September's pay with both labels correct and nothing saying the two scopes differed. That risk is gone by construction rather than by coordination: the schedule navigates itself, and `SalarySummaryCard` renders the current unfinalised month — the only month a dashboard summary should mean. History has its own picker on `/ca-portal/dashboard/salary`.

> **A dashboard card must not link to a page the viewer may not hold.** The leave balance briefly linked to `/ca-portal/shifts`; `ca-dashboard` and `ca-shifts` are granted separately, so for anyone without the second one `AppLayout` redirected the click to the home page. It is now plain information with no link at all.

### A failed read is a state, never an empty list

Three surfaces on this dashboard render facts the agent acts on, and each hook builds a real error message. **Dropping one at the destructure turns a failure into a confident negative**, which on this dashboard costs money or a day off:

- **Overtime.** `useCoverageOffers` exposes `error`; ignoring it rendered *"No overtime available this week. Accounts appear here when someone's leave is approved."* for a request that failed. The board is first-come, so that is an agent losing a claim to a network error nobody told them about.
- **Leave.** `useLeaveRequests` exposes `error`; ignoring it dropped every "Off — pending" badge from the grid **and** re-enabled the request button on a shift already booked off (the API then 409s). `ShiftCalendar` now reports it once for the whole grid and withdraws the leave button while it is true — *unknown* must not render as *none*.
- **The balance card.** `LeaveBalanceCard` shows the same error with a retry rather than silently rendering no pending count and no decisions.

The correct shape already existed in the same file — `useShiftCalendar`'s error branch with its `Try again` — and is what all three now match.

### The agent is never told a leave decision, so the dashboard has to say it

There is **no notification for leave approved or denied** (§11) — the approver hears about the request, the agent never hears the answer. Before this, the only rendering of an outcome was the badge on that shift's calendar cell, which may be weeks out and invisible in the default week view: an agent could be denied a day and find out by not being on the roster.

`DecisionPills` in [`LeaveBalanceCard`](../src/components/shifts/LeaveBalanceCard.tsx) is that missing channel. Every request resolved in the last **14 days** shows as a pill naming the date and the outcome in words, until dismissed. Dismissal is `localStorage`, not a Firestore write — it is an acknowledgement, not a fact anyone else needs — and every access is wrapped, because a browser that refuses storage must still show the pill rather than hide the only place a denial appears. **If a leave-decision notification is ever added, this is the thing to reconsider, not to duplicate.**

### Overtime lives on the calendar, not beside it

The agent-facing board is a **second layer inside `ShiftCalendar`**, not a section of its own. Their own shifts are primary — filled cell, solid time, full-size avatars, always first in the cell; available cover is secondary — no fill, a dashed rule above it, an orange dot, dimmed faces. The ordering is load-bearing: a board that competes with the real roster is one people misread on a Monday morning.

It also answers the question a separate board could not — *can I actually take this?* An offer on the 14th sitting under the shift you already work on the 14th makes "inside my shift" versus "a second shift that day" visible without arithmetic, which is exactly the distinction that decides whether it pays hours.

Claiming happens in a popover off the day cell: a month cell is ~90px and the decision needs the creator, the window, whose absence it is, and who else is already in. There is no separate list view — `/ca-portal/shifts` and its `CoverageBoard` were deleted once the calendar could do everything they did.

### Limits, enforced server-side

- **No cap on accounts (2026-10-20).** There used to be one — 5 during the agent's own shift, 4 outside it — and it was removed so agents can take on more overtime. An agent may claim as many offers as they like; the admin assigning sees each claimant's load (below) and decides. The per-shift warning in Shift Management's `CreatorAssignmentField` (over 5 accounts on one shift) is a separate, soft roster hint and was left as it is.
- **Claimable — and assignable — after the window ends, until payroll closes on it (2026-11-17).** Agents forget to claim and admins forget to assign, and an ended offer used to be simply lost: its sales sat unassigned (the absent agent's occurrence is tombstoned, so nobody was on shift) and nobody was paid the hours. Now the clock bounds nothing; payroll does. `lateCoverRefusal` ([caCoverageService.ts](../src/lib/services/caCoverageService.ts)) refuses an ended offer, in both the claim and the assign route, when its month is **finalised for that agent**, is older than last month, or is last month after `resolvePayrollMonth` has moved on (the sync's window no longer reaches it, so its sales would never follow). Upcoming and in-progress windows never pay that check. A late assignment writes exactly the shift an on-time one would, and nothing else is needed because everything downstream is derived: **sales move on the next OnlyMonster sync** (or a Sales-page refresh — the derive stage re-attributes the whole open payroll window every run), and **hours are whatever the agent tracked inside the window** (§2 *Hours* — no tracked time, no hours). Sales before `ONLYMONSTER_CUTOVER_AT` never move (frozen `bx-*` rows, rule 9j), so cover dated before 6 Nov 2026 credits hours only. **Finalised months are excluded from the board (2026-11-21).** `GET /api/ca-coverage/offers` drops every ended offer dated before a floor, before it resolves names or claimant loads (rules 9 / 9i). On Coverage → To assign (`detail=claimants`, admin) the floor is the first day of the roster-wide payroll month (`resolvePayrollMonth`). Everywhere else it is the caller's own (`lateCoverFloorDay`, one snapshot read): last month until *they* are finalised for it. It is only read when the range reaches into the past, and upcoming offers are never filtered. So every ended offer an agent sees reads *Claim*, with "Already happened · still claimable". There is no *Closed* state. The claim and assign routes still run the exact per-agent check, because the admin floor is roster-wide and one agent may already be finalised in a month others are not. (History: 24-hour notice until 2026-10-20, then claimable until the window ended.)
- **4 days' notice to request leave is stated, not enforced.** Leave can be requested right up until the shift starts; the only hard boundary is a shift that has already begun. Blocking a late request would push an agent who is ill tomorrow into telling someone off-system, where no admin can see it — the approvals queue shows how much notice each request actually carries ("in 1 day") and an admin decides. The UI states the expectation in both places it appears.
- Paid leave requires a stated reason; unpaid does not.

**The load count reads the expanded roster.** `getClaimantLoads` reads `occurrencesAround` and counts every occurrence that **overlaps** the salary day — a bare `startTime` range query would show an agent on a weekly roster as committed to nothing (the recurrence bug the finders above document).

### Coverage → To assign shows each claimant's load

**Offers whose window has ended unassigned are listed under *Already happened*** (since 2026-11-17; they used to be hidden) until payroll closes on their month, below the upcoming ones, claimed first and then newest. The board fetches from the **first of last month** rather than the hook's "yesterday" so a claim made a week late is actually on the screen. The tab badge counts every upcoming offer but only the **claimed** past ones — an unclaimed past offer would otherwise pin the badge for the rest of the month. Withdraw (×) clears a past offer nobody actually covered. Assigning one says *after the fact* in its confirmation, because the sales arrive on the next sync rather than now. The *Assigned* tab spans the same range, so **Unassign / withdraw on an ended assignment is gated by the same `lateCoverRefusal`** in `DELETE /api/ca-coverage/assign` — late in and late out are both bounded by payroll, or undoing last month's cover would edit a month already paid.

Each claimant chip carries their account count for the offer's day (`Ana · 3 accts`), and hovering or focusing it opens a card with their shifts that day (window in the viewer's zone, accounts per shift with the overtime ring), any other cover they have claimed that day, how many accounts this assignment would leave them on, and their claim note. The count is on the chip itself because it is the figure claimants are compared by, and a fact only behind a hover is unreachable by keyboard (DESIGN.md §5).

It comes from `GET /api/ca-coverage/offers?detail=claimants` — **admin-only and opt-in**. `getClaimantLoads` does one roster read per claimant across the board's date span and buckets by day in memory; the agent calendar calls the same route without the flag and pays nothing. The in-shift test uses the **same** function as the assigner, so the card and the resulting shift agree about inside-versus-outside. There is no limit to flag.

### Leave balances — derived per period, never stored (2026-10-10)

**[`src/lib/leave/leaveBalance.ts`](../src/lib/leave/leaveBalance.ts) is the one balance calculation**, used by the request route, the approve/withdraw routes, the admin allowance route, the agent's card and the request dialog — so the number an agent sees and the number the server refuses on cannot disagree.

```
remaining(person, type, period) = allotment + adjustment − requests in that period that are pending or approved
```

- **Unpaid leave is a monthly allowance; paid leave a yearly one** (paid only for users with `hasPaidLeave`). The period is a salary month (`YYYY-MM`) or salary year (`YYYY`) in `Africa/Harare` — the §7 clock.
- **Unpaid leave is always charged to the pool it was asked in (2026-10-29).** The period is the salary month of the request's `requestedAt`, **not** of its shift: unpaid leave asked for in October for a November shift spends October's allowance, and November's pool is untouched until November. **Paid leave is charged to the year of the shift.** `leavePeriodOf(type, request)` is the one place this is decided — pass it the request (or `{ occurrenceStart, requestedAt: Date.now() }` for one being made), never a bare timestamp. The create route stores that same instant as `requestedAt`, so the period it checks is the one the request is later derived into. Existing unpaid requests are re-derived into the month they were asked in with no migration; if an agent had one for a next-month shift, the days move from next month's pool back to the month they requested it.
- **Agents can request leave for shifts in this salary month or the next only** (`isWithinRequestWindow`). The calendar hides the button outside that window and the request route refuses it.
- **Nothing is stored and nothing resets.** Denial and withdrawal give the day back by the request no longer counting; a new month simply has no requests in it yet; unused days are gone because each period stands alone. The old stored balances (`remainingUnpaidLeave` / `remainingPaidLeave`), reset stamps (`unpaidLeaveResetMonth` / `paidLeaveResetYear`) and charge markers (`balanceCharged` / `chargedPeriod`) are deprecated — still on old documents, read by nothing. **No migration was needed**: every request carries `occurrenceStart` and `requestedAt`, which is all a period needs.
- **The allotment** is per person, `users.leaveAllotment = { unpaidPerMonth?, paidPerYear? }`, falling back to `DEFAULT_UNPAID_LEAVE_PER_MONTH` (4) and `DEFAULT_PAID_LEAVE_PER_YEAR` (10). Typing the default back stores nothing, so the person follows the default again.
- **An adjustment** is a signed one-off for one person and one period, `users.leaveAdjustments = { unpaid: { 'YYYY-MM': n }, paid: { 'YYYY': n } }` — e.g. two extra unpaid days in November. It **sets** the period's adjustment (0 removes it), **requires a note**, and is written to the ledger with who made it. A balance can go negative when an adjustment is cut below what is already approved; it is shown as "N over", never hidden.
- Both fields are index-exempt (rule 9). Writes go through **`PUT /api/shifts/leave/allowance`**, which needs **shift-management and user-management** — exactly what editing a balance from Shift Management required before (that write went through `PUT /api/admin/users/{uid}`), so no access was widened. `GET` (everyone, or `?uid=`) needs shift-management or ca-admin and computes balances server-side from one range query on `leave_requests.occurrenceStart`.
- **Where admins set it:** Shift Management → Settings → **Leave** (everyone's allowance, with this month's, next month's and this year's balance), and a person's **Leave** tab (allowance plus an *Adjust* control per period). The Employee Registry keeps only the `hasPaidLeave` switch and points here.
- **Where agents see it:** `LeaveBalanceCard` shows unpaid days left **this month only** (no next-month figure — nothing is ever drawn from it early) and paid days left this year; each figure explains itself (allowed · adjusted · requested). `RequestLeaveDialog` shows the balance the request would draw from: this month's for unpaid, the shift's year's for paid. Admin screens still list this month and next — next month's stays full until requests are made in it.
- **Every mutation reads the person's requests inside its transaction**, so two requests landing together cannot both see "1 left" — the second's read collides with the first's write.

| Transition | Effect on that period's balance |
|---|---|
| Request created | **−1**, refused at zero |
| Approved | none — the request already held its day |
| Denied | **+1** (it stops counting) |
| Pending or approved request withdrawn | **+1** (the document is deleted) |
| Denied request withdrawn | none |

### The leave ledger and Coverage → History

**Every balance change is written to `leave-ledger` inside the same transaction that makes it** ([`leaveLedger.ts`](../src/lib/services/leaveLedger.ts)). One entry per step (`requested` / `approved` / `denied` / `withdrawn`), carrying the balance before and after as values read in the transaction, so the ledger and the balance cannot disagree. It exists because nothing else remembers. A balance is one number, and a withdrawal **deletes** its request document.

**Coverage → History** ([`LeaveHistory.tsx`](../src/components/ca-admin/LeaveHistory.tsx), served by [`GET /api/shifts/leave/history`](../src/app/api/shifts/leave/history/route.ts), same access tier as the queue) lists every approved, denied or withdrawn request with its outcome and trail, e.g. *Unpaid balance 4 → 3 requested · 3 → 4 denied*. The route merges two sources by `leaveId`:
- `leave_requests` for decided requests, including those from before the ledger, which render "not recorded" for the balance;
- the ledger alone for withdrawals, whose documents are gone.

Both queries are bounded (400 requests, 600 entries) and names resolve in one `getAll`. It is uncached (rule 9i: the queue beside it writes it), and it fetches only while the tab is open.

**Since 2026-10-10 the trail is complete.** Each entry carries its `period`, and admin changes are entries too: `adjusted` (with the admin's `note`) and `allotment` (standing allowance, `period: 'standing'`). History shows each as its own **Adjusted** row rather than grouping it under a request. Before that date, month-end resets and hand edits moved balances without an entry; the page's footnote says so.

### Leave on the salary grid — and what it pays (2026-10-12)

Two pay rules, both in [`leavePay.ts`](../src/lib/salary/leavePay.ts) (pure, tested in `leavePay.test.ts`), applied by `assembleDays` in [`caSalaryService.ts`](../src/lib/services/caSalaryService.ts) **before** the engine runs. Both builders — the single-agent month and `buildSalaryMonthForUsers` (roster, overview, payroll, import) — go through `assembleDays`, so they cannot price leave differently.

1. **No sales count during a leave shift, paid or unpaid** — even if the source credits the sale to the absent agent. The shift's accounts were released to someone else. Matching is by the sale's **timestamp** against the leave shift's window, not by salary day, so an agent on leave for one shift who works another that day keeps the second shift's sales.
2. **Paid leave pays a normal day's wage.** Approval tombstones the shift, so nothing is tracked and the day would otherwise pay $0. The day instead gets a synthetic `paidLeave` shift of **`PAID_LEAVE_HOURS` (8)**, with no grace, rated on the accounts the agent was paid on **the previous salary day**. Those are the engine's own paying accounts: in-shift overtime and `paysWage: false` cover are excluded. When the previous day had no shift (a day off, or more leave), it walks back to the most recent day that did, up to `PAID_LEAVE_ACCOUNT_LOOKBACK_DAYS` (7). If it finds nothing, the day pays on 0 accounts ($0) and the sub-row says an admin must set the account count with an override. Everything downstream is an ordinary paying shift: overrides, the `per-day` basis and the blended rate all apply. Paid-leave hours do **not** count toward `daysWorked`.

**The leave shift's window.** A request pins only `occurrenceStart`; the start used is `releasedOccurrenceStart ?? occurrenceStart`. The end comes from the shift docs already being read: approval leaves a tombstone override (recurring) or a soft-deleted doc (one-off), and both still carry `startTime`/`endTime`. A shift deleted outright falls back to `config.defaultShiftHours`. To cover a paid-leave day on the 1st, shifts are read from **7 days before the month** (`SHIFT_LOOKBACK_MS`); the time ledger still looks back only 8h.

**Reads.** The single-agent build uses the existing `userId` + `status` query. The multi-agent build adds **one** range query on `leave_requests.occurrenceStart`, the one the allowance route already runs, filtered to `approved` in memory. Neither needs a new index. Leave is now a money input, so a failed leave read **fails an open month** instead of degrading it. A finalised snapshot only loses its chip.

**The sales report agrees with the grid.** On the agent view, `GET /api/ca-salary/sales` marks each sale inside a leave window with `duringLeave` and computes its totals without those sales. The report lists such sales struck through, labelled *During leave — not counted*, and states the count under the table. This costs one extra shift range read, and only when the agent has approved leave that month. The admin ledger (`userId=all`) and the Overview matrix are sales views, not payroll, so they are unchanged.

**The chip.** `SalaryDayResult.leave` (`('paid' | 'unpaid')[]`) still marks days with approved leave. It renders as the greyscale **Paid leave / Unpaid leave** chip in `SalaryDayTable`, attached on read and replacing whatever a finalised snapshot stored. A day with paid leave expands to show a **Paid leave** sub-row that names the day its accounts were taken from. Finalised months are **not** restated: a month frozen before this shipped keeps what it paid.

---

## 7. Timezone

**`Africa/Harare` (UTC+2, no DST) is the salary day boundary for every agent**, regardless of where they live. The export is stamped in it and the roster is managed in SAST. One company-wide boundary is what makes a month reconcile exactly against the source sheet and the CRM. An overnight shift crosses it, so its post-midnight sales land on the next calendar day — on purpose (§4).

It is shown **read-only** under Shift Management → Organization settings → *Organization timezone* (`OrgTimezoneSection` in [`OrganizationSettings.tsx`](../src/components/admin/shift-management/OrganizationSettings.tsx)). Making it editable was considered and deliberately declined (2026-10-10): the zone is compiled into the helpers below, stamped onto stored `day`/`month` keys (sales, overrides, leave periods, finalised months), and must match the zone BuddyX and the CRM report in — so a change is an engineering change with a data migration, not a toggle.

[`salaryDate.ts`](../src/lib/salary/salaryDate.ts) uses **fixed-offset arithmetic**, which is exact here and nowhere else. **Do not copy those helpers to a timezone that observes DST** — they would silently mis-bucket two days a year.

Displayed *clock times* still render in the viewer's own timezone. Only the bucketing is fixed.

**The agent's roster is dated in the viewer's zone, not bucketed by salary day.** `ShiftCalendar` files shifts, overtime offers and "Today" under the viewer's calendar day, and `LeaveBalanceCard` names a leave day the same way, so a date always agrees with the time beside it: 19:00 SAST on the 24th shows as 01:00 on the **25th** in Manila. The pay day for that shift is still the 24th. Offers are stored by salary day, so the calendar fetches one day wider on each side and re-buckets by `windowStart`.

For an agent outside UTC+2 the two clocks disagree (a 23:30 SAST tip is "5:30 AM" the next day on a UTC+8 clock), so every time on the salary surfaces names its clock. [`SalaryClock.tsx`](../src/components/salary/SalaryClock.tsx) owns this: the ledger's `SaleWhen` cell shows local time, adds an inline **"Counts {day}"** chip whenever the local date differs from the sale's salary day, and on hover gives both local and SAST times. `ShiftWindow` does the same for a shift's scheduled window, and `SALARY_DAY_HINT` is the one wording of the boundary used by the Date column, the daily chart and the day banner. "Same clock" is decided by **UTC offset at that instant** (`readsSalaryClock`), not zone name, so Johannesburg/Maputo readers see no redundant SAST line.

### Never hand a raw timezone to `Intl`

`ensureUserExists` seeds `timezone: ''`, and only the onboarding profile step fills it in — so **an empty string is a normal state**, not corruption. `??` does not catch it (`''` is not nullish), and `Intl.DateTimeFormat` rejects it with `RangeError: Invalid time zone specified:` rather than ignoring it. That crashed the CA dashboard for a user who had never set one.

Two rules, and both are load-bearing:

- **Resolve at the source.** Client surfaces read `useViewerTimezone()`; server code calls `safeTimezone(...)`. Never `userData?.timezone ?? 'UTC'` — it looks correct and is not.
- **Defend at the leaf.** Every formatter that takes a timezone and passes it to `Intl` calls `safeTimezone` itself, so no caller can crash it. Defence in depth, because these helpers are reached from many surfaces.

`useViewerTimezone` also returns `isConfigured`, which drives [`TimezoneNotice`](../src/components/TimezoneNotice.tsx) — mounted app-wide in `AppLayout`, because a user with no timezone reads *every* time in the product in UTC and nothing else would say so.

---

## 8. Collections

| Collection | Doc id | What |
|---|---|---|
| `ca-sales` | content hash (Infloww) · `bx-tip-{id}` / `bx-ppv-{id}` (BuddyX, frozen) · `om-{pid}_{txId}` / `om-cb-{id}` (OnlyMonster) | One sale row — see [buddyx.md](buddyx.md#8-collections-archive) for the fields BuddyX introduced, [onlymonster.md](onlymonster.md) for OnlyMonster's |
| `ca-sales-imports` | auto | Audit record for one upload — **no longer written** (the importers are deleted); old records remain |
| `ca-salary-overrides` | `{uid}_{YYYY-MM-DD}` | An admin's edits to one day |
| `ca-salary-months` | `{uid}_{YYYY-MM}` | Frozen payout record |
| `ca-salary-config` | `current` | The rate tables |
| `ca-coverage-offers` | `{shiftId}_{start}_{creatorId}` | One account needing cover |
| `ca-coverage-notices` | `{kind}__{uid}__{day}` | Coalescing queue for the two coverage notifications (§11) |
| `ca-coverage-withdrawals` | `{leaveId}` | A cancelled absence, for the Coverage band (§11) |
| `leave-ledger` | auto | One balance change made by a leave request, for Coverage → History (§6). Only `at` (ordered) and `userId` (the delete cascade) are indexed |
| `ca-salary-tier-notices` | `{uid}_{month}` | The commission band an agent was last told about (§11) |
| `ca-notification-latches` | `payday-{month}` | Once-a-month guard on the payday reminder (§11) |
| `creator-subaccounts` | auto-id | A creator's secondary account, assignable as a peer |

**All of it is Admin SDK only, in both directions.** This is the only subsystem where a client-side read would expose one employee's pay to another. Every figure is assembled server-side by `/api/ca-salary/*`, which resolves the subject from the verified token and **never from a query parameter**.

`ca-coverage-offers` is closed too even though the board is meant to be seen by every agent: the API does something a rule cannot, which is strip the other claimants' identities for non-admin readers.

`disputes` gained `resolvedAt` (§10) — written only on a terminal verdict, queried by nothing, index-exempt.

New fields on `shifts`: `creatorIds`, `overtimeCreatorIds`, `isOvertime`, `coverageOfferId`, `paysWage`. Only `creatorIds` is queried (`array-contains` by the sub-account delete guard, `array-contains-any` by the archive cleanup — the same CONTAINS index); the rest are index-exempt (rule 9). `creators` and `creator-subaccounts` gained `archivedAt` (§2, *Archiving an account*), index-exempt. `leave_requests` gained `releasedShiftId` / `releasedOccurrenceStart` and `balanceCharged` / `chargedPeriod` (§6) on the same terms.

---

## 9. Authorization tiers

Three, deliberately not two (rule 3):

| Tier | Gates | Why |
|---|---|---|
| **Self** | An agent reading their own month | The whole point. Never widened by a query parameter — a missing `userId` means "mine", not "everyone's". |
| **`ca-admin` page permission** | Importing sales, editing a day, assigning cover | Day-to-day payroll a CA manager runs without being a system admin. |
| **Admin claim** (`token.admin`) | Rate tables, finalising and reopening | Policy and money-locking. A rate change silently restates every open month; finalising decides what was paid. Neither should ride on a permission granted in two clicks on the Sharing page. |

Helpers: [`salaryAuth.ts`](../src/lib/salary/salaryAuth.ts).

---

## 10. Where things live

**Page split is by object, not by team.** Shift Management keeps shift CRUD and gains creator assignment on the shift itself — it already owns the calendar, the modal and recurrence. CA Admin owns money and the absence pipeline.

```
/admin-portal/shift-management
  Overview      ← needs-attention queue, today timeline, 7-day panels
  Schedule      ← creator chips on each card + the picker in the modal,
                  each account marked Regular or Overtime (unpaid, in-shift)
  Analytics · Settings (policy, leave balances, screenshot storage)
  + person sheet from any name: Timesheet · Screenshots · Shifts ·
    Analytics · Leave · Tracking settings

/ca-portal/admin            (tabbed)
  Overview      the month above the roster — agent × creator matrix,
                agent profitability, creator leaderboard, payroll share,
                attention band (every agent name opens them on Payroll)
  Payroll       sortable roster + "Finalise N ready" → one agent's editable
                month, prev/next (tab id `salaries`; `?agent=` deep links)
  Sales         every sale in a date range (≤ 93 salary days), newest first,
                paged: attention band, assign/reassign per row or in bulk,
                the off-schedule check against shifts.creatorIds · Mapping
                — see buddyx.md §5b
  Coverage      leave approvals → offer board → assign · History (outcomes
                + balance trail)
  Rates         tiers, wage table, grace, deduction, rate basis — saved
                through a dry run (`PUT ?preview=1`) that shows payroll
                before/after for every open month and who changes tier
  Disputes      the admin desk — bulk bar, all filters (unchanged)

/ca-portal/dashboard        LEFT  salary card · leave balance · shift calendar
                                  (own shifts + overtime + request leave)
                            RIGHT Sale Disputes — the open review queue, recent
                                  verdicts on your own claims, and what is still
                                  waiting. New dispute + All disputes (dialog).
/ca-portal/dashboard/salary Overview (+ "How this was calculated") · Daily
                            breakdown · Sales report (breakdown
                            first: tips/PPV tiles, daily chart, by creator/type,
                            then the ledger; transfers in and away)
/ca-portal/chatter-analytics · /ca-portal/fan-analytics   analytics — onlymonster.md
/ca-portal/disputes         REDIRECT → /ca-portal/dashboard?disputes=1
```

### Disputes moved onto the dashboard (2026-09-18)

`/ca-portal/disputes` was a whole page for a queue that is empty most days, and
it was the only place an agent could learn that a sale they had claimed was
decided. So the one thing with somebody waiting on the other end of it lived
behind a nav item nobody had a reason to click, while the dashboard — which
they do open — ran at `max-w-5xl` with a third of the window unused beside it.

The page's contents are now the dashboard's **right-hand column**
([`SaleDisputesPanel`](../src/components/disputes/SaleDisputesPanel.tsx)), in
three blocks ordered by whether anyone is waiting: **Needs your review** (the
only block with buttons), **Decided** (verdicts on your own claims), **Your
claims** (open, with the stage each is sitting at). Four review rows and three
claim rows; past that the count links into the dialog.

Five things about the move are load-bearing:

- **The page is a redirect, not a deletion.** Five notification `actionUrl`s
  point at `/ca-portal/disputes` (§11), and a notification is the slowest link
  in the product — one sitting in a tray from last month is still live, and the
  Telegram copy is out of our hands entirely. Re-pointing the factories would
  fix every message sent from here on and break every message already sent. The
  route forwards to `/ca-portal/dashboard?disputes=1`, which opens the
  All-disputes dialog on arrival, so that click still lands on disputes.
- **The `ca-disputes` pageId is gone** from `definitions.ts`, and
  `POST /api/disputes` is therefore gated on **`ca-dashboard`** — a
  `checkPageAccess` against a pruned page refuses everyone. The tier is
  unchanged in substance: the write is hard-scoped to `createdBy: token.uid`.
  **Anyone who held Disputes but not Dashboard needs Dashboard granting.**
- **The full workspace is one component, rendered in a dialog.**
  [`DisputesWorkspace`](../src/components/disputes/DisputesWorkspace.tsx) is the
  old page body verbatim — both paginated feeds, both Open/Resolved tabs, the
  ledger table, the "How disputes work" note. The page lost its route and
  nothing else, and there is no second implementation to drift.
- **The column reads one endpoint, not three.**
  `GET /api/disputes/summary` answers all three blocks in **two** Firestore
  queries with one batched name resolution. Assembled from the paginated list
  it would be three requests, and one of them (`created-resolved`) already
  scans every dispute the caller ever filed — so the "open" query would be a
  strict subset of it, run twice (rule 9). Neither query orders or ranges, so
  both are served by equality merge-join on single-field indexes: **no
  composite index, nothing to deploy with the code.**
- **Verdicts live in exactly two places and share their machinery.** The
  compact row's tick/cross and the detail dialog's Approve/Reject both call the
  panel's one `rule()`, and both open the same shared
  [`RejectReasonBar`](../src/components/disputes/disputeUi.tsx) — which the wide
  queue on the dialog now uses too. Three copies of a reason field is how one of
  them quietly loses its `Esc` handler.

### A dispute's `Creator` can be a sub-account, and the serialiser did not know

`serialiseDispute` resolved creator names with one `creators where creatorID in
[...]` query and fell back to `?? data.Creator` on a miss. **Sub-account ids are
Firestore auto-ids in a space disjoint from `creators.creatorID`** (rule 9h), so
that query could never match one — and a dispute raised against "Cole (Fansly)"
rendered the literal string `YF7WLhnq7aRXJqUsMHKN` on every dispute surface in
the app. The client roster knew the name the whole time; the payload overrode it.

Two changes, at both ends:

- [`disputeSerialise.ts`](../src/lib/services/disputeSerialise.ts) now resolves
  the leftovers **by document id**, with one `getAll` over only the ids that
  missed — not a second scan of the roster. A sub-account with no photo of its
  own inherits the parent's, the same way `getAssignableAccounts` does it, and
  any parent fetched for that purpose is cached into the same map.
- [`DisputeCreatorChip`](../src/components/disputes/disputeUi.tsx) is now the
  single place this subsystem draws a creator, and it offers the server's name
  to `CreatorChip` as an override **only when the server actually resolved
  one**. Otherwise the chip falls back to the shared roster, which is the better
  informed of the two. Four call sites — the dashboard column, the detail
  dialog, the wide review queue and the ledger — plus the admin table, which was
  drawing creators through `UserChip`. All five were rule 7 drift: creators
  render through `CreatorChip`, people through `PersonTag`/`UserChip`.

### `resolvedAt`, and why the dashboard needed it

A dispute carried no record of *when* it was decided, only `createdAt`. That is
the difference between "decided in the last fortnight" and "filed in the last
fortnight", and a dispute raised in March and ruled on today is news the second
reading cannot surface. Both approval routes and the bulk route now stamp
`resolvedAt` on a **terminal** verdict — an admin ruling either way, and a CA
*rejection*, which is terminal for the filer because they refile rather than
wait. A CA *approval* does not stamp: the dispute is still moving.

It is absent on every dispute settled before the field existed, and the
serialiser leaves it `null` rather than defaulting — an absent stamp reads as
"not decided recently", never as the epoch, which is the only reading that does
not resurface a two-year-old verdict as news. Nothing queries it, so it is
index-exempt in `firestore.indexes.json` (rule 9).

**Decisions are dismissible, per browser.** A verdict sits in the Decided block
for 14 days or until acknowledged, in `localStorage` — the same mechanism, the
same window and the same reasoning as `LeaveBalanceCard`'s leave decisions
(§6): it is an acknowledgement, not a fact anyone else needs, and a Firestore
write per dismissal would be a document update to say "I saw that".

### The Overview tab

The **first** tab of CA Admin and its landing view. Payroll answers "what do I pay this agent"; Overview answers the two questions that only exist one level up — **which creators the money came from**, and **whether any of it rests on one person**. It is the individual sales report's `By creator` breakdown lifted to the whole roster, which is the read that breakdown could never give: an agent's own top creator says nothing about whether that creator has anyone else on them.

Five parts, in reading order:

- **Header strip** — gross, payroll cost, **payroll share of gross**, **profit after pay**, hours, agents earning. Payroll share and profit are the figures on this surface that appear nowhere else, and they are why the strip earns its space: gross and payroll each mean something only next to the other.
- **Attention band** — the ways a month is quietly wrong, rolled up across the roster: days with sales but no shift, agents with no sales at all, creators with exactly one agent earning on them, creators that earned last month and nothing this month, and admin-edited days. Takes the *attention needed* tint and **no motion** (DESIGN.md §5). Each line **names its rows**, not just a count. It states plainly when there is nothing to check — a check that vanishes when it passes is indistinguishable from one that never ran.
- **Agent × creator matrix** — gross per intersection, shaded against **one scale shared by the whole grid** so a cell reads both along its row (this agent's earners) and down its column (who carries this creator). Per-row scaling would destroy the second read, which is the one not available anywhere else. Ten creator columns, the rest folded, expandable. The agent column is sticky; the grid scrolls sideways at the 1024px floor and a matrix whose row labels scroll away is unreadable.
- **Profitability by agent** — each agent's net revenue, commission, wage, **profit** (net − salary), margin and profit per paid hour, ranked by profit, with an All-agents foot. Loss-making agents (with sales) are also named in the attention band.
- **Creator leaderboard** — gross, share, sales, **agents covering**, and the month-over-month move. A creator at 30% of the month with one agent on them is a very different fact from the same 30% split four ways.

**The agent sub-label is a roster fact, not a sales one.** Under each name in the matrix sits how many accounts that agent *works* — `accountCount`, the distinct `creatorIds` across their own shifts for the month. It used to be `Object.keys(byCreator).length`, the number of creators that produced sales, which reported an agent on four accounts as "1 creator" in a month where one of them sold. The bars along the row already say which creators earned; the sub-label is the denominator you read them against, so it must not be the same number.

Three things about how it counts:

- **Ids, never grouped.** A sub-account is an assignable peer and counts as one account toward its assignee (rule 9h). The creator and sub-account id spaces are disjoint, so a `Set` of ids is the whole implementation — do not fold sub-accounts under a parent before counting, and do not weight one as a fraction.
- **Cover is named separately** (`coverAccountCount`, rendered as `+N covered`), because an overtime shift or in-shift cover is somebody else's account for a day, not part of this agent's standing roster — the same split the wage engine makes (§6). An account both covered and held counts once, as held.
- **Month-scoped.** An account added mid-month is included. That is the honest answer on a surface whose every other figure is a month.

Three calls worth not re-litigating:

- **Month-over-month is gross, never payroll.** A payroll comparison needs a second `buildSalaryMonthForUsers` — six more queries — for a figure nobody reconciles against. Gross costs one extra query for the previous month's sales.
- **Deltas carry no hue.** A fall is information, not an error state; colouring every row green-or-red spends the palette on the ordinary case, exactly as `signedMoneyClass` already argues. The few movements that need acting on are escalated into the attention band.
- **The matrix shades, the leaderboard bars.** Both ramp from the same Action Blue token against the same kind of shared scale. A bar inside an ~80px matrix column degenerates into a two-pixel sliver beside a right-aligned number, so the matrix uses a tint; the leaderboard's rows are wide enough to keep the sales report's bar-behind-the-row idiom.

**Read budget.** `GET /api/ca-salary/overview` reads the month's sales **once** and passes them to `buildSalaryMonthForUsers` via its `salesByUser` option, which would otherwise query them again — so the matrix and the totals are built from the same rows, cannot disagree, and cost one query between them. The previous month adds exactly one more query, for sales only. Creator photos cost nothing: the client joins the roster from `useCreators` (a module-level shared store) on the **folded stage name**, since sales carry a creator *name* typed into the export, not a creator id. A name that matches no creator still renders — `CreatorAvatar` hashes its initials colour from that same string (rule 7), so an unrecognised creator looks like a creator rather than a rendering failure.

**Profitability is net − salary, and both sides come off the month result.** Net, not gross: the platform's cut (`deductionRate`, default 20%) never reaches the agency, so a margin on gross overstates every agent by that much. Salary, not wage: commission is also something we pay. Both are read from `buildSalaryMonthForUsers`'s totals rather than from the live sales rows, so it costs **no extra read** and a finalised month compares frozen net with frozen pay — the one pairing on this tab that does not mix live and frozen figures (below). `Per hour` divides by payable hours, because the total alone ranks an agent on 40 hours level with one on 160. It says nothing about the creator's own split or any other agency cost; it is the agent's contribution after their pay, not the agency's bottom line.

**A finalised month shows live revenue against frozen payroll, on purpose.** Its `totals` come from the snapshot while its sales rows stay live, so a late import moves the revenue columns and not the payroll ones. That is the honest pairing — the header strip says how many months are frozen.

**One month governs each page, and so does one day.** In CA Admin the month is owned by **the page**, not by either panel, and Overview and Payroll share it — they are read together, and a month that only moved on one of them is how a figure gets quoted from the wrong one. The dashboard's `MonthPicker` drives the salary card *and* the calendar; on `/salary` the month lives in `?month=YYYY-MM` so a link can point at one. A month change also **clears the inspected day** — the day picked from the Daily breakdown to filter the Sales report. Left alone it outlived its month and the tab requested September's sales for a day in August: an empty list under a banner naming the August date. Any new control that changes the month has to clear it too.

**`SalesReport` is cached and capped.** Radix unmounts an inactive `TabsContent`, so every visit to the Sales tab used to be a full re-fetch of the month's transactions; it now reads through `queryCache` on the same 60s TTL `useSalaryMonth` uses, and a write (a payroll delete) forces past it. The table renders the first 150 rows with a "show the rest" step, filters through `useDeferredValue`, the ledger's filters are fan/ID/creator search, a creator dropdown, an All / Tips / PPV `ToggleGroup` (on `sale.kind`, the same control as CA Admin → Sales) the finer Type dropdown, and a start / end `DatePicker` pair (default: the 1st → today, or the whole month for a past one; bounded to the viewed month and dropped when the month changes), all ANDed client-side over the one fetched month — the range filters on `sale.day` (the SAST salary day) and never refetches; the agent's own report (not an admin reading someone else's) carries the line *"If you are missing sales, dispute them"*, with *dispute* linking to `/ca-portal/dashboard` where the dispute panel sits; and both tabs' scroll containers are focusable, named regions — a table that only scrolls under a pointer is a WCAG 2.1.1 failure, and at the 1024px window floor the rightmost column is off-screen.

### Key files

| File | What |
|---|---|
| [`salaryEngine.ts`](../src/lib/salary/salaryEngine.ts) | The whole calculation. Pure. |
| [`salaryDate.ts`](../src/lib/salary/salaryDate.ts) | Day/month keys in the salary timezone |
| [`salaryConstants.ts`](../src/lib/salary/salaryConstants.ts) | Defaults, the history floor, the cutover |
| [`scheduleMatch.ts`](../src/lib/salary/scheduleMatch.ts) | Sales against the shift schedule — `scheduleHolder`, which the retired BuddyX sync credited each `bx-*` sale by, and the off-schedule flag (display). OnlyMonster's pay path uses its own strict attribution (`attributeAll`, `payPlan.ts`) |
| [`caSalaryService.ts`](../src/lib/services/caSalaryService.ts) | Firestore + the assembler |
| [`caCoverageService.ts`](../src/lib/services/caCoverageService.ts) | Offers, claims, assignment |
| [`leaveCoverage.ts`](../src/lib/services/leaveCoverage.ts) | Leave approval → release, and withdrawal → revert. `resolveLiveOccurrence` re-resolves a pinned request against the live roster first — see §6 |
| [`leave/leaveBalance.ts`](../src/lib/leave/leaveBalance.ts) | The leave model: periods, the request window, allotments, adjustments and `computeLeaveBalance` — pure, shared by server and client. See §6 |
| [`shifts/leave/allowance/route.ts`](../src/app/api/shifts/leave/allowance/route.ts) + [`useLeaveAllowances.ts`](../src/hooks/useLeaveAllowances.ts) | Everyone's allowance and balances (GET), and allowance / adjustment writes with ledger entries (PUT) |
| [`leaveMatch.ts`](../src/lib/utils/leaveMatch.ts) | The tiered leave ↔ occurrence matcher, shared by the release, the admin week view and the agent calendar |
| [`caNotifications.ts`](../src/lib/services/caNotifications.ts) | Recipients, delivery, the tier gate and the payday latch |
| [`coverageNotices.ts`](../src/lib/services/coverageNotices.ts) | The coalescing queue and the withdrawal record |
| [`AdminOverview.tsx`](../src/components/ca-admin/AdminOverview.tsx) | The Overview tab — the matrix, agent profitability, the leaderboard and the attention band |
| [`CommissionLadder.tsx`](../src/components/salary/CommissionLadder.tsx) | The stepped scale, drawn as steps. The current band is chosen **by position**, never by percent — two tiers sharing a rate would both light up |
| [`SalaryDerivation.tsx`](../src/components/salary/SalaryDerivation.tsx) | "How this was calculated" on the agent's salary page: commission by rate band (a run of days, because the ratchet only climbs) and hourly pay by rate, summed from the month result already on the page — so it cannot disagree with the headline. Edited days are counted where they land and named |
| [`AdminSalaries.tsx`](../src/components/ca-admin/AdminSalaries.tsx) | Payroll: the sortable roster, **Finalise N ready** (§5), and one agent's month with prev/next |
| [`AdminRates.tsx`](../src/components/ca-admin/AdminRates.tsx) | The rate tables. Tier order is checked while typing; saving goes through the dry run, priced by `buildSalaryMonthForUsersUnder` — one set of reads, two configs |
| [`SalaryDayTable.tsx`](../src/components/salary/SalaryDayTable.tsx) | The month grid, read-only and editable |
| [`useLeaveRequests.ts`](../src/hooks/useLeaveRequests.ts) | **Module-level shared store**, like `useCreators`. The CA dashboard mounts it twice by design (balance card + calendar); per-instance state meant two identical requests on mount and a badge that went stale while the calendar beside it refreshed. Exports `invalidateLeaveRequestsCache` for writers on other surfaces — see §6. |
| [`useShiftCalendar.ts`](../src/hooks/useShiftCalendar.ts) | The agent's own roster, cached per month and revalidated on window focus. Exports `invalidateShiftCalendarCache` — see §6. |
| [`CreatorChip.tsx`](../src/components/creators/CreatorChip.tsx) | **The house pattern for showing a creator** — `Avatar` + profile picture, initials fallback seeded from the stage name |
| [`creatorAccountService.ts`](../src/lib/services/creatorAccountService.ts) | Creators + sub-accounts as one assignable list; validates ids across both collections |
| [`useCreators.ts`](../src/hooks/useCreators.ts) | Module-level shared store behind every creator chip — one fetch, one parse, one `Map` per page |
| [`SaleDisputesPanel.tsx`](../src/components/disputes/SaleDisputesPanel.tsx) | The dashboard's Sale Disputes column — review queue, verdicts, your open claims, and the three dialogs behind it |
| [`DisputesWorkspace.tsx`](../src/components/disputes/DisputesWorkspace.tsx) | The old `/ca-portal/disputes` body, now rendered inside `AllDisputesDialog` |
| [`disputeSerialise.ts`](../src/lib/services/disputeSerialise.ts) | One projection of a `disputes` doc, shared by the paginated list and the summary. `resolveNames` is what keeps a dispute list off an N+1 |
| [`useDisputeSummary.ts`](../src/hooks/useDisputeSummary.ts) | The column's single read. Uncached and revalidated on focus — a verdict is a decision someone is waiting on |

---

## 11. Notifications

**They are in.** Ten events notify, restored after the deliberate pre-launch silence — the figures have been trusted long enough to tell people about them. Copy lives in `notificationContent.ts` and the catalogue in `automatedNotifications.ts`, under the `Coverage` and `Salary` categories (cross-cutting rule 15); the full event → factory table is in [notifications.md](notifications.md#notification-events--factory-functions).

| Event | Who is told | Gate |
|---|---|---|
| Leave requested | One named approver | — |
| Approved leave withdrawn | One named approver | Only for leave that was **approved** — a pending request nobody acted on changes nothing |
| Overtime assigned | The assignee | **Coalesced** per agent per day · fires from **both** assignment routes |
| Overtime cancelled | Each agent who was covering | **Coalesced** per agent per day |
| Overtime still unassigned | One named approver | The day before the shift, from 09:00 salary-local · remembers the offers it has chased |
| Overtime still available | Every chat agent but the absentee | The day before, from 09:00 salary-local · only offers with **no claims** · remembers the offers it has chased |
| Overtime claimed | One named approver | **Coalesced** per claimant per day · a claim withdrawn before the flush is taken back out · the approver's own claims are not announced |
| Payday in 3 days | Every chat agent | Once per month, latched |
| Salary finalised | That agent | — (reopening notifies nobody) |
| Commission tier reached | That agent | Once per band per month, and only upwards |

Seven decisions inside that table are load-bearing.

**The leave alerts name one uid.** `CA_LEAVE_ALERT_RECIPIENT_UID` in [`caNotifications.ts`](../src/lib/services/caNotifications.ts), one definition, the same carve-out from "never hardcode a uid" as the OF Manager diagnostics. Leave approval is one person's queue; every admin hearing about every request is noise.

**Coverage notifications are coalesced, and the delay lives in a cron.** One absence releases every creator the agent was covering, and an admin assigns them one at a time — so an assignment **queues** into `ca-coverage-notices` (one doc per `kind`+agent+day, names merged with `arrayUnion`) and `/api/cron/ca-notifications` sends it once the queue has been quiet for 3 minutes, then deletes it. Assigning four accounts to one agent produces one message naming four creators. There is no "sent" flag: a notice either exists (owed) or does not (delivered). The delay cannot sit inside the request — a serverless function is not going to still be there in three minutes, and a message that never arrives is worse than one eight minutes late.

**The unassigned chaser is the one notification that fires because something did *not* happen.** An offer released by approved leave sits `available` until an admin assigns it, and until now nothing said so — the board was a screen someone had to remember to open. `remindUnassignedOffers` runs on the same 5-minute cron, holds until **09:00 in the salary timezone** (the chaser is for a working day, not a phone at 02:00), and names only the accounts *still* on the board for **tomorrow**, so a partly-assigned absence chases the remainder. Its gate is deliberately **not** a once-a-day latch but a set of offer ids, in `ca-notification-latches/overtime-unassigned-{day}`: leave approved at lunchtime releases accounts onto tomorrow's board after the morning tick, and a plain latch would swallow exactly the accounts most likely to go uncovered. The ids are marked inside a transaction **before** the send, so two overlapping ticks cannot both chase the same offer — the same trade the payday latch makes. An offer assigned and then unassigned is not re-chased: the approver moved it by hand and knows it is there.

**The roster gets its own half of that chase (2026-10-20).** `remindUnclaimedOffers`, same tick, same 09:00 hold, same offer-id memory in its own latch (`ca-notification-latches/overtime-unclaimed-{day}`, reusing the already-exempt field names so no index change). It tells every chat agent about tomorrow's offers **nobody has claimed** — an offer with a claimant is waiting on the approver, not the roster, so it is left out. Every offer for tomorrow is still claimable (claims stay open until the window ends), so nothing else is filtered. The absentee is never told about their own released accounts: recipients are grouped by which pending offers they may claim, one message per group.

**A claim tells the approver, through the same queue (kind `claimed`).** A claim is interest, not a booking (§6), so the next move is the approver's — and until now nothing told them one had happened. `POST /api/ca-coverage/claim` queues into `ca-coverage-notices` as `claimed__{claimantUid}__{day}`; the flush names the claimant from their `users` doc and sends to `CA_LEAVE_ALERT_RECIPIENT_UID`. `userId` on this kind is the *claimant*, not the recipient — it is the only kind where they differ. `DELETE` on the claim `arrayRemove`s the creator from the queue, so a claim taken back inside the quiet period is never announced (a queue left empty is skipped and deleted by the flush); one already sent cannot be recalled. No new Firestore field, so no rules or index change.

**Dispute decisions are coalesced too, through a second queue.** Same mechanism, different shape: a reviewer rules on a whole screen of disputes in one sitting, so each decision **queues** into `ca-dispute-notices` (one doc per `stage`+`outcome`+filer, count incremented, reasons merged with `arrayUnion`) and the same cron sends it after the same 3-minute quiet period. Three things differ from the coverage queue and each is deliberate:

- **Outcome is part of the key.** Approved and rejected are different messages with different `type`s, so a sitting that approved two of someone's disputes and rejected one produces **two** notifications, not one blurred summary. An agent must hear both facts.
- **`count` is a counter, not a name list.** Nothing in the copy names the disputes — "3 of your disputes have been approved" — so the queue carries a `FieldValue.increment` rather than merging labels. `reasons` is the arrayUnion, de-duplicated, which is why ten rejections citing the same reason produce one `REASON:` clause and a mixed batch produces `REASONS: a; b`.
- **`count` lets a caller queue a set at once.** It is what the retired admin bulk bar used; today every decision is one dispute.

**There is no admin queue any more (2026-10-19).** The holder's approval is final and moves the sales (buddyx.md §5), so the CA Admin → Disputes tab and its bulk bar (`PATCH /api/disputes/bulk-approval`) are gone. Admins audit instead, on CA Admin → Sales: a **Moved by dispute** feed with *Overturn*, attention lines for claims nobody holds, and a **Disputed** ledger view (buddyx.md §5b). The `stage: 'ca'` approved notice now tells the filer the sale **has moved**.

**Both doors to overtime send it, not just the board.** Assigning released accounts on the Coverage board queues the notice, and so does an admin marking accounts **Overtime** on a shift in Shift Management — `queueOvertimeAssignedForShift` in the same file, called by `POST /api/shifts` and `PUT /api/shifts/[shiftId]` after the write and non-fatally. For a long time only the first did, so an agent given overtime by a roster edit was never told and found out by looking at their calendar, if they looked. Three things make the second route safe to add:

- **It sends only what is *newly* overtime**, diffed against the marks the shift already carried. Without that, moving a shift by an hour re-announces cover the agent was told about last week, which is how a notification becomes one people mute.
- **A shift reassigned to a different agent announces all of them.** The diff is against the *document*, and the previous holder's marks say nothing about what the new person knows.
- **It shares the queue**, so a board assignment and a roster edit landing on the same agent and day merge into one message rather than racing to send two.

Its one honest limitation: a **recurring** shift is announced by its first occurrence's date, because the copy names a single date. That understates a standing arrangement rather than misstating it, and the message already sends the agent to their calendar. There is deliberately **no** counterpart when an admin *un*-marks an account — `overtimeCancelled` states that the absent agent withdrew their leave, which would be a lie here, and inventing copy is a decision rather than a fix (rule 5).

**Reopening a month is silent on purpose.** Finalising says "your salary is on the way", which is the thing the agent has been waiting to hear. Reopening is an admin correcting something mid-flight, and telling an agent their locked month has come unlocked — before anyone knows what it will settle at — invites a question nobody can answer yet. The finalise that follows is the message.

**The tier notice needs memory, because salary is derived.** Recomputing a month says what band an agent is *on*, never what band they were last told about, so `ca-salary-tier-notices/{uid}_{month}` holds that. First sight of an agent-month writes a **baseline** rather than announcing one, or the 1st of every month would greet everyone with "you are now earning 2.5%". Only an increase notifies; a band that falls (a large reversal dated mid-month) lowers the stored mark silently, so re-crossing notifies again. It fires through `tierNotices.announceTierCrossings` from everything that moves gross: the BuddyX sales sync, an approved dispute or admin un-transfer (which move a sale between two agents), the historical Infloww import, and the override endpoints, which already recompute the month.

### Withdrawing approved leave

The mirror image of the release, in [`revertOccurrenceCoverage`](../src/lib/services/leaveCoverage.ts). `DELETE /api/shifts/leave/[leaveId]` on an **approved** request has to undo three things, in this order of importance:

1. **The overtime someone else was assigned goes away**, with the shift that pays for it — the one write here that touches money. Leaving it would pay two people for the same accounts on the same day. An overtime shift carrying several merged offers loses the creator, not the shift, until the last one goes.
2. **The offers leave the board**, *deleted* rather than marked `cancelled`. Offer ids are derived from the occurrence, so re-approving the same leave has to be able to post them again and `createOffersForOccurrence` writes with `merge: false`.
3. **The original occurrence comes back** with the creator assignment it always carried — the tombstone override is deleted for a recurring series, `isDeleted` is lifted for a one-off. Nothing ever removed `creatorIds` from that shift, so restoring the occurrence restores the assignment.

The offers are found by the indexed `day` equality and filtered on `leaveId` in memory: `leaveId` is index-exempt (rule 9) and a day holds a handful of offers, so buying an index for it would be the wrong trade.

All of it runs **after** the withdrawal commits and is non-fatal, the same shape as the release on approval — the agent asked to cancel, the cancellation succeeded, and a board that could not be tidied must not surface as "could not cancel your leave".

**Because the offers are deleted, the Coverage tab needs a record.** `ca-coverage-withdrawals/{leaveId}` holds who withdrew, the day, every account that came off the board, and each agent whose overtime was taken back with what they lost. `GET /api/ca-coverage/offers` serves it to admins only (it names people, which is roster information rather than board information) and `AdminCoverage` renders it as an interrupt band on the DESIGN.md §5 recipe — attention tint, static dot, no motion. It names the reverted agents in full rather than counting them: "2 reverted" does not tell an admin whether to go and speak to anyone.

### Collections added

| Collection | Doc id | What |
|---|---|---|
| `ca-coverage-notices` | `{kind}__{uid}__{day}` | A coalescing queue waiting for its quiet period. Deleted on send. |
| `ca-dispute-notices` | `{stage}__{outcome}__{uid}` | The same, for dispute decisions. Counts rather than names. Deleted on send. |
| `ca-coverage-withdrawals` | `{leaveId}` | A cancelled absence — the Coverage tab's band |
| `ca-salary-tier-notices` | `{uid}_{month}` | Which commission band the agent was last told about |
| `ca-notification-latches` | `payday-{month}` · `overtime-unassigned-{day}` · `overtime-unclaimed-{day}` | The once-a-month guard on the payday reminder, and the offer ids the approver's chase and the agents' nudge have each already sent for that day |

All five are Admin-SDK-only (`allow read, write: if false`) and every field on them is index-exempt except `ca-coverage-withdrawals.withdrawnAt`, which the band orders by.

---

## 11c. Admin Overview: sales names vs creator ids

`GET /api/ca-salary/overview` is the one place in this subsystem that has to join **sales** to **shifts**, and the two do not share a key. An Infloww sale carries the creator *name* typed into the old `.xlsx` export, plus a `creatorId` only where the historical import could resolve that name (BuddyX rows always carry one); a shift carries `creatorIds`, real creator document ids. Anything spanning both needs `buildCreatorIdResolver`.

The export's names are also routinely shorter than the roster's stage names — "Liam" for Liam Heng, "Adam" for Adam Horváth, "Cole" for Cole Bentley — so an exact folded match resolves only some of them. The resolver takes an exact match first, then a **word-boundary prefix**, and **only when exactly one creator matches**: "noah" is a prefix of both Noah Green and Noah Ryder, and guessing there would attribute one creator's coverage to another. Ambiguous or unmatched resolves to `null`.

**The distinction the `attention` findings turn on.** `agentCount` counts agents who *recorded a sale* on a creator — a revenue fact. `assignedAgentCount` counts agents *rostered* onto them — a coverage fact. The solo-coverage finding once used the first while claiming the second, and reported "nobody to fall back on" for a creator three agents were working, because only one of them had closed a sale that month. At low revenue that check inverts entirely: it fires hardest on the accounts where a lone seller means least. It now reads shift assignments.

**The Creators-by-revenue table names both facts, in two columns.** `Sellers` is `agentCount`, `Cover` is `assignedAgentCount`, and the `Sole cover` chip beside the creator's name fires on the second. They were one "Agents" column and a `One agent` chip reading the sales number, which is how the table came to contradict the finding above it. Do not collapse them again — they disagree routinely, and the disagreement is the useful part.

`assignedAgentCount` is `null`, not `0`, when coverage cannot be read — the name matched nothing, or no shift that month carried an assignment (`creatorIds` is absent on every shift created before assignment existed, which is also why the engine has an inferred-account-count fallback). Those creators are **omitted from the solo finding and reported in `unmeasuredCreators`** instead. Assuming they were uncovered would manufacture exactly the false alarm this replaced; omitting them silently would give a coverage check that skips rows and still looks complete.

---

## 11b. Creator avatars: format, caching and render cost

Avatars went from a handful of rows to **every cell of the shift calendar**, which turned two latent inefficiencies into real ones.

**The format.** Every creator avatar is a **256px WebP**, encoded server-side by [`creatorPhotoService`](../src/lib/services/creatorPhotoService.ts) — the single place that decides how one is stored. Whatever an admin uploads is decoded by `sharp`, EXIF-rotated, square-cropped (`fit: 'cover'` — an avatar is drawn in a circle, so cropping at encode time means no pixel is downloaded to be thrown away), and re-encoded. A phone JPEG drops from megabytes to single-digit KB.

**The thumbnail, and why avatars no longer hit the network.** Each upload also produces a **64px WebP as a `data:` URI**, stored on the creator doc as `photoThumb` and returned inline by `/api/creators`. This is the fix for "creator avatars take forever and sometimes never load", and the diagnosis is worth keeping: the bytes were never the problem. Thirty avatars on a shift calendar were thirty separate cross-origin requests to `firebasestorage.googleapis.com` — a host that is **not a CDN** and validates the `?token=` on every request — so the cost was thirty round trips of *latency*, and thirty independent chances to fail. Inlining the thumbnail removes the request class entirely: the face arrives in the same payload as the name and paints in the same frame.

64px is chosen, not rounded: the largest place the shared roster is rendered is `size-8` (32px, the creator-management table) and every other call site is 16–24px, so 64 covers the biggest of them exactly on a 2× display and is never upscaled. Quality is 68 rather than 88 — these bytes are paid by every consumer of the roster, and the difference is invisible in a 20px circle. `encodeCreatorThumb` derives from the **stored 256px object**, not the original upload, so the thumbnail is guaranteed to be the same crop as the full image (two independent `position: 'attention'` passes at different resolutions can legitimately pick different windows, which would show as the face jumping when a surface upgrades). It returns `null` rather than throwing, and anything over `MAX_CREATOR_THUMB_BYTES` (6KB) is dropped — a creator without a thumbnail simply renders from `photoURL` as before, so this degrades the optimisation and never the feature.

Validation is by **decode, not MIME**: the client's `contentType` is ignored and `sharp` must report a whitelisted format, which rules out renamed archives and polyglot files. Re-encoding also strips EXIF, including GPS (rule 10). Same pattern as `modelSubmissionService.ingestImage`.

**The cache header.** Creator photos were uploaded with no `cacheControl`, so Firebase served the download URL as `private, max-age=0` and the browser re-fetched every avatar on every page load. They are now written with `private, max-age=604800, immutable`. `immutable` is safe *because* the URL carries a `firebaseStorageDownloadTokens` value regenerated on every upload — replacing a photo yields a different URL, so a cached copy can never be the wrong one.

All three only apply to new writes, so `POST /api/admin/creators/photo-cache` (admin claim, `?dryRun=true` to preview) normalises the existing fleet: a non-WebP photo is re-encoded, which changes its path (`avatar.jpg` → `avatar.webp`) and mints a new token, so `photoURL` is rewritten and the old object deleted; one already in the right format is **repaired in place** — `setMetadata` for a missing cache header, a thumbnail derived from the existing object for a missing `photoThumb` — leaving bytes, token and URL alone. It converts **sequentially** — decoding eight full-resolution images at once is how a serverless instance meets its memory ceiling. **Run it once**; idempotent, and deletable once the fleet is converted. Until it has run, every avatar is still on the `photoURL` path, which is what the preconnect below covers.

**The read.** `useCreators` was per-consumer `useState` + `useEffect`, which meant thirty chips did thirty `sessionStorage` reads, thirty `JSON.parse`s and thirty fetches-or-cache-checks. It is now a module-level store read through `useSyncExternalStore`:

- One `sessionStorage` parse per page load, at module init.
- One request for N simultaneous mounts, via an in-flight promise guard.
- One array identity, so `getSnapshot` is stable and React does not loop.
- `useCreatorMap()` exposes a shared id→creator `Map`, rebuilt only when the snapshot changes — O(1) lookup per chip instead of a `.find()`.

That store still fetched **lazily**, from the effect of its first consumer — and its first consumer is a chip inside a page body. So the roster could not start until the RSC payload had landed and the page had rendered, and the avatars could not start until the roster came back: three serial stages before a single face appeared. [`CreatorRosterPrefetch`](../src/components/CreatorRosterPrefetch.tsx) is mounted in `(main)/layout.tsx` to collapse that, firing the roster request at app-shell mount where it overlaps the route payload instead of queueing behind it. It costs one `/api/creators` query per *app session* (the layout outlives every navigation, and an Electron renderer runs for days) for employees who never see a creator — the trade rule 9 asks you to weigh, taken deliberately.

`CreatorAvatar` prefers `photoThumb` over any `photoURL`, **including one the caller passed explicitly**. Several pages hold their own creator list and pass `name` + `photoURL` from it; `name` is honoured as a display override, but the picture is resolved from the roster whenever the `creatorId` hits, because the roster is the only place the thumbnail lives. The consequence to remember: `creator-portal/creator-management` must call `useRefreshCreators()` after a save, or an admin uploads a new photo and is still shown the old face from the five-minute-cached roster.

**The retry.** Radix's `Avatar.Image` preloads through `new window.Image()` and, on any error, swaps to the fallback for the life of the mount with **no retry** — so one transient 5xx from Storage stranded that creator on their initials, visually indistinguishable from having no photo at all. `CreatorAvatar` now retries once with a cache-busting parameter (without it Chromium may hand back the same failed entry). A `data:` URI is never retried: it cannot fail for a network reason. There is also a `preconnect` to `firebasestorage.googleapis.com` in the root layout, so the fallback path does not pay DNS + TLS to a host nothing else in the app talks to.

**One component, everywhere.** [`CreatorAvatar`](../src/components/creators/CreatorChip.tsx) is the primitive (just the face) and `CreatorChip` the pill (face + name). Every creator avatar in the internal app goes through one of them. Before this, six call sites hand-rolled `Avatar` + `AvatarFallback` and three of them used `stageName.charAt(0)` on a plain grey circle — neither the right initials nor the hashed colour that rule 7 requires, so the same creator looked different on different screens.

The one deliberate exception is [`PortalHeader`](../src/app/creator/components/PortalHeader.tsx) in the Telegram Mini App: it renders the signed-in creator's *own* avatar in the portal's Deep Ink palette (DESIGN.md §7), has no roster to be consistent with, and cannot reach `useCreators` anyway — that surface authenticates on Telegram `initData`, not the employee allowlist. It still gets the WebP, because that is a property of the stored file.

`CreatorChip` and `CreatorChipList` are `memo`ised. **Pass a stable `creatorIds` array** — an inline `.map()` in the parent defeats the memo, which is why `ShiftCalendar` memoises the offer ids.

One non-optimisation worth knowing: `loading="lazy"` on the avatar does nothing. Radix's `Avatar.Image` preloads through `new window.Image()` and forwards only `referrerPolicy` and `crossOrigin`, so the attribute never reaches a fetch decision. The HTTP cache is what does the work.

---

## 12. Tests

```bash
cd tests/salary-engine && npm install && npm test
```

The suite covers the pure engine, the date helpers, the importer, shift serialisation, timezone resolution, what leave pays (`leavePay.test.ts`) and the leave balance model (`leaveBalance.test.ts` — periods on the salary clock, the request window, adjustments, the paid gate), including an **end-to-end run of the real August export** that asserts the figures the spreadsheet produced (Queen: $12,621.99 gross, 5% tier, $337.78 commission). The engine is pure, so this is cheap and exact — and it is the money path.

`shiftSerialise.test.ts` pins a regression worth knowing about: `recurrence.endDate` had two writers that disagreed — `createShift` stored the ISO **string** the shift modal sends, while `truncateSeriesAt` wrote a real `Timestamp` — and the reader assumed `Timestamp`, so one recurring shift with an end date 500'd the **whole** week view with `r.endDate.toDate is not a function`. The write side now normalises (`normaliseRecurrence`) and the read side tolerates every shape ever written (`toIsoString`). Keep both: one stops new bad documents, the other keeps existing ones from taking the roster down.

The export fixture lives at the repo root. If it is ever removed the end-to-end block **skips rather than fails**, so the rest of the suite keeps running.

When a rule genuinely changes, change the assertion **and** this document in the same commit.

---

## 13. Synced sales — BuddyX, then OnlyMonster (was: "When OF Manager lands")

It landed as BuddyX rather than OF Manager, and the prediction held: **the engine did not change.** BuddyX rows (frozen since BuddyX was retired on 2026-11-13, `documentation/buddyx.md`) and OnlyMonster rows (`documentation/onlymonster.md`) are written into `ca-sales` with the same shape, and `buildSalaryMonth` reads them like any other. What did change is around the engine:

- `userId` can be `null` (an unassigned tip, an unmapped chatter) — such a row counts toward nobody, and `getSalesForMonthByUser` skips it.
- A row can be soft-removed (`removedAt`) when its source stops returning it (OnlyMonster: a charged-back sale); every pay read drops those in memory. BuddyX rows can no longer be removed — the sync that did it is gone.
- A row can be **transferred** by an approved dispute (`transfer`, `userId = transfer.toUserId`) — Bluu Backend is the source of truth for that, and a sync never undoes it.
- Both importers are gone (`/api/ca-salary/import`, and the historical import on 2026-10-18), with `SALES_EMAIL_MAP`, `buildUserResolver`, `xlsx.ts` and `salesImport.ts`.

Keep `signedGross` as the only column the engine sums; it is what makes reversals work without a special case.

---

## 14. Shift Calendar (CA Portal) — the schedule by creator

`/ca-portal/shift-calendar` (page id `ca-shift-calendar`, CA Portal teamspace) draws **the same shifts as Shift Management → Schedule with creators as the rows**. Agents read it ("who is on Adam on Thursday?"); admins also fill gaps from it.

**Display only — nothing here feeds pay.** Coverage is a view over `shifts.creatorIds`; the salary engine must never read it.

- **One source of shifts.** `loadShiftRoster` ([`shiftRosterService.ts`](../src/lib/services/shiftRosterService.ts)) was lifted out of `GET /api/shifts/week` and is now shared with `GET /api/ca-shift-calendar`, so the two grids cannot disagree about which shifts exist. `/api/shifts/week` behaves exactly as before.
- **Two projections, one route.** A `ca-shift-calendar` holder gets only what the grid draws: window, agent (name, photo) and accounts — **no attendance, time worked, leave or recurrence**; those are about a colleague's conduct and stay admin-only. A `shift-management` holder (`canEdit`) gets full occurrences, attendance and leave, and every eligible agent for the picker. `canEdit` is a UI hint; the write routes (`/api/shifts`) enforce `shift-management` themselves. Readers are cached per user in the browser (`private, max-age=60` + `Vary: Authorization`), editors get `no-store` because they refetch after every write. The window is padded a day each side so an overnight shift that began before the week is not read as a gap.
- **Rows** are every assignable account — creators, AI creators and sub-accounts (`useAssignableAccounts`), a sub-account indented under its parent as its own peer row. An archived account appears only in a week where it still holds a shift — since 2026-11-17 that means a week before its archive, because archiving takes it off every shift not yet started (§2, *Archiving an account*).
- **Coverage** ([`shiftCoverage.ts`](../src/lib/shiftCoverage.ts)): per account and **viewer-timezone day**, shift intervals are clipped to the day (DST-safe, a day can be 23/25h), **merged** (two agents on one account at once is covered once, never summed), and what is left is the uncovered time. **Assumption: every account should be covered 24h a day.** If some creators only need certain hours, gaps need a per-account expected window — a new setting; not built.
- **A gap in the past is neutral grey; orange means still to fill.** The page band ("N accounts have uncovered hours…", with *Show them*) and the *Hide fully covered* toggle share one predicate: an uncovered stretch from now on (the whole week, if it is over). Approved leave tombstones the occurrence, so released hours correctly appear as a gap.
- **Editing** reuses `ShiftModal`. An empty cell opens it with the creator assigned (`prefillCreatorId`) and **no employee preselected** — the question is who. A shift on three accounts appears on three rows, so editing it changes all three. Every write invalidates this page's cache, the Schedule's week cache and the affected agents' own calendar cache.
- **Access:** nobody holds `ca-shift-calendar` until an admin grants it on Admin Portal → Sharing. `shift-management` holders can use the route without it but will not see the sidebar link until it is granted.

