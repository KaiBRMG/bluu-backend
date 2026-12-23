'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import type { GrowthAccount, GrowthPost } from '@/types/firestore';

export interface TrackingControls {
  /** The account being changed, if any. */
  busyId: string | null;
  /** Asks first: it also stops the account's posts, and those do not come back with it. */
  stop: (account: GrowthAccount) => void;
  /** No question: it costs one nightly read and undoes nothing. */
  resume: (account: GrowthAccount) => void;
}

/**
 * Stop or resume an account, for the drawer and the Accounts table alike, so
 * neither can describe what stopping does differently. Render `dialog` once.
 */
export function useStopTracking(
  posts: GrowthPost[],
  /** Resolves with how many of the account's posts were stopped with it. */
  onSetTracking: (id: string, isActive: boolean) => Promise<number>,
): TrackingControls & { dialog: ReactNode } {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [asking, setAsking] = useState<GrowthAccount | null>(null);
  // Outlives `asking`, so the words stay put while the dialog fades out.
  const [subject, setSubject] = useState<GrowthAccount | null>(null);

  const run = useCallback(async (account: GrowthAccount, isActive: boolean) => {
    setBusyId(account.id);
    try {
      const stopped = await onSetTracking(account.id, isActive);
      toast.success(isActive
        ? `Tracking @${account.handle} again`
        : stopped > 0
          ? `Stopped tracking @${account.handle} and ${stopped} of its post${stopped === 1 ? '' : 's'}. All history is kept.`
          : `Stopped tracking @${account.handle}. Its history is kept.`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not update that account.');
    } finally {
      setBusyId(null);
      setAsking(null);
    }
  }, [onSetTracking]);

  const stop = useCallback((account: GrowthAccount) => { setAsking(account); setSubject(account); }, []);
  const resume = useCallback((account: GrowthAccount) => { void run(account, true); }, [run]);

  const active = subject ? postsOf(subject, posts).filter((p) => p.isActive).length : 0;

  return {
    busyId,
    stop,
    resume,
    dialog: (
      <ConfirmDialog
        open={asking !== null}
        status="warning"
        confirmVariant="primary"
        title={`Stop tracking @${subject?.handle}?`}
        body={`Nothing more is read or billed for this account${active > 0
          ? `, and ${active} tracked post${active === 1 ? '' : 's'} stop${active === 1 ? 's' : ''} refreshing`
          : ''}. All history is kept, and you can resume it from the Accounts tab.`}
        cancelLabel="Keep tracking"
        confirmLabel="Stop tracking"
        pending={busyId !== null}
        onCancel={() => setAsking(null)}
        onConfirm={() => { if (asking) void run(asking, false); }}
      />
    ),
  };
}

/**
 * An account's own posts, by account id **or** author handle: a post pasted by
 * hand carries no account id, and would otherwise be missing from its author.
 */
export function postsOf(account: GrowthAccount, posts: GrowthPost[]): GrowthPost[] {
  return posts.filter((p) => p.accountId === account.id || p.authorHandleNormalized === account.handleNormalized);
}
