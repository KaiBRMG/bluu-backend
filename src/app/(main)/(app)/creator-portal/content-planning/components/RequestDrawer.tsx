'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, Chip, Drawer, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import type { ContentPlanWrites, ContentRequest, ContentRequestInput } from '@/hooks/useContentPlan';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { NO_DRAG } from '@/lib/drawerDrag';
import { RequestMenu, StatusChip, formatStamp, titleOf, type RequestAction } from './contentUi';
import { RequestFields, draftOf } from './RequestFields';

/** One request, read and edited. Mount it keyed by id, so each record starts clean. */
export function RequestDrawer({ request, creatorName, overdue, onSave, onAction, onClose }: {
  request: ContentRequest;
  creatorName: string;
  overdue: boolean;
  onSave: ContentPlanWrites['update'];
  onAction: (action: RequestAction, request: ContentRequest) => void;
  onClose: () => void;
}) {
  const { timezone } = useViewerTimezone();
  const [stored] = useState(() => draftOf(request));
  const [draft, setDraft] = useState(stored);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Only what was edited is sent, so nothing else in the record can be disturbed.
  const changes = Object.fromEntries(
    (Object.keys(stored) as (keyof ContentRequestInput)[])
      .filter(key => JSON.stringify(draft[key]) !== JSON.stringify(stored[key]))
      .map(key => [key, draft[key]]),
  ) as Partial<ContentRequestInput>;
  const dirty = Object.keys(changes).length > 0;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !dirty) return;
    if (!draft.contentSummary.trim()) {
      setMissing(true);
      return;
    }
    setSaving(true);
    try {
      await onSave(request.id, changes);
      toast.success('Request updated');
      onClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not save changes');
      setSaving(false);
    }
  };

  return (
    <>
      <Drawer>
        <Drawer.Backdrop
          isOpen
          onOpenChange={open => {
            if (open || saving) return;
            if (dirty) setConfirmDiscard(true);
            else onClose();
          }}
        >
          <Drawer.Content placement="right">
            <Drawer.Dialog {...NO_DRAG} className="w-full max-w-xl">
              <Drawer.CloseTrigger />
              <Drawer.Header className="pr-12">
                <div className="min-w-0">
                  <Drawer.Heading className="truncate">{titleOf(request)}</Drawer.Heading>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                    {creatorName}
                    <StatusChip status={request.status} />
                    {overdue && <Chip size="sm" variant="soft" color="danger">Overdue</Chip>}
                  </div>
                </div>
              </Drawer.Header>
              <Drawer.Body className="flex flex-col gap-6">
                <form id="content-request" onSubmit={e => void save(e)} noValidate className="flex flex-col gap-4">
                  <RequestFields
                    draft={draft} onChange={next => setDraft(prev => ({ ...prev, ...next }))}
                    summaryMissing={missing} isDisabled={saving}
                  />
                </form>
                <p className="text-xs tabular-nums text-muted">
                  Created {formatStamp(request.createdAt, timezone)}
                  {request.completedAt && ` · Completed ${formatStamp(request.completedAt, timezone)}`}
                </p>
              </Drawer.Body>
              <Drawer.Footer className="justify-between">
                <RequestMenu request={request} inDrawer onAction={onAction}>
                  <Button variant="ghost" size="sm" isDisabled={saving}>
                    Actions <ChevronDown className="size-3.5" aria-hidden />
                  </Button>
                </RequestMenu>
                <Button type="submit" form="content-request" isDisabled={!dirty} isPending={saving}>Save changes</Button>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        body="Your edits to this request have not been saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={onClose}
      />
    </>
  );
}
