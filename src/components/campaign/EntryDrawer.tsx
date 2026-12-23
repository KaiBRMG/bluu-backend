'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Alert, Button, Chip, Drawer, FieldError, Input, Label, TextField, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { isCampaign, type EntryWrites } from '@/hooks/useCampaignEntries';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import type { CampaignEntry } from '@/lib/campaignTracking';
import { NO_DRAG } from '@/lib/drawerDrag';
import { formatStamp } from '@/lib/utils/dayFormat';
import { EntryFields } from './EntryFields';
import { changedInput, draftOf, problemsOf, titleOf, typeLabel, type EntryDraft, type Problem } from './entryModel';
import { EntryMenu, StatusChip, type EntryAction } from './entryUi';

/** One campaign or custom request, read and edited. Mount it keyed by id, so each record starts clean. */
export function EntryDrawer({ entry, creatorName, personOf, canResubmit, onSave, onAction, onClose }: {
  entry: CampaignEntry;
  creatorName: string;
  personOf: (uid: string) => ReactNode;
  /** The viewer made this request, so once it is sent back their edit sends it for approval again. */
  canResubmit: boolean;
  onSave: EntryWrites['update'];
  onAction: (action: EntryAction, entry: CampaignEntry) => void;
  onClose: () => void;
}) {
  const { timezone } = useViewerTimezone();
  const [stored] = useState(() => draftOf(entry));
  const [draft, setDraft] = useState(stored);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const campaign = isCampaign(entry.type);
  const resubmits = canResubmit && entry.status === 'Rejected' && !campaign;
  const dirty = (Object.keys(stored) as (keyof EntryDraft)[]).some(key => draft[key] !== stored[key]);
  const problems = problemsOf(draft, false);
  const shown: ReadonlySet<Problem> = tried ? problems : new Set();
  const change = (changes: Partial<EntryDraft>) => setDraft(prev => ({ ...prev, ...changes }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !dirty) return;
    setTried(true);
    if (problems.size > 0) return;
    setSaving(true);
    try {
      await onSave(entry.id, {
        ...changedInput(entry.type, stored, draft),
        ...(resubmits && {
          status: 'Awaiting Approval',
          managerComment: entry.managerComment ? `${entry.managerComment}\n*Resubmitted*` : '*Resubmitted*',
        }),
      });
      toast.success(resubmits ? 'Sent for approval again' : 'Changes saved', { description: titleOf(entry) });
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
                  <Drawer.Heading className="truncate">{titleOf(entry)}</Drawer.Heading>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                    {creatorName}
                    <Chip size="sm">{typeLabel(entry.type)}</Chip>
                    {entry.callType && <Chip size="sm">{entry.callType}</Chip>}
                    {!campaign && <StatusChip status={entry.status} />}
                    {campaign && entry.isArchived && <Chip size="sm">Archived</Chip>}
                    {entry.priority && <Chip size="sm">{entry.priority} priority</Chip>}
                  </div>
                </div>
              </Drawer.Header>
              <Drawer.Body className="flex flex-col gap-6">
                {entry.managerComment && (
                  <Alert status={entry.status === 'Rejected' ? 'warning' : 'default'}>
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Manager comment</Alert.Title>
                      <Alert.Description className="whitespace-pre-wrap">{entry.managerComment}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
                <form id="entry" onSubmit={e => void save(e)} noValidate className="flex flex-col gap-4">
                  <TextField
                    fullWidth isRequired variant="secondary" validationBehavior="aria" isDisabled={saving}
                    isInvalid={shown.has('fanName')} value={draft.fanName} onChange={fanName => change({ fanName })}
                  >
                    <Label>Fan name</Label>
                    <Input />
                    <FieldError>A fan name is required.</FieldError>
                  </TextField>
                  <TextField fullWidth variant="secondary" isDisabled={saving} value={draft.profileLink} onChange={profileLink => change({ profileLink })}>
                    <Label>Profile link</Label>
                    <Input />
                  </TextField>
                  <EntryFields type={entry.type} draft={draft} onChange={change} problems={shown} isDisabled={saving} />
                </form>
                <p className="text-xs tabular-nums text-muted">
                  Created by {personOf(entry.createdBy)}, {formatStamp(entry.createdTime, timezone)}
                  {entry.lastEditedBy && <><br />Last edited by {personOf(entry.lastEditedBy)}, {formatStamp(entry.lastEditedTime, timezone)}</>}
                </p>
              </Drawer.Body>
              <Drawer.Footer className="justify-between">
                <EntryMenu entry={entry} inDrawer onAction={onAction}>
                  <Button variant="ghost" size="sm" isDisabled={saving}>
                    Actions <ChevronDown className="size-3.5" aria-hidden />
                  </Button>
                </EntryMenu>
                <Button type="submit" form="entry" isDisabled={!dirty} isPending={saving}>
                  {resubmits ? 'Save and resubmit' : 'Save changes'}
                </Button>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        body="Your edits have not been saved."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={onClose}
      />
    </>
  );
}
