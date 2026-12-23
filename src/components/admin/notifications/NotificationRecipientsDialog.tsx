'use client';

import { useEffect, useState, useRef } from 'react';
import { Button, Modal, Spinner, Table } from '@heroui/react';
import { Check, Trash2, X } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { DeletedUser } from '@/components/DeletedUser';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { TypeChip } from './TypeChip';
import type { AdminNotificationBatch } from '@/types/firestore';

interface Recipient {
  userId: string;
  displayName: string;
  read: boolean;
  dismissedByUser: boolean;
}

interface NotificationRecipientsDialogProps {
  batch: AdminNotificationBatch | null;
  open: boolean;
  onClose: () => void;
  onDelete: (batchId: string) => Promise<void>;
}

export default function NotificationRecipientsDialog({
  batch,
  open,
  onClose,
  onDelete,
}: NotificationRecipientsDialogProps) {
  const { user } = useAuth();
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Track which batchId we've already fetched to avoid redundant calls
  const fetchedBatchId = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !batch || !user) return;
    if (fetchedBatchId.current === batch.id) return;

    async function fetchRecipients() {
      setLoading(true);
      setError(null);
      try {
        const idToken = await user!.getIdToken();
        const res = await fetch(`/api/admin/notifications/${batch!.id}/recipients`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || `Failed to load recipients (${res.status})`);
        }
        const data = await res.json();
        setRecipients(data.recipients ?? []);
        fetchedBatchId.current = batch!.id;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
      }
    }

    fetchRecipients();
  }, [open, batch, user]);

  function resetAndClose() {
    setRecipients([]);
    setError(null);
    setDeleteError(null);
    fetchedBatchId.current = null;
    setConfirming(false);
    onClose();
  }

  // Reset when dialog closes
  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) {
      if (deleting) return; // don't close mid-delete
      resetAndClose();
    }
  }

  async function handleUnsend() {
    if (!batch) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(batch.id);
      setDeleting(false);
      resetAndClose();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to unsend');
      setDeleting(false);
      setConfirming(false);
    }
  }

  const readCount = recipients.filter(r => r.read).length;
  const dismissedCount = recipients.filter(r => r.dismissedByUser).length;

  // Creators have no in-app tray (telegram.md), so they never appear in
  // `recipients` above — that list is `notifications` docs only. Any gap
  // between the batch's total and the fetched rows is exactly the creators
  // it went to, notified over Telegram instead.
  const creatorRecipientCount = batch ? Math.max(0, batch.recipientCount - recipients.length) : 0;

  const tick = (on: boolean, yes: string, no: string) =>
    on ? (
      <Check className="mx-auto size-4 text-success" aria-label={yes} />
    ) : (
      <X className="mx-auto size-4 text-muted" aria-label={no} />
    );

  return (
    <Modal>
      <Modal.Backdrop isOpen={open} onOpenChange={handleOpenChange}>
        <Modal.Container size="md" scroll="inside">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading className="flex flex-wrap items-center gap-2">
                {batch?.title}
                {batch && <TypeChip type={batch.type} />}
              </Modal.Heading>
            </Modal.Header>

            <Modal.Body className="flex flex-col gap-3">
              {batch && (
                <p className="max-h-40 shrink-0 overflow-y-auto rounded-lg bg-default p-3 text-sm break-words whitespace-pre-wrap text-muted">
                  {batch.message}
                </p>
              )}

              {loading ? (
                <div className="flex items-center justify-center py-8">
                  <Spinner aria-label="Loading recipients" />
                </div>
              ) : error ? (
                <p role="alert" className="py-4 text-center text-sm text-danger-soft-foreground">{error}</p>
              ) : (
                <>
                  {recipients.length > 0 && (
                    <p className="text-xs text-muted">
                      {readCount}/{recipients.length} opened &middot; {dismissedCount} dismissed
                    </p>
                  )}
                  {creatorRecipientCount > 0 && (
                    <p className="text-xs text-muted">
                      +{creatorRecipientCount} creator{creatorRecipientCount !== 1 ? 's' : ''} notified via
                      Telegram — creators have no in-app tray, so they aren&rsquo;t listed below.
                    </p>
                  )}

                  <Table variant="secondary">
                    <Table.ScrollContainer>
                      <Table.Content aria-label="Recipients">
                        <Table.Header>
                          <Table.Column isRowHeader>User</Table.Column>
                          <Table.Column className="w-20 text-center">Opened</Table.Column>
                          <Table.Column className="w-28 text-center">Dismissed</Table.Column>
                        </Table.Header>
                        <Table.Body
                          renderEmptyState={() => (
                            <p className="py-6 text-center text-sm text-muted">No recipients found.</p>
                          )}
                        >
                          {recipients.map(r => (
                            <Table.Row key={r.userId} id={r.userId}>
                              <Table.Cell>{r.displayName || <DeletedUser />}</Table.Cell>
                              <Table.Cell>{tick(r.read, 'Opened', 'Not opened')}</Table.Cell>
                              <Table.Cell>{tick(r.dismissedByUser, 'Dismissed', 'Not dismissed')}</Table.Cell>
                            </Table.Row>
                          ))}
                        </Table.Body>
                      </Table.Content>
                    </Table.ScrollContainer>
                  </Table>
                </>
              )}
            </Modal.Body>

            {batch && (
              <Modal.Footer className="items-center justify-between">
                <p role="alert" className="text-xs text-danger-soft-foreground">{deleteError}</p>
                <Button variant="danger" size="sm" onPress={() => setConfirming(true)} isPending={deleting}>
                  <Trash2 className="size-4" />
                  {deleting ? 'Unsending…' : 'Unsend'}
                </Button>
              </Modal.Footer>
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <ConfirmDialog
        open={confirming}
        title="Unsend this notification?"
        body={`This removes “${batch?.title ?? ''}” from every recipient’s notification tray. This cannot be undone.`}
        cancelLabel="Cancel"
        confirmLabel="Unsend"
        pending={deleting}
        onCancel={() => setConfirming(false)}
        onConfirm={handleUnsend}
      />
    </Modal>
  );
}
