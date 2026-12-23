'use client';

import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { Alert, Button, Checkbox, CheckboxGroup, Skeleton } from '@heroui/react';
import { namesSentence } from '@/lib/gologin/types';
import { plural, type ManagedFolder } from '../_lib/manage';
import SearchInput from './SearchInput';

/** Past this many folders the list grows a filter field. */
const FILTER_THRESHOLD = 8;

/**
 * A multi-select of the workspace's folders — New Profile, Edit Profile and
 * Add to Folder all pick folders the same way, so they share this rather than
 * three lists drifting apart.
 *
 * Only **user-facing** folders ever reach it: the routes strip Bluu's own
 * per-person folders server-side, by id as well as by name, so a renamed
 * plumbing folder cannot sneak back in as something to tick.
 *
 * The whole row is the checkbox's target.
 */
export default function FolderChecklist({
  folders,
  selected,
  onChange,
  loading,
  error,
  onRetry,
  disabled,
  maxHeightClass = 'max-h-56',
  initial,
}: {
  folders: ManagedFolder[];
  selected: ReadonlySet<string>;
  /** The next selection — the list does the toggling, so callers need not. */
  onChange: (next: Set<string>) => void;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  disabled?: boolean;
  maxHeightClass?: string;
  /**
   * The folders the profile is in already. When given, the list names everyone
   * who **gains** the profile through a newly ticked folder — a shared folder is
   * live, so ticking it is a grant, and this is where that must be said.
   */
  initial?: ReadonlySet<string>;
}) {
  const [query, setQuery] = useState('');
  /**
   * Who gains the profile through a newly ticked folder, and who loses the
   * access an unticked folder gave them. "Loses" is measured against the
   * folders still ticked — someone who still reaches it through another ticked
   * folder loses nothing. (A direct share survives either way; the copy says
   * "through these folders" for that reason.)
   */
  const { gaining, losing } = useMemo(() => {
    const gain = new Set<string>();
    const lose = new Set<string>();
    const kept = new Set<string>();
    const had = new Set<string>();
    for (const f of folders) {
      if (selected.has(f.id)) for (const n of f.sharedWith ?? []) kept.add(n);
      if (initial?.has(f.id)) for (const n of f.sharedWith ?? []) had.add(n);
    }
    for (const f of folders) {
      const now = selected.has(f.id);
      const was = initial?.has(f.id) ?? false;
      if (now && !was) for (const n of f.sharedWith ?? []) if (!had.has(n)) gain.add(n);
      if (!now && was) for (const n of f.sharedWith ?? []) if (!kept.has(n)) lose.add(n);
    }
    const sort = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b));
    return { gaining: sort(gain), losing: sort(lose) };
  }, [folders, selected, initial]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? folders.filter((f) => f.name.toLowerCase().includes(needle)) : folders;
  }, [folders, query]);

  if (loading) {
    return (
      <div className="flex flex-col gap-3 py-1" role="status" aria-label="Loading folders">
        {['w-24', 'w-32', 'w-20'].map((w) => (
          <div key={w} className="flex items-center gap-3">
            <Skeleton className="size-4 rounded-md" />
            <Skeleton className={`h-4 ${w} rounded-md`} />
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-danger-soft-foreground" role="alert">{error}</p>
        {onRetry && <Button size="sm" variant="secondary" onPress={onRetry}>Retry</Button>}
      </div>
    );
  }
  if (!folders.length) return <p className="text-sm text-muted">There are no folders yet.</p>;

  return (
    <div className="flex flex-col gap-3">
      {folders.length > FILTER_THRESHOLD && <SearchInput label="Find a folder" value={query} onChange={setQuery} />}
      <CheckboxGroup
        aria-label="Folders"
        variant="secondary"
        isDisabled={disabled}
        value={[...selected]}
        onChange={(ids) => onChange(new Set(ids))}
        className={`${maxHeightClass} gap-0 overflow-y-auto overscroll-contain p-[3px]`}
      >
        {visible.map((folder) => (
          <Checkbox key={folder.id} value={folder.id} className="mt-0 w-full">
            <Checkbox.Content className="w-full py-1.5">
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <span className="min-w-0 flex-1 truncate">{folder.name}</span>
              {/* Who else can open everything in it. The names are on hover; the
                  notice below speaks when a tick would widen access. */}
              {!!folder.sharedWith?.length && (
                <span
                  className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted"
                  title={`Shared with ${folder.sharedWith.join(', ')}`}
                >
                  <Users className="size-3" aria-hidden />
                  <span className="tabular-nums">{folder.sharedWith.length}</span>
                  <span className="sr-only">people can open this folder</span>
                </span>
              )}
              <span className="w-20 shrink-0 text-right text-xs font-normal tabular-nums text-muted">
                {plural(folder.profileIds.length, 'profile')}
              </span>
            </Checkbox.Content>
          </Checkbox>
        ))}
      </CheckboxGroup>
      {!visible.length && (
        <p className="flex items-center gap-2 text-sm text-muted">
          No folder matches.
          <Button size="sm" variant="ghost" onPress={() => setQuery('')}>Clear search</Button>
        </p>
      )}
      {/* A warning, not an error: nothing is wrong, but this is the one line that
          says who else gains, or loses, a live signed-in account. */}
      {(gaining.length > 0 || losing.length > 0) && (
        <Alert status="warning" role="status" className="bg-surface-secondary shadow-none">
          <Alert.Indicator />
          <Alert.Content>
            {gaining.length > 0 && (
              <Alert.Description className="text-foreground">
                {namesSentence(gaining)} will be able to open this profile, because those folders are shared with them.
              </Alert.Description>
            )}
            {losing.length > 0 && (
              <Alert.Description className="text-foreground">
                {namesSentence(losing)} will no longer be able to open this profile through these folders.
              </Alert.Description>
            )}
          </Alert.Content>
        </Alert>
      )}
    </div>
  );
}
