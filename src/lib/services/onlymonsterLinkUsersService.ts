/**
 * OnlyMonster `links` stage: fan names from tracking and trial link users.
 *
 * Link users (`/tracking-link-users`, `/trial-link-users`) are the **only**
 * place OnlyMonster's API names a fan (`fan.name`, `fan.username`). Every other
 * endpoint gives the bare id (migration plan §8). This stage reads them per
 * mapped OnlyFans account and hands the names to the fan registry
 * (`applySyncedFanNames`), which writes them through to the fan rollups and
 * sales.
 *
 * - **Incremental.** A watermark per account and kind (`onlymonster-meta/linkUsers`)
 *   holds the newest `collected_at` seen. The next run reads from an hour before
 *   it, so a record collected late is not missed. With no watermark the first
 *   run walks the whole history.
 * - **Saved per account**, after that account's names are written. No account
 *   starts in the last minute of the budget; a run that stops (`BudgetExceeded`)
 *   leaves the rest to the continuation, which re-reads only unfinished accounts.
 * - Runs **after `derive`**, so a first full-history walk never delays pay.
 * - Fans who arrived any other way never come with a name. Those fans are still
 *   named by hand or from their customs (documentation/fan-base.md).
 * - Required permission: `traffic_metrics.view`, which the core key already holds
 *   for `/subscriptions`.
 */
import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../firebase-admin';
import { omPaginateCursor } from '../onlymonster/client';
import { COLLECTIONS } from '../onlymonster/constants';
import { normaliseId } from '../onlymonster/types';
import { syncedFanName } from '../fans/fanIdentity';
import { applySyncedFanNames, type SyncedFanName } from './fanRegistryService';
import { BudgetExceeded, bump, checkBudget, type LedgerContext } from './onlymonsterLedgerService';

const WATERMARK_DOC = `${COLLECTIONS.meta}/linkUsers`;
/** Re-read this far behind the watermark, in case a record is collected out of order. */
const OVERLAP_MS = 60 * 60_000;
/** No account starts this close to the run's deadline (the backfill's rule). */
const START_MARGIN_MS = 60_000;
/** The endpoints' page maximum. */
const PAGE_LIMIT = 750;

const KINDS = [
  { kind: 'tracking', path: 'tracking-link-users' },
  { kind: 'trial', path: 'trial-link-users' },
] as const;
type LinkKind = (typeof KINDS)[number]['kind'];
type Watermarks = Partial<Record<LinkKind, string>>;

interface OmLinkUser {
  link_id: string;
  fan: { id: unknown; name?: string | null; username?: string | null } | null;
  subscribed_at: string;
  collected_at: string;
}

/** The OnlyFans username, lower-cased; `null` when blank or the default `u<digits>`. */
function cleanUsername(raw: string | null | undefined): string | null {
  const u = (raw ?? '').trim().replace(/^@/, '').toLowerCase();
  return u && !/^u\d+$/.test(u) ? u.slice(0, 80) : null;
}

export async function syncLinkUsersStage(ctx: LedgerContext): Promise<void> {
  const snap = await adminDb.doc(WATERMARK_DOC).get();
  const stored = (snap.get('accounts') ?? {}) as Record<string, Watermarks>;

  for (const acc of ctx.accounts) {
    checkBudget(ctx);
    // An account's first walk plus its write-through can take tens of seconds; never start
    // one in the last minute, or the function could be killed before its watermark is saved.
    if (Date.now() > ctx.deadline - START_MARGIN_MS) throw new BudgetExceeded();
    const marks: Watermarks = { ...(stored[acc.platformAccountId] ?? {}) };
    const entries: SyncedFanName[] = [];

    for (const { kind, path } of KINDS) {
      const from = marks[kind] ? Date.parse(marks[kind]!) : NaN;
      const items = await omPaginateCursor<OmLinkUser>(`/api/v0/platforms/onlyfans/accounts/${acc.platformAccountId}/${path}`, {
        collected_from: Number.isFinite(from) ? new Date(from - OVERLAP_MS).toISOString() : undefined,
        limit: PAGE_LIMIT,
      });
      bump(ctx, `links.${kind}Fetched`, items.length);

      let newest = Number.isFinite(from) ? from : 0;
      for (const item of items) {
        const collected = Date.parse(item.collected_at);
        if (Number.isFinite(collected)) newest = Math.max(newest, collected);
        const fanId = normaliseId(item.fan?.id);
        if (!fanId) continue;
        const name = syncedFanName(item.fan?.name, fanId);
        if (!name) {
          bump(ctx, 'links.unnamed');
          continue;
        }
        entries.push({ fanId, name, username: cleanUsername(item.fan?.username), seenAt: Number.isFinite(collected) ? collected : ctx.now });
      }
      // Advance to what was actually seen, never to "now": a record collected after this read
      // but stamped earlier must still fall inside the next window.
      if (newest > 0) marks[kind] = new Date(newest).toISOString();
    }

    const result = await applySyncedFanNames(entries);
    bump(ctx, 'links.named', result.written);
    bump(ctx, 'links.rollupsUpdated', result.rollups);
    bump(ctx, 'links.salesUpdated', result.sales);
    await adminDb
      .doc(WATERMARK_DOC)
      .set({ accounts: { [acc.platformAccountId]: marks }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
}
