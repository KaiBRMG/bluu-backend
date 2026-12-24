'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Plus, ReceiptText } from 'lucide-react';
import { Alert, Button, Tabs } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { Segmented } from '@/components/filters/Segmented';
import { AccountDrawer } from '@/components/growth/AccountDrawer';
import { AccountsTab } from '@/components/growth/AccountsTab';
import { AddAccountDialog } from '@/components/growth/AddAccountDialog';
import { GrowthCategoriesProvider } from '@/components/growth/GrowthCategoriesProvider';
import { ALL, Overview } from '@/components/growth/Overview';
import { PostsTab } from '@/components/growth/PostsTab';
import { RefreshAllButton } from '@/components/growth/RefreshAllButton';
import { postsOf, useStopTracking } from '@/components/growth/useStopTracking';
import { useGrowthPosts } from '@/hooks/useGrowthPosts';
import { useGrowthTracking } from '@/hooks/useGrowthTracking';
import { usePinnedGrowthAccounts } from '@/hooks/usePinnedGrowthAccounts';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { RANGE_LABEL, isStale, rangeStart, type GrowthRange } from '@/lib/growth/metrics';
import { DEFAULT_SPIKE_THRESHOLD } from '@/lib/growth/signals';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import type { GrowthAccount } from '@/types/firestore';

const UsageDialog = dynamic(() => import('@/components/growth/UsageDialog').then((m) => m.UsageDialog), { ssr: false });

type View = 'overview' | 'posts' | 'accounts';
const VIEWS: View[] = ['overview', 'posts', 'accounts'];

const PERIODS = (['7d', '30d', '90d', 'all'] as const).map((r) => ({ value: r as GrowthRange, label: r === 'all' ? 'All' : r }));
const DEFAULT_PERIOD: GrowthRange = '30d';

/**
 * `?view=posts&period=7d&filter=category:BONUS&q=cole`, plus `?account=<id>`,
 * which the home widget links to: it opens that account once and then leaves the
 * address, so a reload does not reopen a drawer that was closed.
 */
function parseUrl() {
  const params = readUrlParams();
  return {
    view: VIEWS.find((v) => v === params.get('view')) ?? 'overview',
    range: PERIODS.find((p) => p.value === params.get('period'))?.value ?? DEFAULT_PERIOD,
    filter: params.get('filter') ?? ALL,
    query: params.get('q') ?? '',
    openId: params.get('account'),
  };
}

/**
 * Growth Tracking (`smm-growth-tracking`): follower history for the managed
 * Facebook pages and X accounts, read once a night, and the posts tracked with
 * it.
 *
 * The tabs are page state, not routes: both hooks hold their whole payload, so
 * switching costs no read. The two hooks are independent, on separate cadences;
 * the three handlers below are where a change to one reaches the other, and each
 * refetches posts only when something changed (rule 9).
 *
 * Deliberately unrelated to `twitterx-accounts`; see documentation/growth-tracking.md.
 */
export default function GrowthTrackingPage() {
  const {
    accounts, seriesById, categories, loading, error, refresh,
    addAccount, setTracking, setTrackPosts, setCategory, createCategory, deleteAccount, refreshAccount, refreshAll,
  } = useGrowthTracking();
  const {
    posts, spend, loading: postsLoading, error: postsError, refresh: refreshPosts,
    trackPost, syncPost, setPostTracking, deletePost, loadFullHistory,
  } = useGrowthPosts();
  const { pinned, isPinned, togglePin, prune } = usePinnedGrowthAccounts();
  const { timezone } = useViewerTimezone();

  const [{ view, range, filter, query, openId }, setState] = useState(parseUrl);
  const patch = useCallback((next: Partial<ReturnType<typeof parseUrl>>) => setState((prev) => ({ ...prev, ...next })), []);
  const [threshold, setThreshold] = useState(DEFAULT_SPIKE_THRESHOLD);
  const [addOpen, setAddOpen] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (view !== 'overview') params.set('view', view);
    if (range !== DEFAULT_PERIOD) params.set('period', range);
    if (filter !== ALL) params.set('filter', filter);
    if (query) params.set('q', query);
    writeUrlParams(params);
  }, [view, range, filter, query]);

  const handleSetTrackPosts = useCallback(async (id: string, trackPosts: boolean) => {
    const discovery = await setTrackPosts(id, trackPosts);
    if (discovery && discovery.created + discovery.refreshed > 0) await refreshPosts();
    return discovery;
  }, [setTrackPosts, refreshPosts]);

  const handleRefreshAccount = useCallback(async (id: string) => {
    const result = await refreshAccount(id);
    if (result.postsRead > 0) await refreshPosts();
    return result;
  }, [refreshAccount, refreshPosts]);

  const handleRefreshAll = useCallback(async () => {
    try {
      return await refreshAll();
    } finally {
      await refreshPosts();
    }
  }, [refreshAll, refreshPosts]);

  // Stopping an account stops its posts too, on the server.
  const handleSetTracking = useCallback(async (id: string, isActive: boolean) => {
    const postsStopped = await setTracking(id, isActive);
    if (postsStopped > 0) await refreshPosts();
    return postsStopped;
  }, [setTracking, refreshPosts]);

  const { dialog: stopDialog, ...tracking } = useStopTracking(posts, handleSetTracking);
  const postHandlers = useMemo(
    () => ({ onSync: syncPost, onSetTracking: setPostTracking, onDelete: deletePost }),
    [syncPost, setPostTracking, deletePost],
  );
  const openAccount = useCallback((account: GrowthAccount) => patch({ openId: account.id }), [patch]);
  const togglePinFor = useCallback((account: GrowthAccount) => { void togglePin(account.id, account.handle); }, [togglePin]);

  const roster = useMemo(() => accounts.filter((a) => a.isActive), [accounts]);
  const activePosts = useMemo(() => posts.filter((p) => p.isActive), [posts]);
  // From the whole list, by id: a stopped account still opens, and a refresh updates the open one.
  const openDoc = accounts.find((a) => a.id === openId) ?? null;
  const openPosts = useMemo(() => (openDoc ? postsOf(openDoc, posts) : []), [openDoc, posts]);

  // A pinned account that was deleted has no star left to unpin it with. Only a
  // loaded, error-free roster may say an account is gone.
  useEffect(() => {
    if (loading || error || accounts.length === 0) return;
    const ids = new Set(accounts.map((a) => a.id));
    if (pinned.some((id) => !ids.has(id))) void prune(ids);
  }, [loading, error, accounts, pinned, prune]);

  // Across the roster, not per account: nothing read at all means the job stopped.
  const lastRead = useMemo(
    () => roster.reduce<string | null>((max, a) => (a.lastScrapeAt && (!max || a.lastScrapeAt > max) ? a.lastScrapeAt : max), null),
    [roster],
  );
  const lastReadLabel = lastRead && new Date(lastRead).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: timezone,
  });

  const views: Record<View, React.ReactNode> = {
    overview: (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented aria-label="Period" value={range} options={PERIODS} onChange={(next) => patch({ range: next })} />
          {lastReadLabel && <p className="text-xs tabular-nums text-muted">Read {lastReadLabel}</p>}
        </div>
        {isStale(lastRead) && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>No new readings since {lastReadLabel}</Alert.Title>
              <Alert.Description>The nightly read may have stopped.</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
        <Overview
          roster={roster}
          seriesById={seriesById}
          categories={categories}
          loading={loading}
          error={error}
          onRetry={refresh}
          from={rangeStart(range)}
          period={range === 'all' ? 'since the first reading' : `over ${RANGE_LABEL[range]}`}
          filter={filter}
          onFilterChange={(next) => patch({ filter: next })}
          query={query}
          onQueryChange={(next) => patch({ query: next })}
          threshold={threshold}
          onThresholdChange={setThreshold}
          isPinned={isPinned}
          onTogglePin={togglePinFor}
          onOpen={openAccount}
          onAdd={() => setAddOpen(true)}
        />
      </div>
    ),
    posts: (
      <PostsTab
        posts={posts}
        activePosts={activePosts}
        accounts={accounts}
        spend={spend}
        loading={postsLoading}
        error={postsError}
        onRetry={refreshPosts}
        onOpenAccount={openAccount}
        onTrack={trackPost}
        handlers={postHandlers}
        onLoadFullHistory={loadFullHistory}
      />
    ),
    accounts: (
      <AccountsTab
        accounts={accounts}
        loading={loading}
        error={error}
        onRetry={refresh}
        onAdd={() => setAddOpen(true)}
        onOpen={openAccount}
        tracking={tracking}
        onSetTrackPosts={handleSetTrackPosts}
        onSetCategory={setCategory}
        onDelete={deleteAccount}
      />
    ),
  };
  const labels: Record<View, string> = {
    overview: 'Overview',
    posts: activePosts.length > 0 ? `Posts (${activePosts.length})` : 'Posts',
    accounts: 'Accounts',
  };

  return (
    <GrowthCategoriesProvider categories={categories} createCategory={createCategory}>
      <PageActions>
        <RefreshAllButton className="ml-auto" accounts={accounts} posts={posts} isDisabled={loading || postsLoading} onRefreshAll={handleRefreshAll} />
        <Button size="sm" variant="tertiary" onPress={() => setUsageOpen(true)}>
          <ReceiptText className="size-4" aria-hidden /> Usage
        </Button>
        <Button size="sm" onPress={() => setAddOpen(true)}>
          <Plus className="size-4" aria-hidden /> Add account
        </Button>
      </PageActions>

      <Tabs selectedKey={view} onSelectionChange={(key) => patch({ view: key as View })}>
        <Tabs.ListContainer className="w-fit">
          <Tabs.List aria-label="Growth Tracking views">
            {VIEWS.map((v) => <Tabs.Tab key={v} id={v} className="whitespace-nowrap">{labels[v]}<Tabs.Indicator /></Tabs.Tab>)}
          </Tabs.List>
        </Tabs.ListContainer>
        {VIEWS.map((v) => <Tabs.Panel key={v} id={v}>{views[v]}</Tabs.Panel>)}
      </Tabs>

      <AccountDrawer
        account={openDoc}
        onClose={() => patch({ openId: null })}
        days={openDoc ? seriesById.get(openDoc.id) ?? {} : {}}
        range={range}
        posts={openPosts}
        postsLoading={postsLoading}
        postHandlers={postHandlers}
        onTrackPost={trackPost}
        onLoadFullHistory={loadFullHistory}
        onSetTrackPosts={handleSetTrackPosts}
        onSetCategory={setCategory}
        onRefresh={handleRefreshAccount}
        tracking={tracking}
        pinned={openDoc ? isPinned(openDoc.id) : false}
        onTogglePin={togglePinFor}
      />
      {stopDialog}
      <AddAccountDialog open={addOpen} onOpenChange={setAddOpen} onAdd={addAccount} />
      {usageOpen && <UsageDialog onClose={() => setUsageOpen(false)} />}
    </GrowthCategoriesProvider>
  );
}
