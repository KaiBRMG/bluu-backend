import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { handleApiError } from '@/lib/middleware/apiHelpers';
import { expireDueAccess } from '@/lib/services/userLifecycleService';

/**
 * GET /api/cron/access-expiry — hourly: deactivates freelancers whose end date
 * has passed. The end date itself is enforced on every request by
 * `isAccessBlocked`, so a late or missed run never extends anyone's access.
 *
 * Cache-Control: not applicable — a cron endpoint, called only by Vercel.
 */
export async function GET() {
  const authorization = (await headers()).get('authorization');

  // Fail closed when CRON_SECRET is unset.
  const secret = process.env.CRON_SECRET;
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await expireDueAccess();
    if (result.expired) console.log(`[access-expiry] ended access for ${result.expired}`);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return handleApiError(error, 'GET /api/cron/access-expiry');
  }
}
