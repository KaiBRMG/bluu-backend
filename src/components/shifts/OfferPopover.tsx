'use client';

import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Popover, toast } from '@heroui/react';
import { CreatorChip, CreatorChipList } from '@/components/creators/CreatorChip';
import type { CoverageOfferRow } from '@/hooks/useCoverageOffers';
import { formatDayLabelWithWeekday } from '@/lib/salary/salaryDate';
import { pluralise } from '@/lib/salary/salaryFormat';
import { cn } from '@/lib/utils';

/**
 * A day's available cover, and the claim. A popover, because claiming needs what
 * a day cell cannot hold: which creator, whose absence, what hours, and whether
 * anyone else is already in for it.
 */
export function OfferPopover({ day, offers, dense, formatTime, now, onClaim }: {
  day: string;
  offers: CoverageOfferRow[];
  /** A month cell: the count alone. */
  dense: boolean;
  formatTime: (ms: number) => string;
  /**
   * Tells an upcoming window from one that has happened. Cover stays claimable
   * until payroll closes on its month; the server drops it after that, so every
   * offer that reaches this cell can still be claimed.
   */
  now: number;
  onClaim: (offerId: string, claimed: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const mine = offers.filter(o => o.myClaim).length;
  // Stable, so a claim landing does not rebuild every cell's memoised faces.
  const creatorIds = useMemo(() => offers.map(o => o.creatorId), [offers]);
  const dayLabel = formatDayLabelWithWeekday(day);

  const toggle = async (offer: CoverageOfferRow) => {
    setBusy(offer.offerId);
    try {
      await onClaim(offer.offerId, !offer.myClaim);
      toast.success(offer.myClaim ? 'Claim withdrawn' : `You're in for ${offer.creatorName} on ${dayLabel}`);
    } catch (err) {
      // The server says why: already assigned, payroll closed.
      toast.danger(err instanceof Error ? err.message : 'Could not update your claim');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Popover>
      <Button
        size="sm" variant="ghost"
        className="-mx-1.5 h-7 w-fit max-w-full gap-1.5 px-1.5 text-xs font-medium"
        aria-label={`${pluralise(offers.length, 'account')} available to cover on ${dayLabel}${mine > 0 ? `, you are in for ${mine}` : ''}`}
      >
        <span className={cn('size-1.5 shrink-0 rounded-full', mine > 0 ? 'bg-success' : 'bg-warning')} aria-hidden />
        <span className={mine > 0 ? 'text-success' : 'text-warning'}>{mine > 0 ? `In for ${mine}` : dense ? `+${offers.length}` : `${pluralise(offers.length, 'account')} to cover`}</span>
        <CreatorChipList creatorIds={creatorIds} max={2} size="xs" avatarOnly />
      </Button>
      <Popover.Content placement="bottom start" className="w-80">
        <Popover.Dialog>
          <Popover.Heading>Overtime available, {dayLabel}</Popover.Heading>
          <ul className="mt-2 flex max-h-72 flex-col divide-y divide-separator overflow-y-auto">
            {offers.map(offer => (
              <li key={offer.offerId} className="flex items-start justify-between gap-3 py-3">
                <div className="flex min-w-0 flex-col gap-1 text-xs text-muted">
                  <CreatorChip creatorId={offer.creatorId} name={offer.creatorName} />
                  <p className="tabular-nums">{formatTime(offer.windowStart)} – {formatTime(offer.windowEnd)}</p>
                  {/* In words: "Claim" on a day that has passed otherwise reads like a bug. */}
                  {offer.windowEnd <= now && (
                    <p className="text-warning">Already happened · {offer.myClaim ? 'waiting for an admin' : 'still claimable'}</p>
                  )}
                  {offer.originalUserName && <p>Covering {offer.originalUserName}</p>}
                  {offer.claimCount > 0 && <p className="tabular-nums">{offer.claimCount} in so far</p>}
                </div>
                <Button
                  size="sm"
                  variant={offer.myClaim ? 'secondary' : 'primary'}
                  isPending={busy === offer.offerId}
                  aria-label={offer.myClaim ? `In for ${offer.creatorName}. Withdraw claim` : `Claim ${offer.creatorName}`}
                  onPress={() => void toggle(offer)}
                >
                  {offer.myClaim ? <><Check className="size-3.5" aria-hidden /> In</> : 'Claim'}
                </Button>
              </li>
            ))}
          </ul>
          <p className="border-t border-separator pt-3 text-xs text-muted">
            Claiming puts your name forward. An admin confirms who covers what — even after the day, until that month&apos;s payroll is
            finalised.
          </p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
