import { NextRequest, NextResponse, after } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { adminDb, adminStorage, adminAuth } from '@/lib/firebase-admin';
import { getUserById, invalidateUserCache, releaseEmailClaim } from '@/lib/services/userService';
import { releaseAllDeviceSessions } from '@/lib/services/sessionService';
import { releaseTelegramIndexEntries } from '@/lib/services/telegramLinkService';
import { invalidateAdminUsersCache } from '@/app/api/admin/users/route';
import { invalidateDisplayNamesCache } from '@/app/api/users/display-names/route';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { deleteAllSnipsForUser } from '@/lib/services/snipService';
import { deleteFavouritesForUser } from '@/lib/services/promptLibraryService';
import { clearManualMemberLinksForUser } from '@/lib/services/onlymonsterMappingService';
import { personName, userOffboardedEmail } from '@/lib/email/templates';
import { emailOrganizationManager } from '@/lib/email/accountEmails';
import { checkPageAccess, requireAdminClaim } from '@/lib/middleware/apiHelpers';
import { ACCESS_LOG_COLLECTION } from '@/lib/services/accessLogService';
import { accessErrorResponse, actorFor } from '@/lib/services/accessRequest';
import { releaseSeatForOffboarding, setAccountStatus } from '@/lib/services/userLifecycleService';

/** Longest value per free-text field; everything else that is text gets the default. */
const TEXT_LIMITS: Record<string, number> = { userComments: 5000, photoURL: 2000, paymentInfo: 2000 };
const DEFAULT_TEXT_LIMIT = 300;
const TEXT_FIELDS = [
  'firstName', 'lastName', 'displayName', 'gender', 'jobTitle', 'employmentType',
  'paymentMethod', 'paymentInfo', 'userComments', 'photoURL',
];
const TEXT_MAP_FIELDS = ['address', 'contactInfo'];

const isText = (value: unknown, max: number) =>
  value === null || (typeof value === 'string' && value.length <= max);

/** The profile half of a PUT body, or the field that is not valid. */
function parseProfileUpdates(
  body: Record<string, unknown>,
): { updates: Record<string, unknown> } | { invalid: string } {
  const updates: Record<string, unknown> = {};
  for (const field of TEXT_FIELDS) {
    if (body[field] === undefined) continue;
    if (!isText(body[field], TEXT_LIMITS[field] ?? DEFAULT_TEXT_LIMIT)) return { invalid: field };
    updates[field] = body[field];
  }
  for (const field of TEXT_MAP_FIELDS) {
    const value = body[field];
    if (value === undefined) continue;
    if (
      !value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length > 20 ||
      !Object.values(value).every((v) => isText(v, DEFAULT_TEXT_LIMIT))
    ) {
      return { invalid: field };
    }
    updates[field] = value;
  }
  if (body.hasPaidLeave !== undefined) {
    if (typeof body.hasPaidLeave !== 'boolean') return { invalid: 'hasPaidLeave' };
    updates.hasPaidLeave = body.hasPaidLeave;
  }
  if (body.DOB !== undefined) {
    if (!body.DOB) updates.DOB = null;
    else {
      const dob = new Date(String(body.DOB));
      if (Number.isNaN(dob.getTime())) return { invalid: 'DOB' };
      updates.DOB = Timestamp.fromDate(dob);
    }
  }
  return { updates };
}

/**
 * PUT /api/admin/users/[uid]
 *
 * Two tiers in one route, because the registry has always sent both here:
 *  - **Profile fields** — `user-management` page permission.
 *  - **`isActive` / `isArchived`** (revoke, archive, restore) — admin claim, and
 *    never on yourself. The side effects live in `userLifecycleService`.
 *
 * Does NOT handle group membership — use /api/admin/groups/[groupId]/members.
 * Does NOT handle time-tracking settings (idle timeout, screenshots) — those are
 * resolved org → group → user via /api/admin/time-tracking-settings.
 * Does NOT handle account type or end dates — see ./access.
 */
export const PUT = withAuth(async (
  request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ uid: string }>
) => {
  try {
    const denied = await checkPageAccess(token.uid, 'user-management');
    if (denied) return denied;

    const { uid: targetUid } = await params;
    const body = (await request.json()) as Record<string, unknown>;

    const status: { isActive?: boolean; isArchived?: boolean } = {};
    for (const field of ['isActive', 'isArchived'] as const) {
      const value = body[field];
      if (value === undefined) continue;
      if (typeof value !== 'boolean') {
        return NextResponse.json({ error: `Invalid value for ${field}` }, { status: 400 });
      }
      status[field] = value;
    }
    const changesStatus = Object.keys(status).length > 0;
    if (changesStatus) {
      const notAdmin = requireAdminClaim(token);
      if (notAdmin) return notAdmin;
      if (targetUid === token.uid) {
        return NextResponse.json({ error: 'You cannot change your own access.' }, { status: 400 });
      }
    }

    const profile = parseProfileUpdates(body);
    if ('invalid' in profile) {
      return NextResponse.json({ error: `Invalid value for ${profile.invalid}` }, { status: 400 });
    }
    const changesProfile = Object.keys(profile.updates).length > 0;
    if (!changesStatus && !changesProfile) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    if (changesProfile) {
      await adminDb.collection('users').doc(targetUid).update({
        ...profile.updates,
        updatedAt: FieldValue.serverTimestamp(),
      });
      invalidateUserCache(targetUid);
    }
    const gologinSeat = changesStatus
      ? (await setAccountStatus(targetUid, status, await actorFor(token))).gologinSeat
      : undefined;

    invalidateAdminUsersCache();
    invalidateDisplayNamesCache();
    return NextResponse.json({ success: true, gologinSeat });
  } catch (error: unknown) {
    const refusal = accessErrorResponse(error);
    if (refusal) return refusal;
    console.error('Error updating user:', error);
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
});

/**
 * Delete every document returned by a query, chunked into batches of 500
 * (Firestore's per-batch write limit). Returns the number of docs deleted.
 */
async function deleteQueryDocs(query: FirebaseFirestore.Query): Promise<number> {
  const snap = await query.get();
  if (snap.empty) return 0;

  const refs = snap.docs.map(d => d.ref);
  for (let i = 0; i < refs.length; i += 500) {
    const batch = adminDb.batch();
    refs.slice(i, i + 500).forEach(ref => batch.delete(ref));
    await batch.commit();
  }
  return refs.length;
}

/**
 * DELETE /api/admin/users/[uid]
 * Admin claim only (irreversible). Permanently deletes a user and ALL of their personal data:
 * the user document, group membership, page permissions, active session,
 * time entries (timesheets), screenshots and snips (Firestore docs + Storage
 * files), integrity signals (input quality, unchanged screens),
 * shifts, leave requests, notifications, bug reports, access history, and
 * profile photo.
 *
 * Also releases their GoLogin seat, if they hold one (best-effort, first).
 *
 * Shared business records (disputes, campaign-tracking, content-planning,
 * notification batches) reference the user only as a participant/audit field
 * and belong to creators or other employees, so they are intentionally kept.
 */
export const DELETE = withAuth(async (
  _request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ uid: string }>
) => {
  try {
    const denied = requireAdminClaim(token) ?? (await checkPageAccess(token.uid, 'user-management'));
    if (denied) return denied;
    const caller = await getUserById(token.uid);

    const { uid: targetUid } = await params;

    if (targetUid === token.uid) {
      return NextResponse.json({ error: 'Cannot delete your own account' }, { status: 400 });
    }

    // ─── 0. GoLogin seat ────────────────────────────────────────────────
    // First, while the user doc still exists: a paid seat in an outside
    // workspace is the one thing here that keeps costing money after the
    // person is gone. Best-effort — it must not stop the cascade.
    const gologinSeat = await releaseSeatForOffboarding(targetUid);

    // ─── 1. User doc, group membership, page permissions, email claim ───
    const membershipBatch = adminDb.batch();

    // Read the email before the doc goes, so the login-allowlist entry can be
    // released. Leaving it behind would keep the address pointing at a deleted
    // uid: re-registering that person would hit "email already taken", and a
    // login attempt would resolve to a uid whose doc no longer exists.
    const targetSnap = await adminDb.collection('users').doc(targetUid).get();
    const targetEmail: string | undefined = targetSnap.data()?.workEmail;
    // Same reason, for the Telegram index: it is keyed by Telegram id, so the
    // ids have to be read here, before the doc that holds them is deleted below.
    const targetTelegramUserId: string | undefined = targetSnap.get('telegram.userId');
    const targetTelegramTokenHash: string | undefined = targetSnap.get('telegramLinkTokenHash');

    membershipBatch.delete(adminDb.collection('users').doc(targetUid));

    const groupsSnap = await adminDb.collection('groups').get();
    for (const groupDoc of groupsSnap.docs) {
      const members: string[] = groupDoc.data().members || [];
      if (members.includes(targetUid)) {
        membershipBatch.update(groupDoc.ref, { members: FieldValue.arrayRemove(targetUid) });
      }
    }

    const pagePermsSnap = await adminDb.collection('page-permissions').get();
    for (const permDoc of pagePermsSnap.docs) {
      const users = permDoc.data().users || {};
      if (users[targetUid]) {
        membershipBatch.update(permDoc.ref, { [`users.${targetUid}`]: FieldValue.delete() });
      }
    }

    // active_sessions is keyed by uid (at most one doc per user)
    membershipBatch.delete(adminDb.collection('active_sessions').doc(targetUid));

    await membershipBatch.commit();

    // ─── 2. Personal data collections (queried by the user's uid) ───────
    await Promise.all([
      deleteQueryDocs(adminDb.collection('time_entries').where('userId', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('time-entries').where('userId', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('screenshots').where('userId', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('shifts').where('userId', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('leave_requests').where('userId', '==', targetUid)),
      // Rule 6 — the tasks assigned TO them go with them. Tasks they assigned to
      // others stay: they are the assignees' work, and the creator renders as deleted.
      deleteQueryDocs(adminDb.collection('tasks').where('assigneeUid', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('leave-ledger').where('userId', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('notifications').where('userId', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('bugs').where('uid', '==', targetUid)),
      deleteQueryDocs(adminDb.collection(ACCESS_LOG_COLLECTION).where('uid', '==', targetUid)),
      // Rule 6 — the integrity signals (input quality, unchanged screens) are
      // per-person monitoring data and go with the person.
      deleteQueryDocs(adminDb.collection('integrity-captures').where('uid', '==', targetUid)),
      deleteQueryDocs(adminDb.collection('integrity-days').where('uid', '==', targetUid)),
      adminDb.collection('integrity-state').doc(targetUid).delete(),
      // Rule 6 — their starred prompts, one doc per library keyed by uid.
      deleteFavouritesForUser(targetUid),
      // Rule 6 — a new per-user collection joins the cascade. Snips are also
      // live PUBLIC links, so leaving them behind would keep a departed
      // employee's screenshots served to anyone still holding a URL.
      //
      // Through the service rather than a query + a prefix delete, because snip
      // objects are NOT stored under a per-user prefix (the path carries no uid
      // — see `createSnipUploadSlot`). `deleteAllSnipsForUser` resolves each
      // object from its own document's `storagePath`, which is the only thing
      // that works for both the current layout and the older `snips/{uid}/...`
      // one.
      deleteAllSnipsForUser(targetUid).catch(err => {
        console.error(`[DeleteUser] Failed to delete snips for ${targetUid}:`, err);
      }),
      // An OnlyMonster member manually linked to this user must not keep pointing
      // at a deleted uid. `ca-sales` rows keep their `userId` — that is pay history.
      clearManualMemberLinksForUser(targetUid).catch(err => {
        console.error(`[DeleteUser] Failed to clear OnlyMonster links for ${targetUid}:`, err);
      }),
    ]);

    // ─── 3. Storage: screenshots (full-size + thumbnails) and profile photo ──
    const bucket = adminStorage.bucket();
    await Promise.all([
      bucket.deleteFiles({ prefix: `screenshots/${targetUid}/` }).catch(err => {
        console.error(`[DeleteUser] Failed to delete screenshot storage for ${targetUid}:`, err);
      }),
      bucket.deleteFiles({ prefix: `profile-photos/${targetUid}/` }).catch(err => {
        console.error(`[DeleteUser] Failed to delete profile photo for ${targetUid}:`, err);
      }),
    ]);

    // ─── 4. Firebase Auth account ───────────────────────────────────────
    // Removing the Firestore doc without removing the Auth account leaves an
    // orphaned login: the user could sign in again, get the SAME uid back, and
    // silently recreate their doc ("resurrection"). Delete the Auth account too.
    // Tolerate user-not-found so the cascade stays idempotent.
    await adminAuth.deleteUser(targetUid).catch((err: { code?: string }) => {
      if (err?.code !== 'auth/user-not-found') {
        console.error(`[DeleteUser] Failed to delete Auth account for ${targetUid}:`, err);
      }
    });

    // ─── 5. Login allowlist entry ───────────────────────────────────────
    if (targetEmail) {
      await releaseEmailClaim(targetEmail).catch((err) => {
        console.error(`[DeleteUser] Failed to release email claim for ${targetUid}:`, err);
      });
    }

    // ─── 6. Device-session index ────────────────────────────────────────
    // Without this, `device-sessions` keeps resolving a deleted employee's
    // browser to their old uid — which is exactly the lookup the public share
    // page uses to decide whether a visitor is staff.
    await releaseAllDeviceSessions(targetUid).catch((err) => {
      console.error(`[DeleteUser] Failed to release device sessions for ${targetUid}:`, err);
    });

    // ─── 7. Telegram link index ─────────────────────────────────────────
    // Same story one collection over: `telegram-accounts` maps a Telegram id to
    // a uid, and a leftover entry would keep resolving a deleted employee.
    await releaseTelegramIndexEntries({
      telegramUserId: targetTelegramUserId,
      pendingTokenHash: targetTelegramTokenHash,
    }).catch((err) => {
      console.error(`[DeleteUser] Failed to release Telegram link for ${targetUid}:`, err);
    });

    invalidateUserCache(targetUid);
    invalidateAdminUsersCache();
    invalidateDisplayNamesCache();

    // Only when there was someone to delete — re-running the (idempotent)
    // cascade on a uid that is already gone must not email a second time.
    if (targetSnap.exists) {
      const email = userOffboardedEmail({
        kind: 'deleted',
        fullName: personName(targetSnap.data()),
        email: targetEmail ?? null,
        by: personName(caller),
        at: new Date(),
      });
      after(() => emailOrganizationManager(email, 'user_deleted'));
    }

    return NextResponse.json({ success: true, gologinSeat });
  } catch (error: unknown) {
    console.error('Error deleting user:', error);
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
});
