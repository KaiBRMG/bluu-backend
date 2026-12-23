'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import { Chip } from '@heroui/react';
import { ArrowUpRight, CircleAlert, CircleStop, type LucideIcon } from 'lucide-react';
import { UserAvatar } from '@/components/people/UserAvatar';
import { cn } from '@/lib/utils';
import { PLATFORM_LABEL, type GrowthPlatform } from '@/lib/growth/platform';
import { toneFor, type GrowthCategory } from '@/lib/growth/category';
import {
  STOPPED_SUMMARY, formatDelta, formatPercent, readProblemOf, type GrowthDelta,
} from '@/lib/growth/metrics';
import type { GrowthAccount } from '@/types/firestore';
import { useGrowthCategories } from './categoryContext';

/**
 * Shared marks for the Growth Tracking surfaces.
 *
 * The platform marks are image assets (real brand marks, no Lucide equivalent)
 * with a grey ink baked in: a text colour on `PlatformIcon` does nothing.
 */
const PLATFORM_MARK: Record<GrowthPlatform, string> = {
  facebook: '/Icons/icons8-facebook.webp',
  twitter: '/Icons/icons8-x.webp',
};

export function PlatformIcon({ platform, className }: { platform: GrowthPlatform; className?: string }) {
  return (
    <Image
      src={PLATFORM_MARK[platform]}
      alt=""
      aria-hidden
      // The source is 128px square so the mark stays crisp at 3x DPI.
      width={128}
      height={128}
      className={cn('size-3.5 shrink-0', className)}
    />
  );
}

/**
 * The account's own picture, re-read on every successful scrape because
 * Facebook's URLs are signed and expire. Seeded from `handle`, the only name an
 * account has, so it is the same colour on every surface.
 */
export function AccountAvatar({ account, className }: {
  account: Pick<GrowthAccount, 'handle' | 'profilePictureUrl'>;
  className?: string;
}) {
  return (
    <UserAvatar
      name={account.handle || 'Account'}
      photoURL={account.profilePictureUrl}
      className={cn('size-6 shrink-0 text-[10px]', className)}
    />
  );
}

/** Platform mark, picture and handle on one line. */
export function AccountName({ account, className }: {
  account: Pick<GrowthAccount, 'platform' | 'handle' | 'profilePictureUrl'>;
  className?: string;
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      <PlatformIcon platform={account.platform} />
      <AccountAvatar account={account} />
      <span className="truncate">@{account.handle}</span>
    </span>
  );
}

export function PlatformChip({ platform }: { platform: GrowthPlatform }) {
  return (
    <Chip size="sm">
      <PlatformIcon platform={platform} className="size-3" />
      <Chip.Label>{PLATFORM_LABEL[platform]}</Chip.Label>
    </Chip>
  );
}

/** The colour chosen for a category. Always beside its name. */
export function CategoryMark({ category }: { category: GrowthCategory | null }) {
  const { categories } = useGrowthCategories();
  return (
    <span
      aria-hidden
      className="size-2 shrink-0 rounded-full"
      style={{ background: toneFor(categories, category).color }}
    />
  );
}

/** An account's category. An unfiled one still says so, so rows keep their height. */
export function CategoryDot({ category, className }: { category: GrowthCategory | null; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5 text-xs text-muted', className)}>
      <CategoryMark category={category} />
      <span className="truncate">{category ?? 'Unfiled'}</span>
    </span>
  );
}

/** Text colour for a movement: up, down, or none. */
export function trendClass(change: number | null): string {
  if (change === null || change === 0) return 'text-muted';
  return change > 0 ? 'text-success' : 'text-danger-soft-foreground';
}

/** The same, for an SVG stroke. `undefined` leaves the mark neutral. */
export function trendStroke(change: number | null): string | undefined {
  if (change === null || change === 0) return undefined;
  return change > 0 ? 'var(--success)' : 'var(--danger)';
}

/**
 * A follower change. `null` (fewer than two readings) is a dash, never a zero:
 * "not measured yet" and "did not change" are different facts.
 */
export function DeltaValue({ delta, showPercent = true, className }: {
  delta: GrowthDelta;
  showPercent?: boolean;
  className?: string;
}) {
  if (delta.change === null) {
    return (
      <span
        className={cn('tabular-nums text-muted', className)}
        title={delta.points === 0 ? 'No readings in this period' : 'Only one reading so far. A change needs two.'}
      >
        —
      </span>
    );
  }
  return (
    <span className={cn('tabular-nums', trendClass(delta.change), className)}>
      {formatDelta(delta.change)}
      {showPercent && delta.percent !== null && (
        <span className="ml-1.5 text-xs text-muted">{formatPercent(delta.percent)}</span>
      )}
    </span>
  );
}

/** Scrape health in the Accounts table. Quiet when fine: just the date. */
export function ScrapeStatus({ account }: { account: GrowthAccount }) {
  if (!account.lastScrapeAt) {
    return <span className="text-xs text-muted">{account.isActive ? 'First reading tonight' : 'Never read'}</span>;
  }
  if (readProblemOf(account)) return <ReadProblemBadge item={account} subject="account" />;
  return (
    <span className="text-xs tabular-nums text-muted">
      {new Date(account.lastScrapeAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
    </span>
  );
}

/** "Grew past the threshold in this period": the same bar as the Signals band. */
export function SpikeBadge({ percent, period }: { percent: number; period: string }) {
  return (
    <Chip size="sm" color="warning" variant="soft" className="tabular-nums" title={`Followers up ${formatPercent(percent)}, ${period}`}>
      <ArrowUpRight className="size-3" aria-hidden />
      <Chip.Label>{formatPercent(percent)}</Chip.Label>
    </Chip>
  );
}

/** The reason is in the text as well as the tooltip, which never reaches a keyboard. */
function ErrorBadge({ icon: Icon, why, children }: { icon: LucideIcon; why: string | null; children: ReactNode }) {
  return (
    <Chip size="sm" color="danger" variant="soft" title={why ?? undefined}>
      <Icon className="size-3" aria-hidden />
      <Chip.Label>
        {children}
        {why && <span className="sr-only">: {why}</span>}
      </Chip.Label>
    </Chip>
  );
}

/**
 * Stopped (the schedule gave up after repeated failures), Read failed, or
 * nothing. `readProblemOf` owns the precedence and the `isActive` gate, so every
 * surface gives the same answer. The two differ by shape, not only by word.
 */
export function ReadProblemBadge({ item, subject }: {
  item: Parameters<typeof readProblemOf>[0] & {
    lastScrapeError?: string | null;
    lastReadError?: string | null;
  };
  subject: 'account' | 'post';
}) {
  const problem = readProblemOf(item);
  const error = item.lastScrapeError ?? item.lastReadError ?? null;
  if (problem === 'stopped') {
    return (
      <ErrorBadge
        icon={CircleStop}
        why={`${STOPPED_SUMMARY} in a row, so this ${subject} is no longer read or billed on schedule. `
          + `Use Refresh now to try it again.${error ? ` Last error: ${error}` : ''}`}
      >
        Stopped
      </ErrorBadge>
    );
  }
  if (problem === 'failed') return <ErrorBadge icon={CircleAlert} why={error}>Read failed</ErrorBadge>;
  return null;
}
