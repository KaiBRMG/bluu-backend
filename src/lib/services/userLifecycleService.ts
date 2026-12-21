import 'server-only';
import { after } from 'next/server';
import { randomUUID } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { emailOrganizationManager } from '@/lib/email/accountEmails';
import { personName, userOffboardedEmail, type OffboardingKind } from '@/lib/email/templates';
import {
  SYSTEM_ACTOR,
  recordAccessLog,
  type AccessActor,
} from '@/lib/services/accessLogService';
import { releaseGoLoginSeat } from '@/lib/services/gologinAccountService';
import { recomputeUserPermissions } from '@/lib/services/pageService';
import { releaseAllDeviceSessions } from '@/lib/services/sessionService';
import { recomputeTimeTrackingSettings } from '@/lib/services/timeTrackingSettingsService';
import { getUserById, invalidateUserCache } from '@/lib/services/userService';
import { dateLikeToMs, isAccessBlocked, isAccessExpired, isFreelancer } from '@/lib/userAccess';

/**
 * Every change to whether a person can use Bluu goes through here: revoke,
 * archive, restore, expiry, end dates and freelancer → employee. The admin
 * routes and the expiry cron share it so neither can forget a side effect.
 *
 * Callers authorise (admin claim) and invalidate their own route caches.
 */

const EXPIRY_LOOKBACK_MS = 30 * 86_400_000;

/** A refusal the caller should show as-is. */
export class AccessChangeError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409) {
    super(message);
  }
}

/** `'none'` = they held no seat. `'failed'` = still held; the registry says so. */
export type SeatRelease = 'released' | 'none' | 'failed';

/**
 * Frees the person's paid GoLogin seat. Best-effort: the Bluu action has already
 * happened, so an outage there is reported rather than failing it.
 */
export async function releaseSeatForOffboarding(uid: string): Promise<SeatRelease> {
  try {
    return await releaseGoLoginSeat(uid);
  } catch (err) {
    console.error(`[UserLifecycle] Failed to release GoLogin seat for ${uid}:`, err);
    return 'failed';
  }
}

/**
 * Brings the Firebase Auth account in line with the users doc after an
 * offboarding or a restore.
 *
 * Rotating `sessionToken` only signs out a client that cooperates. Server-side
 * the person is refused by `withAuth` (which reads the doc), but the Auth
 * account itself would otherwise keep minting tokens from its refresh token and
 * keep its `admin` claim — which Firestore rules trust without a read. So an
 * offboarded account is disabled (no new ID tokens), its refresh tokens are
 * revoked, and its admin claim cleared; a restored one is re-enabled, and
 * `exchange-code` re-derives its claim on the next login.
 *
 * Driven by the doc's resulting state, not the request, because `isActive`,
 * `isArchived` and the end date are independent: restoring one must not
 * re-enable an account another still blocks. Best-effort and logged — the doc
 * write has already happened, and `withAuth` enforces it regardless.
 */
async function syncAuthAccountState(uid: string): Promise<void> {
  try {
    if (isAccessBlocked(await getUserById(uid))) {
      await adminAuth.updateUser(uid, { disabled: true });
      await adminAuth.revokeRefreshTokens(uid);
      await adminAuth.setCustomUserClaims(uid, { admin: false });
    } else {
      await adminAuth.updateUser(uid, { disabled: false });
    }
  } catch (err) {
    if ((err as { code?: string })?.code === 'auth/user-not-found') return;
    console.error(`[UserLifecycle] Failed to sync Auth account state for ${uid}:`, err);
  }
}

/**
 * The fields that sign a person out everywhere. Both halves are needed: a newer
 * client compares `sessions[deviceId].token`, an older one the legacy
 * `sessionToken`; with the map gone the newer one falls back to the legacy
 * comparison, which the rotation has already made fail.
 */
function signOutFields(): Record<string, unknown> {
  return { sessionToken: randomUUID(), sessions: FieldValue.delete() };
}

/** Everything that follows an offboarding write, for any reason. */
async function finishOffboarding(
  uid: string,
  person: Record<string, unknown>,
  kind: OffboardingKind | null,
  actor: AccessActor,
): Promise<SeatRelease> {
  // Independent, and each best-effort: the sign-out has already happened.
  // Releasing device sessions stops their browsers being recognised on share pages.
  const [seat] = await Promise.all([
    releaseSeatForOffboarding(uid),
    syncAuthAccountState(uid),
    releaseAllDeviceSessions(uid).catch((err) => {
      console.error(`[UserLifecycle] Failed to release device sessions for ${uid}:`, err);
    }),
  ]);

  if (kind) {
    const email = userOffboardedEmail({
      kind,
      fullName: personName(person),
      email: typeof person.workEmail === 'string' ? person.workEmail : null,
      by: actor.name,
      at: new Date(),
    });
    after(() => emailOrganizationManager(email, `user_${kind}`));
  }
  return seat;
}

/**
 * Revoke, archive or restore.
 *
 * `offboardedAt` dates the departure (the pay derivation stops crediting someone
 * from then — `getDepartures`). It is stamped on the transition only, so a second
 * offboarding keeps the first date, and cleared on a full restore. The doc is
 * read inside the transaction, so the transition is judged against stored state.
 */
export async function setAccountStatus(
  uid: string,
  next: { isActive?: boolean; isArchived?: boolean },
  actor: AccessActor,
): Promise<{ gologinSeat?: SeatRelease }> {
  const ref = adminDb.collection('users').doc(uid);

  const { prev, kind, restored, offboarding } = await adminDb.runTransaction(async (tx) => {
    const prev = (await tx.get(ref)).data();
    if (!prev) throw new AccessChangeError('User not found', 404);

    const isOff = (active: unknown, archived: unknown) => active === false || archived === true;
    const wasOff = isOff(prev.isActive, prev.isArchived);
    const willBeOff = isOff(next.isActive ?? prev.isActive, next.isArchived ?? prev.isArchived);

    if (!willBeOff && isAccessExpired(prev)) {
      throw new AccessChangeError('Their access has ended. Set a new end date to let them back in.', 409);
    }

    // Archive sends `isActive: false` too, so archiving wins over revoking.
    let kind: 'archived' | 'revoked' | null = null;
    if (next.isArchived === true && prev.isArchived !== true) kind = 'archived';
    else if (next.isActive === false && prev.isActive !== false) kind = 'revoked';

    tx.update(ref, {
      ...(next.isActive !== undefined ? { isActive: next.isActive } : {}),
      ...(next.isArchived !== undefined ? { isArchived: next.isArchived } : {}),
      ...(willBeOff ? signOutFields() : {}),
      ...(!wasOff && willBeOff
        ? { offboardedAt: isAccessExpired(prev) ? prev.accessExpiresAt : FieldValue.serverTimestamp() }
        : {}),
      ...(wasOff && !willBeOff ? { offboardedAt: FieldValue.delete() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { prev, kind, restored: wasOff && !willBeOff, offboarding: willBeOff };
  });
  invalidateUserCache(uid);

  if (kind) await recordAccessLog({ uid, action: kind, actor });
  if (restored) await recordAccessLog({ uid, action: 'restored', actor });

  if (offboarding) return { gologinSeat: await finishOffboarding(uid, prev, kind, actor) };
  await syncAuthAccountState(uid);
  return {};
}

/**
 * Sets or clears a freelancer's end date. `restore` also brings back someone
 * revoked, expired or archived — the only way in once the old date has passed.
 */
export async function setAccessEndDate(
  uid: string,
  endsAt: Date | null,
  options: { restore: boolean },
  actor: AccessActor,
): Promise<void> {
  const ref = adminDb.collection('users').doc(uid);
  const restored = await adminDb.runTransaction(async (tx) => {
    const prev = (await tx.get(ref)).data();
    if (!prev) throw new AccessChangeError('User not found', 404);
    if (!isFreelancer(prev)) throw new AccessChangeError('Only a freelancer can have an end date.', 400);

    const restored = options.restore && isAccessBlocked(prev);
    tx.update(ref, {
      accessExpiresAt: endsAt ? Timestamp.fromDate(endsAt) : null,
      ...(restored ? { isActive: true, isArchived: false, offboardedAt: FieldValue.delete() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return restored;
  });
  invalidateUserCache(uid);
  if (restored) await syncAuthAccountState(uid);

  const details = { endsAt: endsAt?.toISOString() ?? null };
  await recordAccessLog(
    { uid, action: 'end_date_changed', actor, details },
    ...(restored ? [{ uid, action: 'restored' as const, actor }] : []),
  );
}

/**
 * Freelancer → employee. They keep their pages, join a group, lose the end date
 * and walk the full onboarding next time they are clocked out (the guard in
 * `AuthWrapper` holds off during a shift).
 */
export async function convertToEmployee(
  uid: string,
  input: { firstName: string; lastName: string; groupId: string },
  actor: AccessActor,
): Promise<void> {
  const ref = adminDb.collection('users').doc(uid);
  await adminDb.runTransaction(async (tx) => {
    const prev = (await tx.get(ref)).data();
    if (!prev) throw new AccessChangeError('User not found', 404);
    if (!isFreelancer(prev)) throw new AccessChangeError('They are already an employee.', 409);
    if (isAccessBlocked(prev)) throw new AccessChangeError('Restore their access before converting them.', 409);

    tx.update(ref, {
      accountType: 'employee',
      firstName: input.firstName,
      lastName: input.lastName,
      groups: [input.groupId],
      accessExpiresAt: null,
      hasAcceptedTerms: false,
      hasCompletedOnboarding: false,
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.update(adminDb.collection('groups').doc(input.groupId), { members: FieldValue.arrayUnion(uid) });
  });
  invalidateUserCache(uid);

  await Promise.all([
    adminAuth.setCustomUserClaims(uid, { admin: input.groupId === 'admin' }),
    adminAuth.updateUser(uid, { displayName: `${input.firstName} ${input.lastName}` }).catch((err) => {
      console.error(`[UserLifecycle] Failed to rename Auth account ${uid}:`, err);
    }),
    recomputeUserPermissions(uid, [input.groupId]),
    recomputeTimeTrackingSettings([uid]),
  ]);
  invalidateUserCache(uid);
  await recordAccessLog({ uid, action: 'converted', actor, details: { group: input.groupId } });
}

/**
 * Deactivates everyone past their end date. They are already refused from the
 * exact moment by `isAccessBlocked`; this ends their sessions and seats, records
 * it and tells the manager. Idempotent.
 *
 * One single-field range query. Rows already off are filtered in memory rather
 * than with a composite index; the lower bound stops everyone who ever expired
 * being read every hour, and leaves a month for a failed row to be retried.
 */
export async function expireDueAccess(now = new Date()): Promise<{ checked: number; expired: number }> {
  const snap = await adminDb
    .collection('users')
    .where('accessExpiresAt', '>', Timestamp.fromMillis(now.getTime() - EXPIRY_LOOKBACK_MS))
    .where('accessExpiresAt', '<=', Timestamp.fromDate(now))
    .get();
  const due = snap.docs.filter((d) => d.get('isActive') !== false && d.get('isArchived') !== true);

  let expired = 0;
  for (const doc of due) {
    try {
      // Re-read in the transaction: an admin may have extended them since the query.
      const person = await adminDb.runTransaction(async (tx) => {
        const data = (await tx.get(doc.ref)).data();
        if (!data || data.isActive === false || data.isArchived === true) return null;
        if ((dateLikeToMs(data.accessExpiresAt) ?? Infinity) > now.getTime()) return null;
        tx.update(doc.ref, {
          isActive: false,
          ...signOutFields(),
          offboardedAt: data.accessExpiresAt,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return data;
      });
      if (!person) continue;
      invalidateUserCache(doc.id);
      await recordAccessLog({ uid: doc.id, action: 'expired', actor: SYSTEM_ACTOR });
      await finishOffboarding(doc.id, person, 'expired', SYSTEM_ACTOR);
      expired++;
    } catch (err) {
      // One person failing must not leave the rest signed in; the next run retries.
      console.error(`[UserLifecycle] Failed to expire ${doc.id}:`, err);
    }
  }
  return { checked: snap.size, expired };
}
