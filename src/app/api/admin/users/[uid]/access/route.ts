import { NextRequest, NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { withAuth } from '@/lib/middleware/withAuth';
import { handleApiError, readJsonBody, requireAdminClaim } from '@/lib/middleware/apiHelpers';
import { adminDb } from '@/lib/firebase-admin';
import { invalidateAdminUsersCache } from '@/app/api/admin/users/route';
import { invalidateDisplayNamesCache } from '@/app/api/users/display-names/route';
import {
  accessErrorResponse,
  actorFor,
  parseEndDay,
  parseFreelancerPages,
} from '@/lib/services/accessRequest';
import { recordAccessLog } from '@/lib/services/accessLogService';
import { setDirectPageGrants } from '@/lib/services/pageService';
import { convertToEmployee, setAccessEndDate } from '@/lib/services/userLifecycleService';
import { getUserById } from '@/lib/services/userService';
import { MAX_DISPLAY_NAME_LENGTH, dateLikeToMs, isFreelancer } from '@/lib/userAccess';

/**
 * POST /api/admin/users/[uid]/access — admin claim only.
 *
 * Freelancer controls, one `action` per call:
 *  - `set-end-date` `{ endDay: 'YYYY-MM-DD' | null, timezone, restore? }`
 *  - `set-pages`    `{ grant?: pageId[], revoke?: pageId[] }`
 *  - `convert`      `{ firstName, lastName, groupId }` → full employee
 *
 * Cache-Control: not applicable — a write.
 */
export const POST = withAuth(async (
  request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ uid: string }>,
) => {
  const denied = requireAdminClaim(token);
  if (denied) return denied;

  try {
    const parsed = await readJsonBody(request, 16 * 1024);
    if (!parsed.ok) return parsed.response;
    const body = (parsed.body ?? {}) as Record<string, unknown>;
    const { uid } = await params;
    const actor = await actorFor(token);

    // What the registry needs to patch its own copy without refetching everyone.
    let access: Record<string, unknown> | undefined;

    switch (body.action) {
      case 'set-end-date':
        await setAccessEndDate(
          uid,
          parseEndDay(body.endDay, body.timezone),
          { restore: body.restore === true },
          actor,
        );
        {
          const after = await getUserById(uid);
          const endsMs = dateLikeToMs(after?.accessExpiresAt);
          access = {
            accessExpiresAt: endsMs === null ? null : new Date(endsMs).toISOString(),
            isActive: after?.isActive !== false,
            isArchived: after?.isArchived === true,
          };
        }
        break;

      case 'set-pages': {
        const grant = parseFreelancerPages(body.grant);
        const revoke = parseFreelancerPages(body.revoke);
        if (grant.length + revoke.length === 0 || grant.some((id) => revoke.includes(id))) {
          return NextResponse.json({ error: 'Invalid page list.' }, { status: 400 });
        }
        const target = (await adminDb.collection('users').doc(uid).get()).data();
        if (!isFreelancer(target)) {
          return NextResponse.json({ error: 'Employees get their pages from groups and Sharing.' }, { status: 400 });
        }
        await setDirectPageGrants([uid], { grant, revoke });
        await recordAccessLog({ uid, action: 'pages_changed', actor, details: { granted: grant, removed: revoke } });
        break;
      }

      case 'convert': {
        const firstName = String(body.firstName ?? '').trim();
        const lastName = String(body.lastName ?? '').trim();
        const groupId = String(body.groupId ?? '').trim();
        if (!firstName || !lastName || !groupId) {
          return NextResponse.json({ error: 'First name, last name and group are required.' }, { status: 400 });
        }
        if (firstName.length > MAX_DISPLAY_NAME_LENGTH || lastName.length > MAX_DISPLAY_NAME_LENGTH) {
          return NextResponse.json({ error: 'Name fields are too long.' }, { status: 400 });
        }
        const group = groupId.includes('/') ? null : await adminDb.collection('groups').doc(groupId).get();
        if (!group?.exists) return NextResponse.json({ error: 'Unknown group.' }, { status: 400 });
        await convertToEmployee(
          uid,
          { firstName, lastName, groupId },
          actor,
        );
        break;
      }

      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    invalidateAdminUsersCache();
    invalidateDisplayNamesCache();
    return NextResponse.json({ success: true, ...(access ? { access } : {}) });
  } catch (error) {
    return accessErrorResponse(error) ?? handleApiError(error, 'admin/users/[uid]/access POST');
  }
});
