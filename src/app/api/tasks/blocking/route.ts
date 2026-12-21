import { NextRequest, NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { withAuth } from '@/lib/middleware/withAuth';
import { handleApiError } from '@/lib/middleware/apiHelpers';
import { getUserById } from '@/lib/services/userService';
import { NO_STORE, getBlockingTasks } from '@/lib/services/taskService';
import { buildTaskActor } from '@/lib/taskAccess';
import { getActiveSession } from '@/lib/services/activeSessionService';
import { toLocalDateStr, todayStr } from '@/lib/utils/timezone';

/**
 * GET /api/tasks/blocking
 * The caller's outstanding tasks that an admin has marked as blocking clock-out —
 * just enough to name them in the prompt. Called when the Clock Out button is
 * pressed, so it must be live: `no-store`, never a cached answer about work that
 * may have been finished a moment ago.
 *
 * A recurring task is listed only on its chosen days. The day is the one the
 * caller's SHIFT STARTED on, in their own timezone — how time tracking attributes
 * a session — so a night shift is asked about the day it was worked for. Decided here, not in the client, so a window that
 * has been open for weeks follows the rule too (rule 9c).
 *
 * Admins always get an empty list: the prompt is for the people tasks are
 * assigned TO. This is the one place that rule lives; the client does not repeat it.
 */
export const GET = withAuth(async (_req: NextRequest, token: DecodedIdToken) => {
  try {
    const caller = await getUserById(token.uid);
    const actor = buildTaskActor(token.uid, caller?.groups, token.admin === true);
    if (actor.isAdmin) return NextResponse.json({ tasks: [] }, { headers: NO_STORE });
    const session = await getActiveSession(token.uid);
    const day = session
      ? toLocalDateStr(session.data.startTime.toMillis(), caller?.timezone ?? '')
      : todayStr(caller?.timezone);
    return NextResponse.json({ tasks: await getBlockingTasks(token.uid, day) }, { headers: NO_STORE });
  } catch (err) {
    return handleApiError(err, 'tasks/blocking GET');
  }
});
