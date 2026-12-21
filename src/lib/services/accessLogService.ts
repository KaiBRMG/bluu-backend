import 'server-only';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import type { AccessLogAction, AccessLogDetails, AccessLogEntry } from '@/lib/accessLog';

/**
 * `user-access-log` — who changed a person's access, and when.
 *
 * Append-only and server-only. Queried by `uid` alone and sorted in memory: a
 * person has a handful of entries, so a composite index would buy nothing.
 * Deleted with the person (rule 6).
 */
export const ACCESS_LOG_COLLECTION = 'user-access-log';

export interface AccessActor {
  /** Null for the system (the expiry cron). */
  uid: string | null;
  name: string;
}

export const SYSTEM_ACTOR: AccessActor = { uid: null, name: 'System' };

interface AccessLogWrite {
  uid: string;
  action: AccessLogAction;
  actor: AccessActor;
  details?: AccessLogDetails;
}

/**
 * Best-effort: the change it records has already been committed, so a failed
 * log write is reported and swallowed rather than returned as a failed action.
 */
export async function recordAccessLog(...entries: AccessLogWrite[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    const batch = adminDb.batch();
    for (const { uid, action, actor, details = {} } of entries) {
      batch.set(adminDb.collection(ACCESS_LOG_COLLECTION).doc(), {
        uid,
        action,
        actorUid: actor.uid,
        actorName: actor.name,
        details,
        at: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    console.error('[accessLog] write failed:', err);
  }
}

export async function getAccessLog(uid: string): Promise<AccessLogEntry[]> {
  const snap = await adminDb.collection(ACCESS_LOG_COLLECTION).where('uid', '==', uid).get();
  return snap.docs
    .map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        action: d.action as AccessLogAction,
        actorName: typeof d.actorName === 'string' ? d.actorName : 'Unknown',
        at: (d.at?.toDate?.() ?? new Date(0)).toISOString(),
        details: (d.details ?? {}) as AccessLogDetails,
      };
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}
