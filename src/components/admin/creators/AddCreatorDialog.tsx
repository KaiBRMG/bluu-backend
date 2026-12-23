'use client';

import { useState } from 'react';
import { Button, Checkbox, Modal, toast } from '@heroui/react';
import { writeError, type AdminCreators } from '@/hooks/useAdminCreators';
import { CreatorFields, draftOf, toInput, validateDraft, type DraftErrors } from './CreatorFields';
import { TelegramLink } from './TelegramLink';

/**
 * Adds a creator, then turns into the hand-over of their Telegram link.
 * Mounted only while open, so each one starts empty.
 */
export function AddCreatorDialog({ api, onClose }: {
  api: Pick<AdminCreators, 'create' | 'uploadPhoto' | 'mintTelegramLink' | 'refresh'>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(null));
  const [isAiCreator, setIsAiCreator] = useState(false);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ uid: string; name: string; url: string | null } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validateDraft(isAiCreator ? { ...draft, driveLink: '' } : draft);
    setErrors(found);
    if (saving || Object.keys(found).length > 0) return;

    setSaving(true);
    const input = toInput(draft);
    const name = input.stageName;
    let uid: string;
    try {
      uid = await api.create({ ...input, driveLink: isAiCreator ? '' : input.driveLink, isAiCreator });
    } catch (err) {
      toast.danger(writeError(err, 'Could not add the creator'));
      setSaving(false);
      return;
    }

    // The account exists from here on, so a failed photo or link must not read
    // as a failed add: they would be added a second time.
    if (draft.photo) {
      await api.uploadPhoto(uid, draft.photo).catch(() => {
        toast.warning(`${name} added, but the photo did not upload`, { description: 'Open the creator to try the photo again.' });
      });
    }
    void api.refresh();
    if (isAiCreator) {
      toast.success(`${name} added as an AI creator`, { description: 'Their OnlyMonster sales import once the account is mapped.' });
      onClose();
      return;
    }
    // If this fails, the link's own button is there to try again.
    const url = await api.mintTelegramLink(uid).catch(() => null);
    setCreated({ uid, name, url });
    setSaving(false);
  };

  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open && !saving) onClose(); }} isDismissable={!saving}>
      <Modal.Container scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          {created ? (
            <>
              <Modal.Header>
                <Modal.Heading>{created.name} added</Modal.Heading>
                <p className="text-sm text-muted">Send them this link. Opening it in Telegram connects their account and signs them in.</p>
              </Modal.Header>
              <Modal.Body className="text-foreground">
                <TelegramLink connected={false} initialUrl={created.url} onMint={() => api.mintTelegramLink(created.uid)} />
              </Modal.Body>
              <Modal.Footer><Button onPress={onClose}>Done</Button></Modal.Footer>
            </>
          ) : (
            <form onSubmit={e => void submit(e)} noValidate className="contents">
              <Modal.Header>
                <Modal.Heading>Add creator</Modal.Heading>
                <p className="text-sm text-muted">
                  {isAiCreator
                    ? 'An account chat agents work with no real creator behind it. It only exists so its sales import.'
                    : 'Creates their portal account. They sign in through Telegram once you send them a link.'}
                </p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4 text-foreground">
                <CreatorFields
                  draft={draft} onChange={next => setDraft(prev => ({ ...prev, ...next }))} errors={errors}
                  hideDrive={isAiCreator} isDisabled={saving} autoFocus
                />
                <Checkbox variant="secondary" isSelected={isAiCreator} onChange={setIsAiCreator} isDisabled={saving}>
                  <Checkbox.Content className="items-start">
                    <Checkbox.Control className="mt-0.5"><Checkbox.Indicator /></Checkbox.Control>
                    <span>
                      <span className="block text-sm font-medium">AI creator</span>
                      <span className="block text-xs text-muted">
                        No Telegram sign-in, custom requests, campaigns or content plans. Used only to import sales.
                        This cannot be changed later.
                      </span>
                    </span>
                  </Checkbox.Content>
                </Checkbox>
              </Modal.Body>
              <Modal.Footer>
                <Button variant="tertiary" onPress={onClose} isDisabled={saving}>Cancel</Button>
                <Button type="submit" isPending={saving}>{isAiCreator ? 'Add AI creator' : 'Add creator'}</Button>
              </Modal.Footer>
            </form>
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
