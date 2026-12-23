'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Plus, TriangleAlert, Users } from 'lucide-react';
import { Button, Link, Skeleton, Switch, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { PlainTable } from '@/components/tables/PlainTable';
import { formatCount } from '@/lib/growth/metrics';
import type { GrowthCategory } from '@/lib/growth/category';
import type { TrackPostsResult } from '@/hooks/useGrowthTracking';
import type { GrowthAccount } from '@/types/firestore';
import { AccountName, ScrapeStatus } from './growthUi';
import { CategorySelect } from './CategorySelect';
import { useSetCategory } from './useSetCategory';
import type { TrackingControls } from './useStopTracking';
import { useTrackPosts } from './useTrackPosts';

/**
 * Every account, tracked or not: what is read, and whether the reading works.
 *
 * Removing is stopping, not deleting. Deleting is offered only on a stopped
 * account and says what it destroys, because daily readings cannot be collected
 * again.
 */
export function AccountsTab({
  accounts, loading, error, onRetry, onAdd, onOpen, tracking, onSetTrackPosts, onSetCategory, onDelete,
}: {
  accounts: GrowthAccount[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onAdd: () => void;
  onOpen: (account: GrowthAccount) => void;
  tracking: TrackingControls;
  onSetTrackPosts: (id: string, trackPosts: boolean) => Promise<TrackPostsResult>;
  onSetCategory: (id: string, category: GrowthCategory | null) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { busyId: postsBusyId, setTrackPosts } = useTrackPosts(onSetTrackPosts);
  const { busyId: categoryBusyId, setCategory } = useSetCategory(onSetCategory);
  const [deleting, setDeleting] = useState<GrowthAccount | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  const { active, stopped } = useMemo(() => ({
    active: accounts.filter((a) => a.isActive),
    stopped: accounts.filter((a) => !a.isActive),
  }), [accounts]);

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeletePending(true);
    try {
      await onDelete(deleting.id);
      toast.success(`Deleted @${deleting.handle} and all of its history`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not delete that account.');
    } finally {
      setDeletePending(false);
      setDeleting(null);
    }
  };

  // A save refetches; the table stays up through it.
  if (loading && accounts.length === 0) {
    return <Skeleton className="h-96 w-full rounded-3xl" aria-label="Loading accounts" />;
  }
  if (error && accounts.length === 0) return <LoadError message={error} onRetry={onRetry} />;
  if (accounts.length === 0) {
    return (
      <PageEmptyState
        icon={Users}
        title="No accounts yet"
        description="Add a Facebook page or X account and its follower count is recorded from tonight."
        action={<Button onPress={onAdd}><Plus className="size-4" aria-hidden />Add account</Button>}
      />
    );
  }

  const row = (account: GrowthAccount, actions: ReactNode) => (
    <tr key={account.id} className="table__row">
      <th scope="row" className="table__cell text-left">
        <Link onPress={() => onOpen(account)} className="max-w-full font-medium text-foreground">
          <AccountName account={account} />
        </Link>
      </th>
      <td className="table__cell">
        <CategorySelect
          className="min-w-40"
          platform={account.platform}
          value={account.category}
          aria-label={`Category for @${account.handle}`}
          isDisabled={categoryBusyId === account.id}
          onChange={(next) => void setCategory(account, next)}
        />
      </td>
      <td className="table__cell text-right tabular-nums">{account.latest ? formatCount(account.latest.followers) : '—'}</td>
      <td className="table__cell text-right"><ScrapeStatus account={account} /></td>
      <td className="table__cell">
        {account.isActive && (
          <TrackPostsSwitch
            account={account}
            isDisabled={postsBusyId === account.id}
            onChange={(next) => void setTrackPosts(account, next)}
          />
        )}
      </td>
      <td className="table__cell">
        <div className="flex justify-end gap-1">{actions}</div>
      </td>
    </tr>
  );

  const head = (
    <thead className="table__header">
      <tr>
        <th scope="col" className="table__column">Account</th>
        <th scope="col" className="table__column w-52">Category</th>
        <th scope="col" className="table__column w-28 text-right">Followers</th>
        <th scope="col" className="table__column w-36 text-right">Last read</th>
        <th scope="col" className="table__column w-32">Track posts</th>
        <th scope="col" className="table__column w-52"><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
  );

  return (
    <div className="flex flex-col gap-8">
      {error && <LoadError message={error} onRetry={onRetry} />}

      {active.length > 0 && (
        <PlainTable aria-label="Tracked accounts" className="[&_table]:min-w-5xl [&_table]:table-fixed">
          {head}
          <tbody className="table__body">
            {active.map((account) => row(account, (
              <Button
                size="sm"
                variant="ghost"
                isDisabled={tracking.busyId === account.id || postsBusyId === account.id}
                onPress={() => tracking.stop(account)}
              >
                Stop tracking
              </Button>
            )))}
          </tbody>
        </PlainTable>
      )}

      {stopped.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="growth-not-tracked">
          <div>
            <h2 id="growth-not-tracked" className="text-sm font-medium">Not tracked ({stopped.length})</h2>
            <p className="text-sm text-muted">Not read and costing nothing. Their history is kept.</p>
          </div>
          <PlainTable aria-labelledby="growth-not-tracked" className="[&_table]:min-w-5xl [&_table]:table-fixed">
            {head}
            <tbody className="table__body">
              {stopped.map((account) => row(account, (
                <>
                  <Button size="sm" variant="ghost" isPending={tracking.busyId === account.id} onPress={() => tracking.resume(account)}>
                    Resume
                  </Button>
                  <Button size="sm" variant="danger-soft" isDisabled={tracking.busyId === account.id} onPress={() => setDeleting(account)}>
                    Delete
                  </Button>
                </>
              )))}
            </tbody>
          </PlainTable>
        </section>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this account?"
        body={<>This removes @{deleting?.handle} and every follower reading recorded for it. Those readings cannot be collected again. Left here, it costs nothing.</>}
        cancelLabel="Keep it"
        confirmLabel="Delete permanently"
        pending={deletePending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

/** Facebook gets a dash, not a disabled switch: the platform has no such reader. */
function TrackPostsSwitch({ account, isDisabled, onChange }: {
  account: GrowthAccount;
  isDisabled: boolean;
  onChange: (next: boolean) => void;
}) {
  if (account.platform !== 'twitter') {
    return <span className="text-muted" title="Post tracking is available for X accounts only">—</span>;
  }
  const missing = account.trackPosts && account.postsWindowSaturated;
  return (
    <span className="flex items-center gap-2">
      <Switch isSelected={account.trackPosts} isDisabled={isDisabled} onChange={onChange} aria-label={`Track posts for @${account.handle}`}>
        <Switch.Content><Switch.Control><Switch.Thumb /></Switch.Control></Switch.Content>
      </Switch>
      {missing && (
        <span title="Posts faster than one nightly read can see, so some posts are missed">
          <TriangleAlert className="size-4 text-warning" aria-hidden />
          <span className="sr-only">Posts faster than one nightly read can see, so some posts are missed</span>
        </span>
      )}
    </span>
  );
}
