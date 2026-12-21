import { STATUS_COLORS, STATUS_DOT, type CRStatus } from '@/lib/campaignTracking';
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
 * collapses them into one closed, four-value vocabulary, and each stage
 * borrows its hue from the campaign status palette rather than re-typing a
 * hex (DESIGN.md §2, the Semantic-Only Rule). This is the same shape
 * `disputeStatus.ts` uses for the two-stage dispute record.
 */
export { isInvitedUser, userStage, type UserStage };

/** Each stage maps onto an existing semantic hue; never a fresh hex. */
const STAGE_HUE: Record<UserStage, CRStatus> = {
  invited: 'Awaiting Approval', // orange — waiting on a person
  active: 'Completed',          // green  — signed in and set up
  'no-access': 'Rejected',      // red    — sign-in deliberately revoked
  archived: 'Archived',         // zinc   — out of the system, data retained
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

/** `text-*-400 bg-*-500/10` — the pill recipe from the shared palette. */
export function stagePillClass(stage: UserStage): string {
  return STATUS_COLORS[STAGE_HUE[stage]];
}

/** `bg-*-400` — the compact dot for a dense row. */
export function stageDotClass(stage: UserStage): string {
  return STATUS_DOT[STAGE_HUE[stage]];
}
