'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderCog, MonitorX, Pin, Plus, RefreshCcw, SearchX, WifiOff } from 'lucide-react';
import { Alert, Button, Card, Chip, Spinner, Tag, TagGroup, toast } from '@heroui/react';
import { ConfirmDialog } from '@/components/states/ConfirmDialog';
import { LoadError } from '@/components/states/LoadError';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { undoToast } from '@/lib/undoToast';
import { useSlashFocus } from '@/hooks/useSlashFocus';
import { isTypingTarget } from '@/lib/unsavedTyping';
import { useNetworkStatus } from '@/contexts/NetworkStatusContext';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useUserData } from '@/hooks/useUserData';
import { useGoLoginAccount } from '@/hooks/useGoLoginAccount';
import { useGoLoginLocks } from '@/hooks/useGoLoginLocks';
import { useGoLoginProfiles } from '@/hooks/useGoLoginProfiles';
import { useGoLoginSessions } from '@/hooks/useGoLoginSessions';
import { useOrbita } from '@/hooks/useOrbita';
import { useGoLoginCloseGuard } from '@/hooks/useGoLoginCloseGuard';
import { useGoLoginPins } from '@/hooks/useGoLoginPins';
import { isManagedGoLoginFolder, type GoLoginProfile } from '@/lib/gologin/types';
import { SESSION_ERRORS, isLive } from './_lib/session';
import { holderHas, plural, useGoLoginCapabilities, type ProfileHolder } from './_lib/manage';
import { relativeTime } from './_lib/relativeTime';
import GoLoginOnboarding from './_components/GoLoginOnboarding';
import AddToFolderDialog from './_components/AddToFolderDialog';
import EditFoldersDialog from './_components/EditFoldersDialog';
import EditProfileSheet from './_components/EditProfileSheet';
import MembersDialog from './_components/MembersDialog';
import NewProfileDialog from './_components/NewProfileDialog';
import SharingDialog from './_components/SharingDialog';
import Notice from './_components/Notice';
import ProfileRow, { type RowAction } from './_components/ProfileRow';
import SearchInput from './_components/SearchInput';
import ConnectingScreen from './_components/ConnectingScreen';
import OrbitaGate from './_components/OrbitaGate';
import CloseGuard, { type BusyProfile } from './_components/CloseGuard';

/**
 * How many rows are rendered at a time.
 *
 * Every profile is already in memory — the provider's list is fetched whole (see
 * gologin.md § The rate limit is the whole design), so this window is about DOM
 * cost, not network. A workspace of a thousand profiles is a thousand rows the
 * browser lays out for a reader who will look at twenty.
 */
const PAGE_SIZE = 30;

/**
 * How many folder chips the header shows before collapsing the rest.
 *
 * Two rows' worth at a typical window width. The row grows with the workspace
 * and the viewport does not, so without a cap the header wins a fight it should
 * never be in — see the chip row below.
 */
const FOLDER_CHIP_CAP = 8;

/**
 * The key of Bluu's own "Pinned" chip in the folder filter. Not a folder name —
 * a NUL-prefixed sentinel, so no GoLogin folder can ever collide with it.
 */
const PINNED = '\u0000pinned';
const ALL = '\u0000all';
const MORE = '\u0000more';

/**
 * GoLogin — the browser-profile console.
 *
 * This window has four states and renders exactly one of them:
 *
 *   1. **Onboarding**, until the operator has linked their own GoLogin account.
 *      There is nothing to list before that — profiles reach them by being shared
 *      into their personal account — so a list here would be an empty state that
 *      misrepresents why it is empty.
 *   2. **The Orbita gate**, whenever the browser is downloading or installing.
 *      It covers everything, because it can begin *mid-launch*: the Orbita major
 *      version a profile needs comes from that profile's own user agent, so a
 *      long-onboarded operator can trip one at any time.
 *   3. **A rejected API token.** Its own screen rather than an error line,
 *      because the remedy is not "try again" — it is a new key, and the only
 *      route back to entering one is to unlink the old one first.
 *   4. **The profile list**, the ordinary case.
 *
 * It keeps its own frame until it becomes a tab (REDESIGN.md §1.7 Q7): a header
 * like the app's, then search, folders, the Open panel and the list.
 */
export default function GoLoginPage() {
  const { isOnline } = useNetworkStatus();
  const { userData } = useUserData();
  // Seeded off the user-doc snapshot the layout already holds, so a linked
  // operator never watches a spinner to find out they are linked.
  const {
    account,
    loading: accountLoading,
    error: accountError,
    link,
    unlink,
    reload: reloadAccount,
  } = useGoLoginAccount({
    email: userData?.gologinEmail,
    linkedAt: userData?.gologinLinkedAt,
  });
  const orbita = useOrbita();
  const closeGuard = useGoLoginCloseGuard();
  const { locks } = useGoLoginLocks();
  const {
    sessions,
    supported: sessionsSupported,
    launch: launchSession,
    stop: stopSession,
  } = useGoLoginSessions();
  const {
    profiles,
    total,
    truncated,
    fetchedAtMs,
    loading,
    refreshing,
    error,
    errorCode,
    refresh,
    upsert: upsertProfile,
    patch: patchProfile,
    remove: removeProfile,
  } = useGoLoginProfiles(account.linked);
  const authFetch = useAuthFetch();
  const caps = useGoLoginCapabilities();
  const [query, setQuery] = useState('');
  /**
   * The chosen folder chip. `undefined` means "not chosen yet", which resolves
   * to **Pinned** whenever the reader has pins (the spec: a non-empty Pinned is
   * the default on startup) and to All otherwise. Derived rather than set in an
   * effect once profiles arrive — `react-hooks/set-state-in-effect`.
   */
  const [folder, setFolder] = useState<string | null | undefined>(undefined);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [allFolders, setAllFolders] = useState(false);
  const [dialog, setDialog] = useState<'new' | 'members' | 'sharing' | 'folders' | null>(null);
  /** Opened from a row's "Share profile": the Sharing list starts filtered to it. */
  const [shareFocus, setShareFocus] = useState<{ id: string; name: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [folderTarget, setFolderTarget] = useState<GoLoginProfile | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GoLoginProfile | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** A launch held for confirmation: GoLogin says it is already running outside Bluu. */
  const [confirmLaunch, setConfirmLaunch] = useState<GoLoginProfile | null>(null);
  const [releasing, setReleasing] = useState<string | null>(null);
  /** The profile an admin is about to take off a colleague, pending confirmation. */
  const [confirmRelease, setConfirmRelease] = useState<{
    id: string;
    name: string;
    holder: string;
  } | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  useSlashFocus(searchRef);

  // Client-side convenience only. Every route behind these re-checks on the
  // server (rule 3), so hiding a button is not the control — and every flag is
  // derived from the live `users/{uid}` snapshot rather than from the ID token,
  // which is why they agree with the server on a renderer that has been open for
  // weeks (rule 9c: a claim set today does not reach a token issued last month).
  // The four management capabilities are sub-items of GoLogin on
  // `/admin-portal/sharing`; admins hold all four. See `useGoLoginCapabilities`.

  /** This reader's pins — see `useGoLoginPins` for why it is not a plain memo. */
  const { pinned: pinnedIds, togglePin } = useGoLoginPins();

  /**
   * Sessions that make closing the window a bad idea, named.
   *
   * Derived from the live session map rather than from the payload main sent
   * with the block — a list captured once would not count down as each profile
   * finishes, and the banner, the dialog and the row badges would drift apart.
   * Names come from the profile list, because "3 profiles" is not enough to
   * decide with.
   */
  const busyProfiles = useMemo<BusyProfile[]>(() => {
    const nameById = new Map(profiles.map((p) => [p.id, p.name]));
    return Object.values(sessions)
      .filter(
        (s) =>
          !!s.profileId &&
          (s.status === 'starting' || s.status === 'running' || s.status === 'stopping'),
      )
      .map((s) => ({
        profileId: s.profileId as string,
        name: nameById.get(s.profileId as string) || 'Untitled profile',
        status: s.status,
      }));
  }, [sessions, profiles]);

  const savingProfiles = useMemo(
    () => busyProfiles.filter((p) => p.status === 'stopping'),
    [busyProfiles],
  );

  /**
   * A profile's folders minus Bluu's own plumbing.
   *
   * Every profile an operator can see sits in *their* `Bluu · …` folder — that
   * is the mechanism by which they can see it — so as a filter chip it matches
   * everything and as a row chip it appears on every row. It carries no
   * information and crowds out the folders that do (REPOST, JORGE, …). Admins
   * see the whole workspace, so for them it is every *other* operator's folder
   * that clutters the view; both are removed by the same test.
   *
   * Display only. Nothing that grants or revokes access consults this — see
   * `isManagedGoLoginFolder`.
   */
  const visibleFolders = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const profile of profiles) {
      map.set(profile.id, profile.folders.filter((name) => !isManagedGoLoginFolder(name)));
    }
    return map;
  }, [profiles]);

  // Search first, folder second — the split is what lets the folder counts below
  // be faceted (each count is measured with the folder filter cleared, so the
  // number beside a chip is what clicking it actually produces).
  const searchMatches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return profiles;
    return profiles.filter((p) =>
      // Searched over the *visible* folders, so a hidden plumbing folder cannot
      // match a query and return rows for a reason nothing on screen explains.
      [p.name, p.notes, p.proxyRegion, p.os, ...(visibleFolders.get(p.id) ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [profiles, query, visibleFolders]);

  const folderFacets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const profile of searchMatches) {
      for (const name of visibleFolders.get(profile.id) ?? []) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [searchMatches, visibleFolders]);

  /**
   * Pins that match a profile this reader can actually see. A pin on a profile
   * since deleted or unshared is inert — counted nowhere, shown nowhere — so the
   * Pinned chip can never promise rows it cannot produce.
   */
  const pinnedTotal = useMemo(() => countPinned(profiles, pinnedIds), [profiles, pinnedIds]);
  const pinnedInSearch = useMemo(() => countPinned(searchMatches, pinnedIds), [searchMatches, pinnedIds]);

  // A folder that disappears (the search narrowed past it, or a refresh removed
  // it) must not leave the list filtered by something with no chip left to
  // unset — so the selection is *derived* rather than corrected in an effect.
  // Pinned is the default until the reader picks something else, but only while
  // it has anything in it.
  const wantedFolder = folder === undefined ? (pinnedTotal > 0 ? PINNED : null) : folder;
  const activeFolder =
    wantedFolder === PINNED
      ? pinnedTotal > 0
        ? PINNED
        : null
      : wantedFolder && folderFacets.some(([name]) => name === wantedFolder)
        ? wantedFolder
        : null;

  // The chip row is capped so the header cannot outgrow the list it describes.
  // The selected chip is always kept — a filter you cannot see is a filter you
  // cannot clear.
  const visibleFacets = useMemo(() => {
    if (allFolders || folderFacets.length <= FOLDER_CHIP_CAP) return folderFacets;
    const head = folderFacets.slice(0, FOLDER_CHIP_CAP);
    if (!activeFolder || head.some(([name]) => name === activeFolder)) return head;
    const selected = folderFacets.find(([name]) => name === activeFolder);
    return selected ? [...head.slice(0, FOLDER_CHIP_CAP - 1), selected] : head;
  }, [folderFacets, allFolders, activeFolder]);

  const hiddenFacetCount = folderFacets.length - visibleFacets.length;


  /**
   * Anything live, first — then the provider's own order.
   *
   * An operator's own running sessions are the rows they come back to, and
   * alphabetical order scatters three of them through hundreds. Sorting by
   * *liveness* rather than by name keeps the surface stable the rest of the
   * time: nothing reorders as you read, because the only thing that moves a row
   * is a session starting or stopping, which the operator caused.
   *
   * Locked-by-someone-else counts as live: it is the other row you need to find
   * quickly, because it is the one you have to go and ask about.
   */
  /**
   * Profiles open on THIS machine — starting, running or saving — in the
   * provider's order. They live in the Open panel above the list, outside every
   * search and folder filter: an open browser is the thing an operator must be
   * able to find and stop whatever they are looking at.
   */
  const openProfiles = useMemo(() => {
    const ids = new Set(busyProfiles.map((b) => b.profileId));
    return profiles.filter((p) => ids.has(p.id));
  }, [busyProfiles, profiles]);

  const base = useMemo(() => {
    // An open profile is listed once, in the panel. Taking it out of the list
    // is also what keeps the list still under the cursor: the launched row
    // leaves the list as it joins the panel, so the rows below it stay put.
    const openIds = new Set(openProfiles.map((p) => p.id));
    const listable = searchMatches.filter((p) => !openIds.has(p.id));
    return activeFolder === PINNED
      ? listable.filter((p) => pinnedIds.has(p.id))
      : activeFolder
        ? listable.filter((p) => p.folders.includes(activeFolder))
        : listable;
  }, [searchMatches, activeFolder, pinnedIds, openProfiles]);

  // Any change to *what is being listed* starts the window over. Adjusted
  // during render against a key rather than in an effect: an effect would paint
  // one frame of the previous window's row count first, and `setState` in an
  // effect body is a cascading render (react-hooks/set-state-in-effect).
  const listKey = `${query}\u0000${activeFolder ?? ''}\u0000${fetchedAtMs ?? ''}`;

  /**
   * The live-first order is a **snapshot**, taken when the listing changes —
   * search, chip, Refresh — and never re-taken because of the reader's own click.
   * It used to re-rank on every session change, so pressing Launch on row 12
   * moved that row to the top the same instant and the next click landed on a
   * different row's Launch: a different live account. A launched row now leaves
   * the list for the Open panel instead, so the rows beneath it stay put.
   * Profiles not in the snapshot (one just created) sort first, where the
   * person who made it is looking.
   */
  const [rankSnap, setRankSnap] = useState<{ key: string; rank: ReadonlyMap<string, number> } | null>(null);
  if (rankSnap?.key !== listKey) {
    const rank = new Map<string, number>();
    for (const p of base) {
      const status = sessions[p.id]?.status;
      rank.set(
        p.id,
        status === 'running' || status === 'starting' || status === 'stopping'
          ? 0
          : locks[p.id]
            ? 1
            : p.isRunning
              ? 2
              : 3,
      );
    }
    setRankSnap({ key: listKey, rank });
  }

  const filtered = useMemo(() => {
    const rank = rankSnap?.rank;
    // A stable sort over a copy — `base` is a memo the facet counts also read.
    return rank ? [...base].sort((a, b) => (rank.get(a.id) ?? -1) - (rank.get(b.id) ?? -1)) : base;
  }, [base, rankSnap]);
  const [windowKey, setWindowKey] = useState(listKey);
  if (windowKey !== listKey) {
    setWindowKey(listKey);
    setShown(PAGE_SIZE);
  }

  const visible = filtered.slice(0, shown);
  const hasMore = filtered.length > visible.length;

  // The next page is already in memory, so it arrives in the same frame — the
  // sentinel is a bare hairline and the count line above carries the state. A
  // spinner here would be theatre for work that isn't happening.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown((n) => n + PAGE_SIZE);
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, visible.length]);

  const isFiltered = !!query.trim() || !!activeFolder;

  const onRowAction = (action: RowAction, profile: GoLoginProfile) => {
    if (action === 'pin') void togglePin(profile.id);
    else if (action === 'edit') setEditingId(profile.id);
    else if (action === 'folder') setFolderTarget(profile);
    else if (action === 'share') openSharing(profile);
    else setConfirmDelete(profile);
  };

  const renderRow = (profile: GoLoginProfile) => (
    <ProfileRow
      key={profile.id}
      profile={profile}
      folders={visibleFolders.get(profile.id) ?? []}
      session={sessions[profile.id]}
      lock={locks[profile.id]}
      myUid={userData?.uid}
      canLaunch={sessionsSupported}
      releasing={releasing === profile.id}
      pinned={pinnedIds.has(profile.id)}
      caps={caps}
      onLaunch={(id, name) => void requestLaunch(id, name)}
      onStop={(id) => void stopSession(id)}
      onForceRelease={(p, holder) => setConfirmRelease({ id: p.id, name: p.name || 'this profile', holder })}
      onAction={onRowAction}
    />
  );

  /**
   * How old the listing is, in words, kept honest by a one-minute tick.
   *
   * A minute, not a second: the number it renders changes at minute resolution,
   * so a faster interval would re-render the window for a string that did not
   * change. It runs only while a listing exists — a cold or failed window has
   * no age to report.
   */
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!fetchedAtMs) return;
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [fetchedAtMs]);
  const fetchedAt = fetchedAtMs ? relativeTime(fetchedAtMs, nowMs) : null;

  // Clears the guard dialog for the operator who chose Cancel and is still
  // watching. The closing cases are main's to act on — it owns the window — so
  // nothing here races it.
  const stillSaving = savingProfiles.length > 0;
  const stillBusy = busyProfiles.length > 0;
  useEffect(() => {
    closeGuard.clearIfIdle(stillBusy);
  }, [closeGuard, stillBusy]);

  /**
   * `j` and `k` walk the rows (`/` focuses search, through `useSlashFocus`).
   *
   * Movement is **DOM focus**, not a React "cursor": a parallel selection would
   * have to be kept in step with a list that changes as sessions start, and would
   * re-render the window on every keystroke. `Enter` is the browser's own
   * activation, so a keystroke never fires a provider call by itself: the
   * operator presses Enter on a button they can see is focused.
   */
  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    // React sends a menu's or dialog's keys here too, though it is drawn elsewhere.
    if (!event.currentTarget.contains(target) || isTypingTarget(target)) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key !== 'j' && event.key !== 'k') return;

    const buttons = Array.from(
      // Both row lists — the Open panel first, then the listing — in DOM order.
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-profile-rows] button[data-row-action]'),
    ).filter((el) => !el.disabled);
    if (!buttons.length) return;

    event.preventDefault();
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    // From nowhere, `j` starts at the top and `k` at the bottom — the same
    // convention the sibling satellite uses, and the only reading of "next" that
    // works when nothing is focused yet.
    const next =
      at === -1
        ? event.key === 'j'
          ? 0
          : buttons.length - 1
        : Math.min(buttons.length - 1, Math.max(0, at + (event.key === 'j' ? 1 : -1)));
    buttons[next]?.focus();
    buttons[next]?.scrollIntoView({ block: 'nearest' });
  }, []);

  /**
   * Admin override: take a lock off a colleague.
   *
   * The server route has existed since the lock did; nothing ever called it, so
   * the only way to free a wedged claim was the Firestore console. It stays an
   * admin action and stays confirmed — this ends someone else's session — but
   * "the holder's machine died" is common enough that it cannot live outside the
   * product.
   */
  const forceRelease = useCallback(
    async (profileId: string, name: string, holder: string) => {
      setReleasing(profileId);
      try {
        await authFetch('/api/gologin/session-lock', {
          method: 'POST',
          body: JSON.stringify({ action: 'force-release', profileId }),
        });
        toast.success(`Released ${name} from ${holder}.`);
      } catch (err) {
        toast.danger(err instanceof Error ? err.message : 'Could not release that profile.');
      } finally {
        setReleasing(null);
      }
    },
    [authFetch],
  );

  /**
   * Delete, confirmed — then an **Undo** on the toast that means it: GoLogin
   * keeps deleted profiles restorable, so Undo restores the real profile (same
   * id, same fingerprint, same cookies), not a copy. The row is put back from
   * memory once the restore lands, which costs no re-walk.
   */
  const deleteProfile = useCallback(
    async (profile: GoLoginProfile) => {
      setDeleting(true);
      try {
        await authFetch(`/api/gologin/manage/profiles/${encodeURIComponent(profile.id)}`, {
          method: 'DELETE',
        });
        removeProfile(profile.id);
        setConfirmDelete(null);
        undoToast(
          `Deleted ${profile.name || 'the profile'}.`,
          () => {
            void authFetch(`/api/gologin/manage/profiles/${encodeURIComponent(profile.id)}/restore`, {
              method: 'POST',
            })
              .then(() => {
                upsertProfile(profile);
                toast.success(`Restored ${profile.name || 'the profile'}.`);
              })
              .catch((err: unknown) =>
                toast.danger(err instanceof Error ? err.message : 'Could not restore it.'),
              );
          },
          { success: true, timeout: 10_000 },
        );
      } catch (err) {
        toast.danger(err instanceof Error ? err.message : 'Could not delete that profile.');
      } finally {
        setDeleting(false);
      }
    },
    [authFetch, removeProfile, upsertProfile],
  );

  /**
   * Who has a profile open — the one derivation, from this machine's session map
   * and the live lock snapshot, for the Edit panel and the Delete guard.
   */
  const holderOf = (profileId: string): ProfileHolder | null => {
    const session = sessions[profileId];
    if (session && isLive(session)) return { self: true, name: 'You' };
    const lock = locks[profileId];
    if (!lock) return null;
    return lock.uid === userData?.uid
      ? { self: true, name: 'You' }
      : { self: false, name: lock.displayName || 'Someone' };
  };
  const deleteHolder = confirmDelete ? holderOf(confirmDelete.id) : null;

  /**
   * Open Sharing — people-first from the header, or on one profile's own
   * "who can open this?" view from a row, addressed by id (a name search would
   * also match every profile whose name contains it).
   */
  const openSharing = (profile: GoLoginProfile | null = null) => {
    setShareFocus(profile ? { id: profile.id, name: profile.name } : null);
    setDialog('sharing');
  };

  /**
   * Launch, unless GoLogin's own flag says the profile is already open
   * somewhere Bluu cannot see. Bluu's lock blocks a colleague launching through
   * Bluu; it cannot see someone running the profile in GoLogin's own app. The
   * flag is only as fresh as the listing, so this asks rather than refuses —
   * but opening it too puts one account on two devices and two IPs, which is
   * the thing an anti-detect profile exists to avoid.
   */
  const requestLaunch = (profileId: string, name?: string) => {
    const profile = profiles.find((p) => p.id === profileId);
    const status = sessions[profileId]?.status;
    const liveHere = status === 'running' || status === 'starting';
    if (profile?.isRunning && !locks[profileId] && !liveHere) {
      setConfirmLaunch(profile);
      return Promise.resolve(false);
    }
    return launchSession(profileId, name);
  };

  // ── State 1: not linked yet ────────────────────────────────────────
  // `accountLoading` is only ever true on a cold window with no seed, so this
  // skeleton is the rare case rather than the usual one.
  // One loading screen for the whole connect, rather than three skeletons
  // flashing in turn while GoLogin answers — see `ConnectingScreen`.
  if (accountLoading) return <ConnectingScreen stage="account" />;

  // ── State 1a: the seat could not be checked ────────────────────────
  // Checked BEFORE membership, because a failed lookup leaves `account` at its
  // empty default — and reading that as "not a member" reports a fact we do not
  // have. A missing `GL_API_TOKEN` on the server used to surface here as "ask an
  // admin to add you", which sent the reader after the wrong remedy entirely.
  if (accountError) {
    return (
      <Notice
        title="Could not check your GoLogin access"
        body={accountError}
        action={{ label: 'Try again', onClick: reloadAccount }}
      />
    );
  }

  // ── State 1b: no GoLogin seat ──────────────────────────────────────
  // Ahead of onboarding on purpose. A free GoLogin account cannot generate an
  // API token — only a paid workspace member can — so walking a non-member
  // through step 3 would send them after something that does not exist for
  // them. Admins never reach this: they operate on the master token and the
  // server reports them as members without consulting GoLogin.
  if (!account.member) {
    return (
      <Notice
        title="You have not been added to GoLogin yet"
        body="GoLogin needs a workspace seat, which an admin grants. Ask one to add you — this window picks it up the moment they have."
        // Was "then reopen this window", which is a workaround dressed up as an
        // instruction: the seat check is one cheap request and the operator can
        // simply ask for it again.
        action={{ label: 'Check again', onClick: reloadAccount }}
      />
    );
  }

  if (!account.linked) {
    return (
      <div className="relative h-full w-full">
        <GoLoginOnboarding
          orbita={orbita.state}
          orbitaSupported={orbita.supported}
          orbitaInstalled={orbita.installed}
          glEmail={account.glEmail}
          joined={account.joined}
          onDownloadOrbita={() => void orbita.ensure()}
          onSubmitKey={link}
          // Step 2 completes in another application. Without this the operator
          // accepts the invitation in their inbox, comes back, and finds the
          // step still unticked with nothing on screen to do about it.
          onRecheck={reloadAccount}
        />
      </div>
    );
  }

  // ── State 3: GoLogin is refusing the token ─────────────────────────
  // Its own screen, not the inline error below, because the remedy is a new key
  // and the inline error's only control is a Retry that cannot work. Unlinking
  // is what returns them to onboarding step 3 — there is no other route to the
  // paste field once an account is linked.
  if (errorCode === 'invalid-token') {
    return (
      <Notice
        title="GoLogin is not accepting your API token"
        body={`${SESSION_ERRORS['invalid-token']} In GoLogin, sign in as ${account.glEmail || 'your workspace address'} and create a new token under API & MCP.`}
        action={{
          label: 'Replace my token',
          variant: 'primary',
          onClick: () => {
            void unlink().catch(() =>
              toast.danger('Could not clear the old token. Try again in a moment.'),
            );
          },
        }}
      />
    );
  }

  // The first listing, only: a Refresh keeps the list on screen and spins its
  // own button. The window renders once, when there is a list to render.
  if (loading) return <ConnectingScreen stage="profiles" />;

  const guarding = closeGuard.blocked && stillBusy;
  const typed = query.trim();
  // A read that failed has no count, and "0 profiles" above the error would be one.
  const countLine = error && profiles.length === 0 ? '' : [
    hasMore ? `Showing ${visible.length} of ${filtered.length}` : plural(filtered.length, 'profile'),
    isFiltered && filtered.length !== profiles.length && `${profiles.length} in total`,
    truncated && `the workspace has ${total}, showing the first ${profiles.length}`,
    // Nothing here polls, because polling GoLogin is what revokes the API token.
    // So the list owes the reader its age.
    fetchedAt && `read ${fetchedAt}`,
  ].filter(Boolean).join(' · ');

  return (
    <>
      <div className="flex h-full w-full flex-col bg-background" onKeyDown={onKeyDown} tabIndex={-1}>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-separator px-6">
          <h1 className="mr-auto text-base font-semibold">GoLogin</h1>
          {/* Each control exists only for someone who can use it. */}
          <Button variant="ghost" size="sm" onPress={refresh} isDisabled={!isOnline} isPending={refreshing}>
            {refreshing ? <Spinner size="sm" color="current" className="activity-spinner" /> : <RefreshCcw className="size-4" aria-hidden />}
            Refresh
          </Button>
          {caps.members && <Button variant="secondary" size="sm" onPress={() => setDialog('members')}>Members</Button>}
          {caps.sharing && <Button variant="secondary" size="sm" onPress={() => openSharing()}>Sharing</Button>}
          {caps.profiles && (
            <Button size="sm" onPress={() => setDialog('new')} isDisabled={!isOnline}>
              <Plus className="size-4" aria-hidden /> New profile
            </Button>
          )}
        </header>

        {/* Scrolls as a whole only when the window is too short to leave the list its
            minimum height; otherwise the list scrolls by itself. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex shrink-0 flex-col gap-3 px-6 pt-6">
          <SearchInput ref={searchRef} variant="primary" label="Search profiles" value={query} onChange={setQuery} />

          {/* Folders narrow the search. Capped, because this row grows with the
              workspace and the window does not; the chosen one always shows. */}
          {profiles.length > 0 && (folderFacets.length > 0 || pinnedTotal > 0 || caps.folders) && (
            <div className="flex items-start gap-3">
              <TagGroup
                aria-label="Folder"
                selectionMode="single"
                size="lg"
                className="min-w-0 flex-1"
                selectedKeys={[activeFolder ?? ALL]}
                onSelectionChange={(keys) => {
                  const [key] = keys === 'all' ? [] : [...keys];
                  // Pressing the chosen one again clears it.
                  if (key === MORE) setAllFolders((prev) => !prev);
                  else setFolder(key === undefined || key === ALL ? null : String(key));
                }}
              >
                <TagGroup.List>
                  <Tag id={ALL} textValue="All">All <Count n={searchMatches.length} /></Tag>
                  {/* Bluu's own, this reader's pins. It stays at a zero count while a
                      search hides every pin: a filter that vanishes cannot be cleared. */}
                  {pinnedTotal > 0 && (
                    <Tag id={PINNED} textValue="Pinned"><Pin aria-hidden /> Pinned <Count n={pinnedInSearch} /></Tag>
                  )}
                  {visibleFacets.map(([name, count]) => (
                    <Tag key={name} id={name} textValue={name}>{name} <Count n={count} /></Tag>
                  ))}
                  {/* Tested against the total: expanded, nothing is hidden, and this is
                      the only control that collapses the row again. */}
                  {folderFacets.length > FOLDER_CHIP_CAP && (
                    <Tag id={MORE} textValue={allFolders ? 'Show fewer' : 'Show more'}>
                      {allFolders ? 'Show fewer' : `+${hiddenFacetCount} more`}
                    </Tag>
                  )}
                </TagGroup.List>
              </TagGroup>
              {caps.folders && (
                <Button variant="ghost" size="sm" onPress={() => setDialog('folders')} isDisabled={!isOnline}>
                  <FolderCog className="size-4" aria-hidden /> Edit folders
                </Button>
              )}
            </div>
          )}

          <p className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-muted">
            {countLine}
            {!isOnline && (
              <span className="flex items-center gap-1.5 text-warning-soft-foreground">
                <WifiOff className="size-3.5" aria-hidden /> Offline, showing the last loaded profiles
              </span>
            )}
          </p>

          {/* The one state worth interrupting for: quitting over it loses the
              operator's work. Blue, because nothing has failed. */}
          {stillSaving && (
            <Alert status="accent" role="status">
              <Alert.Indicator><Spinner size="sm" className="activity-spinner" /></Alert.Indicator>
              <Alert.Content>
                <Alert.Title>Saving {plural(savingProfiles.length, 'profile')} back to GoLogin</Alert.Title>
                <Alert.Description>Keep Bluu open until this finishes, or the session is lost.</Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          {/* The next Launch would be a large download that covers the window, so it is
              offered now instead of being found out mid-task. */}
          {orbita.supported && !orbita.loading && !orbita.installed && !orbita.busy && (
            <Alert>
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>The Orbita browser is not installed</Alert.Title>
                <Alert.Description>The first launch downloads it.</Alert.Description>
              </Alert.Content>
              <Button size="sm" variant="secondary" onPress={() => void orbita.ensure()}>Install it now</Button>
            </Alert>
          )}

          {/* Every profile open on this machine, outside the list's scroll and outside
              every filter, so stopping one never means hunting for it. Always shown:
              appearing on the first launch would push the list down under the cursor. */}
          {sessionsSupported && (
            <Card className={`gap-0 pt-3 ${openProfiles.length > 0 ? 'pb-1' : 'pb-3'}`}>
              <Card.Header className="flex-row items-center gap-2">
                <h2 id="gologin-open-heading" className="text-sm font-medium">Open on this machine</h2>
                {openProfiles.length > 0 && (
                  <Chip size="sm" variant="soft" color="success" className="tabular-nums">{openProfiles.length}</Chip>
                )}
              </Card.Header>
              <Card.Content>
                {openProfiles.length > 0 ? (
                  <ul data-profile-rows aria-labelledby="gologin-open-heading" className="max-h-[35vh] divide-y divide-separator overflow-y-auto overscroll-contain">
                    {openProfiles.map(renderRow)}
                  </ul>
                ) : (
                  <p className="pt-1 text-sm text-muted">No profiles open. Launch one below.</p>
                )}
              </Card.Content>
            </Card>
          )}
        </div>

        <main className="mt-2 min-h-64 flex-1 basis-0 overflow-y-auto px-6 pb-6">
          {error ? (
            <LoadError message={error} onRetry={refresh} />
          ) : filtered.length > 0 ? (
            <>
              {/* The same side inset as the panel above, so both lists line up. */}
              <ul data-profile-rows aria-label="Profiles" className="divide-y divide-separator px-4">
                {visible.map(renderRow)}
              </ul>
              {hasMore && <div ref={sentinelRef} className="h-px" aria-hidden />}
            </>
          ) : profiles.length === 0 ? (
            <PageEmptyState icon={MonitorX} title="No profiles yet" description="Profiles shared with you will appear here." />
          ) : base.length === 0 && openProfiles.length > 0 && !isFiltered ? (
            <p className="px-4 py-3 text-sm text-muted">Every profile is open, in the panel above.</p>
          ) : activeFolder && searchMatches.length > 0 ? (
            // Pinned is the default, so "search for one I have not pinned" is the
            // everyday case: lead to the match and keep what was typed.
            <PageEmptyState
              icon={SearchX}
              title={typed ? `Nothing here matches “${typed}”` : 'Nothing else here'}
              description={`Only ${activeFolder === PINNED ? 'pinned profiles' : activeFolder} that are not already open show here.`}
              action={
                <Button variant="secondary" onPress={() => setFolder(null)}>
                  Show {searchMatches.length} in All
                </Button>
              }
            />
          ) : (
            <PageEmptyState
              icon={SearchX}
              title={`Nothing matches “${typed}”`}
              description={`The search is hiding all ${plural(profiles.length, 'profile')}.`}
              action={<Button variant="secondary" onPress={() => setQuery('')}>Clear search</Button>}
            />
          )}
        </main>
        </div>
      </div>

      {/* Each management surface mounts only for someone who can use it, and only
          while it is open, except New profile, which keeps a half-filled form. */}
      {caps.members && dialog === 'members' && (
        <MembersDialog
          onClose={() => setDialog(null)}
          // A seat change reaches the person's own list on their next fetch; an
          // admin changing their *own* access should see it now.
          onChanged={refresh}
        />
      )}
      {caps.sharing && dialog === 'sharing' && (
        <SharingDialog onClose={() => setDialog(null)} focusProfile={shareFocus} myUid={userData?.uid} onChanged={refresh} />
      )}
      {caps.folders && dialog === 'folders' && (
        <EditFoldersDialog onClose={() => setDialog(null)} onChanged={refresh} />
      )}
      {caps.profiles && (
        <NewProfileDialog
          open={dialog === 'new'}
          onOpenChange={(open) => setDialog(open ? 'new' : null)}
          onCreated={upsertProfile}
        />
      )}
      {caps.profiles && editingId && (
        <EditProfileSheet
          key={editingId}
          profileId={editingId}
          onClose={() => setEditingId(null)}
          onSaved={upsertProfile}
          canEditFolders={caps.folders}
          holder={holderOf(editingId)}
        />
      )}
      {caps.folders && folderTarget && (
        <AddToFolderDialog
          key={folderTarget.id}
          profile={folderTarget}
          onClose={() => setFolderTarget(null)}
          onSaved={(profileId, names) => {
            // Keep Bluu's plumbing folders on the row: they are what makes the
            // profile visible to its operators, and only Sharing changes them.
            const current = profiles.find((p) => p.id === profileId);
            patchProfile(profileId, {
              folders: [...names, ...(current?.folders.filter(isManagedGoLoginFolder) ?? [])],
            });
          }}
        />
      )}

      <ConfirmDialog
        open={!!confirmLaunch}
        status="warning"
        title={`${confirmLaunch?.name || 'This profile'} may already be open`}
        body={`${
          confirmLaunch?.runningUserEmail
            ? `GoLogin reported ${confirmLaunch.runningUserEmail} running it outside Bluu`
            : 'GoLogin reported it running outside Bluu'
        }${fetchedAt ? ` (as of ${fetchedAt})` : ''}. Opening it again signs one account in from two devices and two IPs, which can get it flagged. Launch only if you know that session has ended. Refresh first to check.`}
        cancelLabel="Cancel"
        confirmLabel="Launch anyway"
        onCancel={() => setConfirmLaunch(null)}
        onConfirm={() => {
          if (!confirmLaunch) return;
          const { id, name } = confirmLaunch;
          setConfirmLaunch(null);
          void launchSession(id, name || undefined);
        }}
      />

      {/* Confirmed even though it can be undone: the account inside is someone's live
          login. Refused while anyone has it open, here and on the server. */}
      <ConfirmDialog
        open={!!confirmDelete}
        title={`Delete ${confirmDelete?.name || 'this profile'}?`}
        body={
          deleteHolder
            ? `${holderHas(deleteHolder)} it open right now. It can be deleted once it is closed.`
            : 'It disappears for everyone it is shared with, along with its saved logins and cookies. You can undo this for 10 seconds; after that, restoring it means GoLogin’s own app.'
        }
        cancelLabel="Cancel"
        confirmLabel="Delete profile"
        pending={deleting}
        confirmDisabled={!!deleteHolder}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { if (confirmDelete) void deleteProfile(confirmDelete); }}
      />

      {/* It ends a colleague's session on another machine and cannot be undone, so it
          names them and says what it costs. */}
      <ConfirmDialog
        open={!!confirmRelease}
        title={`Release ${confirmRelease?.name} from ${confirmRelease?.holder}?`}
        body={`This clears Bluu’s lock so anyone assigned the profile can open it. It does not close ${confirmRelease?.holder}’s browser: if theirs is still open, their session will not be saved back to GoLogin and two people could end up signed into the same account. Use it when their machine is unreachable, not to jump a queue.`}
        cancelLabel="Cancel"
        confirmLabel="Release"
        onCancel={() => setConfirmRelease(null)}
        onConfirm={() => {
          if (!confirmRelease) return;
          const { id, name, holder } = confirmRelease;
          setConfirmRelease(null);
          void forceRelease(id, name, holder);
        }}
      />

      {/* The close guard goes first: a download can be resumed, an interrupted upload
          cannot. One at a time, so neither can ever cover the other. */}
      {guarding ? (
        <CloseGuard profiles={busyProfiles} closing={closeGuard.closing} onDecision={closeGuard.decide} />
      ) : (
        orbita.busy && <OrbitaGate state={orbita.state} />
      )}
    </>
  );
}

function Count({ n }: { n: number }) {
  return <span className="tabular-nums opacity-80">{n}</span>;
}

/** How many of these profiles are pinned. */
function countPinned(list: GoLoginProfile[], pinned: ReadonlySet<string>): number {
  let n = 0;
  for (const p of list) if (pinned.has(p.id)) n++;
  return n;
}
