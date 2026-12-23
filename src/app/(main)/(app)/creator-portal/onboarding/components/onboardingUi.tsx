import { Chip } from '@heroui/react';
import { ONBOARDING_STAGE_LABEL, type OnboardingStage } from '@/lib/creatorOnboarding';

const STAGE_COLOR = { completed: 'success', started: 'accent', stalled: 'warning', invited: 'default' } as const;

export function StageChip({ stage }: { stage: OnboardingStage }) {
  return <Chip size="sm" variant="soft" color={STAGE_COLOR[stage]}>{ONBOARDING_STAGE_LABEL[stage]}</Chip>;
}

/** Choices with how many rows each holds, for `Segmented`. No counts until there is a list to count. */
export function countedOptions<T extends string>(items: ReadonlyArray<{ value: T; label: string }>, counts: Record<T, number> | null) {
  return items.map(({ value, label }) => ({
    value,
    label: counts ? <>{label} <span className="tabular-nums text-muted">{counts[value]}</span></> : label,
  }));
}
