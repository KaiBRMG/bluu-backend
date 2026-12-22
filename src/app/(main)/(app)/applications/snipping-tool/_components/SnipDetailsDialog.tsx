'use client';

import { useState } from 'react';
import { Button, Description, Input, Label, Modal, TextArea, TextField, toast } from '@heroui/react';
import {
  SNIP_DESCRIPTION_MAX,
  SNIP_TITLE_MAX,
  normaliseSnipDescription,
  normaliseSnipTitle,
} from '@/lib/snips';
import type { SnipRow } from '@/types/snips';

/**
 * Name a snip the user already has.
 *
 * **A Modal, not an inline field on the card.** The card is a grid cell with no
 * room for a two-field form without reflowing the row its neighbours sit in,
 * and a description is a paragraph — an inline text area would push every card
 * below it down the page while the user typed.
 *
 * It is deliberately **not** a save-on-change surface like the settings
 * popover. These are two fields edited together and then done with, so an
 * explicit Save is the honest shape; the popover's toggles arm native surfaces
 * and have to take effect the instant they are flipped, which is a different
 * problem.
 */
export function SnipDetailsDialog({
  snip,
  isOpen,
  onClose,
  onSave,
}: {
  /** The row being edited. Kept after closing, so the exit animation still
   *  shows it. */
  snip: SnipRow | null;
  isOpen: boolean;
  onClose: () => void;
  /** Resolves with the server's row, which is the authority on what was
   *  stored — the normalisers here and on the route must agree, and when they
   *  disagree it is the route that is right. */
  onSave: (snip: SnipRow, values: { title: string; description: string }) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  return (
    <Modal.Backdrop isOpen={isOpen && snip !== null} onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          {/* Keyed by the row, so every open starts from what is stored —
              no effect re-seeding a draft from a prop. (The modal unmounts
              its content when closed, so re-opening the same row starts
              fresh too.) */}
          {snip && (
            <DetailsForm
              key={snip.id}
              snip={snip}
              saving={saving}
              onCancel={onClose}
              onSubmit={async values => {
                setSaving(true);
                try {
                  await onSave(snip, values);
                  onClose();
                } catch (error) {
                  toast.danger(error instanceof Error ? error.message : 'Could not save those details');
                } finally {
                  setSaving(false);
                }
              }}
            />
          )}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function DetailsForm({
  snip,
  saving,
  onCancel,
  onSubmit,
}: {
  snip: SnipRow;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (values: { title: string; description: string }) => void;
}) {
  const [title, setTitle] = useState(snip.title ?? '');
  const [description, setDescription] = useState(snip.description ?? '');

  // Compared through the normalisers, so trailing whitespace or a title of
  // spaces is not a change — Save would otherwise be enabled on an edit that
  // the server is going to discard.
  const dirty =
    normaliseSnipTitle(title) !== (snip.title ?? null) ||
    normaliseSnipDescription(description) !== (snip.description ?? null);

  return (
    <form
      className="contents"
      onSubmit={event => {
        event.preventDefault();
        if (!saving && dirty) onSubmit({ title, description });
      }}
    >
      <Modal.Header>
        <Modal.Heading>Snip details</Modal.Heading>
        {/* Says where the text ENDS UP, which is the fact that changes what
            someone writes. A field whose contents turn out to be public is the
            kind of surprise that has to be prevented at the point of typing,
            not explained afterwards. */}
        <p className="text-sm text-muted">
          Both are shown to anyone you send the link to, above the{' '}
          {snip.kind === 'video' ? 'recording' : 'screenshot'}.
        </p>
      </Modal.Header>

      <Modal.Body className="flex flex-col gap-4">
        <TextField value={title} onChange={setTitle} maxLength={SNIP_TITLE_MAX} autoFocus>
          <Label>Title</Label>
          <Input placeholder="Checkout crash on step 3" />
          {/* `maxLength` stops the typing silently, so the field says so
              before it happens. The counter appears only once it is worth
              watching — a counter on an empty field is a constraint announced
              before it is relevant. */}
          {title.length > SNIP_TITLE_MAX - 20 && (
            <Description className="tabular-nums">{SNIP_TITLE_MAX - title.length} characters left</Description>
          )}
        </TextField>

        <TextField value={description} onChange={setDescription} maxLength={SNIP_DESCRIPTION_MAX}>
          <Label>Description</Label>
          <TextArea rows={4} placeholder="What the recipient should look at, or what you tried." />
          {description.length > SNIP_DESCRIPTION_MAX - 80 && (
            <Description className="tabular-nums">
              {SNIP_DESCRIPTION_MAX - description.length} characters left
            </Description>
          )}
        </TextField>
      </Modal.Body>

      <Modal.Footer>
        <Button variant="tertiary" isDisabled={saving} onPress={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={saving} isDisabled={!dirty}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </Modal.Footer>
    </form>
  );
}
