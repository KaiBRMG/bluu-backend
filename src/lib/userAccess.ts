/**
 * Account type and access — the one definition of "may this person come in?".
 *
 * Client-safe: the server (`withAuth`, login, sessions, the lifecycle service)
 * and the renderer (registry, onboarding guard) must agree, so both read this.
 *
 * `accountType` drives behaviour. The older `employmentType` ("Contractor") is a
 * free HR label and decides nothing.
 */

export type AccountType = 'employee' | 'freelancer';

/** A Firestore Timestamp (either SDK), its JSON form, an ISO string, or a Date. */
export type DateLike =
  | { toMillis(): number }
  | { seconds: number }
  | string
  | Date
  | null
  | undefined;

export interface AccessFields {
  accountType?: string | null;
  isActive?: boolean;
  isArchived?: boolean;
  accessExpiresAt?: DateLike;
}

/** Milliseconds for any stored shape of a date, or null when absent or unreadable. */
export function dateLikeToMs(value: DateLike): number | null {
  if (!value) return null;
  let ms: number;
  if (value instanceof Date) ms = value.getTime();
  else if (typeof value === 'string') ms = Date.parse(value);
  else if ('toMillis' in value && typeof value.toMillis === 'function') ms = value.toMillis();
  else ms = (value as { seconds: number }).seconds * 1000;
  return Number.isFinite(ms) ? ms : null;
}

/** Absent means employee: nobody registered before freelancers existed was backfilled. */
export function isFreelancer(user: Pick<AccessFields, 'accountType'> | null | undefined): boolean {
  return user?.accountType === 'freelancer';
}

export function isAccessExpired(
  user: Pick<AccessFields, 'accessExpiresAt'> | null | undefined,
  now: number = Date.now(),
): boolean {
  const ms = dateLikeToMs(user?.accessExpiresAt);
  return ms !== null && ms <= now;
}

/**
 * No doc, deactivated, archived, or past the end date. The end date is enforced
 * here, from the exact moment — the hourly cron only tidies up afterwards.
 */
export function isAccessBlocked(user: AccessFields | null | undefined, now: number = Date.now()): boolean {
  return !user || user.isActive === false || user.isArchived === true || isAccessExpired(user, now);
}

export const MAX_DISPLAY_NAME_LENGTH = 100;

/* -------------------------------------------------------------------------- */
/* What a freelancer's granted pages unlock on shared, page-less endpoints.    */
/* -------------------------------------------------------------------------- */

/** Pages that render creators, so their holder needs the creator roster. */
export const CREATOR_ROSTER_PAGES = [
  'ca-admin',
  'ca-dashboard',
  'ca-shift-calendar',
  'ca-chatter-analytics',
  'ca-fan-analytics',
  'ca-custom-requests',
  'ca-campaigns',
  'creators-custom-requests',
  'creators-content-planning',
  'creators-of-analytics',
  'admin-creator-management',
  'shift-management',
] as const;

/** Pages that show colleagues' names, so their holder needs the staff directory. */
export const STAFF_DIRECTORY_PAGES = [
  'ca-admin',
  'ca-dashboard',
  'ca-custom-requests',
  'ca-campaigns',
  'creators-custom-requests',
  'smm-admin',
  'smm-dashboard',
  'shift-management',
  'admin-notifications',
  'apps-prompt-library',
  'visual-caption-library',
] as const;

/** A person's own salary, coverage and disputes live on these. */
export const CA_SELF_PAGES = ['ca-dashboard', 'ca-admin'] as const;

/**
 * Pages the registry does not offer when granting access to a freelancer: they
 * expose every person's record or control everyone's access.
 */
export const FREELANCER_UNGRANTABLE_PAGES: readonly string[] = ['user-management', 'sharing'];

/** Does this person hold any of these pages? */
export function holdsAnyPage(
  user: { permittedPageIds?: string[] } | null | undefined,
  pageIds: readonly string[],
): boolean {
  return pageIds.some((id) => user?.permittedPageIds?.includes(id));
}

// ─── Registry stage ─────────────────────────────────────────────────

export type UserStage = 'invited' | 'active' | 'no-access' | 'archived';

type StageFields = AccessFields & { lastLoginAt?: unknown; hasCompletedOnboarding?: boolean };

/**
 * "Invited" = registered by an admin but **not yet set up**.
 *
 * The span deliberately runs from registration all the way to the end of
 * onboarding, not just to first login. A user who signs in once and abandons
 * the flow has told us nothing about themselves — no phone, no address, no
 * emergency contact — nothing personal is stored until the final onboarding
 * step (an unfinished run resumes where it was left; it is not discarded). Treating
 * that person as "Active" would mean the registry showed a complete-looking
 * employee record that is in fact empty, which is exactly the case an admin
 * needs to chase.
 *
 * Two signals, because neither is sufficient alone:
 *  • `!lastLoginAt` — never signed in. Catches the fresh registration.
 *  • `hasCompletedOnboarding === false` — signed in, didn't finish.
 *
 * The `=== false` is load-bearing: it must NOT be a plain falsy test. Users
 * created before the onboarding flow shipped have no such field at all, so it
 * arrives as `undefined` — and a falsy test would relabel every one of those
 * long-standing employees as "Invited".
 */
export function isInvitedUser(user: StageFields): boolean {
  return !user.lastLoginAt || user.hasCompletedOnboarding === false;
}

/**
 * Precedence is deliberate and matches what the old card showed.
 *
 * Archived wins outright — an archived person is out of the system whatever
 * else is true of them. A passed end date comes next: chasing someone to finish
 * setting up an account they can no longer open is pointless. "Not set up" then
 * beats "No access", because a record that was never completed is the more useful
 * fact: an account never used tells you nothing by also being switched off.
 */
export function userStage(user: StageFields): UserStage {
  if (user.isArchived) return 'archived';
  if (isAccessExpired(user)) return 'no-access';
  if (isInvitedUser(user)) return 'invited';
  if (user.isActive === false) return 'no-access';
  return 'active';
}
