/**
 * POST   /api/ca-coverage/claim   { offerId, note? }  — put my name down
 * DELETE /api/ca-coverage/claim?offerId=…             — take it back
 *
 * A claim is an expression of interest, not a booking: the admin assigns.
 * Claiming for someone else is impossible by construction — the uid comes from
 * the token and is never read from the body.
 *
 * ## What a claim checks
 *
 * The offer is still open and it is not the claimant's own released shift.
 *
 * **An ended window is still claimable (2026-11-17)** — agents forget to claim,
 * and cover that already happened still deserves crediting. What bounds it is
 * payroll, not the clock: once the offer's month is finalised for the claimant,
 * or the sales sync has moved past it, the claim is refused
 * (`lateCoverRefusal`). Upcoming and in-progress windows never pay that check.
 *
 * There is **no cap on accounts** (removed
 * 2026-10-20): an agent may put their name down for as much overtime as they
 * like, and the admin who assigns sees each claimant's load on Coverage → To
 * assign. Enforced here rather than only in the UI: a client-side guard is not a
 * guard.
 *
 * ## Who is told
 *
 * A claim queues an "Overtime Claimed" notice for the leave approver
 * (`CA_LEAVE_ALERT_RECIPIENT_UID`) and nobody else. It is coalesced through
 * `ca-coverage-notices` like assignment is — claiming several accounts for one
 * day sends one message — and withdrawing a claim inside the quiet period takes
 * it back out. See `coverageNotices.ts`.
 */

import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { CA_SELF_PAGES } from '@/lib/userAccess';
import { handleApiError } from '@/lib/middleware/apiHelpers';
import { claimOffer, withdrawClaim, getOffer, lateCoverRefusal } from '@/lib/services/caCoverageService';
import { dequeueClaimNotice, queueClaimNotice } from '@/lib/services/coverageNotices';
import type { DecodedIdToken } from 'firebase-admin/auth';

export const POST = withAuth(async (request: NextRequest, token: DecodedIdToken) => {
  try {
    const { offerId, note } = (await request.json()) as { offerId?: string; note?: string };
    if (!offerId || typeof offerId !== 'string') {
      return NextResponse.json({ error: 'offerId is required' }, { status: 400 });
    }

    const offer = await getOffer(offerId);
    if (!offer) return NextResponse.json({ error: 'This shift is no longer listed.' }, { status: 404 });
    if (offer.status !== 'available') {
      return NextResponse.json({ error: 'This shift has already been assigned.' }, { status: 409 });
    }
    if (offer.originalUserId === token.uid) {
      return NextResponse.json({ error: 'You cannot cover your own released shift.' }, { status: 400 });
    }
    if (offer.windowEnd <= Date.now()) {
      const refusal = await lateCoverRefusal(offer.day, token.uid);
      if (refusal) return NextResponse.json({ error: refusal }, { status: 400 });
    }

    await claimOffer(offerId, token.uid, typeof note === 'string' ? note.trim().slice(0, 280) : undefined);

    // Tell the leave approver — coalesced, and non-fatal (the claim is written).
    await queueClaimNotice({ claimantUid: token.uid, day: offer.day, creatorName: offer.creatorName });
    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to claim';
    if (/no longer listed|already been assigned/.test(message)) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    return handleApiError(err, 'ca-coverage/claim POST');
  }
}, { freelancers: CA_SELF_PAGES });

export const DELETE = withAuth(async (request: NextRequest, token: DecodedIdToken) => {
  try {
    const offerId = new URL(request.url).searchParams.get('offerId');
    if (!offerId) return NextResponse.json({ error: 'offerId is required' }, { status: 400 });

    const offer = await getOffer(offerId);
    if (offer?.status === 'assigned' && offer.assignedTo === token.uid) {
      return NextResponse.json(
        { error: 'This is already assigned to you. Ask an admin to release it.' },
        { status: 409 },
      );
    }

    await withdrawClaim(offerId, token.uid);

    // A claim taken back before the quiet period ends must not be announced.
    if (offer) await dequeueClaimNotice({ claimantUid: token.uid, day: offer.day, creatorName: offer.creatorName });
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError(err, 'ca-coverage/claim DELETE');
  }
}, { freelancers: CA_SELF_PAGES });
