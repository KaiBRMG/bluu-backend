'use client';

import { memo, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, PanelRightOpen } from 'lucide-react';
import { Button, Link } from '@heroui/react';
// A column heading that sorts is a heading, not a HeroUI button.
import { Button as SortButton } from 'react-aria-components';
import { PlainTable } from '@/components/tables/PlainTable';
import {
  METRIC_LABEL, metricValue, pointsForMetric, velocityFor,
} from '@/lib/growth/postMetrics';
import type { GrowthAccount, GrowthPost } from '@/types/firestore';
import { AccountAvatar, CategoryDot } from './growthUi';
import type { TableMetric } from './PostDrawer';
import {
  AnimatedCount, PostAuthorAvatar, ReadFreshness, RefreshStatePill, VelocityValue, postExcerpt,
} from './postUi';
import { Sparkline } from './Sparkline';

type SortKey = 'posted' | 'value' | 'rate';

/**
 * Posts under the account that wrote them, one `<tbody>` each, so "how is this
 * account's content doing" is one glance and a screen reader hears whose post it
 * is. The sort applies inside each group and between groups (by best row).
 *
 * The metric picks what the number, rate and trend columns all describe. An
 * unmeasured value sinks in both directions: it is unknown, not the worst.
 */
export function PostsTable({ posts, accountsByHandle, onOpenAccount, metric, onOpen }: {
  posts: GrowthPost[];
  /** X accounts by `handleNormalized`. */
  accountsByHandle: Map<string, GrowthAccount>;
  onOpenAccount: (account: GrowthAccount) => void;
  metric: TableMetric;
  onOpen: (post: GrowthPost) => void;
}) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: 'posted', ascending: false });

  const groups = useMemo(() => {
    const sortValue = (post: GrowthPost): number | null => {
      if (sort.key === 'posted') return post.postedAt ? Date.parse(post.postedAt) : null;
      if (sort.key === 'value') return post.latest ? metricValue(post.latest, metric) : null;
      return velocityFor(post.history, metric)?.perDay ?? null;
    };
    const rows = posts
      .map((post) => ({ post, by: sortValue(post) }))
      .sort((a, b) => {
        if (a.by === null || b.by === null) return Number(a.by === null) - Number(b.by === null);
        return (a.by - b.by) * (sort.ascending ? 1 : -1);
      });
    // A Map keeps insertion order, so groups come out ordered by their best row.
    const byAuthor = new Map<string, GrowthPost[]>();
    for (const { post } of rows) {
      const key = post.authorHandleNormalized ?? '';
      byAuthor.set(key, [...(byAuthor.get(key) ?? []), post]);
    }
    return [...byAuthor];
  }, [posts, metric, sort]);

  const heading = (key: SortKey, label: string, className = '') => {
    const active = sort.key === key;
    const Arrow = sort.ascending ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        className={`table__column ${className}`}
        aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : 'none'}
      >
        <SortButton
          onPress={() => setSort({ key, ascending: active ? !sort.ascending : false })}
          className="inline-flex cursor-pointer items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus"
        >
          {label}
          {active && <Arrow className="size-3" aria-hidden />}
        </SortButton>
      </th>
    );
  };

  return (
    <PlainTable aria-label="Tracked posts by account" className="[&_table]:min-w-3xl [&_table]:table-fixed">
      <thead className="table__header">
        <tr>
          {heading('posted', 'Posted')}
          {heading('value', metric === 'engagement' ? 'Engagement' : METRIC_LABEL[metric], 'w-32 text-right')}
          {heading('rate', 'Rate', 'w-28 text-right')}
          <th scope="col" className="table__column w-32 text-right">Trend</th>
          <th scope="col" className="table__column w-32 text-right">Last refresh</th>
        </tr>
      </thead>
      {groups.map(([handle, rows]) => (
        <tbody key={handle || '_unknown'} className="table__body">
          <GroupHeading
            account={accountsByHandle.get(handle) ?? null}
            sample={rows[0]}
            count={rows.length}
            onOpenAccount={onOpenAccount}
          />
          {rows.map((post) => <PostRow key={post.id} post={post} metric={metric} onOpen={onOpen} />)}
        </tbody>
      ))}
    </PlainTable>
  );
}

function GroupHeading({ account, sample, count, onOpenAccount }: {
  account: GrowthAccount | null;
  /** Any post in the group: the handle and picture of an author who is not tracked. */
  sample: GrowthPost;
  count: number;
  onOpenAccount: (account: GrowthAccount) => void;
}) {
  const handle = account?.handle ?? sample.authorHandle ?? 'unknown';
  return (
    <tr>
      <th scope="colgroup" colSpan={5} className="px-4 pt-4 pb-2 text-left text-sm font-normal">
        <span className="flex items-center gap-2.5">
          {account ? <AccountAvatar account={account} /> : <PostAuthorAvatar post={sample} />}
          <span className="font-medium">@{handle}</span>
          {account
            ? <CategoryDot category={account.category} />
            : <span className="text-xs text-muted">Not a tracked account</span>}
          <span className="ml-auto text-xs tabular-nums text-muted">{count} {count === 1 ? 'post' : 'posts'}</span>
          {account && (
            <Button size="sm" variant="ghost" onPress={() => onOpenAccount(account)} aria-label={`Open @${handle}`}>
              <PanelRightOpen className="size-4" aria-hidden />
              Open
            </Button>
          )}
        </span>
      </th>
    </tr>
  );
}

const PostRow = memo(function PostRow({ post, metric, onOpen }: {
  post: GrowthPost;
  metric: TableMetric;
  onOpen: (post: GrowthPost) => void;
}) {
  return (
    <tr className="table__row">
      <th scope="row" className="table__cell text-left font-normal">
        <Link onPress={() => onOpen(post)} className="block max-w-full truncate text-foreground">
          {postExcerpt(post.text)}
        </Link>
        <span className="mt-1 flex items-center gap-2 text-xs text-muted">
          <span className="tabular-nums">
            {post.postedAt
              ? new Date(post.postedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
              : 'Date unknown'}
          </span>
          <RefreshStatePill post={post} />
        </span>
      </th>
      <td className="table__cell text-right">
        <AnimatedCount value={post.latest ? metricValue(post.latest, metric) : null} subject={metric} />
      </td>
      <td className="table__cell text-right"><VelocityValue velocity={velocityFor(post.history, metric)} className="text-xs" /></td>
      <td className="table__cell">
        <Sparkline
          points={pointsForMetric(post.history, metric).map((p) => ({ date: p.t, value: p.value }))}
          className="ml-auto"
        />
      </td>
      <td className="table__cell text-right"><ReadFreshness post={post} /></td>
    </tr>
  );
});
