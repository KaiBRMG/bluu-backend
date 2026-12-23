'use client';

import { useMemo, useState } from 'react';
import { Button, Modal, Skeleton, toast } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { PersonPicker } from '@/components/people/PersonPicker';
import { LoadError } from '@/components/states/LoadError';
import { activeChatAgents, useBasicUsers } from '@/hooks/useBasicUsers';
import type { EntryWrites } from '@/hooks/useCampaignEntries';
import type { CampaignEntry } from '@/lib/campaignTracking';
import { titleOf } from './entryModel';

/** Hand an entry to another chat agent. The server notifies them. */
export function TransferEntryDialog({ entry, onTransfer, onDone, onClose }: {
  entry: CampaignEntry;
  onTransfer: EntryWrites['transfer'];
  onDone: () => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { users, loading, error, refetch } = useBasicUsers();
  const [to, setTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Neither the person transferring nor whoever has it now can receive it.
  const people = useMemo(
    () => activeChatAgents(users).filter(u => u.uid !== user?.uid && u.uid !== entry.createdBy),
    [users, user?.uid, entry.createdBy],
  );
  const chosen = people.find(p => p.uid === to);

  const submit = async () => {
    if (!chosen) return;
    setSending(true);
    try {
      await onTransfer(entry.id, chosen.uid);
      toast.success(`Transferred to ${chosen.displayName}`, { description: titleOf(entry) });
      onDone();
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : 'Could not transfer it');
      setSending(false);
    }
  };

  let body = <PersonPicker label="Transfer to" people={people} selectionMode="single" value={to} onChange={setTo} summary={chosen?.displayName ?? 'Choose a chat agent'} />;
  if (error) body = <LoadError message="The list of chat agents could not be read." onRetry={refetch} />;
  else if (loading) body = <Skeleton className="h-9 w-full rounded-xl" aria-label="Loading chat agents" />;

  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open && !sending) onClose(); }} isKeyboardDismissDisabled={sending}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header><Modal.Heading>Transfer {titleOf(entry)}</Modal.Heading></Modal.Header>
          <Modal.Body className="flex flex-col gap-3">
            <p className="text-sm text-muted">They take over the fan and any unpaid amount, and are notified.</p>
            {body}
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onClose} isDisabled={sending}>Cancel</Button>
            <Button onPress={() => void submit()} isDisabled={!chosen} isPending={sending}>Transfer</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
