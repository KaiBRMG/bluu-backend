'use client';

import { useState } from 'react';
import { Button, Input, Label, ListBox, Modal, Select, TextField, toast } from '@heroui/react';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import type { AccessChange, AdminFullUser, AdminGroup } from '@/hooks/useAdminUsers';
import { dateLikeToMs, isAccessBlocked, isAccessExpired } from '@/lib/userAccess';
import { toLocalDateStr } from '@/lib/utils/timezone';
import { EndDateField } from './FreelancerFields';

interface DialogProps {
  user: AdminFullUser;
  name: string;
  onClose: () => void;
  onChangeAccess: (uid: string, change: AccessChange) => Promise<void>;
}

const failure = (title: string, err: unknown) =>
  toast.danger(title, { description: err instanceof Error && err.message ? err.message : 'Please try again.' });

/**
 * Changes a freelancer's end date — or, for someone who is out, restores them
 * with a new one. One dialog, because a passed date is the reason most of them
 * are out. Mount it to open it.
 */
export function EndDateDialog({ user, name, onClose, onChangeAccess }: DialogProps) {
  const { timezone } = useViewerTimezone();
  const restoring = isAccessBlocked(user);
  const [day, setDay] = useState(() => {
    const ms = dateLikeToMs(user.accessExpiresAt);
    return ms === null || isAccessExpired(user) ? '' : toLocalDateStr(ms, timezone);
  });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onChangeAccess(user.uid, { action: 'set-end-date', endDay: day || null, timezone, restore: restoring });
      toast.success(restoring ? `Access restored for ${name}` : 'End date saved');
      onClose();
    } catch (err) {
      failure(restoring ? 'Could not restore access' : 'Could not save the end date', err);
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && !saving && onClose()} isDismissable={!saving}>
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>{restoring ? `Restore access for ${name}` : 'Change end date'}</Modal.Heading>
            <p className="text-sm text-muted">
              {restoring
                ? 'They can sign in again as soon as you save. Without an end date, access stays until you revoke it.'
                : 'Without an end date, access stays until you revoke it.'}
            </p>
          </Modal.Header>
          <Modal.Body className="text-foreground">
            <EndDateField id="end-date" value={day} onChange={setDay} timezone={timezone} disabled={saving} />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onClose} isDisabled={saving}>
              Cancel
            </Button>
            <Button onPress={() => void save()} isPending={saving}>
              {saving ? 'Saving…' : restoring ? 'Restore access' : 'Save'}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** Freelancer → employee. Asks for what employee onboarding never collects. */
export function ConvertDialog({ user, name, groups, onClose, onChangeAccess }: DialogProps & { groups: AdminGroup[] }) {
  const [firstName, setFirstName] = useState(user.firstName || '');
  const [lastName, setLastName] = useState(user.lastName || '');
  const [groupId, setGroupId] = useState('');
  const [saving, setSaving] = useState(false);
  const ready = !!firstName.trim() && !!lastName.trim() && !!groupId;

  const convert = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      await onChangeAccess(user.uid, {
        action: 'convert',
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        groupId,
      });
      toast.success(`${firstName.trim()} is now an employee`, {
        description: 'They’ll be asked to finish full onboarding the next time they’re clocked out.',
      });
      onClose();
    } catch (err) {
      failure('Could not convert to employee', err);
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && !saving && onClose()} isDismissable={!saving}>
      <Modal.Container size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>Convert {name} to an employee</Modal.Heading>
            <p className="text-sm text-muted">
              They keep their pages, join a group and go through full onboarding. Any end date is removed.
            </p>
          </Modal.Header>
          <form onSubmit={convert} className="contents">
            <Modal.Body className="space-y-4 text-foreground">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextField variant="secondary" value={firstName} onChange={setFirstName} maxLength={100} isDisabled={saving}>
                  <Label>First name</Label>
                  <Input autoComplete="off" />
                </TextField>
                <TextField variant="secondary" value={lastName} onChange={setLastName} maxLength={100} isDisabled={saving}>
                  <Label>Last name</Label>
                  <Input autoComplete="off" />
                </TextField>
              </div>
              <Select
                variant="secondary"
                value={groupId || null}
                onChange={(key) => setGroupId(String(key ?? ''))}
                isDisabled={saving}
                placeholder="Choose a group"
              >
                <Label>User group</Label>
                <Select.Trigger>
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    {groups
                      .filter((g) => g.id !== 'unassigned')
                      .map((g) => (
                        <ListBox.Item key={g.id} id={g.id} textValue={g.name}>
                          {g.name}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" onPress={onClose} isDisabled={saving}>
                Cancel
              </Button>
              <Button type="submit" isDisabled={!ready} isPending={saving}>
                {saving ? 'Converting…' : 'Convert to employee'}
              </Button>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
