'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Chip, Link, Skeleton, Tooltip } from '@heroui/react';
import { CircleAlert, CircleStop, Info } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { usePinnedGrowthAccounts } from '@/hooks/usePinnedGrowthAccounts';
import { useBootPhase } from '@/contexts/BootLoaderContext';
import {
  STOPPED_SUMMARY, deltaFor, formatCompact, formatCount, formatDelta, rangeStart, readProblemOf, pointsFor,
} from '@/lib/growth/metrics';
import type { PinnedGrowthAccount } from '@/types/firestore';
import { UserAvatar } from '@/components/people/UserAvatar';
import { cn } from '@/lib/utils';
import { PlatformIcon } from './growthUi';
import { Sparkline } from './Sparkline';

const GROWTH_HREF = '/smm-portal/growth-tracking';

/**
 * The Growth Tracking home widget — the accounts a person starred, as compact
 * copies of their overview cards.
 *
 * ── What it is a copy *of* ──────────────────────────────────────────────────
 * `AccountCard`'s three bands, in the same order and with the same colour rules:
 * identity with its state marks, then the follower figure with its change, then
 * a sparkline on the account's own scale. Compressed rather than redesigned, so
 * a reader who knows the overview reads this without learning anything new: the
 * figure steps down from Display to 16px, the sparkline from 36px to 24px, the
 * category line is dropped (the handle already identifies the account on a
 * surface this small), and the card becomes a row on the overlay's list-item
 * step inside the widget's own card — never a bordered card inside a card.
 *
 * **One fixed window: 30 days.** The overview's range control lives on the
 * overview; a home widget with its own picker would be a second copy of that
 * page. Thirty days is the page's default, so the widget and the grid agree on
 * first sight. The header says so, because a delta without its window is not a
 * number anyone can use.
 *
 * ── Each row is a link, not a button ────────────────────────────────────────
 * It goes somewhere — the Growth Tracking page with that account's panel open
 * (`?account=<id>`, read once by the page) — so it is an `<a>`, which also means
 * `NavigationWatchdog` sees the click. `prefetch={false}` per rule 9i: five
 * links on a page someone leaves open all day would otherwise re-prefetch the
 * whole Growth Tracking route on every `staleTimes` expiry.
 *
 * ── Data ────────────────────────────────────────────────────────────────────
 * `/api/smm/growth/pinned` returns only the pinned accounts and their last 30
 * days, projected to the follower count. The fetch is keyed on the pin ids *as a
 * string*, never on the user-doc snapshot (rule 9i): presence rewrites that doc
 * every ten minutes, and keying on the object would turn this into a poll. The
 * ids are in the URL, so the browser's 15-minute cache answers repeat visits.
 */
export function GrowthHomeWidget() {
  const { user } = useAuth();
  const authFetch = useAuthFetch();
  const { pinned, max } = usePinnedGrowthAccounts();

  // Content-compared: a new array with the same ids is not a reason to fetch.
  const key = pinned.join(',');

  // The last successful load, tagged with the pins it was for, and the pin set
  // whose load failed. Everything else — loading, error, pending rows — is
  // derived from these two against the current `key`.
  const [data, setData] = useState<{ key: string; accounts: PinnedGrowthAccount[] } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || key === '') return;
    let cancelled = false;
    authFetch(`/api/smm/growth/pinned?ids=${encodeURIComponent(key)}`)
      .then((res: { accounts: PinnedGrowthAccount[] }) => {
        if (cancelled) return;
        setData({ key, accounts: res.accounts });
        setFailedKey(null);
      })
      .catch(() => { if (!cancelled) setFailedKey(key); });
    return () => { cancelled = true; };
  }, [user, key, authFetch, attempt]);

  const retry = useCallback(() => {
    setFailedKey(null);
    setAttempt((n) => n + 1);
  }, []);

  const error = key !== '' && failedKey === key;
  /** The rows on screen do not yet describe the current pins. */
  const loading = key !== '' && data?.key !== key && !error;
  // Only the first load holds the boot screen (rule 8); a pin added later shows
  // its own skeleton row while the previous rows stay on screen.
  useBootPhase('home-growth', loading && data === null);

  /** Rows in pin order, from the last load, dropping any unpinned since. */
  const rows = useMemo(() => {
    const byId = new Map((data?.accounts ?? []).map((a) => [a.id, a]));
    const from = rangeStart('30d');
    return pinned
      .map((id) => byId.get(id))
      .filter((a): a is PinnedGrowthAccount => !!a)
      .map((account) => ({
        account,
        delta: deltaFor(account.days, from),
        points: pointsFor(account.days, from),
      }));
  }, [data, pinned]);

  const pendingRows = loading ? pinned.length - rows.length : 0;

  return (
    <Card>
      <Card.Header className="flex-row items-center gap-2">
        <Card.Title>Growth Tracking</Card.Title>
        <Tooltip>
          <Button isIconOnly size="sm" variant="ghost" aria-label="About this widget" className="-my-1 size-6 min-w-6 text-muted">
            <Info className="size-3.5" aria-hidden />
          </Button>
          <Tooltip.Content placement="top" className="max-w-[16rem]">
            Star up to {max} accounts on Growth Tracking to follow them here. Figures are the
            change over the last 30 days.
          </Tooltip.Content>
        </Tooltip>
        {rows.length > 0 && <span className="ml-auto text-xs text-muted">30 days</span>}
      </Card.Header>

      <Card.Content>
        {error && rows.length === 0 ? (
          <p role="alert" className="text-sm text-muted">
            Could not load your pinned accounts.{' '}
            <Link onPress={retry} className="text-sm">Try again</Link>
          </p>
        ) : !loading && rows.length === 0 ? (
          <p className="text-sm text-muted">
            Nothing pinned yet. Star an account on <Link href={GROWTH_HREF}>Growth Tracking</Link> to follow it here.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {rows.map(({ account, delta, points }) => (
              <li key={account.id}>
                <PinnedRow account={account} delta={delta} points={points} />
              </li>
            ))}
            {Array.from({ length: pendingRows }).map((_, i) => (
              // The height of a real row, so nothing jumps on arrival.
              <li key={`pending-${i}`} aria-hidden>
                <Skeleton className="h-20 w-full rounded-lg" />
              </li>
            ))}
            {/* A pin added since the last load that could not be fetched. The
                rows above are still true, so they stay; the missing one is said
                rather than silently absent. */}
            {error && (
              <li role="alert" className="text-xs text-muted">
                {pinned.length - rows.length === 1
                  ? 'One pinned account could not be loaded.'
                  : `${pinned.length - rows.length} pinned accounts could not be loaded.`}{' '}
                <Link onPress={retry} className="text-xs">Try again</Link>
              </li>
            )}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
}

function PinnedRow({
  account,
  delta,
  points,
}: {
  account: PinnedGrowthAccount;
  delta: ReturnType<typeof deltaFor>;
  points: ReturnType<typeof pointsFor>;
}) {
  const rising = delta.change !== null && delta.change > 0;
  const falling = delta.change !== null && delta.change < 0;
  const problem = account.isActive ? readProblemOf(account) : null;

  return (
    <Link
      href={`${GROWTH_HREF}?account=${encodeURIComponent(account.id)}`}
      // One sentence, not the row's text run together.
      aria-label={rowLabel(account, delta)}
      className="flex w-full flex-col items-stretch gap-2 rounded-lg bg-fill px-3 py-2.5 text-foreground no-underline outline-none transition-colors hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <span className="flex items-center gap-2.5">
        {/* Seeded from the handle, the only name an account has (growth-tracking.md). */}
        <UserAvatar name={account.handle || 'Account'} photoURL={account.profilePictureUrl} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <PlatformIcon platform={account.platform} className="size-3" />
            <span className="truncate text-sm font-medium">{account.handle}</span>
          </span>
          {/* The state line: said only when there is something to say. */}
          {!account.isActive ? (
            <span className="text-xs text-muted">Not tracked</span>
          ) : problem ? (
            <Chip size="sm" color="danger" variant="soft" className="w-fit">
              {problem === 'stopped' ? <CircleStop className="size-3" aria-hidden /> : <CircleAlert className="size-3" aria-hidden />}
              <Chip.Label>{problem === 'stopped' ? 'Stopped' : 'Read failed'}</Chip.Label>
            </Chip>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="text-base font-semibold leading-tight tabular-nums">
            {delta.last === null ? '—' : formatCompact(delta.last)}
          </span>
          <span className={cn('text-xs font-medium tabular-nums', rising ? 'text-success' : falling ? 'text-danger-soft-foreground' : 'text-muted')}>
            {delta.change === null ? '—' : formatDelta(delta.change)}
          </span>
        </span>
      </span>
      <Sparkline
        points={points}
        width={480}
        height={24}
        stroke={rising ? 'var(--success)' : falling ? 'var(--danger)' : undefined}
        className="w-full"
      />
    </Link>
  );
}

/** "@handle, 12,340 followers, up 210 in 30 days, Stopped" — a row's name. */
function rowLabel(account: PinnedGrowthAccount, delta: ReturnType<typeof deltaFor>): string {
  const parts = [`@${account.handle}`];
  parts.push(delta.last === null ? 'no reading yet' : `${formatCount(delta.last)} followers`);
  if (delta.change !== null) {
    parts.push(delta.change === 0
      ? 'unchanged in 30 days'
      : `${delta.change > 0 ? 'up' : 'down'} ${formatCount(Math.abs(delta.change))} in 30 days`);
  }
  const problem = readProblemOf(account);
  if (!account.isActive) parts.push('not tracked');
  else if (problem === 'stopped') parts.push(STOPPED_SUMMARY.toLowerCase());
  else if (problem === 'failed') parts.push('last read failed');
  return parts.join(', ');
}
