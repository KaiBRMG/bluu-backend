'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import type { RefreshAllResult } from '@/hooks/useGrowthTracking';
import { MANUAL_REFRESH_COOLDOWN_MS } from '@/lib/growth/metrics';
import {
  accountsToRefresh, estimateRefreshAllUsd, nextRefreshAllFrom, postsToRefresh,
} from '@/lib/growth/refreshAll';
import type { GrowthAccount, GrowthPost } from '@/types/firestore';
import { useCooldownMinutes, useSlowNow } from './postUi';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * Reads the whole roster now. One press costs about what a night does, so it
 * always asks first, with the price. The dialog closes once confirmed: the read
 * can take minutes, and the button carries the wait.
 */
export function RefreshAllButton({ accounts, posts, isDisabled, onRefreshAll, className }: {
  accounts: GrowthAccount[];
  posts: GrowthPost[];
  isDisabled?: boolean;
  onRefreshAll: () => Promise<RefreshAllResult>;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = useSlowNow();
  const minutesLeft = useCooldownMinutes(nextRefreshAllFrom(accounts), MANUAL_REFRESH_COOLDOWN_MS);

  const dueAccounts = accountsToRefresh(accounts, now);
  const duePosts = postsToRefresh(posts, now).length;
  const nothingDue = dueAccounts.length === 0;
  const price = estimateRefreshAllUsd(dueAccounts, duePosts);

  const run = async () => {
    setAsking(false);
    setBusy(true);
    try {
      const result = await onRefreshAll();
      const read = [
        result.accountsRead > 0 && count(result.accountsRead, 'account'),
        result.postsRead > 0 && count(result.postsRead, 'post'),
      ].filter(Boolean).join(' and ');
      const failed = [
        result.accountsFailed > 0 && count(result.accountsFailed, 'account'),
        result.postsFailed > 0 && count(result.postsFailed, 'post'),
      ].filter(Boolean).join(' and ');
      const description = [
        failed && `${failed} could not be read. Existing history is unchanged.`,
        result.postsSkipped,
      ].filter(Boolean).join(' ') || undefined;

      if (!read) toast.warning('Nothing could be read.', { description });
      else if (description) toast.warning(`Read ${read}.`, { description });
      else toast.success(`Read ${read}.`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not refresh the accounts.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="tertiary"
        className={className}
        isPending={busy}
        isDisabled={isDisabled || (nothingDue && !busy)}
        onPress={() => setAsking(true)}
      >
        <RefreshCw className="size-4" aria-hidden />
        {busy ? 'Refreshing' : nothingDue && minutesLeft > 0 ? `Refresh all in ${minutesLeft}m` : 'Refresh all'}
      </Button>
      <ConfirmDialog
        open={asking}
        status="accent"
        confirmVariant="primary"
        title="Refresh all now?"
        body={`This reads followers for ${count(dueAccounts.length, 'account')}${duePosts > 0
          ? ` and engagement for ${count(duePosts, 'tracked post')}`
          : ''}. Apify bills about $${price.toFixed(2)} for it, on top of the nightly read. It can take a few minutes. Anything refreshed by hand in the last 15 minutes, or stopped after failed reads, is skipped.`}
        cancelLabel="Cancel"
        confirmLabel="Refresh all"
        confirmDisabled={nothingDue}
        onCancel={() => setAsking(false)}
        onConfirm={() => void run()}
      />
    </>
  );
}
