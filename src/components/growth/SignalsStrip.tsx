'use client';

import { memo, useState } from 'react';
import { CircleStop } from 'lucide-react';
import { Button, Card, Label, Slider } from '@heroui/react';
import { AccountAvatar } from './growthUi';
import {
  SPIKE_THRESHOLD_MAX, SPIKE_THRESHOLD_MIN, SPIKE_THRESHOLD_STEP, type GrowthSignal,
} from '@/lib/growth/signals';
import { formatPercent } from '@/lib/growth/metrics';
import type { GrowthAccount } from '@/types/firestore';

/** Enough for two rows; the rest are one press away. */
const SHOWN = 12;

/**
 * The accounts worth opening right now: growing past the threshold in the
 * period, or no longer being read. Measured across the whole roster, whatever
 * the filters below say, because its job is to point at something the reader was
 * not already looking at.
 *
 * The threshold sits on the band because the band is what it changes, and the
 * band stays when nothing clears it: a control that vanished while being dragged
 * would read as broken.
 */
export const SignalsStrip = memo(function SignalsStrip({
  signals, stopped, accountsById, period, threshold, onThresholdChange, onOpen,
}: {
  signals: GrowthSignal[];
  /** Accounts the schedule has given up on. */
  stopped: GrowthAccount[];
  accountsById: Map<string, GrowthAccount>;
  /** "over 30 days" */
  period: string;
  threshold: number;
  onThresholdChange: (next: number) => void;
  onOpen: (account: GrowthAccount) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const growing = signals.flatMap((signal) => {
    const account = accountsById.get(signal.accountId);
    return account ? [{ account, percent: signal.percent }] : [];
  });
  const visible = showAll ? growing : growing.slice(0, SHOWN);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Card.Header>
          <Card.Title>Signals</Card.Title>
          <Card.Description>
            {growing.length === 0
              ? `No account grew ${threshold}% or more ${period}.`
              : `${growing.length} ${growing.length === 1 ? 'account' : 'accounts'} grew ${threshold}% or more ${period}.`}
          </Card.Description>
        </Card.Header>
        <Slider
          value={threshold}
          // Every step, not on release: the count beside it has to track the thumb.
          onChange={(next) => onThresholdChange(next as number)}
          minValue={SPIKE_THRESHOLD_MIN}
          maxValue={SPIKE_THRESHOLD_MAX}
          step={SPIKE_THRESHOLD_STEP}
          formatOptions={{ style: 'unit', unit: 'percent' }}
          className="w-full max-w-64"
        >
          <Label>Growth threshold</Label>
          <Slider.Output />
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb />
          </Slider.Track>
        </Slider>
      </div>

      {(growing.length > 0 || stopped.length > 0) && (
        <ul className="flex flex-wrap items-center gap-2">
          {stopped.map((account) => (
            <li key={account.id}>
              <Button size="sm" variant="secondary" onPress={() => onOpen(account)}>
                <CircleStop className="size-3.5 text-danger-soft-foreground" aria-hidden />
                @{account.handle}
                <span className="font-normal text-muted">stopped being read</span>
              </Button>
            </li>
          ))}
          {visible.map(({ account, percent }) => (
            <li key={account.id}>
              <Button size="sm" variant="secondary" onPress={() => onOpen(account)}>
                <AccountAvatar account={account} className="size-5 text-[9px]" />
                @{account.handle}
                <span className="tabular-nums text-success">{formatPercent(percent)}</span>
              </Button>
            </li>
          ))}
          {growing.length > SHOWN && (
            <li>
              <Button size="sm" variant="ghost" onPress={() => setShowAll((v) => !v)}>
                {showAll ? 'Show fewer' : `Show ${growing.length - SHOWN} more`}
              </Button>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
});
