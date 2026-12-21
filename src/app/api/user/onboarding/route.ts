import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { adminDb } from '@/lib/firebase-admin';
import { invalidateUserCache } from '@/lib/services/userService';
import { hasRequiredOnboardingFields } from '@/lib/validation';
import { isFreelancer } from '@/lib/userAccess';
import type { DecodedIdToken } from 'firebase-admin/auth';

/**
 * PATCH /api/user/onboarding — onboarding progress flags.
 *
 * `hasCompletedOnboarding` is checked, not trusted: an employee's stored profile
 * must hold every required field (the client saves it just before calling this),
 * and a freelancer completes through ./freelancer, never here. The doc is read
 * directly because that save may have landed on another instance's cache.
 *
 * Cache-Control: not applicable — a write.
 */
export const PATCH = withAuth(async (request: NextRequest, token: DecodedIdToken) => {
  try {
    const body = await request.json();
    const updates: Record<string, boolean> = {};

    // Only allow setting these flags to true — never allow reverting to false
    if (body.hasAcceptedTerms === true) updates.hasAcceptedTerms = true;
    if (body.hasCompletedOnboarding === true) updates.hasCompletedOnboarding = true;
    // Set once, alongside onboarding completion — see the field's comment in
    // types/firestore.ts for what it gates.
    if (body.telegramPromptedAtOnboarding === true) updates.telegramPromptedAtOnboarding = true;

    if (body.hasCompletedTrackingSetup === true) updates.hasCompletedTrackingSetup = true;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const ref = adminDb.collection('users').doc(token.uid);
    if (updates.hasCompletedOnboarding) {
      const user = (await ref.get()).data() ?? {};
      if (isFreelancer(user)) {
        return NextResponse.json({ error: 'Access denied' }, { status: 403 });
      }
      if (!hasRequiredOnboardingFields(user)) {
        return NextResponse.json({ error: 'Fill in all the required details first.' }, { status: 400 });
      }
    }

    await ref.update(updates);
    invalidateUserCache(token.uid);

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('[user/onboarding] error:', error);
    return NextResponse.json({ error: 'Failed to update onboarding status' }, { status: 500 });
  }
});
