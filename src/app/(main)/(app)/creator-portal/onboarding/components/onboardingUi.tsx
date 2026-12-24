import { Chip } from '@heroui/react';
import { ONBOARDING_STAGE_LABEL, type OnboardingStage } from '@/lib/creatorOnboarding';

const STAGE_COLOR = { completed: 'success', started: 'accent', stalled: 'warning', invited: 'default' } as const;

export function StageChip({ stage }: { stage: OnboardingStage }) {
  return <Chip size="sm" variant="soft" color={STAGE_COLOR[stage]}>{ONBOARDING_STAGE_LABEL[stage]}</Chip>;
}
