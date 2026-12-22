/**
 * The local event log (src/lib/localBuffer.ts) — final-redesign.md H18.
 *
 * ## The race this exists for
 *
 * Every read-modify-write used to read in one IndexedDB transaction and write
 * in another. Two calls in flight at once (a heartbeat's `markBufferFlushed`
 * and an `idle` transition's `appendEvent`, say) could each read the same
 * buffer and the second write would silently drop the first one's change. The
 * event log is what pay-relevant hours are derived from, so a lost event is a
 * lost or invented span. v2.0 adds a second writer (the shell's engine
 * alongside an in-page one during rollback), which makes the overlap routine.
 *
 * The fix runs each read-modify-write in ONE readwrite transaction. These tests
 * fire overlapping calls without awaiting in between and require every event
 * and every index change to survive.
 */

import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  appendEvent,
  clearBuffer,
  getBuffer,
  getLastSessionId,
  getTodaySessions,
  initBuffer,
  markBufferFlushed,
  pruneOldSessions,
} from '@/lib/localBuffer';
import type { SessionEvent } from '@/types/firestore';

const TZ = 'UTC';

beforeEach(() => {
  // A fresh, empty database per test.
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
});

const ev = (type: SessionEvent['type'], timestamp: number): SessionEvent => ({ type, timestamp });

describe('single-transaction read-modify-writes', () => {
  it('keeps every event when appends overlap', async () => {
    const t0 = Date.now();
    await initBuffer('s1', 'u1', t0);

    const types: SessionEvent['type'][] = ['idle', 'resume', 'break-start', 'break-end'];
    await Promise.all(
      Array.from({ length: 40 }, (_, i) => appendEvent('s1', ev(types[i % types.length], t0 + i + 1))),
    );

    const buf = await getBuffer('s1');
    expect(buf!.events).toHaveLength(41); // clock-in + 40
    expect(new Set(buf!.events.map(e => e.timestamp)).size).toBe(41);
  });

  it('does not lose an append that overlaps markBufferFlushed', async () => {
    const t0 = Date.now();
    await initBuffer('s1', 'u1', t0);

    await Promise.all([
      markBufferFlushed('s1'),
      appendEvent('s1', ev('idle', t0 + 1)),
      markBufferFlushed('s1'),
      appendEvent('s1', ev('resume', t0 + 2)),
    ]);

    const buf = await getBuffer('s1');
    expect(buf!.events.map(e => e.type)).toEqual(['clock-in', 'idle', 'resume']);
    expect(buf!.lastFlushed).toEqual(expect.any(Number));
  });

  it('does not lose a clock-out that overlaps clearBuffer', async () => {
    const t0 = Date.now();
    await initBuffer('s1', 'u1', t0);

    await Promise.all([
      appendEvent('s1', ev('clock-out', t0 + 10)),
      clearBuffer('s1'),
    ]);

    const buf = await getBuffer('s1');
    expect(buf!.events.map(e => e.type)).toEqual(['clock-in', 'clock-out']);
    expect(buf!.lastFlushed).toEqual(expect.any(Number));
    expect(await getLastSessionId()).toBeNull();
  });

  it('keeps both index entries when two sessions initialise at once', async () => {
    const t0 = Date.now();
    await Promise.all([initBuffer('a', 'u1', t0), initBuffer('b', 'u1', t0 + 1)]);

    const today = await getTodaySessions(TZ);
    expect(today.map(b => b.sessionId).sort()).toEqual(['a', 'b']);
  });

  it('keeps the clock-out endTime when it overlaps markBufferFlushed on the index', async () => {
    const t0 = Date.now() - 2 * 24 * 3600_000; // two days ago, so prune can act
    await initBuffer('old', 'u1', t0);

    await Promise.all([
      appendEvent('old', ev('clock-out', t0 + 60_000)),
      markBufferFlushed('old'),
    ]);

    // Prune deletes only a flushed session that ENDED before today: both index
    // changes (flushed and endTime) must have survived for it to go.
    await pruneOldSessions(TZ);
    expect(await getBuffer('old')).toBeNull();
  });
});

describe('unchanged behaviour', () => {
  it('appendEvent is a no-op without a buffer', async () => {
    await appendEvent('missing', ev('idle', 1));
    expect(await getBuffer('missing')).toBeNull();
  });

  it('initBuffer writes a clock-in and the last-session pointer', async () => {
    await initBuffer('s1', 'u1', 1000);
    expect((await getBuffer('s1'))!.events).toEqual([{ type: 'clock-in', timestamp: 1000 }]);
    expect(await getLastSessionId()).toBe('s1');
  });

  it('clearBuffer keeps the buffer for the rest of the day', async () => {
    const t0 = Date.now();
    await initBuffer('s1', 'u1', t0);
    await clearBuffer('s1');
    expect(await getBuffer('s1')).not.toBeNull();
    expect((await getTodaySessions(TZ)).map(b => b.sessionId)).toEqual(['s1']);
  });

  it('clearBuffer leaves another session as the last-session pointer', async () => {
    const t0 = Date.now();
    await initBuffer('a', 'u1', t0);
    await initBuffer('b', 'u1', t0 + 1);
    await clearBuffer('a');
    expect(await getLastSessionId()).toBe('b');
  });

  it('pruneOldSessions keeps unflushed and same-day sessions', async () => {
    const old = Date.now() - 2 * 24 * 3600_000;
    await initBuffer('unflushed-old', 'u1', old);
    await initBuffer('flushed-today', 'u1', Date.now());
    await clearBuffer('flushed-today');

    await pruneOldSessions(TZ);
    expect(await getBuffer('unflushed-old')).not.toBeNull();
    expect(await getBuffer('flushed-today')).not.toBeNull();
  });

  it('pruneOldSessions removes a flushed session that ended on a past day', async () => {
    const old = Date.now() - 2 * 24 * 3600_000;
    await initBuffer('done', 'u1', old);
    await appendEvent('done', ev('clock-out', old + 1000));
    await clearBuffer('done');

    await pruneOldSessions(TZ);
    expect(await getBuffer('done')).toBeNull();
  });
});
