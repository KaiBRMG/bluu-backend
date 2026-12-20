#!/usr/bin/env node
/**
 * One-off: bring custom requests and campaigns with a **Fansly or JustFor.Fans**
 * profile link into the fan base, and give them the account they are for.
 *
 *   cd src && node scripts/backfill-fan-platform-accounts.js            # dry run
 *   cd src && node scripts/backfill-fan-platform-accounts.js --commit   # write
 *
 * **Why.** Before 2026-12-14 the fan base was OnlyFans-only: a custom whose link
 * was `fansly.com/<user>` got `fanKey: null` and no account. Since then a fan
 * on Fansly is `fansly_<username>` (JustFor.Fans: `jff_<username>`) and every
 * new entry carries `accountId` / `accountPlatform` (campaign-tracking.md,
 * fan-base.md). This repairs the entries made before that.
 *
 * Per `campaign-tracking` entry whose link is on Fansly or JustFor.Fans:
 *   - `fanKey` ← the platform key read from the link;
 *   - `accountId` / `accountPlatform` ← the account on that platform:
 *       the creator itself when it is on that platform (Leo), else its **one**
 *       sub-account on that platform (a live one preferred). None, or more than
 *       one, and the account is left unset and the entry listed — the fan key is
 *       still set, which is exactly what an edit of its link would do today.
 * Then each touched fan's registry entry (`fans/{key}`) is recomputed from all
 * of its customs — a port of `refreshFanCustoms` (no write-through: these fans
 * have no sales or rollups).
 *
 * Also lists entries whose link **mentions** Fansly / JustFor.Fans but cannot be
 * read as a profile, for a person to fix by hand. Entries are named by CR code
 * or document id only — never a fan name or handle. Does not touch
 * `lastEditedTime` / `lastEditedBy`. Idempotent. Delete it once run.
 *
 * Plain JS like the other scripts (the services import `server-only`), so the
 * parse, `pickCustomsName` and `customMoney` below are ports of
 * `lib/fans/fanIdentity.ts` — keep them in step if this is ever re-run.
 */
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!process.env[key]) process.env[key] = value;
  }
}

const admin = require('firebase-admin');
if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error('FIREBASE_SERVICE_ACCOUNT env var is required.');
  process.exit(1);
}
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const { FieldValue, Timestamp } = admin.firestore;

const COMMIT = process.argv.includes('--commit');
const CUSTOMS = 'campaign-tracking';

const registrySource = fs.readFileSync(path.join(__dirname, '..', 'lib', 'services', 'fanRegistryService.ts'), 'utf8');
const registryMatch = registrySource.match(/export const FAN_REGISTRY = '([^']+)'/);
if (!registryMatch) {
  console.error('Could not read FAN_REGISTRY from fanRegistryService.ts.');
  process.exit(1);
}
const FAN_REGISTRY = registryMatch[1];

// ── port of lib/fans/fanIdentity.ts (non-OnlyFans platforms only) ──
const HANDLE_RE = /^[a-z0-9_.-]{2,40}$/i;
const PLATFORMS = {
  fansly: {
    prefix: 'fansly_',
    hosts: ['fansly.com', 'fans.ly'],
    reserved: new Set(['home', 'explore', 'messages', 'notifications', 'settings', 'lists', 'subscriptions', 'collection', 'creator', 'search', 'login', 'signup', 'tos', 'privacy', 'post', 'live', 'application']),
  },
  justforfans: {
    prefix: 'jff_',
    hosts: ['justfor.fans', 'justforfans.com'],
    reserved: new Set(['home', 'explore', 'messages', 'notifications', 'settings', 'search', 'login', 'signup', 'ajax', 'posts', 'post', 'help', 'terms', 'privacy']),
  },
};
const MENTION_RE = /fansly|fans\.ly|justfor\.?fans/i;

/** { platform, key, handle } for a Fansly / JustFor.Fans profile URL, else null. */
function parsePlatformLink(raw) {
  const text = (raw || '').trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  for (const [platform, def] of Object.entries(PLATFORMS)) {
    if (!def.hosts.includes(host)) continue;
    const first = (url.pathname.split('/').filter(Boolean)[0] || '').replace(/^@/, '');
    if (!first || def.reserved.has(first.toLowerCase()) || !HANDLE_RE.test(first)) return null;
    const handle = first.toLowerCase();
    return { platform, key: `${def.prefix}${handle}`, handle };
  }
  return null;
}

function cleanFanName(raw) {
  return (raw || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function pickCustomsName(entries) {
  const tally = new Map();
  let total = 0;
  for (const entry of entries) {
    const name = cleanFanName(entry.name);
    if (!name) continue;
    total += 1;
    const k = name.toLowerCase();
    const prev = tally.get(k);
    if (!prev) tally.set(k, { count: 1, latestAt: entry.at, spelling: name });
    else {
      prev.count += 1;
      if (entry.at >= prev.latestAt) {
        prev.latestAt = entry.at;
        prev.spelling = name;
      }
    }
  }
  let best = null;
  for (const c of tally.values()) {
    if (!best || c.count > best.count || (c.count === best.count && c.latestAt > best.latestAt)) best = c;
  }
  return best ? { name: best.spelling, votes: best.count, total } : null;
}

const round2 = n => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
const CAMPAIGN_TYPES = ['BFE', 'Hubby', 'VIP'];

function customMoney(e) {
  const total = Number(e.totalAmount) || 0;
  const paid = Number(e.amountPaid) || 0;
  if (CAMPAIGN_TYPES.includes(e.type)) {
    if (e.isArchived) {
      const before = e.originalAmountPaid;
      if (typeof before === 'number' && before < total) return { outstanding: 0, abandoned: true, rejected: false };
      return { outstanding: 0, abandoned: false, rejected: false };
    }
    return { outstanding: Math.max(0, round2(total - paid)), abandoned: false, rejected: false };
  }
  if (e.status === 'Rejected') return { outstanding: 0, abandoned: false, rejected: true };
  if (e.status === 'Archived') {
    const before = e.originalTotalAmount;
    if (typeof before === 'number') return { outstanding: 0, abandoned: before > paid, rejected: false };
    return { outstanding: 0, abandoned: true, rejected: false };
  }
  return { outstanding: Math.max(0, round2(total - paid)), abandoned: false, rejected: false };
}

// ── the backfill ──

const label = (doc, d) => d.CR || `${CAMPAIGN_TYPES.includes(d.type) ? 'campaign' : 'entry'} ${doc.id}`;

async function main() {
  console.log(`${COMMIT ? 'COMMIT' : 'DRY RUN'} — registry: ${FAN_REGISTRY}`);
  const [entries, creators, subs] = await Promise.all([
    db.collection(CUSTOMS).select('CR', 'type', 'creatorID', 'profileLink', 'fanKey', 'accountId', 'accountPlatform').get(),
    db.collection('creators').select('platform', 'stageName').get(),
    db.collection('creator-subaccounts').select('parentCreatorId', 'platform', 'isArchived', 'stageName').get(),
  ]);
  const creatorById = new Map(creators.docs.map(d => [d.id, d.data()]));
  console.log(`entries scanned: ${entries.size}`);

  /** The account on `platform` for `creatorId`, or a reason there is none. */
  function accountFor(creatorId, platform) {
    const creator = creatorById.get(creatorId);
    if (!creator) return { reason: 'creator not found' };
    if (creator.platform === platform) return { accountId: creatorId, name: creator.stageName || creatorId };
    const matches = subs.docs.filter(s => s.get('parentCreatorId') === creatorId && s.get('platform') === platform);
    const live = matches.filter(s => s.get('isArchived') !== true);
    const pool = live.length ? live : matches;
    if (pool.length === 1) return { accountId: pool[0].id, name: pool[0].get('stageName') || pool[0].id };
    return { reason: pool.length === 0 ? `no ${platform} account for ${creator.stageName || creatorId}` : `${pool.length} ${platform} accounts for ${creator.stageName || creatorId}` };
  }

  const plan = [];
  const unreadable = [];
  const noAccount = [];
  const byPlatform = { fansly: 0, justforfans: 0 };
  let alreadyDone = 0;

  for (const doc of entries.docs) {
    const d = doc.data();
    const link = parsePlatformLink(d.profileLink);
    if (!link) {
      if (MENTION_RE.test(d.profileLink || '')) unreadable.push(label(doc, d));
      continue;
    }
    byPlatform[link.platform] += 1;
    const account = accountFor(d.creatorID, link.platform);
    const update = {};
    if (d.fanKey !== link.key) update.fanKey = link.key;
    if (account.accountId) {
      if (d.accountId !== account.accountId) update.accountId = account.accountId;
      if (d.accountPlatform !== link.platform) update.accountPlatform = link.platform;
    } else {
      noAccount.push(`${label(doc, d)} — ${account.reason}`);
    }
    if (Object.keys(update).length === 0) {
      alreadyDone += 1;
      continue;
    }
    plan.push({ ref: doc.ref, entry: label(doc, d), update, key: link.key, prevKey: d.fanKey || null, accountName: account.name || null });
  }

  console.log(`with a Fansly link: ${byPlatform.fansly} · with a JustFor.Fans link: ${byPlatform.justforfans} · already done: ${alreadyDone}`);
  console.log(`entries ${COMMIT ? 'updated' : 'to update'}: ${plan.length}`);
  for (const p of plan) {
    const parts = [];
    if (p.update.fanKey) parts.push('fan key');
    if (p.update.accountId) parts.push(`account → ${p.accountName}`);
    else if (p.update.accountPlatform) parts.push('account platform');
    console.log(`  ${p.entry}: ${parts.join(', ')}`);
  }
  if (noAccount.length) {
    console.log(`\nfan key set, but NO account could be chosen (${noAccount.length}) — set it by hand or add the sub-account:`);
    for (const line of noAccount) console.log(`  ${line}`);
  }
  if (unreadable.length) {
    console.log(`\nmention Fansly / JustFor.Fans but the link is not a readable profile (${unreadable.length}) — fix the link by hand:`);
    for (const line of unreadable) console.log(`  ${line}`);
  }

  // Only platform keys: this port writes a Fansly / JFF identity, never an OnlyFans one.
  const keys = [...new Set(plan.flatMap(p => [p.key, p.prevKey]).filter(k => k && /^(fansly_|jff_)/.test(k)))];
  console.log(`\nfans ${COMMIT ? 'recomputed' : 'to recompute'} in the fan base: ${keys.length}`);

  if (!COMMIT) {
    console.log('\nDry run — nothing written. Re-run with --commit.');
    return;
  }

  const writer = db.bulkWriter();
  for (const p of plan) writer.update(p.ref, p.update);
  await writer.close();

  // ── port of refreshFanCustoms (refreshOne), for non-OnlyFans keys ──
  const regWriter = db.bulkWriter();
  for (const key of keys) {
    const [snap, regSnap] = await Promise.all([
      db.collection(CUSTOMS)
        .where('fanKey', '==', key)
        .select('fanName', 'createdTime', 'type', 'status', 'isArchived', 'totalAmount', 'amountPaid', 'originalTotalAmount', 'originalAmountPaid', 'creatorID', 'accountId')
        .get(),
      db.collection(FAN_REGISTRY).doc(key).get(),
    ]);
    const rows = snap.docs.map(d => d.data());
    const picked = pickCustomsName(rows.map(r => ({ name: r.fanName, at: r.createdTime?.toMillis?.() ?? 0 })));
    const byType = {};
    let outstandingCount = 0;
    let outstandingAmount = 0;
    let abandonedCount = 0;
    let rejectedCount = 0;
    let lastAt = 0;
    const creatorIds = new Set();
    for (const r of rows) {
      byType[r.type] = (byType[r.type] || 0) + 1;
      const m = customMoney(r);
      if (m.outstanding > 0) {
        outstandingCount += 1;
        outstandingAmount += m.outstanding;
      }
      if (m.abandoned) abandonedCount += 1;
      if (m.rejected) rejectedCount += 1;
      if (r.creatorID) creatorIds.add(r.creatorID);
      if (r.accountId) creatorIds.add(r.accountId);
      lastAt = Math.max(lastAt, r.createdTime?.toMillis?.() ?? 0);
    }
    const platform = key.startsWith('jff_') ? 'justforfans' : 'fansly';
    const identity = regSnap.exists ? {} : { fanId: null, handle: key.slice(PLATFORMS[platform].prefix.length), platform };
    regWriter.set(
      db.collection(FAN_REGISTRY).doc(key),
      {
        ...identity,
        customsName: picked ? picked.name : null,
        customsNameVotes: picked ? picked.votes : 0,
        customsCount: rows.length,
        customsByType: byType,
        customsOutstandingCount: outstandingCount,
        customsOutstandingAmount: round2(outstandingAmount),
        customsAbandonedCount: abandonedCount,
        customsRejectedCount: rejectedCount,
        customsCreatorIds: [...creatorIds],
        lastCustomAt: lastAt ? Timestamp.fromMillis(lastAt) : null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }
  await regWriter.close();
  console.log('\nDone.');
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
