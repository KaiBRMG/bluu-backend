'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
  toast.error(title, { description: err instanceof Error && err.message ? err.message : 'Please try again.' });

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
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="dark sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{restoring ? `Restore access for ${name}` : 'Change end date'}</DialogTitle>
          <DialogDescription>
            {restoring
              ? 'They can sign in again as soon as you save. Without an end date, access stays until you revoke it.'
              : 'Without an end date, access stays until you revoke it.'}
          </DialogDescription>
        </DialogHeader>
        <EndDateField id="end-date" value={day} onChange={setDay} timezone={timezone} disabled={saving} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : restoring ? 'Restore access' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="dark sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Convert {name} to an employee</DialogTitle>
          <DialogDescription>
            They keep their pages, join a group and go through full onboarding. Any end date is removed.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={convert} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="convert-first">First name</Label>
              <Input
                id="convert-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                autoComplete="off"
                maxLength={100}
                disabled={saving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="convert-last">Last name</Label>
              <Input
                id="convert-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                autoComplete="off"
                maxLength={100}
                disabled={saving}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="convert-group">User group</Label>
            <Select value={groupId} onValueChange={setGroupId} disabled={saving}>
              <SelectTrigger id="convert-group" className="w-full">
                <SelectValue placeholder="Choose a group" />
              </SelectTrigger>
              <SelectContent className="dark">
                {groups
                  .filter((g) => g.id !== 'unassigned')
                  .map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || saving}>
              {saving ? 'Converting…' : 'Convert to employee'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
