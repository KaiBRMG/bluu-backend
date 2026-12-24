'use client';

import { useState } from 'react';
import { Button, Description, Input, Label, Modal, TextArea, TextField, toast } from '@heroui/react';
import { PersonPicker } from '@/components/people/PersonPicker';
import { TokenPicker } from '@/components/pickers/TokenPicker';
import { TYPE_OPTIONS, UNASSIGNED, UNASSIGNED_OPTION } from '@/components/smm/shared/accountOptions';
import { OptionSelect } from '@/components/filters/OptionSelect';
import { extractAccountHandle } from '@/lib/smm/linkUtils';
import { TierField, ViralAccountField, tierError } from '@/components/smm/shared/TierField';
import { SMM_NETWORKS } from '@/types/firestore';
import type { SmmTier } from '@/types/firestore';
import type { SmmAccountPayload } from '@/hooks/useSmmAccounts';
import type { SmmUser } from '@/hooks/useSmmUsers';

export function AddAccountDialog({
  open,
  onOpenChange,
  users,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: SmmUser[];
  onCreate: (payload: SmmAccountPayload) => Promise<void>;
}) {
  const [accountName, setAccountName] = useState('');
  const [accountLink, setAccountLink] = useState('');
  const [type, setType] = useState<string[]>([]);
  const [network, setNetwork] = useState<string>('Other');
  const [tier, setTier] = useState<SmmTier | null>(null);
  const [isViralBonus, setIsViralBonus] = useState(false);
  const [assigned, setAssigned] = useState(UNASSIGNED);
  const [driveLink, setDriveLink] = useState('');
  const [comments, setComments] = useState('');
  const [saving, setSaving] = useState(false);
  // Once the admin edits the name themselves the link stops driving it — the
  // handle is a convenience, never an override of a deliberate name.
  const [nameTouched, setNameTouched] = useState(false);

  // A blank form on each opening.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
    setNameTouched(false);
    setAccountName('');
    setAccountLink('');
    setType([]);
    setNetwork('Other');
    setTier(null);
    setIsViralBonus(false);
    setAssigned(UNASSIGNED);
    setDriveLink('');
    setComments('');
    }
  }

  // The name IS the handle in the link, so pasting the link fills it in. Kept
  // in sync while the field is untouched (clearing the name re-arms it), since
  // the handle is what `findAccountByHandle` matches on — a name that doesn't
  // match the link is what makes an account unfindable from a post link.
  const handleLinkChange = (value: string) => {
    setAccountLink(value);
    if (!nameTouched) setAccountName(extractAccountHandle(value));
  };

  const handleNameChange = (value: string) => {
    setAccountName(value);
    setNameTouched(value.trim() !== '');
  };

  const handleCreate = async () => {
    setSaving(true);
    try {
      await onCreate({
        accountName,
        accountLink,
        type,
        network,
        tier,
        isViralBonus,
        assigned: assigned === UNASSIGNED ? null : assigned,
        driveLink,
        comments,
        status: 'active',
      });
      toast.success('Account created');
      onOpenChange(false);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Failed to create account');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange} isDismissable={!saving}>
      <Modal.Container size="lg" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Add account</Modal.Heading>
            <p className="text-sm text-muted">Register a new Twitter/X account in the database.</p>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-3">
            {/* Link first: it fills the name in, so asking for it first is the
                order the admin actually works in. */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField fullWidth autoFocus isRequired variant="secondary" value={accountLink} onChange={handleLinkChange}>
                <Label>Account link</Label>
                <Input placeholder="https://x.com/..." />
              </TextField>
              <TextField fullWidth isRequired variant="secondary" value={accountName} onChange={handleNameChange}>
                <Label>Account name</Label>
                <Input />
                <Description>Taken from the link — change it if it’s wrong.</Description>
              </TextField>
            </div>
            <TokenPicker label="Type" showLabel variant="secondary" options={TYPE_OPTIONS} value={type} onChange={setType} placeholder="Select types" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <OptionSelect label="Network" value={network} options={SMM_NETWORKS.map(n => ({ value: n, label: n }))} onChange={setNetwork} />
              <TierField type={type} tier={tier} onChange={setTier} />
            </div>
            <PersonPicker
              label="Assigned"
              showLabel
              selectionMode="single"
              variant="secondary"
              isClearable={false}
              value={assigned}
              extras={UNASSIGNED_OPTION}
              people={users}
              onChange={uid => setAssigned(uid ?? UNASSIGNED)}
            />
            <TextField fullWidth variant="secondary" value={driveLink} onChange={setDriveLink}>
              <Label>Drive link</Label>
              <Input />
            </TextField>
            <ViralAccountField value={isViralBonus} onChange={setIsViralBonus} />
            <TextField fullWidth variant="secondary" value={comments} onChange={setComments}>
              <Label>Comments</Label>
              <TextArea rows={2} />
            </TextField>
          </Modal.Body>

          <Modal.Footer>
            <Button variant="tertiary" onPress={() => onOpenChange(false)} isDisabled={saving}>Cancel</Button>
            <Button
              onPress={handleCreate}
              isPending={saving}
              isDisabled={!accountName.trim() || !accountLink.trim() || !!tierError(type, tier)}
            >
              Create account
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
