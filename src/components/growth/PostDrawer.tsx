'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Drawer, Skeleton } from '@heroui/react';
import { Segmented } from '@/components/filters/Segmented';
import { NO_DRAG } from '@/lib/drawerDrag';
import { METRIC_LABEL, pointsForMetric, velocityFor, type PostMetric } from '@/lib/growth/postMetrics';
import type { GrowthPost } from '@/types/firestore';
import { PostDetail, formatReading, type PostHandlers } from './PostDetail';
import { PostAuthorAvatar, RefreshStatePill, VelocityValue } from './postUi';

const HistoryChart = dynamic(() => import('./HistoryChart').then((m) => m.HistoryChart), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full rounded-xl" />,
});

export type TableMetric = PostMetric | 'engagement';
export const TABLE_METRICS: Array<{ value: TableMetric; label: string }> = [
  { value: 'engagement', label: 'Engagement' },
  ...(['likes', 'reposts', 'replies', 'views'] as const).map((m) => ({ value: m, label: METRIC_LABEL[m] })),
];

/** One post, opened from the Posts tab. */
export function PostDrawer({ post, handlers, onClose }: {
  post: GrowthPost | null;
  handlers: PostHandlers;
  onClose: () => void;
}) {
  return (
    <Drawer>
      <Drawer.Backdrop isOpen={post !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
        <Drawer.Content placement="right">
          <Drawer.Dialog {...NO_DRAG} className="w-full max-w-xl">
            <Drawer.CloseTrigger />
            {post && (
              <>
                <Drawer.Header className="flex-row items-center gap-3 pr-12">
                  <PostAuthorAvatar post={post} className="size-10 text-sm" />
                  <Drawer.Heading className="min-w-0 truncate">@{post.authorHandle ?? 'unknown'}</Drawer.Heading>
                  <RefreshStatePill post={post} />
                </Drawer.Header>
                <Drawer.Body>
                  <PostDetail key={post.id} post={post} handlers={handlers} onDeleted={onClose} chart={<PostChart post={post} />} />
                </Drawer.Body>
              </>
            )}
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}

function PostChart({ post }: { post: GrowthPost }) {
  const [metric, setMetric] = useState<TableMetric>('engagement');
  const data = pointsForMetric(post.history, metric).map((p) => ({ date: p.t, value: p.value }));
  const name = metric === 'engagement' ? 'Engagement' : METRIC_LABEL[metric];

  return (
    <section className="flex flex-col gap-3" aria-label="History">
      <Segmented aria-label="Metric" size="sm" fullWidth value={metric} options={TABLE_METRICS} onChange={setMetric} />
      <p className="text-xs text-muted">
        Rate between the last two refreshes: <VelocityValue velocity={velocityFor(post.history, metric)} />
      </p>
      {data.length >= 2 ? (
        <HistoryChart name={name} data={data} formatDate={formatReading} />
      ) : (
        <p className="text-sm text-muted">
          {data.length === 1
            ? 'One refresh so far. A line needs two.'
            : 'No figures for this metric yet. X does not report every metric on every post.'}
        </p>
      )}
    </section>
  );
}
