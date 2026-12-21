import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { adminDb, adminAuth } from '@/lib/firebase-admin';
import { getUserById, invalidateUserCache } from '@/lib/services/userService';
import { recomputeUserPermissions } from '@/lib/services/pageService';
import { recomputeTimeTrackingSettings } from '@/lib/services/timeTrackingSettingsService';
import { recordAccessLog } from '@/lib/services/accessLogService';
import { actorFor } from '@/lib/services/accessRequest';
import { invalidateAdminUsersCache } from '@/app/api/admin/users/route';
import { invalidateDisplayNamesCache } from '@/app/api/users/display-names/route';
import { isFreelancer } from '@/lib/userAccess';
import { FieldValue } from 'firebase-admin/firestore';
import type { DecodedIdToken } from 'firebase-admin/auth';

/**
 * POST /api/admin/groups/[groupId]/members
 * Add one or more users to a group. Updates both collections atomically.
 * Body: { uids: string[] }
 *
 * Freelancers are refused: a group is a staff team, and joining one brings more
 * than pages (CA membership alone means the salary roster, overtime alerts and
 * the compulsory Telegram dialog). They get pages directly — see
 * /api/admin/users/[uid]/access.
 */
export const POST = withAuth(async (
  request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ groupId: string }>
) => {
  try {
    const caller = await getUserById(token.uid);
    if (!caller?.permittedPageIds?.includes('user-management')) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { groupId } = await params;
    const { uids } = await request.json();

    if (!Array.isArray(uids) || uids.length === 0 || !uids.every((u) => typeof u === 'string' && u)) {
      return NextResponse.json({ error: 'uids array is required' }, { status: 400 });
    }

    // Only existing admins may add members to the admin group; self-promotion is forbidden.
    if (groupId === 'admin') {
      if (token.admin !== true) {
        return NextResponse.json({ error: 'Only admins may modify the admin group' }, { status: 403 });
      }
      if (uids.includes(token.uid)) {
        return NextResponse.json({ error: 'Cannot self-promote to admin' }, { status: 403 });
      }
    }

    // Fetch current user docs to determine which are in 'unassigned'
    const userRefs = uids.map(uid => adminDb.collection('users').doc(uid));
    const userSnaps = await adminDb.getAll(...userRefs);
    const freelancers = userSnaps.filter((s) => isFreelancer(s.data()));
    if (freelancers.length > 0) {
      const names = freelancers.map((s) => s.data()?.displayName || s.data()?.workEmail).join(', ');
      return NextResponse.json(
        { error: `Freelancers can't join a group: ${names}. Give them pages on their own record, or convert them to an employee.` },
        { status: 400 },
      );
    }
    const usersInUnassigned = new Set<string>();
    for (const snap of userSnaps) {
      if (snap.exists && (snap.data()?.groups ?? []).includes('unassigned')) {
        usersInUnassigned.add(snap.id);
      }
    }

    const batch = adminDb.batch();

    // Add each uid to the target group's members array
    const groupRef = adminDb.collection('groups').doc(groupId);
    batch.update(groupRef, {
      members: FieldValue.arrayUnion(...uids),
    });

    // For users currently in 'unassigned', remove them from it
    if (usersInUnassigned.size > 0) {
      const unassignedRef = adminDb.collection('groups').doc('unassigned');
      batch.update(unassignedRef, {
        members: FieldValue.arrayRemove(...Array.from(usersInUnassigned)),
      });
    }

    // Update each user's groups array: add new group, remove 'unassigned' if applicable
    for (const uid of uids) {
      const userRef = adminDb.collection('users').doc(uid);
      if (usersInUnassigned.has(uid)) {
        // arrayUnion + arrayRemove can't be combined on the same field in one update;
        // build the corrected array directly from the snapshot
        const currentGroups: string[] = userSnaps.find(s => s.id === uid)?.data()?.groups ?? [];
        const newGroups = [...new Set([...currentGroups.filter(g => g !== 'unassigned'), groupId])];
        batch.update(userRef, { groups: newGroups });
      } else {
        batch.update(userRef, { groups: FieldValue.arrayUnion(groupId) });
      }
    }

    await batch.commit();
    // Invalidate in-process cache for all modified users
    for (const uid of uids) invalidateUserCache(uid);

    // Claims and permissions, so Firestore rules reflect the new membership
    // without a re-login (the claim lands on the next token refresh, ≤1 hour).
    // Awaited: work left running after the response can be dropped when the
    // instance is frozen, which would leave a demoted admin with the claim.
    const updated = (await adminDb.getAll(...userRefs)).filter(snap => snap.exists);
    await Promise.all([
      ...updated.flatMap(snap => {
        const userGroups: string[] = snap.data()?.groups ?? [];
        return [
          adminAuth.setCustomUserClaims(snap.id, { admin: userGroups.includes('admin') }),
          recomputeUserPermissions(snap.id, userGroups),
        ];
      }),
      // Group overrides follow membership — re-resolve time-tracking settings.
      recomputeTimeTrackingSettings(uids),
    ]);
    for (const uid of uids) invalidateUserCache(uid);
    invalidateAdminUsersCache();
    invalidateDisplayNamesCache();

    const actor = await actorFor(token);
    const joined = userSnaps.filter(s => !(s.data()?.groups ?? []).includes(groupId));
    await recordAccessLog(
      ...joined.map(s => ({ uid: s.id, action: 'group_added' as const, actor, details: { group: groupId } })),
    );

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Error adding group members:', error);
    return NextResponse.json({ error: 'Failed to add members' }, { status: 500 });
  }
});

/**
 * DELETE /api/admin/groups/[groupId]/members
 * Remove a user from a group. Updates both collections atomically.
 * Body: { uid: string }
 */
export const DELETE = withAuth(async (
  request: NextRequest,
  token: DecodedIdToken,
  params: Promise<{ groupId: string }>
) => {
  try {
    const caller = await getUserById(token.uid);
    if (!caller?.permittedPageIds?.includes('user-management')) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { groupId } = await params;
    const { uid } = await request.json();

    if (!uid || typeof uid !== 'string') {
      return NextResponse.json({ error: 'uid is required' }, { status: 400 });
    }

    // Only existing admins may remove members from the admin group.
    if (groupId === 'admin' && token.admin !== true) {
      return NextResponse.json({ error: 'Only admins may modify the admin group' }, { status: 403 });
    }

    // Fetch current user doc to compute remaining groups after removal
    const userRef = adminDb.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    // Removing a freelancer would "fall back" into the Unassigned staff group.
    if (isFreelancer(userSnap.data())) {
      return NextResponse.json({ error: 'Freelancers are not in any group.' }, { status: 400 });
    }
    const currentGroups: string[] = userSnap.data()?.groups ?? [];
    const remainingGroups = currentGroups.filter(g => g !== groupId && g !== 'unassigned');
    const needsUnassigned = remainingGroups.length === 0;

    const batch = adminDb.batch();

    // Remove uid from the target group's members array
    const groupRef = adminDb.collection('groups').doc(groupId);
    batch.update(groupRef, { members: FieldValue.arrayRemove(uid) });

    // Update user's groups: remove the group, add 'unassigned' if now groupless
    batch.update(userRef, {
      groups: needsUnassigned ? ['unassigned'] : remainingGroups,
    });

    // If falling back to unassigned, add to that group's members array
    if (needsUnassigned) {
      const unassignedRef = adminDb.collection('groups').doc('unassigned');
      batch.update(unassignedRef, { members: FieldValue.arrayUnion(uid) });
    }

    await batch.commit();
    invalidateUserCache(uid);

    // Awaited for the same reason as above: a removed admin must lose the claim.
    const updatedGroups = needsUnassigned ? ['unassigned'] : remainingGroups;
    await Promise.all([
      adminAuth.setCustomUserClaims(uid, { admin: updatedGroups.includes('admin') }),
      recomputeUserPermissions(uid, updatedGroups),
      recomputeTimeTrackingSettings([uid]),
    ]);
    invalidateUserCache(uid);
    invalidateAdminUsersCache();
    invalidateDisplayNamesCache();
    if (currentGroups.includes(groupId)) {
      await recordAccessLog({ uid, action: 'group_removed', actor: await actorFor(token), details: { group: groupId } });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error('Error removing group member:', error);
    return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 });
  }
});
