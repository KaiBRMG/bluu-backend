import { NextRequest, NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { withAuth } from '@/lib/middleware/withAuth';
import { handleApiError, readJsonBody } from '@/lib/middleware/apiHelpers';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { invalidateAdminUsersCache } from '@/app/api/admin/users/route';
import { invalidateDisplayNamesCache } from '@/app/api/users/display-names/route';
import { getUserById, invalidateUserCache } from '@/lib/services/userService';
import { MAX_DISPLAY_NAME_LENGTH, isFreelancer } from '@/lib/userAccess';

/**
 * POST /api/user/onboarding/freelancer `{ displayName }` — a freelancer's whole
 * onboarding. The name and the completion flag are one write, so the flag can
 * never be set without a name. Freelancers only: an employee completes through
 * `PATCH /api/user/onboarding`, which requires the full profile.
 *
 * Cache-Control: not applicable — a write.
 */
export const POST = withAuth(async (request: NextRequest, token: DecodedIdToken) => {
  try {
    if (!isFreelancer(await getUserById(token.uid))) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    const parsed = await readJsonBody(request, 4 * 1024);
    if (!parsed.ok) return parsed.response;

    const raw = (parsed.body as { displayName?: unknown } | null)?.displayName;
    const displayName = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
    if (!displayName) return NextResponse.json({ error: 'Enter the name you’d like to go by.' }, { status: 400 });
    if (displayName.length > MAX_DISPLAY_NAME_LENGTH) {
      return NextResponse.json({ error: `Keep it under ${MAX_DISPLAY_NAME_LENGTH} characters.` }, { status: 400 });
    }

    await adminDb.collection('users').doc(token.uid).update({ displayName, hasCompletedOnboarding: true });
    // Keep the Auth profile in step so nothing reading it shows the email prefix.
    await adminAuth.updateUser(token.uid, { displayName }).catch((err) => {
      console.error('[user/onboarding/freelancer] auth profile sync failed:', err);
    });
    invalidateUserCache(token.uid);
    invalidateAdminUsersCache();
    invalidateDisplayNamesCache();
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, 'user/onboarding/freelancer POST');
  }
});
