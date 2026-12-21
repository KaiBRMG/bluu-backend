import 'server-only';
import { NextResponse } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getPageDef } from '@/lib/definitions';
import { personName } from '@/lib/email/templates';
import type { AccessActor } from '@/lib/services/accessLogService';
import { getUserById } from '@/lib/services/userService';
import { AccessChangeError } from '@/lib/services/userLifecycleService';
import { isValidDueDate } from '@/lib/taskAccess';
import { FREELANCER_UNGRANTABLE_PAGES } from '@/lib/userAccess';
import { endOfCalendarDayMs, safeTimezone } from '@/lib/utils/timezone';

/** Parsing and authorisation shared by the account-access admin routes. */

const MAX_YEARS_AHEAD = 5;

/** The caller, as the access log and manager emails name them. */
export async function actorFor(token: DecodedIdToken): Promise<AccessActor> {
  return { uid: token.uid, name: personName(await getUserById(token.uid)) };
}

/**
 * `{ endDay: 'YYYY-MM-DD' | null, timezone }` → the last moment of that day in the
 * admin's zone, or null for no end date. Throws `AccessChangeError` when invalid.
 */
export function parseEndDay(endDay: unknown, timezone: unknown): Date | null {
  if (endDay === null || endDay === undefined || endDay === '') return null;
  if (!isValidDueDate(endDay)) throw new AccessChangeError('Choose a valid end date.', 400);

  const endsAt = endOfCalendarDayMs(endDay, safeTimezone(typeof timezone === 'string' ? timezone : null));
  if (endsAt <= Date.now()) throw new AccessChangeError('The end date must be today or later.', 400);
  if (endsAt > Date.now() + MAX_YEARS_AHEAD * 366 * 86_400_000) {
    throw new AccessChangeError(`The end date can be at most ${MAX_YEARS_AHEAD} years away.`, 400);
  }
  return new Date(endsAt);
}

/** Page ids an admin may grant a freelancer. Throws `AccessChangeError` on any other. */
export function parseFreelancerPages(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 100) throw new AccessChangeError('Invalid page list.', 400);
  const pages = [...new Set(value)];
  for (const id of pages) {
    if (typeof id !== 'string' || !getPageDef(id)) throw new AccessChangeError('Unknown page.', 400);
    if (FREELANCER_UNGRANTABLE_PAGES.includes(id)) {
      throw new AccessChangeError('That page cannot be given to a freelancer.', 400);
    }
  }
  return pages as string[];
}

/** An `AccessChangeError` as a response, or null for anything else. */
export function accessErrorResponse(error: unknown): NextResponse | null {
  return error instanceof AccessChangeError
    ? NextResponse.json({ error: error.message }, { status: error.status })
    : null;
}
