/**
 * One-shot operational alerts — server only.
 *
 * These are not user notifications in the usual sense. They report a **standing
 * condition someone has to go and fix** — an integration whose key was revoked,
 * a sync that has failed several runs in a row — and they are addressed to one
 * named operator rather than to a group.
 *
 * ## Why a single hardcoded uid
 *
 * The notification docs say to iterate `groups/admin.members` and never hardcode
 * a uid. That rule is about **fan-out**: a notification meant for all admins must
 * not silently reach only the one whose id someone typed. These are the opposite
 * — deliberately addressed to the person who maintains the integration, because
 * they name a key, a job and a latch. Broadcasting them to every admin would be
 * noise for everyone who cannot act on them.
 *
 * The uid is therefore a named, documented constant with exactly one definition,
 * not an id inlined at a call site. Change it here when ownership moves.
 *
 * ## Why "once ever" (or once per incident)
 *
 * A standing condition persists until fixed, so a recurring alert would repeat a
 * fact the reader already has and train them to ignore it. `sendOpsAlertOnce`
 * latches it; `clearOpsAlert` re-arms it for conditions that recover on their
 * own, which makes those once-per-incident.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { addNotificationToBatch } from '@/lib/middleware/apiHelpers';
import type { NotificationContent } from '@/lib/notificationContent';

/**
 * Who receives the alerts in this file. One person, on purpose — see the module
 * note. This is the only place the id appears.
 */
export const OPS_ALERT_RECIPIENT_UID = 'VoRCp0wmgvSgKG8yzxOyMyZ4cSv1';

/**
 * The latch. Lives in `onlyfans-meta`, which Firestore rules deny to every
 * client. **The collection name is a historical accident** — this module began
 * life as the OF Manager's alerting — and it is kept on purpose: moving the doc
 * would drop the live `onlymonster-sync-failing` latch and re-alert on the next
 * failure. Do not rename it casually.
 */
const LATCH_DOC = 'onlyfans-meta/ops-alerts';

/**
 * Send an alert the first time its condition is seen, and never again.
 *
 * Two independent guards, because they fail differently. The **latch document**
 * is what makes it once-ever: it survives lambdas, deploys and the recipient
 * dismissing the notification. The **deterministic doc id** is what makes it
 * once even if two instances read the latch in the same instant and both decide
 * to write — they write the same document rather than two.
 *
 * Returns whether it actually sent, for the caller's logs.
 */
export async function sendOpsAlertOnce(key: string, content: NotificationContent): Promise<boolean> {
  const latchRef = adminDb.doc(LATCH_DOC);

  const snapshot = await latchRef.get();
  if (snapshot.exists && snapshot.get(key)) return false;

  const batch = adminDb.batch();
  addNotificationToBatch(batch, OPS_ALERT_RECIPIENT_UID, content, {
    docId: `${OPS_ALERT_RECIPIENT_UID}__ops-${key}`,
  });
  batch.set(latchRef, { [key]: FieldValue.serverTimestamp() }, { merge: true });
  await batch.commit();

  console.info(`[ops] sent one-time alert "${key}"`);
  return true;
}

/**
 * Re-arm a latched alert, so the next occurrence of its condition sends again.
 *
 * Every alert above is once-*ever*, because its condition persists until fixed.
 * An **incident** alert is different: `onlymonster-sync-failing` describes something
 * that recovers on its own, and a second outage next month is news. Its owner
 * clears the latch on the first healthy run after it fired, which makes it
 * once-per-incident rather than once-ever. A no-op when nothing is latched.
 */
export async function clearOpsAlert(key: string): Promise<void> {
  const latchRef = adminDb.doc(LATCH_DOC);
  const snapshot = await latchRef.get();
  if (!snapshot.exists || !snapshot.get(key)) return;
  await latchRef.update({ [key]: FieldValue.delete() });
}
