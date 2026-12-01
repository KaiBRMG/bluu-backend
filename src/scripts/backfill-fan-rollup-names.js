#!/usr/bin/env node
/**
 * One-off: put the fan registry's names on the `creator-fans` rollups.
 *
 *   cd src && node scripts/backfill-fan-rollup-names.js            # dry run
 *   cd src && node scripts/backfill-fan-rollup-names.js --commit   # write
 *
 * **Why.** Fan Analytics and the All fans directory read a fan's name off
 * `creator-fans` (`summariseFan`); the fan report reads the registry. The
 * OnlyMonster rollup (`rollupCreatorFans`) created those docs nameless, and a
 * name only reaches a rollup when it *changes* (the write-through) — so a fan
 * named before their rollup existed showed as their id on the lists while the
 * report had the name. New rollups are now seeded from the registry
 * (`rollupNameSeeds`); this repairs the ones that already exist.
 *
 * Per rollup, from the fan's registry entry (`resolveFanName`: manual →
 * customs → synced):
 *   - `name` / `nameSource` ← the registry's synced name, when it has one;
 *   - `displayName` / `displayNameSource` ← a manual or customs name (removed
 *     when the resolved name is only the synced one);
 *   - `salesName` ← the resolved name.
 * A fan with no name in the registry is left alone. Writes only on change;
 * idempotent. Prints totals only — no fan names.
 *
 * Plain JS like the other scripts (the services import `server-only`), so this
 * is a port of `resolveFanName` and `writeNameThrough`. Delete it once run.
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
const { FieldValue } = admin.firestore;

const COMMIT = process.argv.includes('--commit');

// The registry collection is whatever the app currently uses (it moves to `fans`, plan §8).
const registrySource = fs.readFileSync(path.join(__dirname, '..', 'lib', 'services', 'fanRegistryService.ts'), 'utf8');
const match = registrySource.match(/export const FAN_REGISTRY = '([^']+)'/);
if (!match) {
  console.error('Could not read FAN_REGISTRY from fanRegistryService.ts.');
  process.exit(1);
}
const FAN_REGISTRY = match[1];

// ── port of lib/fans/fanIdentity.ts resolveFanName ──
function resolveFanName(doc) {
  if (!doc) return { name: null, source: null };
  if (doc.manualName) return { name: doc.manualName, source: 'manual' };
  if (doc.customsName) return { name: doc.customsName, source: 'customs' };
  if (doc.name) return { name: doc.name, source: 'synced' };
  return { name: null, source: null };
}

async function main() {
  console.log(`${COMMIT ? 'COMMIT' : 'DRY RUN'} — registry: ${FAN_REGISTRY}`);
  const fansSnap = await db
    .collection('creator-fans')
    .select('fanId', 'name', 'nameSource', 'salesName', 'displayName', 'displayNameSource')
    .get();
  console.log(`creator-fans docs: ${fansSnap.size}`);

  const fanIds = [...new Set(fansSnap.docs.map(d => d.get('fanId')).filter(Boolean))];
  const registry = new Map();
  for (let i = 0; i < fanIds.length; i += 300) {
    const refs = fanIds.slice(i, i + 300).map(id => db.collection(FAN_REGISTRY).doc(String(id)));
    const snaps = await db.getAll(...refs, { fieldMask: ['name', 'source', 'manualName', 'customsName'] });
    for (const snap of snaps) if (snap.exists) registry.set(snap.id, snap.data());
  }
  console.log(`fans: ${fanIds.length} · with a registry entry: ${registry.size}`);

  const counts = { unnamedBefore: 0, unnamedAfter: 0, updated: 0, syncedName: 0, displayName: 0, salesName: 0 };
  const writer = COMMIT ? db.bulkWriter() : null;
  for (const doc of fansSnap.docs) {
    const d = doc.data();
    const reg = registry.get(String(d.fanId));
    const before = d.displayName || d.name || d.salesName || null;
    if (!before) counts.unnamedBefore += 1;

    const resolved = resolveFanName(reg);
    if (!resolved.name) {
      if (!before) counts.unnamedAfter += 1;
      continue;
    }

    const update = {};
    if (reg.name && (d.name !== reg.name || d.nameSource !== (reg.source || 'buddyx-link'))) {
      update.name = reg.name;
      update.nameSource = reg.source || 'buddyx-link';
      counts.syncedName += 1;
    }
    const override = resolved.source === 'manual' || resolved.source === 'customs' ? resolved.name : null;
    if ((d.displayName ?? null) !== override || (d.displayNameSource ?? null) !== (override ? resolved.source : null)) {
      update.displayName = override ?? FieldValue.delete();
      update.displayNameSource = override ? resolved.source : FieldValue.delete();
      counts.displayName += 1;
    }
    if ((d.salesName ?? null) !== resolved.name) {
      update.salesName = resolved.name;
      counts.salesName += 1;
    }
    if (Object.keys(update).length === 0) continue;
    counts.updated += 1;
    if (writer) writer.update(doc.ref, update);
  }
  if (writer) await writer.close();

  console.log(`rollups without any name before: ${counts.unnamedBefore} · still without one after: ${counts.unnamedAfter}`);
  console.log(`rollups ${COMMIT ? 'updated' : 'to update'}: ${counts.updated} (synced name ${counts.syncedName}, manual/customs name ${counts.displayName}, salesName ${counts.salesName})`);
  if (!COMMIT) console.log('Dry run — nothing written. Re-run with --commit.');
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
