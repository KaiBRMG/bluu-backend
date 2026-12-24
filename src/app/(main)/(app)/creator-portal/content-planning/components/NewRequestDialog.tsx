'use client';

import { useState } from 'react';
import { Alert, Button, Modal, toast } from '@heroui/react';
import { CreatorCombobox } from '@/components/analytics/CreatorCombobox';
import type { ContentPlanWrites } from '@/hooks/useContentPlan';
import type { Creator } from '@/lib/campaignTracking';
import { formatDueDay } from './contentUi';
import { RequestFields, draftOf, filledRows } from './RequestFields';

/** Write the request, read it back, send. Mounted only while open, so each one starts empty. */
export function NewRequestDialog({ creators, creatorId, onCreate, onClose }: {
  creators: Creator[];
  /** Who the page is already showing, if anyone. */
  creatorId: string | null;
  onCreate: ContentPlanWrites['create'];
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(null));
  const [creatorID, setCreatorID] = useState(creatorId ?? '');
  const [reviewing, setReviewing] = useState(false);
  const [missing, setMissing] = useState(false);
  const [sending, setSending] = useState(false);
  const name = creators.find(c => c.creatorID === creatorID)?.stageName ?? '';
  const rows = filledRows(draft.description);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!draft.contentSummary.trim() || !creatorID) {
      setMissing(true);
      return;
    }
    if (!reviewing) {
      setReviewing(true);
      return;
    }
    setSending(true);
    try {
      await onCreate({ ...draft, contentSummary: draft.contentSummary.trim(), description: rows, creatorID });
      toast.success('Content request created', { description: `For ${name}` });
      onClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not create the request');
      setSending(false);
    }
  };

  const facts: [string, string][] = [
    ['Creator', name],
    ['Summary', draft.contentSummary],
    ['Type', draft.contentType],
    ['Due date', formatDueDay(draft.dueDate)],
    ['What to make', rows.map(row => [row.qty, row.content].filter(Boolean).join(' × ')).join('\n') || '—'],
    ['Comment', draft.comment || '—'],
  ];

  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open && !sending) onClose(); }} isDismissable={false} isKeyboardDismissDisabled={sending}>
      <Modal.Container scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <form onSubmit={e => void submit(e)} noValidate className="contents">
            <Modal.Header>
              <Modal.Heading>{reviewing ? 'Check and send' : 'New content request'}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4">
              {reviewing ? (
                <>
                  <Alert status="accent">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{name} is told on Telegram</Alert.Title>
                      <Alert.Description>If their Telegram is not connected, let them know yourself.</Alert.Description>
                    </Alert.Content>
                  </Alert>
                  <dl className="divide-y divide-separator">
                    {facts.map(([label, value]) => (
                      <div key={label} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-4 py-2.5 text-sm">
                        <dt className="text-muted">{label}</dt>
                        <dd className="whitespace-pre-wrap break-words">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <>
                  <CreatorCombobox
                    showLabel isRequired variant="secondary" className="w-full" placeholder="Choose a creator"
                    value={creatorID} onChange={next => setCreatorID(next ?? '')} creators={creators} isInvalid={missing && !creatorID}
                  />
                  <RequestFields
                    draft={draft} onChange={changes => setDraft(prev => ({ ...prev, ...changes }))}
                    summaryMissing={missing} isDisabled={false}
                  />
                </>
              )}
            </Modal.Body>
            <Modal.Footer>
              {reviewing
                ? <Button variant="tertiary" onPress={() => setReviewing(false)} isDisabled={sending}>Back</Button>
                : <Button variant="tertiary" onPress={onClose}>Cancel</Button>}
              <Button type="submit" isPending={sending}>{reviewing ? 'Send request' : 'Next'}</Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
