'use client';

import type { LocalSessionBuffer, SessionEvent } from '@/types/firestore';
import { safeTimezone } from './utils/timezone';
export { parseBuffer } from '@/lib/parseBuffer';

// ─── IndexedDB helpers ───────────────────────────────────────────────

const DB_NAME = 'bluu_time_tracking';
const DB_VERSION = 1;
const STORE_NAME = 'session_buffers';
const LAST_SESSION_KEY = '__last_session_id__';
const SESSION_INDEX_KEY = '__session_index__';

/**
 * Each entry in the session index tracks a session's lifecycle for
 * the retention policy: only delete a buffer once it's flushed to Firestore
 * AND it's the day after the session ended (in the user's timezone).
 */
export interface SessionIndexEntry {
  sessionId: string;
  startTime: number;  // ms — used to determine which calendar day the session belongs to
  endTime?: number;   // ms — set when clock-out event is appended
  flushed: boolean;   // true once uploaded to Firestore
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Promise over one IDB request. */
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/**
 * Run `fn` inside ONE transaction on the store, resolving once it COMMITS.
 *
 * Every read-modify-write in this file goes through here (final-redesign.md
 * H18). Before, each read and each write opened its own transaction, so a
 * write could overwrite an event another caller appended in between — for
 * example a heartbeat's `markBufferFlushed` landing over a just-appended
 * `idle`. IndexedDB serialises overlapping `readwrite` transactions on a store
 * across connections and windows, so a single transaction is atomic against
 * every other writer, including a second engine during the v2.0 rollout.
 *
 * RULE: `fn` may await only IDB requests made on `store` (via `req`). Awaiting
 * anything else (network, timers, other DB connections) lets the transaction
 * auto-commit mid-function and the next request throws
 * `TransactionInactiveError`.
 */
function withTx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    fn(tx.objectStore(STORE_NAME)).then(
      r => { result = r; },
      err => {
        try { tx.abort(); } catch { /* already finished */ }
        reject(err);
      },
    );
  });
}

function bufferKey(sessionId: string): string {
  return `session_${sessionId}`;
}

// ─── Session index helpers ────────────────────────────────────────────

async function getSessionIndex(store: IDBObjectStore): Promise<SessionIndexEntry[]> {
  return ((await req(store.get(SESSION_INDEX_KEY))) as SessionIndexEntry[] | undefined) ?? [];
}

async function getBufferIn(store: IDBObjectStore, sessionId: string): Promise<LocalSessionBuffer | undefined> {
  return (await req(store.get(bufferKey(sessionId)))) as LocalSessionBuffer | undefined;
}

/**
 * Returns YYYY-MM-DD for a given ms timestamp in the provided IANA timezone.
 */
function dateStringInTZ(ms: number, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTimezone(timezone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

/**
 * Returns YYYY-MM-DD for today in the provided IANA timezone.
 */
function todayStringInTZ(timezone: string): string {
  return dateStringInTZ(Date.now(), timezone);
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Create a new buffer in IndexedDB, record the session ID as the last known
 * session, and register it in the day session index.
 * Writes an initial 'clock-in' event.
 */
export async function initBuffer(sessionId: string, userId: string, startTime: number): Promise<void> {
  const db = await openDB();
  const buffer: LocalSessionBuffer = {
    sessionId,
    userId,
    startTime,
    events: [{ type: 'clock-in', timestamp: startTime }],
  };
  await withTx(db, 'readwrite', async store => {
    const index = await getSessionIndex(store);
    // Remove any stale entry for this sessionId (crash recovery re-init)
    const filtered = index.filter(e => e.sessionId !== sessionId);
    filtered.push({ sessionId, startTime, flushed: false });
    store.put(buffer, bufferKey(sessionId));
    store.put(sessionId, LAST_SESSION_KEY);
    store.put(filtered, SESSION_INDEX_KEY);
  });
}

/**
 * Append a single event to the buffer for the given session.
 * Safe to call even if the buffer doesn't exist (no-op).
 * If the event is 'clock-out', records the endTime in the session index.
 */
export async function appendEvent(sessionId: string, event: SessionEvent): Promise<void> {
  const db = await openDB();
  await withTx(db, 'readwrite', async store => {
    const buffer = await getBufferIn(store, sessionId);
    if (!buffer) return;
    buffer.events.push(event);

    if (event.type === 'clock-out') {
      // Update index with end time
      const index = await getSessionIndex(store);
      const entry = index.find(e => e.sessionId === sessionId);
      if (entry) {
        entry.endTime = event.timestamp;
        store.put(index, SESSION_INDEX_KEY);
      }
    }

    store.put(buffer, bufferKey(sessionId));
  });
}

/**
 * Retrieve the buffer for a specific session, or null if it doesn't exist.
 */
export async function getBuffer(sessionId: string): Promise<LocalSessionBuffer | null> {
  const db = await openDB();
  return (await withTx(db, 'readonly', store => getBufferIn(store, sessionId))) ?? null;
}

/**
 * Get the sessionId of the last known session (survives app restarts).
 */
export async function getLastSessionId(): Promise<string | null> {
  const db = await openDB();
  const id = await withTx(db, 'readonly', store => req(store.get(LAST_SESSION_KEY)));
  return (id as string | undefined) ?? null;
}

/**
 * Mark the buffer as flushed (update lastFlushed timestamp + index flushed flag).
 */
export async function markBufferFlushed(sessionId: string): Promise<void> {
  const db = await openDB();
  await withTx(db, 'readwrite', async store => {
    const buffer = await getBufferIn(store, sessionId);
    if (!buffer) return;
    buffer.lastFlushed = Date.now();

    const index = await getSessionIndex(store);
    const entry = index.find(e => e.sessionId === sessionId);
    if (entry) entry.flushed = true;

    store.put(buffer, bufferKey(sessionId));
    store.put(index, SESSION_INDEX_KEY);
  });
}

/**
 * Mark a session as flushed (uploaded to Firestore) after successful clock-out.
 * Clears the last-session pointer so future startups don't try to resume it.
 * Does NOT delete the IDB buffer record — getTodaySessions() still needs it
 * for the rest of the day. pruneOldSessions() handles deletion the next day.
 */
export async function clearBuffer(sessionId: string): Promise<void> {
  const db = await openDB();
  await withTx(db, 'readwrite', async store => {
    // Clear the "last session" pointer so we don't attempt to resume this session
    const lastId = (await req(store.get(LAST_SESSION_KEY))) as string | undefined;
    if (lastId === sessionId) store.delete(LAST_SESSION_KEY);

    // Mark flushed in index + record endTime so retention policy can clean it up tomorrow
    const index = await getSessionIndex(store);
    const entry = index.find(e => e.sessionId === sessionId);
    if (entry) {
      entry.flushed = true;
      if (!entry.endTime) entry.endTime = Date.now();
      store.put(index, SESSION_INDEX_KEY);
    }

    // Also stamp lastFlushed on the buffer itself (keeps it consistent with markBufferFlushed)
    const buffer = await getBufferIn(store, sessionId);
    if (buffer) {
      buffer.lastFlushed = Date.now();
      store.put(buffer, bufferKey(sessionId));
    }
  });
}

/**
 * Returns all session buffers whose clock-in time falls within today's
 * 00:00–23:59 in the user's timezone.
 *
 * Includes the active (open) session as well as completed sessions from
 * earlier in the day. Completed sessions that haven't been pruned yet
 * are preserved in the index until the next day.
 */
export async function getTodaySessions(timezone: string): Promise<LocalSessionBuffer[]> {
  const db = await openDB();
  const todayStr = todayStringInTZ(timezone);
  return withTx(db, 'readonly', async store => {
    const index = await getSessionIndex(store);
    const results: LocalSessionBuffer[] = [];
    for (const entry of index) {
      const entryDateStr = dateStringInTZ(entry.startTime, timezone);
      if (entryDateStr === todayStr) {
        const buf = await getBufferIn(store, entry.sessionId);
        if (buf) results.push(buf);
      }
    }
    return results;
  });
}

/**
 * Prune session index entries (and their buffers, if any) where:
 *   - The session is marked as flushed, AND
 *   - The session ended on a day before today (in user's timezone)
 *
 * Call this once at app startup.
 */
export async function pruneOldSessions(timezone: string): Promise<void> {
  const db = await openDB();
  const todayStr = todayStringInTZ(timezone);
  await withTx(db, 'readwrite', async store => {
    const index = await getSessionIndex(store);

    const toKeep: SessionIndexEntry[] = [];
    const toDelete: string[] = [];

    for (const entry of index) {
      // Determine the day of the session: use endTime if known, else startTime
      const sessionDayMs = entry.endTime ?? entry.startTime;
      const sessionDayStr = dateStringInTZ(sessionDayMs, timezone);
      const isPastDay = sessionDayStr < todayStr;

      if (entry.flushed && isPastDay) {
        toDelete.push(entry.sessionId);
      } else {
        toKeep.push(entry);
      }
    }

    if (toDelete.length === 0) return;

    store.put(toKeep, SESSION_INDEX_KEY);
    for (const sid of toDelete) store.delete(bufferKey(sid));
  });
}
