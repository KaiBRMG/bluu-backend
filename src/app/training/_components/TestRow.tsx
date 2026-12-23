import { Button, Card } from '@heroui/react';
import type { TestSummary } from '@/lib/training/types';
import { cn } from '@/lib/utils';
import { fmtRemaining, minutesOf } from '../_lib/format';
import { StateChip } from './StateChip';

/** One row in the run of tests: the title, minutes, a chip and the one thing that can be done. */
export function TestRow({
  test,
  selected,
  now,
  onBrief,
  onReturn,
}: {
  test: TestSummary;
  selected: boolean;
  now: () => number;
  onBrief: () => void;
  onReturn: () => void;
}) {
  return (
    <li>
      <Card className={cn('flex-row flex-wrap items-center gap-x-4 gap-y-2 border border-transparent px-4 py-3', selected && 'border-accent')}>
        <span className="w-8 shrink-0 text-sm font-medium text-muted tabular-nums">{test.id}</span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-base font-medium">{test.title}</p>
          <p className="text-sm text-muted">
            {minutesOf(test.durationMs)} minutes
            {test.state === 'in-progress' && test.deadlineMs ? ` · ${fmtRemaining(test.deadlineMs - now())} left` : ''}
          </p>
        </div>
        {test.state === 'open' ? (
          <Button variant="secondary" onPress={onBrief}>Read briefing</Button>
        ) : test.state === 'in-progress' ? (
          <Button onPress={onReturn}>Return</Button>
        ) : (
          <StateChip state={test.state} />
        )}
      </Card>
    </li>
  );
}
