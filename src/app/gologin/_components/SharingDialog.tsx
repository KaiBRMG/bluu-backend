'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, UserRound } from 'lucide-react';
import { Button, Checkbox, CheckboxGroup, Chip, Description, Modal, Skeleton, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import type {
  GoLoginSharingMember as SharingMember,
  GoLoginSharingOverview as Overview,
} from '@/lib/gologin/types';
import { undoToast } from '@/lib/undoToast';
import { plural, type ManagedFolder } from '../_lib/manage';
import OsIcon from './OsIcon';
import SearchInput from './SearchInput';

type SharingProfile = Overview['profiles'][number];
type Kind = 'folders' | 'profiles';
type Action = 'add' | 'remove';

/** How many of the selected people hold something: none, some, or all. */
type Coverage = { n: number; of: number };

function isFull({ n, of }: Coverage): boolean {
  return of > 0 && n === of;
}

function coverageLabel(cov: Coverage): string {
  if (cov.n === 0) return 'Not shared';
  if (isFull(cov)) return 'Shared';
  return `${cov.n} of ${cov.of}`;
}

/** "Kai", "Kai, Sam", "Kai, Sam and 3 more" — who a control writes to. */
function peopleLabel(people: SharingMember[]): string {
  if (people.length <= 3) return people.map((m) => m.displayName).join(', ');
  return `${people.slice(0, 2).map((m) => m.displayName).join(', ')} and ${people.length - 2} more`;
}

/**
 * Sharing — who can open which profiles and folders. Replaced Management's
 * Profile access tab on 2026-09-30.
 *
 * ## Two questions, two views
 *
 * **People first** (the header's Sharing button): pick one or more people on the
 * left; every folder and profile on the right shows how many of *them* hold it
 * — `Shared`, `2 of 3`, `Not shared` — and one click evens it out.
 *
 * **Profile first** (a row's "Share profile"): the question there is "who can
 * open *this*?", which the people-first grid cannot answer without selecting
 * everyone. So the dialog opens on that one profile — addressed by **id**, never
 * by a name search that "Cole" would also match in "Cole · TikTok" — and lists
 * every member as Shared / via a folder / No access, one toggle each.
 *
 * ## Two kinds of access, both shown
 *
 *   • **A shared folder is live** — profiles added to it later reach its people.
 *   • **A shared profile is a single grant** into their personal folder.
 *
 * Access *through a folder* is labelled (`via REPOST`), because unsharing the
 * profile individually does not remove it.
 *
 * Every change toasts with an **Undo** that reverses it for exactly the people
 * it landed on. Whole-folder changes are also confirmed first, with the count.
 *
 * Mount it only while open, so a row's "Share profile" starts on that profile.
 */
export default function SharingDialog({ onClose, onChanged, focusProfile = null, myUid }: {
  onClose: () => void;
  /**
   * Fired on close only when **the caller's own** access changed: sharing with
   * colleagues changes nothing in the caller's list, and a Refresh is a full
   * re-walk against the rate limit.
   */
  onChanged: () => void;
  myUid: string | undefined;
  /** Opened from a row's "Share profile": start on that profile's own view. */
  focusProfile?: { id: string; name: string } | null;
}) {
  const authFetch = useAuthFetch();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState(focusProfile);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmFolder, setConfirmFolder] = useState<{ folder: ManagedFolder; action: Action } | null>(null);
  const dirtyRef = useRef(false);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (force: boolean) => {
      setError(null);
      try {
        const next: Overview = await authFetch(`/api/gologin/manage/sharing${force ? '?refresh=1' : ''}`);
        if (aliveRef.current) setData(next);
      } catch (err) {
        if (aliveRef.current) setError(err instanceof Error ? err.message : 'Could not load sharing.');
      }
    },
    [authFetch],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fetch: the last error is cleared as it starts
    void load(false);
  }, [load]);

  const members = useMemo(() => data?.members ?? [], [data]);
  // Derived against the current list, so a person who vanished on a reload can
  // never be written to by an invisible selection.
  const selected = useMemo(() => members.filter((m) => picked.has(m.uid)), [members, picked]);
  const folderById = useMemo(() => new Map((data?.folders ?? []).map((f) => [f.id, f])), [data?.folders]);

  const visibleMembers = useMemo(() => {
    const needle = peopleQuery.trim().toLowerCase();
    return needle
      ? members.filter((m) => `${m.displayName} ${m.glEmail}`.toLowerCase().includes(needle))
      : members;
  }, [members, peopleQuery]);

  /** The folders through which one member reaches one profile. */
  const viaFor = useCallback(
    (member: SharingMember, profileId: string) =>
      member.folderIds
        .map((id) => folderById.get(id))
        .filter((f): f is ManagedFolder => !!f && f.profileIds.includes(profileId))
        .map((f) => f.name),
    [folderById],
  );

  /**
   * Per profile, across the selected people: how many hold it directly, and
   * which of their shared folders reach it anyway. One pass per selection change
   * — the list is every profile in the workspace and re-renders per keystroke.
   */
  const reach = useMemo(() => {
    const direct = new Map<string, number>();
    const via = new Map<string, Set<string>>();
    for (const m of selected) {
      for (const id of m.profileIds) direct.set(id, (direct.get(id) ?? 0) + 1);
      for (const folderId of m.folderIds) {
        const folder = folderById.get(folderId);
        if (!folder) continue;
        for (const id of folder.profileIds) {
          const names = via.get(id) ?? new Set<string>();
          names.add(folder.name);
          via.set(id, names);
        }
      }
    }
    return { direct, via };
  }, [selected, folderById]);

  const profiles = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = data?.profiles ?? [];
    return needle
      ? all.filter((p) => [p.name, ...p.folders].join(' ').toLowerCase().includes(needle))
      : all;
  }, [data?.profiles, query]);

  /**
   * Apply a share locally, from the server's own report of who it landed for.
   * No re-read on success: the overview costs a profile walk, and the write's
   * result is already known.
   */
  const applyLocal = (kind: Kind, id: string, action: Action, uids: string[]) => {
    const key = kind === 'folders' ? 'folderIds' : 'profileIds';
    setData((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.map((m) => {
              if (!uids.includes(m.uid)) return m;
              const list = m[key];
              const next = action === 'add' ? [...new Set([...list, id])] : list.filter((x) => x !== id);
              return { ...m, [key]: next };
            }),
          }
        : prev,
    );
  };

  /**
   * Share or unshare one item with these people. Toasts the outcome with an
   * **Undo** that sends the inverse to exactly the people it landed on — a
   * mis-click here hands out, or takes back, a live account.
   */
  const share = async (
    kind: Kind,
    id: string,
    action: Action,
    label: string,
    people: SharingMember[],
    { undoable = true } = {},
  ) => {
    if (busy) return;
    const uids = people.filter((m) => m.hasSeat).map((m) => m.uid);
    if (!uids.length) {
      toast.danger(people.length === 1 ? 'Their GoLogin seat has been removed.' : 'None of them hold a GoLogin seat any more.');
      return;
    }
    setBusy(`${kind}:${id}|${uids.join(',')}`);
    try {
      const result: { done: number; failed: { uid: string; reason: string }[] } = await authFetch(
        '/api/gologin/manage/sharing',
        { method: 'POST', body: JSON.stringify({ kind, uids, ids: [id], action }) },
      );
      const failedUids = new Set(result.failed.map((f) => f.uid));
      const landedUids = uids.filter((uid) => !failedUids.has(uid));
      applyLocal(kind, id, action, landedUids);
      if (myUid && landedUids.includes(myUid)) dirtyRef.current = true;

      const landedPeople = people.filter((m) => landedUids.includes(m.uid));
      const who = landedPeople.length === 1 ? landedPeople[0].displayName : plural(landedPeople.length, 'person', 'people');
      const message =
        action === 'add' ? `Shared ${label} with ${who}.` : `Stopped sharing ${label} with ${who}.`;
      const nameOf = (uid: string) => members.find((m) => m.uid === uid)?.displayName ?? uid;
      const failed = result.failed.length > 0;
      const options = {
        success: !failed,
        danger: failed,
        timeout: failed ? 12_000 : 8_000,
        description: failed
          ? result.failed.slice(0, 4).map((f) => `${nameOf(f.uid)}: ${f.reason}`).join(' · ')
          : undefined,
      };
      const title = !landedPeople.length
        ? 'That change did not save.'
        : failed ? `${message} ${result.failed.length} failed.` : message;
      if (undoable && landedPeople.length) {
        undoToast(
          title,
          () => void share(kind, id, action === 'add' ? 'remove' : 'add', label, landedPeople, { undoable: false }),
          options,
        );
      } else {
        (failed ? toast.danger : toast.success)(title, { description: options.description, timeout: options.timeout });
      }
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'That change did not save.');
      void load(true);
    } finally {
      if (aliveRef.current) setBusy(null);
    }
  };

  const close = () => {
    if (dirtyRef.current) onChanged();
    onClose();
  };

  /** Is this item being written — optionally, for this one person? */
  const isBusy = (kind: Kind, id: string, uid?: string) =>
    !!busy && busy.startsWith(`${kind}:${id}|`) && (!uid || busy.split('|')[1].split(',').includes(uid));

  const visiblePicked = visibleMembers.filter((m) => picked.has(m.uid)).length;
  const selectedNames = selected.length ? peopleLabel(selected) : null;
  const focused = focus ? data?.profiles.find((p) => p.id === focus.id) : undefined;

  return (
    <>
      <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) close(); }}>
        <Modal.Container scroll="inside">
          <Modal.Dialog className={`h-[min(82vh,760px)] max-w-full ${focus ? 'w-2xl' : 'w-5xl'}`}>
            <Modal.CloseTrigger />
            <Modal.Header className="gap-1 pr-10">
              <Modal.Heading className="[overflow-wrap:anywhere]">
                {focus ? `Who can open ${focus.name || 'this profile'}` : 'Sharing'}
              </Modal.Heading>
              <p className="text-sm text-muted">
                {focus
                  ? 'Share it with one person at a time, or stop sharing it. Access through a shared folder stays until the folder is unshared.'
                  : 'Pick people, then share folders or single profiles with them. A shared folder stays live: profiles added to it later reach them automatically.'}
              </p>
            </Modal.Header>

            <Modal.Body className="mt-5 flex flex-col overflow-hidden">
              {error ? (
                <LoadError message={error} onRetry={() => load(true)} />
              ) : !data ? (
                <div className="flex flex-col gap-4" role="status" aria-label="Loading sharing">
                  {['w-44', 'w-32', 'w-52', 'w-36', 'w-48', 'w-40'].map((w) => (
                    <div key={w} className="flex items-center justify-between">
                      <Skeleton className={`h-4 ${w} rounded-md`} />
                      <Skeleton className="h-8 w-20 rounded-xl" />
                    </div>
                  ))}
                </div>
              ) : members.length === 0 ? (
                <PageEmptyState
                  icon={UserRound}
                  title="Nobody to share with yet"
                  description="Nobody holds a GoLogin seat through Bluu. Add people under Members first. Admins see every profile already and are not listed here."
                />
              ) : focus ? (
                // ── Profile first ──────────────────────────────────────────
                !focused ? (
                  <PageEmptyState
                    title="This profile is no longer listed"
                    description="It may have been deleted, or it is past the end of a very large workspace."
                  />
                ) : (
                  <ul className="min-h-0 flex-1 divide-y divide-separator overflow-y-auto">
                    {members.map((member) => {
                      const direct = member.profileIds.includes(focused.id);
                      const via = viaFor(member, focused.id);
                      const name = focused.name || 'this profile';
                      return (
                        <li key={member.uid} className="flex items-center justify-between gap-4 py-3 pr-2">
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{member.displayName}</span>
                            <span className="block text-xs text-muted [overflow-wrap:anywhere]">
                              {!member.hasSeat ? (
                                <span className="text-danger-soft-foreground">Seat removed in GoLogin</span>
                              ) : direct && via.length ? (
                                `Shared directly, and via ${via.join(', ')}`
                              ) : direct ? (
                                'Shared directly'
                              ) : via.length ? (
                                `Can open it via ${via.join(', ')}`
                              ) : (
                                'No access'
                              )}
                            </span>
                          </span>
                          <Button
                            size="sm"
                            variant={direct ? 'danger-soft' : 'secondary'}
                            isDisabled={!member.hasSeat || (!!busy && !isBusy('profiles', focused.id, member.uid))}
                            isPending={isBusy('profiles', focused.id, member.uid)}
                            aria-label={direct ? `Stop sharing ${name} with ${member.displayName}` : `Share ${name} with ${member.displayName}`}
                            onPress={() => void share('profiles', focused.id, direct ? 'remove' : 'add', name, [member])}
                          >
                            {direct ? 'Stop sharing' : 'Share'}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : (
                // ── People first ───────────────────────────────────────────
                <div className="grid min-h-0 flex-1 grid-cols-[16rem_minmax(0,1fr)]">
                  <div className="flex min-h-0 flex-col gap-3 border-r border-separator pr-5">
                    {members.length > 8 && <SearchInput label="Find a person" value={peopleQuery} onChange={setPeopleQuery} />}
                    <Checkbox
                      variant="secondary"
                      isDisabled={!visibleMembers.length}
                      isSelected={visibleMembers.length > 0 && visiblePicked === visibleMembers.length}
                      isIndeterminate={visiblePicked > 0 && visiblePicked < visibleMembers.length}
                      onChange={(on) =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          for (const m of visibleMembers) {
                            if (on) next.add(m.uid);
                            else next.delete(m.uid);
                          }
                          return next;
                        })
                      }
                    >
                      <Checkbox.Content>
                        <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                        Select all{peopleQuery.trim() ? ' shown' : ''}
                      </Checkbox.Content>
                    </Checkbox>
                    <CheckboxGroup
                      aria-label="People"
                      variant="secondary"
                      value={[...picked]}
                      onChange={(uids) => setPicked(new Set(uids))}
                      className="min-h-0 flex-1 overflow-y-auto border-t border-separator p-[3px] pt-3"
                    >
                      {visibleMembers.map((member) => (
                        <Checkbox key={member.uid} value={member.uid} className="mt-0 w-full pb-3">
                          <Checkbox.Content className="w-full">
                            <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                            <span className="min-w-0 truncate">{member.displayName}</span>
                          </Checkbox.Content>
                          <Description className={member.hasSeat ? undefined : 'text-danger-soft-foreground!'}>
                            {member.hasSeat
                              ? `${plural(member.folderIds.length, 'folder')} · ${plural(member.profileIds.length, 'profile')}`
                              : 'Seat removed in GoLogin'}
                          </Description>
                        </Checkbox>
                      ))}
                      {!visibleMembers.length && <p className="text-sm text-muted">Nobody matches.</p>}
                    </CheckboxGroup>
                  </div>

                  <div className="flex min-h-0 min-w-0 flex-col gap-3 pl-5">
                    {!selectedNames ? (
                      <PageEmptyState
                        icon={UserRound}
                        title="Pick one or more people"
                        description="You will see what they can open, and can share folders and profiles with them."
                      />
                    ) : (
                      <>
                        {/* Who every control below writes to: each press hands out, or
                            takes back, live accounts. */}
                        <p className="truncate text-muted">
                          Sharing with <span className="font-medium text-foreground">{selectedNames}</span>
                        </p>
                        <SearchInput label="Search folders and profiles" value={query} onChange={setQuery} />

                        <div className="min-h-0 flex-1 overflow-y-auto">
                          {/* Folders first: "give Kai the JORGE accounts" is the request
                              that arrives. Hidden while searching, so a bulk control
                              never sits above a filtered list. */}
                          {!query.trim() && data.folders.length > 0 && (
                            <section aria-labelledby="sharing-folders" className="mb-5">
                              <h3 id="sharing-folders" className="text-sm font-medium">Folders</h3>
                              <ul className="divide-y divide-separator">
                                {data.folders.map((folder) => {
                                  const cov = {
                                    n: selected.filter((m) => m.folderIds.includes(folder.id)).length,
                                    of: selected.length,
                                  };
                                  return (
                                    <ShareRow
                                      key={folder.id}
                                      title={folder.name}
                                      detail={plural(folder.profileIds.length, 'profile')}
                                      cov={cov}
                                      actionLabel={`the folder ${folder.name}`}
                                      people={selectedNames}
                                      busy={isBusy('folders', folder.id)}
                                      disabled={!!busy}
                                      onPress={(action) => setConfirmFolder({ folder, action })}
                                    />
                                  );
                                })}
                              </ul>
                            </section>
                          )}

                          <section aria-labelledby="sharing-profiles">
                            <h3 id="sharing-profiles" className="text-sm font-medium">Profiles</h3>
                            {data.truncated && (
                              <p className="text-xs text-muted">
                                Showing the first {data.profiles.length} profiles in the workspace.
                              </p>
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
                              <ul className="divide-y divide-separator">
                                {profiles.map((profile: SharingProfile) => {
                                  const via = [...(reach.via.get(profile.id) ?? [])];
                                  const name = profile.name || 'this profile';
                                  return (
                                    <ShareRow
                                      key={profile.id}
                                      title={profile.name || 'Untitled profile'}
                                      detail={
                                        <>
                                          <OsIcon os={profile.os} osSpec={profile.osSpec} />
                                          <span className="truncate">{profile.folders.join(' · ')}</span>
                                        </>
                                      }
                                      via={via}
                                      cov={{ n: reach.direct.get(profile.id) ?? 0, of: selected.length }}
                                      actionLabel={name}
                                      people={selectedNames}
                                      busy={isBusy('profiles', profile.id)}
                                      disabled={!!busy}
                                      onPress={(action) => void share('profiles', profile.id, action, name, selected)}
                                    />
                                  );
                                })}
                              </ul>
                            )}
                          </section>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </Modal.Body>

            {focus && data && (
              <Modal.Footer className="justify-start">
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    setQuery(focus.name);
                    setFocus(null);
                  }}
                >
                  <ArrowLeft className="size-4" aria-hidden />
                  Share with several people, or whole folders
                </Button>
              </Modal.Footer>
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <ConfirmDialog
        open={!!confirmFolder}
        status={confirmFolder?.action === 'remove' ? 'danger' : 'accent'}
        title={
          confirmFolder?.action === 'add'
            ? `Share ${confirmFolder.folder.name} with ${selectedNames}?`
            : `Stop sharing ${confirmFolder?.folder.name} with ${selectedNames}?`
        }
        body={
          confirmFolder?.action === 'add'
            ? `${plural(confirmFolder.folder.profileIds.length, 'live, signed-in profile')} become openable by ${plural(selected.length, 'person', 'people')}. The share is live: profiles added to ${confirmFolder.folder.name} later reach them too.`
            : `They lose every profile they reach through ${confirmFolder?.folder.name}. Profiles shared with them individually are kept, and anything they have open stays open until they close it.`
        }
        cancelLabel="Cancel"
        confirmLabel={confirmFolder?.action === 'add' ? 'Share folder' : 'Stop sharing'}
        confirmVariant={confirmFolder?.action === 'remove' ? 'danger' : 'primary'}
        onCancel={() => setConfirmFolder(null)}
        onConfirm={() => {
          if (!confirmFolder) return;
          const { folder, action } = confirmFolder;
          setConfirmFolder(null);
          void share('folders', folder.id, action, folder.name, selected);
        }}
      />
    </>
  );
}

/**
 * One folder or profile across the selected people: the chip says what *is*, the
 * button what a press *does*. A partial share ("2 of 3") evens out to everyone.
 */
function ShareRow({ title, detail, via = [], cov, actionLabel, people, busy, disabled, onPress }: {
  title: string;
  detail: React.ReactNode;
  /** Folders that already reach it. */
  via?: string[];
  cov: Coverage;
  /** What the button acts on, for its accessible name. */
  actionLabel: string;
  people: string;
  busy: boolean;
  disabled: boolean;
  onPress: (action: Action) => void;
}) {
  const action: Action = isFull(cov) ? 'remove' : 'add';
  return (
    <li className="flex items-center gap-3 py-2.5 pr-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted">{detail}</span>
      </span>
      {via.length > 0 && (
        <Chip size="sm" className="max-w-36" title="Unsharing it individually does not remove access through this folder.">
          <Chip.Label className="truncate">via {via.length === 1 ? via[0] : `${via.length} folders`}</Chip.Label>
        </Chip>
      )}
      <Chip size="sm" variant="soft" color={isFull(cov) ? 'success' : cov.n > 0 ? 'warning' : 'default'} className="tabular-nums">
        {coverageLabel(cov)}
      </Chip>
      <Button
        size="sm"
        variant={action === 'add' ? 'secondary' : 'danger-soft'}
        className="w-28 shrink-0"
        isDisabled={disabled && !busy}
        isPending={busy}
        aria-label={`${action === 'add' ? 'Share' : 'Stop sharing'} ${actionLabel} with ${people}. Now: ${coverageLabel(cov)}`}
        onPress={() => onPress(action)}
      >
        {action === 'add' ? 'Share' : 'Stop sharing'}
      </Button>
    </li>
  );
}
