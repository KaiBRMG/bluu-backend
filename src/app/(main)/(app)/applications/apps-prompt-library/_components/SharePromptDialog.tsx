'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  ComboBox,
  Input,
  Label,
  ListBox,
  Modal,
  Select,
  Separator,
  Skeleton,
  Switch,
  Tag,
  TagGroup,
  toast,
  type Key,
} from '@heroui/react';
import { Check, Copy, Globe, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { promptShareUrl } from '@/lib/promptShareUrl';
import { copyText } from '@/lib/copyText';
import { grantedRole } from '@/lib/promptAccess';
import { useAuth } from '@/components/AuthProvider';
import { UserAvatar } from '@/components/people/UserAvatar';
import { useBasicUsers } from '@/hooks/useBasicUsers';
import { usePromptLibrary, type AccessChangeInput } from '@/contexts/PromptLibraryContext';
import {
  EMPTY_ACCESS,
  type PromptDocument,
  type PromptGrant,
  type PromptGrantTarget as Target,
  type PromptRole,
} from '@/types/promptLibrary';
import { relativeTime } from '../_lib/format';

const key = (t: Target) => `${t.kind}:${t.id}`;

function parseKey(value: string): Target {
  const at = value.indexOf(':');
  return { kind: value.slice(0, at) as Target['kind'], id: value.slice(at + 1) };
}

const ROLE_LABEL: Record<PromptRole, string> = { view: 'Can view', edit: 'Can edit' };

// Groups that never appear in the picker: admins already own every prompt, and
// "unassigned" is a holding state, not a team.
const HIDDEN_GROUPS = new Set(['admin', 'unassigned']);

function GroupTile() {
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-default">
      <Users className="size-4 text-default-foreground" />
    </span>
  );
}

/** A role menu; with `onRemove` it also offers taking the grant away. */
function RoleSelect({
  label,
  value,
  onChange,
  removable,
}: {
  label: string;
  value: PromptRole;
  onChange: (next: PromptRole | 'remove') => void;
  removable?: boolean;
}) {
  return (
    <Select
      aria-label={label}
      className="w-36 shrink-0"
      value={value}
      onChange={next => next && onChange(next as PromptRole | 'remove')}
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {(['view', 'edit'] as const).map(r => (
            <ListBox.Item key={r} id={r} textValue={ROLE_LABEL[r]}>
              {ROLE_LABEL[r]}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
          {removable && <Separator />}
          {removable && (
            <ListBox.Item id="remove" textValue="Remove access" variant="danger">
              Remove access
            </ListBox.Item>
          )}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

/**
 * How many people and groups a prompt is shared with, for the Share button.
 * A count, not faces: drawing faces needs the whole staff directory, which the
 * dialog fetches when it opens — a button should not cost a users read.
 */
export function AccessCount({ prompt }: { prompt: PromptDocument }) {
  const total =
    Object.keys(prompt.access?.users ?? {}).length + Object.keys(prompt.access?.groups ?? {}).length;
  if (total === 0) return null;
  return (
    <span className="flex items-center gap-1 text-xs tabular-nums text-muted">
      <Users className="size-3" aria-hidden />
      {total}
      <span className="sr-only"> with access</span>
    </span>
  );
}

/**
 * Who a prompt is shared with.
 *
 * The organisation (admins) owns every prompt, so the first row is locked and
 * says so. Everything else is a grant — a person or a group — and every change
 * saves the moment it is made, with an Undo toast, rather than behind a Save
 * button (the same pattern as /admin-portal/sharing). Editors may open this
 * dialog; viewers never see the Share button at all.
 */
export function SharePromptDialog({
  prompt,
  open,
  onOpenChange,
  onLostAccess,
}: {
  prompt: PromptDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fired when the caller removed or demoted their own access. */
  onLostAccess: () => void;
}) {
  const { user: authUser } = useAuth();
  const myUid = authUser?.uid ?? '';
  const { updateAccess, shareLink, revokeShare, viewer } = usePromptLibrary();
  const { users, groups, loading, error, refetch } = useBasicUsers(open);

  const [staged, setStaged] = useState<Target[]>([]);
  const [newRole, setNewRole] = useState<PromptRole>('view');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ message: string; run: () => void } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const usersById = useMemo(() => new Map(users.map(u => [u.uid, u])), [users]);
  const groupsById = useMemo(() => new Map(groups.map(g => [g.id, g])), [groups]);

  const access = prompt.access ?? EMPTY_ACCESS;

  const groupRows = useMemo(
    () =>
      Object.entries(access.groups)
        .map(([id, grant]) => ({ id, grant, name: groupsById.get(id)?.name ?? id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [access.groups, groupsById]
  );
  const userRows = useMemo(
    () =>
      Object.entries(access.users)
        .map(([id, grant]) => {
          const u = usersById.get(id);
          return {
            id,
            grant,
            user: u,
            name: u?.displayName || 'Unknown person',
            gone: !u || !u.isActive || u.isArchived,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [access.users, usersById]
  );

  const offerGroups = useMemo(
    () => groups.filter(g => !HIDDEN_GROUPS.has(g.id) && !access.groups[g.id]),
    [groups, access.groups]
  );
  const offerUsers = useMemo(
    () =>
      users
        .filter(u => u.isActive && !u.isArchived && u.uid !== myUid && !access.users[u.uid])
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users, access.users, myUid]
  );

  const needle = search.trim().toLowerCase();
  const matchingGroups = needle ? offerGroups.filter(g => g.name.toLowerCase().includes(needle)) : offerGroups;
  const matchingUsers = needle
    ? offerUsers.filter(u => `${u.displayName} ${u.workEmail}`.toLowerCase().includes(needle))
    : offerUsers;

  /** Runs one change; closes everything if the caller lost edit access by it. */
  const apply = async (change: AccessChangeInput, rowKey: string | null) => {
    setBusy(rowKey ?? 'add');
    try {
      const role = await updateAccess(prompt.id, change);
      if (role !== 'edit') {
        onOpenChange(false);
        onLostAccess();
        toast.success(
          role ? 'You now have view-only access' : 'You no longer have access to this prompt'
        );
        return false;
      }
      return true;
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not update sharing');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const undoable = (message: string, undo: AccessChangeInput) => {
    const id = toast.success(message, {
      actionProps: {
        children: 'Undo',
        onPress: () => {
          toast.close(id);
          void apply(undo, null);
        },
      },
    });
  };

  const addStaged = async () => {
    if (staged.length === 0) return;
    const targets = staged;
    const ok = await apply({ set: targets.map(t => ({ ...t, role: newRole })) }, null);
    if (!ok) return;
    setStaged([]);
    undoable(targets.length === 1 ? 'Shared' : `Shared with ${targets.length}`, { remove: targets });
  };

  /**
   * What the caller would hold after `change`, resolved the way the server does —
   * direct grant plus every group they are in. Only this tells whether a change
   * costs them edit access: removing your own row is harmless while a group still
   * grants it, and removing a group row is costly when it was the only route.
   */
  const roleAfter = (change: AccessChangeInput): PromptRole | null => {
    const next = { users: { ...access.users }, groups: { ...access.groups } };
    for (const g of change.set ?? []) {
      (g.kind === 'user' ? next.users : next.groups)[g.id] = {
        role: g.role,
        grantedBy: myUid,
        grantedAt: '',
      };
    }
    for (const r of change.remove ?? []) delete (r.kind === 'user' ? next.users : next.groups)[r.id];
    return grantedRole(next, { uid: myUid, groups: viewer.groups, isAdmin: false });
  };

  const changeRole = (
    t: Target,
    grant: PromptGrant,
    next: PromptRole | 'remove',
    label: string
  ) => {
    if (next !== 'remove' && next === grant.role) return;
    const change: AccessChangeInput =
      next === 'remove' ? { remove: [t] } : { set: [{ ...t, role: next }] };

    const run = async () => {
      if (await apply(change, key(t))) {
        undoable(
          next === 'remove' ? `Removed ${label}` : `${label}: ${ROLE_LABEL[next].toLowerCase()}`,
          { set: [{ ...t, role: grant.role }] }
        );
      }
    };

    // Dropping your own edit access is the one change with no way back in on
    // your own. Admins own every prompt, so nothing here can lock them out.
    const after = roleAfter(change);
    if (!viewer.isAdmin && after !== 'edit') {
      setConfirm({
        message:
          after === null
            ? 'You’ll lose access to this prompt.'
            : 'You’ll lose edit access to this prompt.',
        run: () => void run(),
      });
    } else {
      void run();
    }
  };

  // Busy controls ignore input rather than being disabled: a focused control
  // that goes disabled drops focus, and Escape with it.
  const togglePublic = async (on: boolean) => {
    if (linkBusy) return;
    setLinkBusy(true);
    try {
      if (on) {
        await shareLink(prompt.id);
        toast.success('Public link on', { description: 'Anyone with the link can read this prompt.' });
      } else {
        await revokeShare(prompt.id);
        toast.success('Public link off', { description: 'The old link no longer works.' });
      }
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not change the public link');
    } finally {
      setLinkBusy(false);
    }
  };

  const copyLink = async () => {
    if (!prompt.shareId) return;
    if (await copyText(promptShareUrl(prompt.shareId))) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 1600);
    } else {
      toast.danger('Could not copy the link');
    }
  };

  const stagedLabel = (t: Target) =>
    t.kind === 'group'
      ? (groupsById.get(t.id)?.name ?? t.id)
      : (usersById.get(t.id)?.displayName ?? t.id);

  const rowShell = 'flex items-center gap-3 py-2';

  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={next => {
        if (!next) {
          setStaged([]);
          setConfirm(null);
        }
        onOpenChange(next);
      }}
    >
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading className="truncate pr-8">Share “{prompt.title}”</Modal.Heading>
            <p className="text-sm text-muted">People you add can open this prompt. Changes save as you make them.</p>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-5 p-1">
            {/* ── Add people or groups ─────────────────────────────────── */}
            <section aria-label="Add people or groups" className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <ComboBox
                  aria-label="Add people or groups"
                  className="min-w-0 flex-1"
                  allowsEmptyCollection
                  menuTrigger="focus"
                  selectionMode="multiple"
                  value={staged.map(key)}
                  onChange={keys => {
                    setStaged((keys as Key[]).map(k => parseKey(String(k))));
                    setSearch('');
                  }}
                  inputValue={search}
                  onInputChange={setSearch}
                >
                  <ComboBox.InputGroup>
                    <Input placeholder="Add people or groups" />
                    <ComboBox.Trigger />
                  </ComboBox.InputGroup>
                  <ComboBox.Popover>
                    {loading ? (
                      <div className="flex flex-col gap-2 p-3" aria-label="Loading people">
                        <Skeleton className="h-6 rounded" />
                        <Skeleton className="h-6 w-4/5 rounded" />
                        <Skeleton className="h-6 w-3/5 rounded" />
                      </div>
                    ) : (
                      <ListBox
                        selectionMode="multiple"
                        renderEmptyState={() => <p className="p-3 text-sm text-muted">No one matches.</p>}
                      >
                        {/* One flat list, groups first: sections crash React
                            Aria's multi-select filtering. */}
                        {matchingGroups.map(g => (
                          <ListBox.Item key={g.id} id={key({ kind: 'group', id: g.id })} textValue={g.name}>
                            <GroupTile />
                            <span className="flex min-w-0 flex-col">
                              <Label>{g.name}</Label>
                              <span className="text-xs text-muted">Group</span>
                            </span>
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        ))}
                        {matchingUsers.map(u => (
                          <ListBox.Item key={u.uid} id={key({ kind: 'user', id: u.uid })} textValue={u.displayName}>
                            <UserAvatar name={u.displayName} photoURL={u.photoURL} />
                            <Label>{u.displayName}</Label>
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        ))}
                      </ListBox>
                    )}
                  </ComboBox.Popover>
                </ComboBox>
                <RoleSelect
                  label="Access for the people you add"
                  value={newRole}
                  onChange={v => v !== 'remove' && setNewRole(v)}
                />
                <Button variant="primary" onPress={addStaged} isDisabled={staged.length === 0} isPending={busy === 'add'}>
                  {busy === 'add' ? 'Adding…' : 'Add'}
                </Button>
              </div>

              {error && (
                <div role="alert" className="flex items-center gap-2 text-sm text-danger">
                  Couldn’t load people.
                  <Button variant="tertiary" size="sm" onPress={() => refetch()}>
                    Try again
                  </Button>
                </div>
              )}

              {staged.length > 0 && (
                <TagGroup
                  aria-label="Waiting to be added"
                  onRemove={keys => setStaged(prev => prev.filter(t => !keys.has(key(t))))}
                >
                  <TagGroup.List className="flex flex-wrap gap-1.5">
                    {staged.map(t => (
                      <Tag key={key(t)} id={key(t)} textValue={stagedLabel(t)}>
                        {stagedLabel(t)}
                      </Tag>
                    ))}
                  </TagGroup.List>
                </TagGroup>
              )}
            </section>

            {/* ── Who has access ───────────────────────────────────────── */}
            <section aria-label="People with access" className="flex flex-col">
              <ul className="flex flex-col divide-y divide-separator">
                {/* The organisation owns every prompt. Locked on purpose: it is
                    not a grant, and nothing here can remove it. */}
                <li className={rowShell}>
                  <GroupTile />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">Bluu Rock admins</p>
                    <p className="text-xs text-muted">Own every prompt</p>
                  </div>
                  <span className="pr-2 text-xs text-muted">Owner</span>
                </li>

                {groupRows.map(row => {
                  const t: Target = { kind: 'group', id: row.id };
                  return (
                    <GrantRow
                      key={key(t)}
                      avatar={<GroupTile />}
                      name={row.name}
                      grant={row.grant}
                      addedBy={usersById.get(row.grant.grantedBy)?.displayName}
                      busy={busy === key(t)}
                      onChange={next => changeRole(t, row.grant, next, row.name)}
                      className={rowShell}
                    />
                  );
                })}

                {userRows.map(row => {
                  const t: Target = { kind: 'user', id: row.id };
                  return (
                    <GrantRow
                      key={key(t)}
                      avatar={<UserAvatar name={row.user?.displayName ?? ''} photoURL={row.user?.photoURL} />}
                      name={row.id === myUid ? `${row.name} (you)` : row.name}
                      tag={row.gone ? 'Deactivated' : undefined}
                      grant={row.grant}
                      addedBy={usersById.get(row.grant.grantedBy)?.displayName}
                      removeOnly={row.gone}
                      busy={busy === key(t)}
                      onChange={next => changeRole(t, row.grant, next, row.name)}
                      className={rowShell}
                    />
                  );
                })}
              </ul>

              {groupRows.length + userRows.length === 0 && (
                <p className="pt-1 text-sm text-muted">Not shared with anyone else yet. Add people or groups above.</p>
              )}
            </section>

            {confirm && (
              <Alert status="danger" role="alertdialog" aria-label="Confirm">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{confirm.message}</Alert.Title>
                  <div className="mt-2 flex gap-2">
                    <Button variant="tertiary" size="sm" autoFocus onPress={() => setConfirm(null)}>
                      Keep access
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onPress={() => {
                        const run = confirm.run;
                        setConfirm(null);
                        run();
                      }}
                    >
                      Continue
                    </Button>
                  </div>
                </Alert.Content>
              </Alert>
            )}

            {/* ── Public link: the existing /p/[shareId] page ──────────── */}
            <section aria-label="Public link" className="flex flex-col gap-3 border-t border-separator pt-4">
              <Switch isSelected={Boolean(prompt.shareId)} onChange={togglePublic}>
                <Switch.Content className="w-full items-start justify-between gap-4">
                  <span className="flex min-w-0 gap-3">
                    <Globe className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">Anyone with the link can view</span>
                      <span className="block text-xs text-muted">
                        Opens in any browser without signing in. No names or edit history are included.
                      </span>
                    </span>
                  </span>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>

              {prompt.shareId && (
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    aria-label="Public link"
                    className="min-w-0 flex-1"
                    value={promptShareUrl(prompt.shareId)}
                    onFocus={e => e.currentTarget.select()}
                  />
                  <Button variant="secondary" onPress={copyLink}>
                    {linkCopied ? (
                      <Check className="size-4 text-success" aria-hidden />
                    ) : (
                      <Copy className="size-4" aria-hidden />
                    )}
                    {linkCopied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              )}
            </section>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function GrantRow({
  avatar,
  name,
  tag,
  grant,
  addedBy,
  busy,
  removeOnly,
  onChange,
  className,
}: {
  avatar: React.ReactNode;
  name: string;
  tag?: string;
  grant: PromptGrant;
  addedBy?: string;
  busy: boolean;
  /** A deactivated person: nothing to change but taking them off. */
  removeOnly?: boolean;
  onChange: (next: PromptRole | 'remove') => void;
  className?: string;
}) {
  return (
    <li className={cn(className)}>
      {avatar}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{name}</span>
          {tag && <Chip size="sm">{tag}</Chip>}
        </p>
        <p className="truncate text-xs text-muted">
          {addedBy ? `Added by ${addedBy}` : 'Added'} · {relativeTime(grant.grantedAt)}
        </p>
      </div>
      {removeOnly ? (
        <Button variant="ghost" size="sm" isPending={busy} onPress={() => onChange('remove')}>
          Remove
        </Button>
      ) : (
        <RoleSelect
          label={`Access for ${name}`}
          value={grant.role}
          onChange={next => !busy && onChange(next)}
          removable
        />
      )}
    </li>
  );
}
