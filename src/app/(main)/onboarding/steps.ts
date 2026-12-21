import type { UserDocument } from '@/types/firestore';
import { isFreelancer } from '@/lib/userAccess';

/**
 * The onboarding flows, in order. The dots in `OnboardingCard` render one per
 * page of the user's own flow, and `getOnboardingRedirect` (resume.ts) decides
 * where the guard in `AuthWrapper` sends someone who is not finished.
 * See documentation/onboarding.md.
 */
const TRACKING_STEPS = [
  { path: '/onboarding/permissions', label: 'Permissions' },
  { path: '/onboarding/permission/screen', label: 'Screen capture' },
  { path: '/onboarding/permission/notifications', label: 'Notifications' },
] as const;

const EMPLOYEE_STEPS = [
  { path: '/onboarding/welcome', label: 'Terms of use' },
  ...TRACKING_STEPS,
  { path: '/onboarding/profile', label: 'Your details' },
  { path: '/onboarding/done', label: 'All set' },
] as const;

const FREELANCER_STEPS = [{ path: '/onboarding/name', label: 'Your name' }] as const;

export type OnboardingPath =
  | (typeof EMPLOYEE_STEPS)[number]['path']
  | (typeof FREELANCER_STEPS)[number]['path'];

export interface OnboardingStep {
  path: OnboardingPath;
  label: string;
}

type FlowUser = Pick<UserDocument, 'accountType' | 'permittedPageIds'> | null | undefined;

/** The OS permissions only matter to a freelancer who clocks in. */
export function needsTrackingSetup(user: FlowUser): boolean {
  return isFreelancer(user) && (user?.permittedPageIds?.includes('time-tracking') ?? false);
}

export function getOnboardingFlow(user: FlowUser): readonly OnboardingStep[] {
  if (!isFreelancer(user)) return EMPLOYEE_STEPS;
  return needsTrackingSetup(user) ? [...FREELANCER_STEPS, ...TRACKING_STEPS] : FREELANCER_STEPS;
}

export const TRACKING_STEP_PATHS: readonly OnboardingPath[] = TRACKING_STEPS.map((s) => s.path);
