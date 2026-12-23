'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, Plus, Trash2, Users } from 'lucide-react';
import { Button, Checkbox, Description, Input, Modal, Skeleton, Spinner, TextField, toast } from '@heroui/react';
import { Button as RowButton } from 'react-aria-components';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { namesSentence } from '@/lib/gologin/types';
import { undoToast } from '@/lib/undoToast';
import { plural, type ManagedFolder } from '../_lib/manage';
import { useManagedFolders, type FolderProfile } from '../_lib/useManagedFolders';
import OsIcon from './OsIcon';
import SearchInput from './SearchInput';

/**
 * Edit Folders — create and delete the workspace's folders, and decide what is
 * in each.
 *
 * Same two-pane shape the old Profile access tab had, pointed at folders
 * instead of people: pick a folder on the left, toggle profiles on the right.
 * One folder at a time is deliberate — every toggle writes to the folder named
 * in the pane header, and a multi-folder selection would make "what did that
 * click just change?" a question.
 *
 * **There is no rename.** GoLogin has no endpoint for it, and an emulated one
 * is four non-atomic writes that can leave two folders behind (decided
 * 2026-09-30). The dialog says so rather than leaving the reader to hunt for a
 * control that is not there.
 *
 * Folders here are the workspace's own. Bluu's per-person folders are never
 * listed: they decide who can see what, which is the Sharing dialog's job.
 *
 * Mount it only while open.
 */
export default function EditFoldersDialog({ onClose, onChanged }: {
  onClose: () => void;
  /** Folder membership changed: the list behind should re-read its chips. */
  onChanged: () => void;
}) {
  const authFetch = useAuthFetch();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<ManagedFolder | null>(null);
  const [deleting, setDeleting] = useState(false);
  const dirtyRef = useRef(false);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const { folders, setFolders, profiles: allProfiles, truncated, loading, error, reload, retry } =
    useManagedFolders(true, { withProfiles: true });

  // Derived, never corrected in an effect — the selected folder can be deleted.
  const selected = folders.find((f) => f.id === selectedId) ?? folders[0] ?? null;
  const members = useMemo(() => new Set(selected?.profileIds ?? []), [selected]);

  /**
   * Members first — but the order is **fixed when the folder or the search
   * changes, never by a toggle**. Re-sorting on every click moved the row just
   * clicked out from under the cursor, so a quick second click toggled a
   * different profile. The snapshot is adjusted during render against a key,
   * not in an effect (`react-hooks/set-state-in-effect`).
   */
  const orderKey = `${selected?.id ?? ''}\u0000${query}\u0000${allProfiles.length}`;
  const [order, setOrder] = useState<{ key: string; firstIds: ReadonlySet<string> } | null>(null);
  if (order?.key !== orderKey) setOrder({ key: orderKey, firstIds: members });
  const firstIds = order?.key === orderKey ? order.firstIds : members;

  const profiles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = needle ? allProfiles.filter((p) => p.name.toLowerCase().includes(needle)) : allProfiles;
    return [...matches].sort((a, b) => {
      const diff = Number(firstIds.has(b.id)) - Number(firstIds.has(a.id));
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  }, [allProfiles, query, firstIds]);

  const close = () => {
    if (dirtyRef.current) onChanged();
    onClose();
  };

  const create = async () => {
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const result: { folder: ManagedFolder } = await authFetch('/api/gologin/manage/folders', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      setFolders((prev) => [...prev, result.folder].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedId(result.folder.id);
      setNewName('');
      dirtyRef.current = true;
      toast.success(`Created ${result.folder.name}.`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not create the folder.');
    } finally {
      if (aliveRef.current) setCreating(false);
    }
  };

  const remove = async (folder: ManagedFolder) => {
    setDeleting(true);
    try {
      const result: { unsharedFrom: number } = await authFetch(
        `/api/gologin/manage/folders?id=${encodeURIComponent(folder.id)}`,
        { method: 'DELETE' },
      );
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      dirtyRef.current = true;
      toast.success(
        result.unsharedFrom
          ? `Deleted ${folder.name}. It is no longer shared with ${plural(result.unsharedFrom, 'person', 'people')}.`
          : `Deleted ${folder.name}.`,
      );
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not delete the folder.');
    } finally {
      if (aliveRef.current) {
        setDeleting(false);
        setConfirmDelete(null);
      }
    }
  };

  /**
   * One profile in or out of a folder — optimistic, rolled back by re-reading.
   *
   * When the folder is shared, this is a grant or a revoke for everyone it is
   * shared with, so it is announced like one: a toast naming who gained (or
   * lost) the profile, with an **Undo** — the same safety the Sharing dialog
   * gives the same act. An unshared folder is only a label; its toggles stay
   * silent, because a toast per click there would only train people to ignore
   * the ones that matter.
   */
  const setMembership = async (
    profile: FolderProfile,
    folder: ManagedFolder,
    action: 'add' | 'remove',
    { undoable = true } = {},
  ) => {
    if (pending.has(profile.id)) return;
    const folderId = folder.id;
    setPending((prev) => new Set(prev).add(profile.id));
    setFolders((prev) =>
      prev.map((f) =>
        f.id !== folderId
          ? f
          : {
              ...f,
              profileIds:
                action === 'add' ? [...f.profileIds, profile.id] : f.profileIds.filter((id) => id !== profile.id),
            },
      ),
    );
    try {
      await authFetch('/api/gologin/manage/folders', {
        method: 'PATCH',
        body: JSON.stringify({ folderId, profileIds: [profile.id], action }),
      });
      dirtyRef.current = true;
      const people = folder.sharedWith ?? [];
      if (people.length) {
        const name = profile.name || 'the profile';
        const message =
          action === 'add'
            ? `${namesSentence(people)} can now open ${name}.`
            : `${namesSentence(people)} can no longer open ${name} through ${folder.name}.`;
        if (undoable) {
          undoToast(
            message,
            () => void setMembership(profile, folder, action === 'add' ? 'remove' : 'add', { undoable: false }),
            { success: true, timeout: 8_000 },
          );
        } else {
          toast.success(message);
        }
      }
    } catch (err) {
      // Re-read rather than invert: after a failed write the truth is GoLogin's.
      toast.danger(err instanceof Error ? err.message : 'That change did not save.');
      // Folders only — the profile list does not change when membership does.
      void reload(true);
    } finally {
      if (aliveRef.current) {
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(profile.id);
          return next;
        });
      }
    }
  };

  return (
    <>
      <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) close(); }}>
        <Modal.Container scroll="inside">
          <Modal.Dialog className="h-[min(80vh,720px)] w-4xl max-w-full">
            <Modal.CloseTrigger />
            <Modal.Header className="gap-1 pr-10">
              <Modal.Heading>Folders</Modal.Heading>
              <p className="text-sm text-muted">
                Create and delete folders, and choose which profiles each holds. To rename a folder, use
                GoLogin&rsquo;s own app: GoLogin offers no way to do it from here.
              </p>
            </Modal.Header>
            <Modal.Body className="mt-5 flex flex-col overflow-hidden">
              {error ? (
                <LoadError message={error} onRetry={retry} />
              ) : loading ? (
                <div className="grid grid-cols-[15rem_minmax(0,1fr)] gap-10" role="status" aria-label="Loading folders">
                  {[0, 1].map((column) => (
                    <div key={column} className="flex flex-col gap-4">
                      <Skeleton className="h-9 w-full rounded-xl" />
                      {['w-28', 'w-36', 'w-24', 'w-32'].map((w) => <Skeleton key={w} className={`h-4 ${w} rounded-md`} />)}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)]">
                  <div className="flex min-h-0 flex-col gap-3 border-r border-separator pr-5">
                    <form
                      className="flex shrink-0 gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void create();
                      }}
                    >
                      <TextField fullWidth variant="secondary" aria-label="New folder name" value={newName} onChange={setNewName} maxLength={60} isDisabled={creating}>
                        <Input placeholder="New folder name" />
                      </TextField>
                      <Button type="submit" isIconOnly aria-label="Create folder" isDisabled={!newName.trim()} isPending={creating}>
                        <Plus className="size-4" aria-hidden />
                      </Button>
                    </form>
                    <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-[3px]">
                      {folders.length === 0 && <li className="text-muted">No folders yet. Name one above.</li>}
                      {folders.map((folder) => {
                        const active = selected?.id === folder.id;
                        return (
                          <li key={folder.id} className={`flex items-center rounded-xl pr-1 ${active ? 'bg-default' : 'hover:bg-default'}`}>
                            <RowButton
                              onPress={() => setSelectedId(folder.id)}
                              aria-current={active || undefined}
                              className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-focus"
                            >
                              <span className="truncate font-medium">{folder.name}</span>
                              <span className="shrink-0 text-xs tabular-nums text-muted">
                                {folder.profileIds.length}<span className="sr-only"> profiles</span>
                              </span>
                            </RowButton>
                            <Button isIconOnly size="sm" variant="ghost" aria-label={`Delete ${folder.name}`} onPress={() => setConfirmDelete(folder)}>
                              <Trash2 className="size-4 text-muted" aria-hidden />
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div className="flex min-h-0 min-w-0 flex-col gap-3 pl-5">
                    {selected ? (
                      <>
                        <div>
                          <h3 className="truncate font-medium">
                            {selected.name} <span className="font-normal text-muted">· {plural(selected.profileIds.length, 'profile')}</span>
                          </h3>
                          {/* Said before the first press: every tick below is also a grant,
                              because the folder is shared live. */}
                          <p className={`mt-1 flex items-start gap-1.5 text-xs ${selected.sharedWith?.length ? 'text-warning-soft-foreground' : 'text-muted'}`}>
                            <Users className="mt-px size-3.5 shrink-0" aria-hidden />
                            {selected.sharedWith?.length
                              ? `Shared with ${namesSentence(selected.sharedWith)}. Anything you add, they can open.`
                              : 'Not shared with anyone, so adding a profile here gives nobody new access.'}
                          </p>
                        </div>
                        <SearchInput label="Search profiles" value={query} onChange={setQuery} />
                        {truncated && (
                          <p className="text-xs text-muted">Showing the first {allProfiles.length} profiles in the workspace.</p>
                        )}
                        {profiles.length === 0 ? (
                          query.trim() ? (
                            <PageEmptyState
                              title="Nothing matches that search"
                              action={<Button size="sm" variant="secondary" onPress={() => setQuery('')}>Clear search</Button>}
                            />
                          ) : (
                            <PageEmptyState title="There are no profiles in this workspace yet" />
                          )
                        ) : (
                          <ul className="min-h-0 flex-1 divide-y divide-separator overflow-y-auto" aria-label={`Profiles in ${selected.name}`}>
                            {profiles.map((profile) => {
                              const busy = pending.has(profile.id);
                              return (
                                <li key={profile.id} className="flex items-center gap-3 px-[3px] py-2.5">
                                  <Checkbox
                                    variant="secondary"
                                    className="min-w-0 flex-1"
                                    isDisabled={busy}
                                    isSelected={members.has(profile.id)}
                                    onChange={(on) => void setMembership(profile, selected, on ? 'add' : 'remove')}
                                  >
                                    <Checkbox.Content className="w-full">
                                      <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                                      <span className="min-w-0 truncate">{profile.name || 'Untitled profile'}</span>
                                    </Checkbox.Content>
                                    <Description className="flex items-center gap-1.5">
                                      <OsIcon os={profile.os} osSpec={profile.osSpec} />
                                      {profile.id.slice(-6)}
                                    </Description>
                                  </Checkbox>
                                  {busy && <Spinner size="sm" className="activity-spinner" aria-label="Saving" />}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </>
                    ) : (
                      <PageEmptyState icon={FolderOpen} title="No folders yet" description="Create a folder to start filling it." />
                    )}
                  </div>
                </div>
              )}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete ${confirmDelete?.name}?`}
        body={[
          'The folder is removed from GoLogin.',
          confirmDelete?.profileIds.length === 0
            ? null
            : confirmDelete?.profileIds.length === 1
              ? 'Its one profile is kept; it just leaves the folder.'
              : `Its ${plural(confirmDelete?.profileIds.length ?? 0, 'profile')} are kept; they just leave the folder.`,
          confirmDelete?.sharedWith?.length
            ? `${namesSentence(confirmDelete.sharedWith)} ${confirmDelete.sharedWith.length === 1 ? 'loses' : 'lose'} the access it gave them. Profiles shared with them individually are unaffected.`
            : 'It is not shared with anyone, so nobody loses access.',
        ].filter(Boolean).join(' ')}
        cancelLabel="Cancel"
        confirmLabel="Delete folder"
        pending={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { if (confirmDelete) void remove(confirmDelete); }}
      />
    </>
  );
}
