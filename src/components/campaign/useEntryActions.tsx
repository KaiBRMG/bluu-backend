'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { toast } from '@heroui/react';
import { useAuth } from '@/components/AuthProvider';
import { resolveUserName } from '@/components/DeletedUser';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { isCampaign, useEntryWrites } from '@/hooks/useCampaignEntries';
import { useUserName } from '@/hooks/useUserName';
import { formatAmount, type CampaignEntry, type Creator } from '@/lib/campaignTracking';
import { EntryDrawer } from './EntryDrawer';
import { titleOf, unpaidOf } from './entryModel';
import type { EntryAction } from './entryUi';
import { TransferEntryDialog } from './TransferEntryDialog';

/** Archiving rewrites the money for good, so the question says how much. */
function archiveBody(entry: CampaignEntry): string {
  const unpaid = unpaidOf(entry);
  if (unpaid === 0) return 'It leaves the lists. You can unarchive it later.';
  const effect = isCampaign(entry.type)
    ? `It is marked as paid in full, so the ${formatAmount(unpaid)} still owed stops counting.`
    : `The ${formatAmount(unpaid)} still owed is written off and the total becomes the ${formatAmount(entry.amountPaid)} already paid.`;
  return `Archive when the fan has gone silent or cannot go on. ${effect} You can unarchive it later, but the old amounts do not come back.`;
}

/** What can be done to an entry from a list or its record, with the dialogs that go with it. Render `dialogs` once. */
export function useEntryActions(creators: Creator[]) {
  const { user } = useAuth();
  const writes = useEntryWrites();
  const { names, loading } = useUserName();
  const [open, setOpen] = useState<CampaignEntry | null>(null);
  const [transferring, setTransferring] = useState<CampaignEntry | null>(null);
  const [asking, setAsking] = useState<{ kind: 'archive' | 'unarchive'; entry: CampaignEntry } | null>(null);
  const [working, setWorking] = useState(false);

  // A creator edits their own requests from the portal, so their names count too.
  const people = useMemo(() => ({ ...names, ...Object.fromEntries(creators.map(c => [c.creatorID, c.stageName])) }), [names, creators]);
  const personOf = useCallback((uid: string): ReactNode => (loading && !people[uid] ? '…' : resolveUserName(uid, people)), [people, loading]);
  const nameOf = (id: string) => creators.find(c => c.creatorID === id)?.stageName ?? id;

  const finish = () => {
    setAsking(null);
    setTransferring(null);
    setOpen(null);
  };

  const run = async (kind: 'archive' | 'unarchive', entry: CampaignEntry) => {
    setWorking(true);
    try {
      await writes[kind](entry);
      toast.success(kind === 'archive' ? 'Archived' : 'Unarchived', { description: titleOf(entry) });
      finish();
    } catch (e) {
      toast.danger(e instanceof Error ? e.message : `Could not ${kind} it`);
    } finally {
      setWorking(false);
    }
  };

  const act = (action: EntryAction, entry: CampaignEntry) => {
    if (action === 'open') setOpen(entry);
    else if (action === 'transfer') setTransferring(entry);
    else setAsking({ kind: action, entry });
  };

  const dialogs = (
    <>
      {open && (
        <EntryDrawer
          key={open.id} entry={open} creatorName={nameOf(open.creatorID)} personOf={personOf} canResubmit={open.createdBy === user?.uid}
          onSave={writes.update} onAction={act} onClose={() => setOpen(null)}
        />
      )}
      {transferring && (
        <TransferEntryDialog entry={transferring} onTransfer={writes.transfer} onDone={finish} onClose={() => setTransferring(null)} />
      )}
      <ConfirmDialog
        open={asking !== null}
        status={asking?.kind === 'archive' ? 'warning' : 'accent'}
        title={asking ? `${asking.kind === 'archive' ? 'Archive' : 'Unarchive'} ${titleOf(asking.entry)}?` : ''}
        body={!asking ? '' : asking.kind === 'archive' ? archiveBody(asking.entry)
          : isCampaign(asking.entry.type) ? 'It goes back to the active campaigns.' : 'It becomes active again, as In Progress.'}
        cancelLabel="Cancel"
        confirmLabel={asking?.kind === 'archive' ? 'Archive' : 'Unarchive'}
        confirmVariant="primary"
        pending={working}
        onCancel={() => setAsking(null)}
        onConfirm={() => { if (asking) void run(asking.kind, asking.entry); }}
      />
    </>
  );

  return { act, dialogs, people, personOf, create: writes.create };
}
