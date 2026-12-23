'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, toast } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { useContentPlanOverview, useContentPlanWrites, type ContentRequest } from '@/hooks/useContentPlan';
import { useContentCreators } from '@/hooks/useCreators';
import { useNow } from '@/hooks/useNow';
import { isOverdue } from '@/lib/timezone';
import { readUrlParams, writeUrlParams } from '@/lib/urlParams';
import { titleOf, type RequestAction } from './components/contentUi';
import { CreatorRequests } from './components/CreatorRequests';
import { NewRequestDialog } from './components/NewRequestDialog';
import { Outstanding, ToReview } from './components/Overview';
import { RequestDrawer } from './components/RequestDrawer';

type Asking = { kind: 'complete' | 'delete'; request: ContentRequest } | { kind: 'dismiss-all' };

/**
 * Creator Portal → Content Planning, an Index (REDESIGN.md §4.4): what needs a
 * decision and what is still to come across every creator, then one creator's
 * full list.
 */
export default function ContentPlanningPage() {
  const creators = useContentCreators();
  const { outstanding, completed } = useContentPlanOverview();
  const writes = useContentPlanWrites();
  const now = useNow();

  const [creatorId, setCreatorId] = useState<string | null>(() => readUrlParams().get('creator'));
  const [withCompleted, setWithCompleted] = useState(() => readUrlParams().get('completed') === '1');
  const [open, setOpen] = useState<ContentRequest | null>(null);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (creatorId) params.set('creator', creatorId);
    if (withCompleted) params.set('completed', '1');
    writeUrlParams(params);
  }, [creatorId, withCompleted]);

  const byId = useMemo(() => new Map(creators.map(c => [c.creatorID, c])), [creators]);
  const nameOf = useCallback((id: string) => byId.get(id)?.stageName ?? id, [byId]);

  // A deadline is late in the creator's day, not the viewer's.
  const isLate = useCallback(
    (r: ContentRequest) => r.status === 'Outstanding' && isOverdue(r.dueDate, byId.get(r.creatorID)?.defaultTimezone, now),
    [byId, now],
  );

  // Requests of archived creators are left out of every section and count. An
  // empty creator list means it is still loading, not that nobody is active.
  const active = useCallback(
    (requests: ContentRequest[] | null) =>
      requests?.length && byId.size === 0 ? null : requests?.filter(r => byId.has(r.creatorID)) ?? null,
    [byId],
  );
  const toCome = useMemo(() => active(outstanding.requests), [active, outstanding.requests]);
  const toReview = useMemo(() => active(completed.requests) ?? [], [active, completed.requests]);

  const act = (action: RequestAction, request: ContentRequest) => {
    if (action === 'open') setOpen(request);
    else setAsking({ kind: action, request });
  };

  const dismiss = async (request: ContentRequest) => {
    try {
      await writes.dismiss(request.id);
      toast.success('Dismissed', { description: titleOf(request) });
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'Could not dismiss it');
    }
  };

  const confirm = async () => {
    if (!asking) return;
    setWorking(true);
    try {
      if (asking.kind === 'dismiss-all') await writes.dismissAll();
      else if (asking.kind === 'complete') await writes.complete(asking.request.id);
      else await writes.remove(asking.request.id);
      toast.success({ 'dismiss-all': 'All dismissed', complete: 'Marked as complete', delete: 'Request deleted' }[asking.kind]);
      if (asking.kind !== 'dismiss-all') setOpen(null);
      setAsking(null);
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'That did not work');
    } finally {
      setWorking(false);
    }
  };

  return (
    <>
      <PageActions>
        <Button size="sm" className="ml-auto" onPress={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden /> New request
        </Button>
      </PageActions>

      <div className="flex flex-col gap-8">
        <ToReview
          live={completed} requests={toReview} nameOf={nameOf}
          onOpen={setOpen} onDismiss={dismiss} onDismissAll={() => setAsking({ kind: 'dismiss-all' })}
        />
        <Outstanding live={outstanding} requests={toCome} creators={creators} isLate={isLate} onOpen={setOpen} />
        <CreatorRequests
          creators={creators} creatorId={creatorId} onCreatorChange={setCreatorId}
          withCompleted={withCompleted} onWithCompletedChange={setWithCompleted}
          isLate={isLate} onAction={act}
        />
      </div>

      {open && (
        <RequestDrawer
          key={open.id} request={open} creatorName={nameOf(open.creatorID)} overdue={isLate(open)}
          onSave={writes.update} onAction={act} onClose={() => setOpen(null)}
        />
      )}
      {adding && <NewRequestDialog creators={creators} creatorId={creatorId} onCreate={writes.create} onClose={() => setAdding(false)} />}
      <ConfirmDialog
        open={asking !== null}
        status={asking?.kind === 'delete' ? 'danger' : 'accent'}
        title={asking?.kind === 'delete' ? 'Delete this request?' : asking?.kind === 'complete' ? 'Mark as complete?' : 'Dismiss all finished content?'}
        body={
          asking?.kind === 'delete' ? `“${titleOf(asking.request)}” is removed for good. This cannot be undone.`
            : asking?.kind === 'complete' ? `“${titleOf(asking.request)}” is marked as completed. The creator is not notified.`
              : 'Every finished request leaves this list. Each one stays in its creator’s full list below.'
        }
        cancelLabel="Cancel"
        confirmLabel={asking?.kind === 'delete' ? 'Delete' : asking?.kind === 'complete' ? 'Mark as complete' : 'Dismiss all'}
        confirmVariant={asking?.kind === 'delete' ? 'danger' : 'primary'}
        pending={working}
        onCancel={() => setAsking(null)}
        onConfirm={() => void confirm()}
      />
    </>
  );
}
