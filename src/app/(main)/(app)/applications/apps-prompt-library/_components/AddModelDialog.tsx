'use client';

import { useState } from 'react';
import { Button, FieldError, Input, Label, Modal, TextField, toast } from '@heroui/react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';
import { toModelId } from '@/types/promptLibrary';
import { focusField } from '../_lib/focusField';

/**
 * Coins a new model type.
 *
 * Nothing else is asked for. The id is derived from the name, and the icon is
 * resolved at render time from that id — dropping
 * `public/prompt-library-llm-logos/<id>.png` into the repo is the whole of
 * "adding the logo", with no second form and no upload path to secure.
 */
export function AddModelDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Add a model type</Modal.Heading>
          </Modal.Header>
          {/* The overlay unmounts its content when closed, so each open starts clean. */}
          <AddModelForm onOpenChange={onOpenChange} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function AddModelForm({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { models, addLabels } = usePromptLibrary();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const id = toModelId(name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (!name.trim()) {
      setError('Give the model a name.');
      focusField('model-name');
      return;
    }
    if (!id) {
      setError('The name needs at least one letter or number.');
      return;
    }
    if (models.some(m => m.id === id)) {
      setError(`“${models.find(m => m.id === id)?.name}” already exists.`);
      return;
    }

    setSaving(true);
    try {
      await addLabels({ models: [{ id, name: name.trim() }] });
      toast.success(`${name.trim()} added`);
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to add the model');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="contents">
      <Modal.Body className="p-1">
        <TextField
          id="model-name"
          fullWidth
          isRequired
          autoFocus
          validationBehavior="aria"
          isInvalid={!!error}
          value={name}
          maxLength={48}
          onChange={value => {
            setName(value);
            if (error) setError(undefined);
          }}
        >
          <Label>Model name</Label>
          <Input placeholder="Midjourney" />
          <FieldError>{error}</FieldError>
        </TextField>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="tertiary" onPress={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={saving}>
          {saving ? 'Adding…' : 'Add model'}
        </Button>
      </Modal.Footer>
    </form>
  );
}
