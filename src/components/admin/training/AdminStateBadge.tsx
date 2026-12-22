import { Chip } from '@heroui/react';
import type { TestState } from '@/lib/training/types';

/** A candidate's standing on one test, or `removed` for someone whose access was taken away. */
export type AdminState = TestState | 'removed';

const LABEL: Record<AdminState, string> = {
  locked: 'Locked',
  open: 'Not started',
  'in-progress': 'In progress',
  submitted: 'Submitted',
  'timed-out': 'Timed out',
  missed: 'Missed',
  removed: 'Access removed',
};

// Green = done, blue = live, orange = needs a look, red = lost. The word is
// always there, so none rely on colour.
const TONE: Record<AdminState, 'default' | 'accent' | 'success' | 'warning' | 'danger'> = {
  locked: 'default',
  open: 'default',
  'in-progress': 'accent',
  submitted: 'success',
  'timed-out': 'warning',
  missed: 'danger',
  removed: 'default',
};

export function AdminStateBadge({ state, className }: { state: AdminState; className?: string }) {
  return (
    <Chip size="sm" variant="soft" color={TONE[state]} className={className}>
      {LABEL[state]}
    </Chip>
  );
}
