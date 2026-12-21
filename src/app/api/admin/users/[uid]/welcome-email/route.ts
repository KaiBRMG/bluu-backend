import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { withAuth } from '@/lib/middleware/withAuth';
import { checkPageAccess, handleApiError } from '@/lib/middleware/apiHelpers';
import { adminDb } from '@/lib/firebase-admin';
import { invalidateAdminUsersCache } from '@/app/api/admin/users/route';
import { sendEmail } from '@/lib/email/resend';
import { welcomeEmailFor } from '@/lib/email/templates';
import { invalidateUserCache } from '@/lib/services/userService';
import { AccessChangeError } from '@/lib/services/userLifecycleService';
import { accessErrorResponse } from '@/lib/services/accessRequest';
import { dateLikeToMs, isAccessBlocked } from '@/lib/userAccess';

const COOLDOWN_MS = 5 * 60_000;

/**
 * POST /api/admin/users/[uid]/welcome-email — sends the welcome email again to
 * someone who has not finished setting up. `user-management` page permission,
 * the same as registering them.
 *
 * The cooldown is claimed in a transaction before sending, so two clicks (or two
 * admins) send one email. Unlike the email at registration this one is what the
 * admin asked for, so a failed send is an error and releases the claim.
 *
 * Cache-Control: not applicable — a write.
 */
export const POST = withAuth(async (
  _request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ uid: string }>,
) => {
  const denied = await checkPageAccess(token.uid, 'user-management');
  if (denied) return denied;

  try {
    const { uid } = await params;
    const ref = adminDb.collection('users').doc(uid);

    const { user, previous } = await adminDb.runTransaction(async (tx) => {
      const user = (await tx.get(ref)).data();
      if (!user) throw new AccessChangeError('User not found', 404);
      if (isAccessBlocked(user)) throw new AccessChangeError('They have no access right now, so they could not sign in.', 409);
      if (user.lastLoginAt && user.hasCompletedOnboarding !== false) {
        throw new AccessChangeError('They have already set up their account.', 409);
      }
      const last = dateLikeToMs(user.welcomeEmailSentAt);
      if (last !== null && Date.now() - last < COOLDOWN_MS) {
        throw new AccessChangeError('A welcome email went out in the last 5 minutes. Try again shortly.', 409);
      }
      tx.update(ref, { welcomeEmailSentAt: FieldValue.serverTimestamp() });
      return { user, previous: user.welcomeEmailSentAt ?? null };
    });

    try {
      await sendEmail({
        to: user.workEmail,
        email: welcomeEmailFor(user),
        tags: [{ name: 'category', value: 'staff_welcome' }],
      });
    } catch (err) {
      await ref.update({ welcomeEmailSentAt: previous }).catch(() => {});
      throw err;
    } finally {
      invalidateUserCache(uid);
      invalidateAdminUsersCache();
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return accessErrorResponse(error) ?? handleApiError(error, 'admin/users/[uid]/welcome-email POST');
  }
});
