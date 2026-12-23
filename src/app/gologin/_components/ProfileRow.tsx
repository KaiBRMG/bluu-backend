'use client';

import { FolderInput, MoreHorizontal, Pencil, Pin, PinOff, Share2, Trash2 } from 'lucide-react';
import { Button, Chip, Dropdown, Label, Spinner } from '@heroui/react';
import type { GoLoginLock } from '@/hooks/useGoLoginLocks';
import type { GoLoginProfile } from '@/lib/gologin/types';
import type { GoLoginSession } from '@/types/electron';
import type { GoLoginCapabilities } from '../_lib/manage';
import { sessionErrorMessage } from '../_lib/session';
import { relativeTime } from '../_lib/relativeTime';
import OsIcon from './OsIcon';

export type RowAction = 'pin' | 'edit' | 'folder' | 'share' | 'delete';

/**
 * One profile. The row itself is not a target, its Launch button is, so it has no
 * hover fill: a row that lights up promises that pressing anywhere does something.
 */
export default function ProfileRow({
  profile, folders, session, lock, myUid, canLaunch, releasing, pinned, caps, onLaunch, onStop, onForceRelease, onAction,
}: {
  profile: GoLoginProfile;
  /** Bluu's own per-operator folders already stripped. */
  folders: string[];
  session?: GoLoginSession;
  /** A live claim from any machine, including this one. */
  lock?: GoLoginLock;
  myUid?: string;
  canLaunch: boolean;
  releasing: boolean;
  pinned: boolean;
  /** Client-side convenience only: every route re-checks (rule 3). */
  caps: GoLoginCapabilities;
  onLaunch: (profileId: string, name?: string) => void;
  onStop: (profileId: string) => void;
  onForceRelease: (profile: GoLoginProfile, holder: string) => void;
  onAction: (action: RowAction, profile: GoLoginProfile) => void;
}) {
  const status = session?.status ?? 'idle';
  const name = profile.name || 'Untitled profile';
  const manages = caps.profiles || caps.folders || caps.sharing;

  // Three facts that all read as "running", kept apart on purpose:
  //   • `session`: a browser open on THIS machine, which we can stop.
  //   • `lock`: Bluu's own session lock, live across every machine. Held by
  //     someone else, the server will refuse the launch.
  //   • `profile.isRunning`: GoLogin's own flag, only as fresh as the last fetch.
  //     Kept because it also catches someone running it outside Bluu.
  const liveHere = status === 'running';
  const blocked = !!lock && lock.uid !== myUid;
  const liveElsewhere = !liveHere && !blocked && profile.isRunning;
  const moving = status === 'starting' || status === 'stopping';

  // A profile without a proxy launches on whatever IP the desk has, which is the
  // trap a proxy exists to avoid, so it is a chip and not one more grey word.
  const noProxy = !profile.proxyType || profile.proxyType === 'none';
  // GoLogin tests the proxy before anything spawns, so this is the commonest
  // failure and the one cause Bluu can name for certain.
  const failed = status === 'failed';
  const proxyFailed = failed && session?.error === 'proxy-error';

  const seen = relativeTime(profile.lastActivityMs);
  const meta = [
    !noProxy && [profile.proxyType, profile.proxyRegion].filter(Boolean).join(' · '),
    seen && `Active ${seen}`,
  ].filter(Boolean).join(' · ');

  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          {/* Green is yours, blue is live but not yours, grey is idle. */}
          <span
            className={`size-2 shrink-0 rounded-full ${
              liveHere || moving ? 'bg-success' : blocked || profile.isRunning ? 'bg-accent' : 'bg-muted'
            }`}
            aria-hidden
          />
          <span className="truncate text-sm font-medium">{name}</span>
          {pinned && manages && <Pin className="size-3 shrink-0 text-muted" aria-label="Pinned" role="img" />}
          {liveHere && <Chip size="sm" variant="soft" color="success">Open</Chip>}
          {/* Naming the holder is the point: the next move is to go and ask them. */}
          {blocked && <Chip size="sm" variant="soft" color="accent">In use · {lock.displayName}</Chip>}
          {liveElsewhere && (
            <Chip size="sm" variant="soft" color="accent">
              {profile.runningUserEmail ? `In use · ${profile.runningUserEmail}` : 'In use elsewhere'}
            </Chip>
          )}
          {proxyFailed ? (
            <Chip size="sm" variant="soft" color="danger">Proxy failed</Chip>
          ) : noProxy ? (
            <Chip size="sm" variant="soft" color="warning" title="Launches on this machine's own IP">No proxy</Chip>
          ) : null}
        </div>
        {/* The cause, on the row: the toast that said it has gone. A manager can fix
            a proxy from here; an operator is told who can. */}
        {failed && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 pl-4 text-xs text-danger-soft-foreground" role="alert">
            <span>
              {proxyFailed
                ? `Couldn’t start: the proxy isn’t responding.${caps.profiles ? '' : ' Ask a manager to check it.'}`
                : sessionErrorMessage(session?.error)}
            </span>
            {proxyFailed && caps.profiles && (
              <Button size="sm" variant="ghost" className="-my-1.5" onPress={() => onAction('edit', profile)}>Edit proxy</Button>
            )}
          </div>
        )}
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 pl-4 text-xs text-muted">
          <OsIcon os={profile.os} osSpec={profile.osSpec} />
          <span className="truncate">{meta}</span>
        </div>
        {profile.notes && <p className="mt-0.5 truncate pl-4 text-xs text-muted">{profile.notes}</p>}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Capped at two: the lane grows with every folder, and the name beside it
            is what would be cut short. */}
        {folders.slice(0, 2).map((folder) => (
          <Chip key={folder} size="sm" className="max-w-32"><Chip.Label className="truncate">{folder}</Chip.Label></Chip>
        ))}
        {folders.length > 2 && (
          <Chip size="sm" className="tabular-nums" title={folders.slice(2).join(', ')}>+{folders.length - 2}</Chip>
        )}
        {/* For matching a row against GoLogin's own app, which only a manager does. */}
        {manages && (
          <span className="text-xs tabular-nums text-muted" title="GoLogin profile id">
            <span className="sr-only">GoLogin id </span>{profile.id.slice(-6)}
          </span>
        )}
        {canLaunch && (
          // One width for every state, so the lane does not shift as one starts.
          <div className="flex items-center justify-end gap-2">
            {/* An admin's way out of a wedged claim: a holder whose app is hung
                never lets go. It ends someone else's session, so it asks first. */}
            {blocked && caps.isAdmin && (
              <Button
                size="sm" variant="danger-soft" data-row-action isPending={releasing}
                aria-label={`Release ${name} from ${lock.displayName}`}
                onPress={() => onForceRelease(profile, lock.displayName)}
              >
                Release
              </Button>
            )}
            {moving ? (
              <span className="flex w-20 items-center justify-center gap-1.5 text-xs text-muted" role="status">
                <Spinner size="sm" className="activity-spinner" />
                {status === 'starting' ? 'Starting' : 'Saving'}
              </span>
            ) : liveHere ? (
              <Button size="sm" variant="danger-soft" className="w-20" data-row-action aria-label={`Stop ${name}`} onPress={() => onStop(profile.id)}>
                Stop
              </Button>
            ) : (
              // Disabled, not hidden: a missing button reads as "no action here",
              // when the fact is "not right now", and the chip says who has it.
              // `data-row-action` is what j and k walk.
              <Button
                size="sm" variant="secondary" className="w-20" data-row-action isDisabled={blocked}
                aria-label={`${blocked ? 'In use:' : failed ? 'Retry' : 'Launch'} ${name}`}
                onPress={() => onLaunch(profile.id, profile.name || undefined)}
              >
                {blocked ? 'In use' : failed ? 'Retry' : 'Launch'}
              </Button>
            )}
          </div>
        )}
        <RowMenu
          profile={profile}
          pinned={pinned}
          caps={caps}
          manages={manages}
          // Deleting a profile someone has open would pull a live account out from
          // under them. The server refuses too; this says so first.
          inUse={liveHere || moving || !!lock}
          onAction={onAction}
        />
      </div>
    </li>
  );
}

/**
 * A row's options. **Pin** is for everyone; the rest appear only for someone who
 * holds the capability behind them. Without one, Pin is the whole menu, so it is
 * simply a toggle.
 */
function RowMenu({ profile, pinned, caps, manages, inUse, onAction }: {
  profile: GoLoginProfile;
  pinned: boolean;
  caps: GoLoginCapabilities;
  manages: boolean;
  inUse: boolean;
  onAction: (action: RowAction, profile: GoLoginProfile) => void;
}) {
  const name = profile.name || 'this profile';
  if (!manages) {
    return (
      <Button isIconOnly size="sm" variant="ghost" aria-pressed={pinned} aria-label={`Pin ${name}`} onPress={() => onAction('pin', profile)}>
        <Pin className={`size-4 ${pinned ? 'fill-current' : 'text-muted'}`} aria-hidden />
      </Button>
    );
  }
  return (
    <Dropdown>
      <Button isIconOnly size="sm" variant="ghost" aria-label={`Options for ${name}`}>
        <MoreHorizontal className="size-4" aria-hidden />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          aria-label={`Options for ${name}`}
          disabledKeys={inUse ? ['delete'] : []}
          onAction={(key) => onAction(key as RowAction, profile)}
        >
          <Dropdown.Item id="pin" textValue={pinned ? 'Unpin' : 'Pin'}>
            {pinned ? <PinOff className="size-4 text-muted" aria-hidden /> : <Pin className="size-4 text-muted" aria-hidden />}
            <Label>{pinned ? 'Unpin' : 'Pin'}</Label>
          </Dropdown.Item>
          {caps.profiles && (
            <Dropdown.Item id="edit" textValue="Edit profile">
              <Pencil className="size-4 text-muted" aria-hidden /><Label>Edit profile</Label>
            </Dropdown.Item>
          )}
          {caps.folders && (
            <Dropdown.Item id="folder" textValue="Add to folder">
              <FolderInput className="size-4 text-muted" aria-hidden /><Label>Add to folder</Label>
            </Dropdown.Item>
          )}
          {caps.sharing && (
            <Dropdown.Item id="share" textValue="Share profile">
              <Share2 className="size-4 text-muted" aria-hidden /><Label>Share profile</Label>
            </Dropdown.Item>
          )}
          {caps.profiles && (
            <Dropdown.Item id="delete" textValue="Delete profile" variant="danger">
              <Trash2 className="size-4 text-danger-soft-foreground" aria-hidden />
              <Label>{inUse ? 'Delete (in use)' : 'Delete profile'}</Label>
            </Dropdown.Item>
          )}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
