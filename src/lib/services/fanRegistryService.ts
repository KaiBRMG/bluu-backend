/**
 * The fan registry — `fans/{fanKey}` — and the writes that keep a
 * fan's name the same on every surface.
 *
 * Three owners write one document, each its own fields (`FanRegistryDocument`):
 * the sync owns `name`/`source` (OnlyMonster link users; historically BuddyX /
 * Infloww — `applySyncedFanNames`), staff own `manualName`, and the
 * fan's customs own the `customs*` rollup. Resolution is `resolveFanName`.
 *
 * **A name change is written through, not resolved on read.** Sales and the
 * analytics rollups carry the fan's name (`ca-sales.fanName`,
 * `creator-fans.displayName`) so a ledger of hundreds of rows costs no registry
 * reads; a rename is rare, so the rename pays instead — one query per
 * collection for that one fan.
 */
import 'server-only';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '../firebase-admin';
import { round2 } from '../salary/salaryEngine';
import {
  cleanFanName,
  customMoney,
  fanKeyForAccount,
  fanKeyPlatform,
  handleOfKey,
  isHandleKey,
  onlyFansIdOf,
  parseFanLink,
  pickCustomsName,
  resolveFanName,
  type CustomMoneyFields,
  type FanNameSource,
  type FanPlatform,
} from '../fans/fanIdentity';
import type { AccountPlatform } from '../creators/accountPlatform';
import type { FanRegistryDocument } from '@/types/firestore';

/**
 * The registry collection. Moved from `buddyx-fan-names` on 2026-12-01 (migration
 * plan §8: copied and hash-verified, then this switch, then a `--delta` copy of
 * anything written to the old collection in between). Every reader and writer
 * follows this constant. The old collection is archive only.
 */
export const FAN_REGISTRY = 'fans';
const CUSTOMS = 'campaign-tracking';

const registry = (key: string) => adminDb.collection(FAN_REGISTRY).doc(key);

/**
 * The registry key a custom's profile link belongs to — an OnlyFans handle
 * entry that has since been linked to an id resolves to the id. `null` for a
 * link that is not a profile on a platform the fan base knows (the custom then
 * stays outside the fan base).
 *
 * **`accountPlatform`** is the platform of the account the custom is for
 * (`campaign-tracking.accountPlatform`). Given, a bare value is read on that
 * platform and a link to a *different* platform is refused with
 * {@link FanLinkMismatchError}. Omitted — an entry from before accounts were
 * chosen — a URL keys by its own host and a bare value is read as OnlyFans,
 * which is exactly what such an entry always meant.
 */
export async function resolveFanKeyForLink(
  profileLink: string | null | undefined,
  accountPlatform?: AccountPlatform | null,
): Promise<string | null> {
  let key: string | null;
  if (accountPlatform === undefined) {
    key = parseFanLink(profileLink)?.key ?? null;
  } else {
    const result = fanKeyForAccount(profileLink, accountPlatform);
    if ('mismatch' in result) throw new FanLinkMismatchError(result.mismatch, accountPlatform);
    key = result.key;
  }
  if (!key || !isHandleKey(key)) return key;
  const snap = await registry(key).get();
  return (snap.exists && (snap.get('mergedInto') as string | null)) || key;
}

/** A custom's profile link points at another platform than its account. A 400, never a 500. */
export class FanLinkMismatchError extends Error {
  constructor(readonly linkPlatform: FanPlatform, readonly accountPlatform: AccountPlatform | null) {
    super(`That is a ${PLATFORM_NAME[linkPlatform]} link, but this account is on ${accountPlatform ? PLATFORM_NAME[accountPlatform] : 'OnlyFans'}. Paste the fan's profile on the account's own platform.`);
    this.name = 'FanLinkMismatchError';
  }
}

const PLATFORM_NAME: Record<AccountPlatform, string> = { onlyfans: 'OnlyFans', fansly: 'Fansly', justforfans: 'JustFor.Fans', other: 'another platform' };

/** Names for a set of fan ids, resolved (manual → customs → synced). Ids without one are absent. */
export async function resolvedFanNames(fanIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [id, fields] of await readNameFields([...new Set(fanIds.filter(Boolean))])) {
    const { name } = resolveFanName(fields);
    if (name) out.set(id, name);
  }
  return out;
}

// ─── Customs fans (the directory's and the wizard's source) ──────────

const CUSTOMS_FANS_TTL_MS = 60_000;
let customsFansCache: { at: number; value: Array<FanRegistryDocument & { key: string }> } | null = null;

/**
 * Every registry entry with at least one custom — small (one per fan who ever
 * ordered one). Cached 60s per instance and dropped by every registry write
 * here, so the instance that made a change reads it back at once.
 */
export async function readCustomsFans(): Promise<Array<FanRegistryDocument & { key: string }>> {
  if (customsFansCache && Date.now() - customsFansCache.at < CUSTOMS_FANS_TTL_MS) return customsFansCache.value;
  const snap = await adminDb
    .collection(FAN_REGISTRY)
    .where('customsCount', '>', 0)
    .select(
      'fanId', 'handle', 'name', 'source', 'manualName', 'customsName', 'customsCount',
      'customsOutstandingAmount', 'customsCreatorIds', 'lastCustomAt',
    )
    .get();
  const value = snap.docs.map(d => ({ ...(d.data() as FanRegistryDocument), key: d.id }));
  customsFansCache = { at: Date.now(), value };
  return value;
}

type CustomRow = CustomMoneyFields & { fanName?: string; creatorID?: string; accountId?: string | null; createdTime?: Timestamp };

/**
 * Recompute the customs half of each fan's entry — the name staff use and the
 * money rollup — from the fan's customs, and write the name through if the
 * resolved name moved. Called by every route that creates, edits or deletes a
 * custom. One query per key; customs per fan are a handful.
 */
export async function refreshFanCustoms(keys: Array<string | null | undefined>): Promise<void> {
  const unique = [...new Set(keys.filter((k): k is string => Boolean(k)))];
  if (unique.length === 0) return;
  const before = await readNameFields(unique);
  await Promise.all(unique.map(key => refreshOne(key, before.get(key) ?? null)));
  customsFansCache = null;
}

/**
 * `refreshFanCustoms` for a route that has already written the custom: it
 * never fails the request (the custom exists either way, and the next edit to
 * any of the fan's customs recomputes it). Run it in `after()`.
 */
export async function refreshFanCustomsQuietly(keys: Array<string | null | undefined>, context: string): Promise<void> {
  try {
    await refreshFanCustoms(keys);
  } catch (err) {
    console.error(`[${context}] fan registry refresh failed`, err);
  }
}

async function refreshOne(key: string, prev: NameFields | null): Promise<void> {
  const snap = await adminDb
    .collection(CUSTOMS)
    .where('fanKey', '==', key)
    .select('fanName', 'createdTime', 'type', 'status', 'isArchived', 'totalAmount', 'amountPaid', 'originalTotalAmount', 'originalAmountPaid', 'creatorID', 'accountId')
    .get();
  const rows = snap.docs.map(d => d.data() as CustomRow);

  const picked = pickCustomsName(rows.map(r => ({ name: r.fanName, at: r.createdTime?.toMillis?.() ?? 0 })));
  const byType: Record<string, number> = {};
  let outstandingCount = 0;
  let outstandingAmount = 0;
  let abandonedCount = 0;
  let rejectedCount = 0;
  let lastAt = 0;
  const creators = new Set<string>();
  for (const row of rows) {
    byType[row.type] = (byType[row.type] ?? 0) + 1;
    const money = customMoney(row);
    if (money.outstanding > 0) {
      outstandingCount += 1;
      outstandingAmount += money.outstanding;
    }
    if (money.abandoned) abandonedCount += 1;
    if (money.rejected) rejectedCount += 1;
    if (row.creatorID) creators.add(row.creatorID);
    // The sub-account too: an agent rostered only on Cole (Fansly) is scoped by
    // that id, and the custom is filed under Cole.
    if (row.accountId) creators.add(row.accountId);
    lastAt = Math.max(lastAt, row.createdTime?.toMillis?.() ?? 0);
  }

  await registry(key).set(
    {
      ...identityFields(key, prev),
      customsName: picked?.name ?? null,
      customsNameVotes: picked?.votes ?? 0,
      customsCount: rows.length,
      customsByType: byType,
      customsOutstandingCount: outstandingCount,
      customsOutstandingAmount: round2(outstandingAmount),
      customsAbandonedCount: abandonedCount,
      customsRejectedCount: rejectedCount,
      customsCreatorIds: [...creators],
      lastCustomAt: lastAt ? Timestamp.fromMillis(lastAt) : null,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await propagateIfChanged(key, prev, { ...(prev ?? {}), customsName: picked?.name ?? null });
}

/**
 * Set (or, with `null`, clear) the name staff chose for a fan. A manual name
 * outranks everything and nothing automatic replaces it.
 */
export async function setManualFanName(
  key: string,
  rawName: string | null,
  actor: { uid: string; name: string },
): Promise<void> {
  const name = rawName === null ? null : cleanFanName(rawName);
  if (rawName !== null && !name) throw new Error('A name cannot be blank.');
  const prev = (await readNameFields([key])).get(key) ?? null;
  await registry(key).set(
    {
      ...identityFields(key, prev),
      manualName: name,
      manualNameBy: name ? actor.uid : null,
      manualNameByName: name ? actor.name : null,
      manualNameAt: name ? FieldValue.serverTimestamp() : null,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  await propagateIfChanged(key, prev, { ...(prev ?? {}), manualName: name });
  customsFansCache = null;
}

/**
 * Link a handle-only fan (`h_<handle>`) to their OnlyFans id: their customs
 * move to the id, the handle entry is kept as an alias (`mergedInto`) so a
 * later custom pasted with the same handle link lands on the id too, and a
 * manual name moves with them unless the id already has one.
 */
export async function linkHandleFan(handleKey: string, fanId: string, actorUid: string): Promise<void> {
  if (!isHandleKey(handleKey)) throw new Error('Only a fan known by handle can be linked.');
  const [handleSnap, idSnap] = await adminDb.getAll(registry(handleKey), registry(fanId));
  if (!handleSnap.exists) throw new Error('Fan not found.');
  const handleDoc = handleSnap.data() as FanRegistryDocument;
  if (handleDoc.mergedInto) throw new Error('This fan is already linked.');
  const idDoc = (idSnap.exists ? idSnap.data() : null) as FanRegistryDocument | null;

  const customs = await adminDb.collection(CUSTOMS).where('fanKey', '==', handleKey).select().get();
  const writer = adminDb.bulkWriter();
  for (const doc of customs.docs) writer.update(doc.ref, { fanKey: fanId });
  writer.set(
    registry(fanId),
    {
      fanId,
      handles: FieldValue.arrayUnion(handleKey.slice(2)),
      ...(handleDoc.manualName && !idDoc?.manualName
        ? {
            manualName: handleDoc.manualName,
            manualNameBy: handleDoc.manualNameBy ?? null,
            manualNameByName: handleDoc.manualNameByName ?? null,
            manualNameAt: handleDoc.manualNameAt ?? null,
          }
        : {}),
      linkedBy: actorUid,
      linkedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  writer.set(
    registry(handleKey),
    { mergedInto: fanId, customsCount: 0, linkedBy: actorUid, linkedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
  await writer.close();
  await refreshFanCustoms([fanId]);
}

// ─── Synced names (OnlyMonster link users) ───────────────────────────

/** One fan's name as an OnlyMonster tracking/trial link user carried it. */
export interface SyncedFanName {
  fanId: string;
  /** Already cleaned by `syncedFanName` — never blank, never a default `u<digits>`. */
  name: string;
  username: string | null;
  /** The record's `collected_at`, epoch ms. The newest sighting wins. */
  seenAt: number;
}

const SYNCED_SOURCE = 'onlyfans-link';
/** Firestore's `in` limit. */
const IN_CHUNK = 30;

type SyncedFields = NameFields & { username?: string | null; lastSeenAt?: Timestamp | null };

/**
 * Record the names OnlyMonster's link users carry (the only fan names its API
 * has, plan §8) as the registry's **synced** name, `source: 'onlyfans-link'`.
 * A manual or customs name still outranks it (`resolveFanName`).
 *
 * Writes only on change, and an older sighting never replaces a newer one, so
 * a fan seen on two creators' links cannot flip-flop between runs.
 *
 * **Unlike the retired BuddyX sync, this writes the name through** — every
 * fan's rollups (`creator-fans.name`, which the fan picker and Fan Analytics
 * read) and, where the resolved name moved, their sales' `fanName`. It batches
 * by `fanId in [30]`, so the cost is the matched rows, not two queries per fan.
 */
export async function applySyncedFanNames(entries: SyncedFanName[]): Promise<{ written: number; rollups: number; sales: number }> {
  const latest = new Map<string, SyncedFanName>();
  for (const e of entries) {
    const prev = latest.get(e.fanId);
    if (!prev || e.seenAt >= prev.seenAt) latest.set(e.fanId, e);
  }
  if (latest.size === 0) return { written: 0, rollups: 0, sales: 0 };

  const ids = [...latest.keys()];
  const prevById = new Map<string, SyncedFields>();
  for (let i = 0; i < ids.length; i += 300) {
    const snaps = await adminDb.getAll(...ids.slice(i, i + 300).map(k => registry(k)), {
      fieldMask: ['fanId', 'handle', 'name', 'source', 'manualName', 'customsName', 'username', 'lastSeenAt'],
    });
    for (const snap of snaps) if (snap.exists) prevById.set(snap.id, snap.data() as SyncedFields);
  }

  // Decide first, write after: the registry entry is the "done" marker (an unchanged name is
  // skipped next run), so it is written only once the rollups and sales have been updated.
  const registryWrites: Array<{ fanId: string; e: SyncedFanName; prev: SyncedFields | null }> = [];
  const nameMoved = new Map<string, string>(); // fanId → new synced name
  const resolvedMoved = new Map<string, string | null>(); // fanId → new resolved name
  for (const [fanId, e] of latest) {
    const prev = prevById.get(fanId) ?? null;
    const prevSeen = prev?.lastSeenAt?.toMillis?.() ?? 0;
    if (prev?.source === SYNCED_SOURCE && prevSeen > e.seenAt) continue;
    const sameName = prev?.name === e.name && prev?.source === SYNCED_SOURCE;
    if (sameName && (prev?.username ?? null) === e.username) continue;
    registryWrites.push({ fanId, e, prev });
    if (sameName) continue;
    nameMoved.set(fanId, e.name);
    const before = resolveFanName(prev);
    const after = resolveFanName({ ...(prev ?? {}), name: e.name, source: SYNCED_SOURCE });
    if (before.name !== after.name) resolvedMoved.set(fanId, after.name);
  }

  // ── 1. Write through: rollups and sales ──
  const through = adminDb.bulkWriter();
  let rollups = 0;
  let sales = 0;
  const moved = [...nameMoved.keys()];
  for (let i = 0; i < moved.length; i += IN_CHUNK) {
    const chunk = moved.slice(i, i + IN_CHUNK);
    const salesChunk = chunk.filter(id => resolvedMoved.has(id));
    const [fans, saleSnap] = await Promise.all([
      adminDb.collection('creator-fans').where('fanId', 'in', chunk).select('fanId', 'name', 'nameSource', 'salesName').get(),
      salesChunk.length
        ? adminDb.collection('ca-sales').where('fanId', 'in', salesChunk).select('fanId', 'fanName').get()
        : Promise.resolve(null),
    ]);
    for (const doc of fans.docs) {
      const fanId = doc.get('fanId') as string;
      const name = nameMoved.get(fanId)!;
      const update: Record<string, unknown> = {};
      if (doc.get('name') !== name || doc.get('nameSource') !== SYNCED_SOURCE) Object.assign(update, { name, nameSource: SYNCED_SOURCE });
      // `salesName` follows the sales' names (see writeNameThrough).
      if (resolvedMoved.has(fanId) && (doc.get('salesName') ?? null) !== resolvedMoved.get(fanId)) update.salesName = resolvedMoved.get(fanId);
      if (Object.keys(update).length === 0) continue;
      through.update(doc.ref, update);
      rollups += 1;
    }
    for (const doc of saleSnap?.docs ?? []) {
      const name = resolvedMoved.get(doc.get('fanId') as string) ?? '';
      if ((doc.get('fanName') ?? '') === name) continue;
      through.update(doc.ref, { fanName: name });
      sales += 1;
    }
  }
  await through.close();

  // ── 2. Only then the registry ──
  const writer = adminDb.bulkWriter();
  for (const { fanId, e, prev } of registryWrites) {
    writer.set(
      registry(fanId),
      {
        ...identityFields(fanId, prev),
        name: e.name,
        source: SYNCED_SOURCE,
        username: e.username,
        lastSeenAt: Timestamp.fromMillis(e.seenAt),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }
  await writer.close();
  const written = registryWrites.length;
  if (written) customsFansCache = null;
  return { written, rollups, sales };
}

/**
 * The name fields a **new** `creator-fans` doc starts with, from the registry,
 * so a fan named before their first purchase with a creator is not born
 * nameless (the write-through only updates docs that already exist).
 */
export async function rollupNameSeeds(fanIds: string[]): Promise<Map<string, Record<string, string>>> {
  const out = new Map<string, Record<string, string>>();
  for (const [fanId, fields] of await readNameFields([...new Set(fanIds.filter(Boolean))])) {
    const seed: Record<string, string> = {};
    if (fields.name) Object.assign(seed, { name: fields.name, nameSource: fields.source ?? 'buddyx-link' });
    const resolved = resolveFanName(fields);
    if (resolved.name && (resolved.source === 'manual' || resolved.source === 'customs')) {
      Object.assign(seed, { displayName: resolved.name, displayNameSource: resolved.source });
    }
    if (resolved.name) seed.salesName = resolved.name;
    if (Object.keys(seed).length) out.set(fanId, seed);
  }
  return out;
}

// ─── internals ───────────────────────────────────────────────────────

type NameFields = Partial<Pick<FanRegistryDocument, 'fanId' | 'handle' | 'name' | 'source' | 'manualName' | 'customsName'>>;

async function readNameFields(keys: string[]): Promise<Map<string, NameFields>> {
  const chunks: string[][] = [];
  for (let i = 0; i < keys.length; i += 300) chunks.push(keys.slice(i, i + 300));
  const snaps = await Promise.all(chunks.map(chunk =>
    adminDb.getAll(...chunk.map(k => registry(k)), { fieldMask: ['fanId', 'handle', 'name', 'source', 'manualName', 'customsName'] }),
  ));
  const out = new Map<string, NameFields>();
  for (const snap of snaps.flat()) if (snap.exists) out.set(snap.id, snap.data() as NameFields);
  return out;
}

/** `fanId` / `handle` (and, off OnlyFans, `platform`) for a new entry; an existing one keeps what it has. */
function identityFields(key: string, prev: NameFields | null): Record<string, unknown> {
  if (prev) return {};
  const fanId = onlyFansIdOf(key);
  if (fanId) return { fanId };
  const platform = fanKeyPlatform(key);
  return { fanId: null, handle: handleOfKey(key), ...(platform === 'onlyfans' ? {} : { platform }) };
}

async function propagateIfChanged(key: string, prev: NameFields | null, next: NameFields): Promise<void> {
  const a = resolveFanName(prev);
  const b = resolveFanName(next);
  if (a.name === b.name && a.source === b.source) return;
  // Only an OnlyFans id has sales and rollups to update — a handle-only fan and
  // every other platform's fan have neither.
  if (!onlyFansIdOf(key)) return;
  await writeNameThrough(key, b.name, b.source);
}

/**
 * Put the resolved name on the fan's sales and analytics rollups. Sales take
 * the full resolved name; the rollup takes only a manual/customs name (it
 * already holds the synced one in `name`), and loses it when that is gone.
 */
async function writeNameThrough(fanId: string, name: string | null, source: FanNameSource | null): Promise<void> {
  const override = source === 'manual' || source === 'customs' ? name : null;
  const [fans, sales] = await Promise.all([
    adminDb.collection('creator-fans').where('fanId', '==', fanId).select('displayName', 'displayNameSource', 'salesName').get(),
    adminDb.collection('ca-sales').where('fanId', '==', fanId).select('fanName').get(),
  ]);
  const writer = adminDb.bulkWriter();
  for (const doc of fans.docs) {
    const same =
      (doc.get('displayName') ?? null) === override &&
      (doc.get('displayNameSource') ?? null) === (override ? source : null) &&
      (doc.get('salesName') ?? null) === name;
    if (same) continue;
    // `salesName` is rebuilt from the sales' names, so it follows them here —
    // otherwise a reverted manual name would survive in it.
    writer.update(doc.ref, override
      ? { displayName: override, displayNameSource: source, salesName: name }
      : { displayName: FieldValue.delete(), displayNameSource: FieldValue.delete(), salesName: name ?? FieldValue.delete() });
  }
  for (const doc of sales.docs) {
    if ((doc.get('fanName') ?? '') !== (name ?? '')) writer.update(doc.ref, { fanName: name ?? '' });
  }
  await writer.close();
}
