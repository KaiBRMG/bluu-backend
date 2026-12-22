"use client";

import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { Button } from '@heroui/react';
import { useUserData } from '@/hooks/useUserData';
import { GROUP_DISPLAY_NAMES } from '@/types/firestore';
import OnboardingCard from '../_components/OnboardingCard';

/**
 * Where the user actually stands. Showing the state beats describing it.
 *
 * Two shapes, because two things can be true by the time someone finishes
 * onboarding. Since users are registered by an admin *before* they can log in,
 * a group is normally already assigned — there is nothing to wait for, and the
 * old "an admin still has to review you" copy would be a lie that invents a
 * block. The waiting variant survives only for the deliberate "decide later"
 * registration, where it is still accurate.
 *
 * Workspace access is deliberately absent from both — the user can reach their
 * workspace straight away, so listing it as "pending" would imply a block that
 * doesn't exist. Tones are semantic: success complete, warning awaiting.
 */
const DETAILS_STEP = {
  label: 'Details submitted',
  status: 'Done',
  dot: 'bg-success',
  text: 'text-success',
  live: false,
  hint: null,
} as const;

const GROUP_STEP = {
  label: 'Team assigned',
  status: 'Done',
  dot: 'bg-success',
  text: 'text-success',
  live: false,
  hint: null as string | null,
} as const;

const ADMIN_REVIEW_STEP = {
  label: 'Admin review',
  status: 'In progress',
  dot: 'bg-warning',
  text: 'text-warning',
  live: true,
  // True at this point: adminNewUserAlert fans out to every admin on the first
  // login of a user who is still unassigned — exactly this case.
  hint: 'Admin has been notified.',
} as const;

export default function OnboardingDonePage() {
  const router = useRouter();
  const { userData } = useUserData();

  const groups: string[] = userData?.groups ?? [];
  const assignedGroup = groups.find((g) => g !== 'unassigned');
  const groupName = assignedGroup
    ? GROUP_DISPLAY_NAMES[assignedGroup] ?? assignedGroup
    : null;

  const steps = groupName
    ? [{ ...DETAILS_STEP }, { ...GROUP_STEP, hint: `You're in ${groupName}.` }]
    : [DETAILS_STEP, ADMIN_REVIEW_STEP];

  return (
    <OnboardingCard
      path="/onboarding/done"
      footer={
        <Button fullWidth onPress={() => router.push('/')} className="onboard-rise [animation-delay:340ms]">
          Go to my workspace
        </Button>
      }
    >
      <div className="flex flex-col items-center text-center">
        {/* The one celebratory beat in the app. Success is semantic here. */}
        <span
          className="onboard-seal flex size-14 shrink-0 items-center justify-center rounded-full bg-success-soft"
          aria-hidden="true"
        >
          <Check className="onboard-tick size-7 text-success" strokeWidth={2.5} />
        </span>

        <h1 className="onboard-rise mt-5 text-balance text-lg font-semibold [animation-delay:120ms]">
          Your information has been received!
        </h1>

        <p className="onboard-rise mx-auto mt-3 max-w-[58ch] text-pretty text-sm leading-relaxed text-muted [animation-delay:180ms]">
          {groupName
            ? "You're all set up and your workspace is ready. Head in whenever you're ready to start."
            : 'You are currently not assigned to any group until an admin reviews your information. Once you are assigned to a group, you will have access to your workspace. Check back soon!'}
        </p>
      </div>

      <ol className="onboard-rise mt-6 shrink-0 divide-y divide-separator overflow-hidden rounded-xl border border-separator [animation-delay:260ms]">
        {steps.map(({ label, status, dot, text, live, hint }) => (
          <li key={label}>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`size-1.5 shrink-0 rounded-full ${dot} ${live ? 'onboard-pending' : ''}`}
                />
                <span className="truncate text-sm">{label}</span>
              </div>
              <span className={`shrink-0 text-xs font-medium ${text}`}>{status}</span>
            </div>
            {/* pl-8 aligns the hint with the label: px-4 (16) + dot (6) + gap (10). */}
            {hint && <p className="pb-3 pl-8 pr-4 text-xs text-muted">{hint}</p>}
          </li>
        ))}
      </ol>
    </OnboardingCard>
  );
}
