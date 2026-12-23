'use client';

import { memo } from 'react';
import { Star } from 'lucide-react';
import { Button, Card } from '@heroui/react';
// The whole card opens the account; HeroUI's Card is not pressable.
import { Button as CardButton } from 'react-aria-components';
import { cn } from '@/lib/utils';
import { Sparkline } from './Sparkline';
import {
  AccountAvatar, CategoryDot, DeltaValue, PlatformIcon, ReadProblemBadge, SpikeBadge, trendStroke,
} from './growthUi';
import {
  formatCount, formatDelta, sparklineFor, type DayMap, type GrowthDelta,
} from '@/lib/growth/metrics';
import type { GrowthAccount } from '@/types/firestore';

/**
 * One account: who it is, where it stands, how it moved in the period, and the
 * shape of that on **its own scale** (accounts differ by two orders of magnitude,
 * so no two share an axis).
 *
 * The card opens; the star pins. A button cannot hold another, so the open
 * target is an overlay under the content and the star sits above it.
 *
 * A failed read leaves the last good reading in place, so the figure still looks
 * current: the badge is the only thing that says otherwise. Growth above the
 * threshold is badged in place of the plain change, so no figure appears twice.
 */
export const AccountCard = memo(function AccountCard({
  account, days, from, delta, spikePercent, period, pinned, onOpen, onTogglePin,
}: {
  account: GrowthAccount;
  days: DayMap;
  from: string | null;
  delta: GrowthDelta;
  /** Growth over the period when it is above the active threshold, else `null`. */
  spikePercent: number | null;
  /** "over 30 days" */
  period: string;
  /** Whether this account is on the viewer's home widget. */
  pinned: boolean;
  onOpen: (account: GrowthAccount) => void;
  onTogglePin: (account: GrowthAccount) => void;
}) {
  return (
    <Card className="group gap-3 transition-colors hover:bg-surface-secondary">
      <CardButton
        onPress={() => onOpen(account)}
        aria-label={`Open @${account.handle}`}
        className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      />

      <div className="pointer-events-none flex items-start gap-2.5">
        <AccountAvatar account={account} className="size-9 text-xs" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5">
            <PlatformIcon platform={account.platform} className="size-3" />
            <span className="truncate text-sm font-medium">{account.handle}</span>
          </p>
          <div className="flex items-center justify-between gap-2">
            <CategoryDot category={account.category} />
            <ReadProblemBadge item={account} subject="account" />
          </div>
        </div>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          onPress={() => onTogglePin(account)}
          aria-pressed={pinned}
          aria-label={pinned ? `Unpin @${account.handle} from your home page` : `Pin @${account.handle} to your home page`}
          className={cn(
            'pointer-events-auto relative -m-1',
            !pinned && 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
          )}
        >
          <Star className={cn('size-4', pinned ? 'fill-accent text-accent' : 'text-muted')} aria-hidden />
        </Button>
      </div>

      <div className="pointer-events-none flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tabular-nums">
          {delta.last === null ? '—' : formatCount(delta.last)}
        </span>
        {spikePercent === null
          ? <DeltaValue delta={delta} className="text-xs font-medium" />
          : (
            <span className="flex items-center gap-1.5 text-xs font-medium tabular-nums text-success">
              {delta.change !== null && formatDelta(delta.change)}
              <SpikeBadge percent={spikePercent} period={period} />
            </span>
          )}
      </div>

      <Sparkline
        points={sparklineFor(days, from)}
        width={480}
        height={36}
        stroke={trendStroke(delta.change)}
        className="pointer-events-none w-full"
      />
    </Card>
  );
});
