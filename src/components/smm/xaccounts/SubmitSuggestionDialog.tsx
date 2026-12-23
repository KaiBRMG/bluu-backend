'use client';

import { useState } from 'react';
import { Button, Input, Label, Modal, TextField, toast } from '@heroui/react';
import { useSmmSuggestions } from '@/hooks/useSmmSuggestions';
import { accountHandle, extractAccountHandle } from '@/lib/smm/linkUtils';
import type { SmmAccount } from '@/types/firestore';

/**
 * "Submit Page Suggestion" — an SMM nominating an account worth copying viral
 * posts from. Only the link is asked for; the submitter, the timestamp and the
 * account handle are all derived server-side.
 *
 * `accounts` is the viral list the page already holds, used only to name an
 * already-listed page before the request is sent (zero extra reads). It covers
 * active accounts only — `POST /api/smm/suggestions` re-checks and is the gate.
 */
export function SubmitSuggestionDialog({
  open,
  onOpenChange,
  accounts = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts?: SmmAccount[];
}) {
  const { submitSuggestion } = useSmmSuggestions();
  const [accountLink, setAccountLink] = useState('');
  const [saving, setSaving] = useState(false);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setAccountLink('');
  }

  const handle = extractAccountHandle(accountLink);
  const alreadyViral = !!handle && accounts.some(
    (a) => accountHandle(a).toLowerCase() === handle.toLowerCase(),
  );

  const submit = async () => {
    setSaving(true);
    try {
      await submitSuggestion(accountLink.trim());
      toast.success('Suggestion submitted for review');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to submit suggestion');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!saving}>
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Submit page suggestion</Modal.Heading>
            <p className="text-sm text-muted">
              Suggest an account for the viral list. An admin reviews it before it appears here.
            </p>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-1.5">
            <TextField fullWidth autoFocus variant="secondary" value={accountLink} onChange={setAccountLink}>
              <Label>Account link</Label>
              <Input placeholder="https://x.com/example" />
            </TextField>
            {accountLink.trim() && !handle && (
              <p className="text-xs text-danger-soft-foreground">Enter a valid X/Twitter account link.</p>
            )}
            {handle && !alreadyViral && (
              <p className="text-xs text-muted">Account: @{handle}</p>
            )}
            {alreadyViral && (
              <p className="text-xs text-danger-soft-foreground">This account is already a Viral Account.</p>
            )}
          </Modal.Body>

          <Modal.Footer>
            <Button variant="tertiary" onPress={() => onOpenChange(false)} isDisabled={saving}>Cancel</Button>
            <Button onPress={submit} isPending={saving} isDisabled={!handle || alreadyViral}>Submit</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
