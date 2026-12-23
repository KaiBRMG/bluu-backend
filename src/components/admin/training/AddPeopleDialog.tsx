'use client';

import { useState } from 'react';
import { Button, Label, Modal, TextArea, TextField, toast } from '@heroui/react';
import { UserPlus } from 'lucide-react';
import type { AddPeopleResult } from '@/hooks/useTrainingAdmin';
import { splitEmails } from '@/lib/training/emails';

export default function AddPeopleDialog({ onAdd }: { onAdd: (emails: string) => Promise<AddPeopleResult> }) {
  const [open, setOpen] = useState(false);
  const [emails, setEmails] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { valid, invalid } = splitEmails(emails);
  const count = valid.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { added, invited, held } = await onAdd(emails);
      if (added === 0) {
        toast.success('Everyone was already on the module');
      } else {
        const people = `${added} ${added === 1 ? 'person' : 'people'}`;
        if (held > 0) toast.success(`Added ${people}. No invitation emailed — switch the module on, then tell them`);
        else if (invited > 0) toast.success(`Added ${people}. ${invited === 1 ? 'Invitation' : 'Invitations'} emailed`);
        else toast.success(`Restored ${people}`);
      }
      setEmails('');
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add them');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onPress={() => setOpen(true)}>
        <UserPlus className="size-4" />
        Add people
      </Button>
      <Modal>
        <Modal.Backdrop
          isOpen={open}
          onOpenChange={(next) => {
            if (saving) return;
            if (!next) setError('');
            setOpen(next);
          }}
        >
          <Modal.Container size="sm">
            <Modal.Dialog>
              <form onSubmit={submit} className="flex flex-col gap-4">
                <Modal.Header>
                  <Modal.Heading>Add people</Modal.Heading>
                  <p className="text-sm text-muted">New people are emailed an invitation with the training link when the module is on.</p>
                </Modal.Header>
                <Modal.Body className="flex flex-col gap-2">
                  <TextField fullWidth autoFocus value={emails} onChange={setEmails} isRequired>
                    <Label>Emails</Label>
                    <TextArea rows={5} placeholder="One per line, or paste a list" />
                  </TextField>
                  <p className="text-xs text-muted tabular-nums">
                    {count} {count === 1 ? 'person' : 'people'}
                    {invalid.length > 0 && (
                      <span className="text-danger-soft-foreground">
                        {' '}· not an email: {invalid.slice(0, 3).join(', ')}
                        {invalid.length > 3 ? ` +${invalid.length - 3} more` : ''}
                      </span>
                    )}
                  </p>
                  {error && (
                    <p role="alert" className="text-sm text-danger-soft-foreground">
                      {error}
                    </p>
                  )}
                </Modal.Body>
                <Modal.Footer>
                  <Button variant="tertiary" onPress={() => setOpen(false)} isDisabled={saving}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" isDisabled={count === 0 || invalid.length > 0} isPending={saving}>
                    {count > 0 ? `Add ${count} ${count === 1 ? 'person' : 'people'}` : 'Add'}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
