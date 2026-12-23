'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, Chip, Drawer, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { writeError, type AdminCreator, type AdminCreators } from '@/hooks/useAdminCreators';
import { NO_DRAG } from '@/lib/drawerDrag';
import { timezoneLabel } from '@/lib/timezone';
import { CreatorFields, draftOf, toInput, validateDraft, type DraftErrors } from './CreatorFields';
import { CreatorMenu, type CreatorAction } from './CreatorMenu';
import { CreatorStatus, TelegramStatus } from './creatorUi';
import { SubAccounts } from './SubAccounts';
import { TelegramLink } from './TelegramLink';

/**
 * One creator's record: details (saved together), Telegram, sub-accounts, and
 * the account actions. Mount it keyed by uid, so each record starts clean.
 */
export function CreatorDrawer({ creator, api, onAction, onClose }: {
  creator: AdminCreator;
  api: AdminCreators;
  onAction: (action: CreatorAction, creator: AdminCreator) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(creator));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const stored = draftOf(creator);
  const dirty = (Object.keys(stored) as (keyof typeof stored)[]).some(key => draft[key] !== stored[key]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateDraft(draft);
    setErrors(found);
    if (saving || Object.keys(found).length > 0) return;
    setSaving(true);
    const input = toInput(draft);
    try {
      await api.update(creator.uid, input);
      if (draft.photo) {
        try {
          await api.uploadPhoto(creator.uid, draft.photo);
        } catch (err) {
          // The photo stays chosen, so Save tries it again.
          toast.warning('Details saved, but the photo did not upload', { description: writeError(err, 'The upload failed') });
          await api.refresh();
          return;
        }
      }
      await api.refresh();
      setDraft({ stageName: input.stageName, handle: input.OFID.slice(1), platform: input.platform, driveLink: input.driveLink, photo: null });
      toast.success(`${input.stageName} updated`);
    } catch (err) {
      toast.danger(writeError(err, 'Could not save changes'));
    } finally {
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
                  <Drawer.Heading className="truncate">{creator.stageName}</Drawer.Heading>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <CreatorStatus creator={creator} />
                    {creator.isAiCreator && <Chip size="sm">AI creator</Chip>}
                  </div>
                </div>
              </Drawer.Header>

              <Drawer.Body className="flex flex-col gap-8 text-foreground">
                {creator.isAiCreator && (
                  <p className="text-sm text-muted">
                    An account chat agents work with no real creator behind it. It only exists so its sales import.
                  </p>
                )}
                <form id="creator-details" onSubmit={e => void save(e)} noValidate className="flex flex-col gap-4">
                  <CreatorFields
                    draft={draft} onChange={next => setDraft(prev => ({ ...prev, ...next }))} errors={errors}
                    photoURL={creator.photoURL} hideDrive={!!creator.isAiCreator} isDisabled={saving}
                  />
                </form>

                {!creator.isAiCreator && (
                  <section className="flex flex-col gap-3" aria-labelledby="creator-telegram">
                    <div className="flex items-center justify-between gap-3">
                      <h3 id="creator-telegram" className="text-sm font-medium">Telegram sign-in</h3>
                      <TelegramStatus creator={creator} />
                    </div>
                    <TelegramLink connected={!!creator.telegram} onMint={() => api.mintTelegramLink(creator.uid)} />
                    <p className="text-xs text-muted">
                      Timezone: <span className="text-foreground">{creator.defaultTimezone ? timezoneLabel(creator.defaultTimezone) : 'Not detected yet'}</span>.{' '}
                      {creator.defaultTimezone
                        ? 'Read from their device. Due dates are judged against it.'
                        : 'Read from their device the first time they sign in.'}
                    </p>
                  </section>
                )}

                <SubAccounts creator={creator} api={api} />
              </Drawer.Body>

              <Drawer.Footer className="justify-between">
                <CreatorMenu creator={creator} inDrawer onAction={onAction}>
                  <Button variant="ghost" size="sm" isDisabled={api.busy || saving}>
                    Actions <ChevronDown className="size-3.5" aria-hidden />
                  </Button>
                </CreatorMenu>
                <div className="flex gap-3">
                  {dirty && (
                    <Button variant="tertiary" isDisabled={saving} onPress={() => { setDraft(stored); setErrors({}); }}>Cancel</Button>
                  )}
                  <Button type="submit" form="creator-details" isDisabled={!dirty} isPending={saving}>Save changes</Button>
                </div>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved changes?"
        body={`Your edits to ${creator.stageName} have not been saved.`}
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={onClose}
      />
    </>
  );
}
