import { isInvitedUser, userStage, type UserStage } from '@/lib/userAccess';

/** Where an invited user actually got to, for the registry row. */
export function invitedStageLabel(
  user: { lastLoginAt?: unknown },
): string {
  return user.lastLoginAt ? 'Signed in — onboarding incomplete' : 'Has never signed in';
}

/* -------------------------------------------------------------------------- */

/**
 * The derived lifecycle vocabulary the registry reads.
 *
 * A user record carries three independent raw fields — `isArchived`,
 * `isActive`, and the two onboarding signals behind `isInvitedUser` — and
 * nobody thinks in those. They think "where is this person?". `userStage`
 * collapses them into one closed, four-value vocabulary, each with one status
 * colour.
 */
export { isInvitedUser, userStage, type UserStage };

export const STAGE_COLOR: Record<UserStage, 'warning' | 'success' | 'danger' | 'default'> = {
  invited: 'warning', // waiting on a person
  active: 'success', // signed in and set up
  'no-access': 'danger', // sign-in deliberately revoked
  archived: 'default', // out of the system, data retained
};

export const STAGE_LABEL: Record<UserStage, string> = {
  invited: 'Not set up',
  active: 'Active',
  'no-access': 'No access',
  archived: 'Archived',
};

/** The one-line "what this means", used as the pill's accessible title. */
export const STAGE_HINT: Record<UserStage, string> = {
  invited: 'Registered, but has not finished setting up their account.',
  active: 'Signed in and finished onboarding.',
  'no-access': 'Sign-in was revoked, or their end date has passed. Their data is untouched.',
  archived: 'Removed from the system. Nothing has been deleted.',
};

/** Ordered as the sections read, top to bottom. */
export const USER_STAGES: UserStage[] = ['invited', 'active', 'no-access', 'archived'];
