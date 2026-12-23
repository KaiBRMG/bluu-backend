'use client';

import { useMemo, useState } from 'react';
import { Button, Modal, toast } from '@heroui/react';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import type { GoLoginProfile } from '@/lib/gologin/types';
import { useManagedFolders } from '../_lib/useManagedFolders';
import FolderChecklist from './FolderChecklist';

/**
 * Add to folder, from a row's menu. It opens with the profile's folders already
 * ticked, so it both adds and removes. Only user-facing folders are offered;
 * Bluu's per-person folders decide who can *see* a profile, which is Sharing's job.
 *
 * One `PUT` to the folders route, gated on the folder capability alone.
 * Mount it keyed by profile, only while open.
 */
export default function AddToFolderDialog({ profile, onClose, onSaved }: {
  profile: GoLoginProfile;
  onClose: () => void;
  /** The profile's user-facing folder names after the change. */
  onSaved: (profileId: string, folderNames: string[]) => void;
}) {
  const authFetch = useAuthFetch();
  const folders = useManagedFolders(true);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);

  /** What the profile is in now, by id, from the folder tree. */
  const initial = useMemo(
    () => new Set(folders.folders.filter((f) => f.profileIds.includes(profile.id)).map((f) => f.id)),
    [folders.folders, profile.id],
  );
  // The selection is the reader's edits over `initial`; until they touch a box it
  // simply *is* `initial`, so a late folder list needs no effect.
  const selected = picked ?? initial;
  const changed = selected.size !== initial.size || [...selected].some((id) => !initial.has(id));

  const save = async () => {
    if (!changed || saving) return;
    setSaving(true);
    try {
      const result: { folders: string[] } = await authFetch('/api/gologin/manage/folders', {
        method: 'PUT',
        body: JSON.stringify({ profileId: profile.id, folderIds: [...selected] }),
      });
      onSaved(profile.id, result.folders);
      toast.success('Folders updated', { description: profile.name || 'Untitled profile' });
      onClose();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not update the folders.');
      // Some changes may have landed before the failure; re-read the truth.
      void folders.reload(true);
      setPicked(null);
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop isOpen isKeyboardDismissDisabled={saving} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header className="gap-1 pr-10">
            <Modal.Heading className="[overflow-wrap:anywhere]">Folders for {profile.name || 'this profile'}</Modal.Heading>
            <p className="text-sm text-muted">A profile can sit in several folders at once.</p>
          </Modal.Header>
          <Modal.Body className="mt-4">
            <FolderChecklist
              folders={folders.folders}
              loading={folders.loading}
              error={folders.error}
              onRetry={() => void folders.retry()}
              selected={selected}
              initial={initial}
              disabled={saving}
              onChange={setPicked}
            />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onClose} isDisabled={saving}>Cancel</Button>
            <Button onPress={() => void save()} isDisabled={!changed} isPending={saving}>Save</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
