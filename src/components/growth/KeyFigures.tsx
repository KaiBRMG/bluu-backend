'use client';

import { memo, useMemo } from 'react';
import { StatTile } from '@/components/charts/StatTile';
import { AccountAvatar, trendClass } from './growthUi';
import { GROWTH_PLATFORMS, PLATFORM_LABEL } from '@/lib/growth/platform';
import {
  formatCount, formatDelta, formatPercent, type GrowthDelta,
} from '@/lib/growth/metrics';
import type { GrowthAccount } from '@/types/firestore';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The tracked roster in four figures, each stating what it was measured over.
 *
 * An account that could not be measured is counted out loud, never as a zero.
 * The follower total names its two halves: an X follower and a Facebook page
 * follower are not the same thing.
 */
export const KeyFigures = memo(function KeyFigures({ roster, deltas, period }: {
  /** Active accounts only. */
  roster: GrowthAccount[];
  deltas: ReadonlyMap<string, GrowthDelta>;
  /** "over 30 days" */
  period: string;
}) {
  const figures = useMemo(() => {
    let change = 0;
    let measured = 0;
    let fastest: { account: GrowthAccount; percent: number } | null = null;
    for (const account of roster) {
      const delta = deltas.get(account.id);
      if (!delta || delta.change === null) continue;
      change += delta.change;
      measured += 1;
      // Only a rise qualifies: when everyone slipped, nobody is growing.
      if (delta.percent !== null && delta.percent > (fastest?.percent ?? 0)) {
        fastest = { account, percent: delta.percent };
      }
    }
    const platforms = GROWTH_PLATFORMS.map((platform) => {
      const accounts = roster.filter((a) => a.platform === platform);
      return {
        label: PLATFORM_LABEL[platform],
        accounts: accounts.length,
        followers: accounts.reduce((sum, a) => sum + (a.latest?.followers ?? 0), 0),
      };
    }).filter((p) => p.accounts > 0);
    return {
      change: measured > 0 ? change : null,
      unmeasured: roster.length - measured,
      fastest,
      platforms,
      followers: platforms.reduce((sum, p) => sum + p.followers, 0),
      unread: roster.filter((a) => !a.latest).length,
    };
  }, [roster, deltas]);

  const { change, unmeasured, fastest, platforms, followers, unread } = figures;

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatTile
        label="Followers"
        value={unread === roster.length ? '—' : formatCount(followers)}
        hint={[
          ...platforms.map((p) => `${p.label} ${formatCount(p.followers)}`),
          ...(unread > 0 ? [`${unread} not read yet`] : []),
        ].join(' · ')}
      />
      <StatTile
        label="Change"
        value={<span className={trendClass(change)}>{change === null ? '—' : formatDelta(change)}</span>}
        hint={unmeasured > 0
          ? `${period}, without ${plural(unmeasured, 'account')} read fewer than twice`
          : `${period}, all accounts`}
      />
      <StatTile
        label="Accounts"
        value={formatCount(roster.length)}
        hint={platforms.map((p) => `${p.accounts} ${p.label}`).join(' · ')}
      />
      <StatTile
        label="Fastest growing"
        value={<span className={trendClass(fastest?.percent ?? null)}>{fastest ? formatPercent(fastest.percent) : '—'}</span>}
        hint={fastest ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <AccountAvatar account={fastest.account} className="size-4 text-[8px]" />
            <span className="truncate">@{fastest.account.handle}</span>
            <span className="shrink-0">· {period}</span>
          </span>
        ) : `Nothing grew ${period}`}
      />
    </div>
  );
});
