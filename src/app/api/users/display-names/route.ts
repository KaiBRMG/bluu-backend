import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/middleware/withAuth';
import { adminDb } from '@/lib/firebase-admin';
import { getAllGroups } from '@/lib/services/groupService';
import { getUserById } from '@/lib/services/userService';
import { STAFF_DIRECTORY_PAGES, isAccessExpired, isFreelancer } from '@/lib/userAccess';
import type { DecodedIdToken } from 'firebase-admin/auth';

export interface BasicUser {
  uid: string;
  firstName: string;
  lastName: string;
  displayName: string;
  photoURL?: string;
  groups: string[];
  jobTitle?: string;
  workEmail: string;
  isActive: boolean;
  isArchived: boolean;
}

const CACHE_TTL_MS = 30_000;
type Directory = { users: BasicUser[]; groups: Record<string, unknown>[] };
let cache: { data: Directory; expiresAt: number } | null = null;

export function invalidateDisplayNamesCache(): void {
  cache = null;
}

/** What a freelancer's screens need: a name and a face. Never the shared cache's object. */
function projectForFreelancer(data: Directory): Directory {
  return {
    users: data.users.map(({ uid, displayName, photoURL, groups, isActive, isArchived }) => ({
      uid, displayName, photoURL, groups, isActive, isArchived,
      firstName: '',
      lastName: '',
      workEmail: '',
    })),
    groups: data.groups.map((g) => ({ id: g.id, name: g.name, level: g.level, isDefault: g.isDefault, members: [] })),
  };
}

/**
 * GET /api/users/display-names
 * Returns basic user info (name, photo, groups) for any authenticated employee.
 * Does not expose sensitive fields (pay info, DOB, contact details, etc.).
 *
 * Freelancers: only while they hold a page that shows colleagues, and without
 * emails, job titles, legal names or group member lists.
 */
export const GET = withAuth(async (_request: NextRequest, token: DecodedIdToken) => {
  try {
    const data = await loadDirectory();
    const freelancer = isFreelancer(await getUserById(token.uid));
    return NextResponse.json(freelancer ? projectForFreelancer(data) : data);
  } catch (error) {
    console.error('[users/display-names GET]', error);
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}, { freelancers: STAFF_DIRECTORY_PAGES });

async function loadDirectory(): Promise<Directory> {
  if (cache && Date.now() < cache.expiresAt) {
    return cache.data;
  }

  const [snap, groups] = await Promise.all([
    adminDb.collection('users').get(),
    getAllGroups(),
  ]);

  const users: BasicUser[] = snap.docs.map(doc => {
    const d = doc.data();
    return {
      uid: d.uid ?? doc.id,
      firstName: d.firstName ?? '',
      lastName: d.lastName ?? '',
      displayName: d.displayName ?? '',
      photoURL: d.photoURL,
      groups: d.groups ?? [],
      jobTitle: d.jobTitle,
      workEmail: d.workEmail ?? '',
      // An ended freelancer is out, though the hourly job may not have marked it yet.
      isActive: d.isActive !== false && !isAccessExpired(d),
      isArchived: d.isArchived === true,
    };
  });

  const serializedGroups = groups.map(g => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(g as Record<string, unknown>)) {
      if (v && typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function') {
        out[k] = (v as { toDate(): Date }).toDate().toISOString();
      } else {
        out[k] = v;
      }
    }
    return out;
  });

  const data = { users, groups: serializedGroups };
  cache = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}
