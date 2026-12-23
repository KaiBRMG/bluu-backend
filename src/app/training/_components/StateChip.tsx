import { Check, CircleOff, Hourglass, Lock, Play, type LucideIcon } from 'lucide-react';
import { Chip } from '@heroui/react';
import type { TestState } from '@/lib/training/types';
import { STATE_LABEL } from '../_lib/format';

const ICON: Record<TestState, LucideIcon> = {
  locked: Lock,
  open: Play,
  'in-progress': Play,
  submitted: Check,
  'timed-out': Hourglass,
  missed: CircleOff,
};

/** Icon + word, always both — the state is never carried by colour alone. */
export function StateChip({ state }: { state: TestState }) {
  const Icon = ICON[state];
  return (
    <Chip color={state === 'open' || state === 'in-progress' ? 'accent' : 'default'} className="shrink-0">
      <Icon className="size-3.5" aria-hidden />
      <Chip.Label>{STATE_LABEL[state]}</Chip.Label>
    </Chip>
  );
}
