import { NextRequest, NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { withAuth } from '@/lib/middleware/withAuth';
import { checkPageAccess, handleApiError } from '@/lib/middleware/apiHelpers';
import { getAccessLog } from '@/lib/services/accessLogService';

/**
 * GET /api/admin/users/[uid]/access-log — a person's access history, newest first.
 *
 * `user-management` page permission, the same as the record it is shown on.
 * Not cached: it is read straight after the change it describes.
 */
export const GET = withAuth(async (
  _request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ uid: string }>,
) => {
  const denied = await checkPageAccess(token.uid, 'user-management');
  if (denied) return denied;
  try {
    const { uid } = await params;
    return NextResponse.json({ entries: await getAccessLog(uid) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return handleApiError(error, 'admin/users/[uid]/access-log GET');
  }
});
