'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { getCache, setCache, invalidateCache } from '@/lib/queryCache';
import type { Creator } from '@/lib/campaignTracking';

/**
 * The creator list, as a **module-level shared store**.
 *
 * ## Archived accounts are in the store, not in the pickers
 *
 * The store holds every account, archived ones flagged `isArchived`. The id
 * index (`useCreatorMap`, which every chip and avatar resolves through) spans
 * all of them, because history — a shift, a sale, a payslip — must still name a
 * creator archived since. The list views (`useCreators`,
 * `useAssignableAccounts`) are what pickers iterate, and they drop archived
 * accounts.
 *
 * ## Why a store rather than per-hook state
 *
 * This used to hold its own `useState` + `useEffect` per call site, which was
 * fine when a page called it once. It is not fine now that `CreatorChip` calls
 * it: a month calendar renders thirty-odd chips, and each one was mounting its
 * own effect, reading `sessionStorage`, and `JSON.parse`-ing the whole creator
 * list — thirty parses and thirty subscriptions to produce the same array.
 *
 * With one store there is exactly **one** parse, **one** fetch (concurrent
 * mounts share the in-flight promise), and **one** array identity. Every
 * consumer reads the same snapshot, so adding a chip costs a render and nothing
 * else.
 *
 * `useSyncExternalStore` is the right primitive for this: no effect per
 * consumer, no cascading render on mount, and a snapshot React can rely on
 * being stable. `getSnapshot` therefore returns the *stored* array, never a new
 * one — returning a fresh `[]` or a `.filter()` here would make React loop.
 */

// v3: the cached list now includes archived accounts.
// v4: rows carry `isAiCreator` — a v3 entry would offer AI creators to the
// content pickers until it expired.
// v5: rows carry `platform` — a v4 entry would read every account as OnlyFans
// in the custom-request account step until it expired.
const CACHE_KEY = 'bluu_creators_v5';
const TTL = 5 * 60 * 1000;

/** Stable empty snapshot. A new `[]` per call would spin `useSyncExternalStore`. */
const EMPTY: Creator[] = [];

let snapshot: Creator[] = EMPTY;
let fetchedAt = 0;
let inFlight: Promise<void> | null = null;
let hydratedFromCache = false;
/** The last load failed. Only matters while there is no snapshot to show instead. */
let loadFailed = false;

const listeners = new Set<() => void>();

/** Derived id→account index, rebuilt only when the snapshot itself changes. */
let indexSource: Creator[] = EMPTY;
let index: Map<string, Creator> = new Map();

/** Derived non-archived view, rebuilt on the same trigger. */
let activeSource: Creator[] = EMPTY;
let active: Creator[] = EMPTY;

/** Derived creators-only view, rebuilt on the same trigger. */
let creatorsOnlySource: Creator[] = EMPTY;
let creatorsOnly: Creator[] = EMPTY;

function emit(): void {
  for (const listener of listeners) listener();
}

function setSnapshot(next: Creator[]): void {
  snapshot = next;
  fetchedAt = Date.now();
  loadFailed = false;
  emit();
}

/**
 * Read the sessionStorage cache once per page load, not once per consumer.
 *
 * Runs at module init rather than on first subscribe, so the very first render
 * already sees the cached list. Hydrating inside `subscribe` would work —
 * React re-renders when the store changes between render and subscribe — but it
 * makes correctness depend on a subtlety of `useSyncExternalStore`, and the
 * first paint would flash empty avatars for a frame.
 *
 * Guarded on `window` because this module is also evaluated on the server during
 * SSR, where `sessionStorage` does not exist. `getCache` swallows that anyway;
 * the guard makes the intent explicit.
 */
function hydrate(): void {
  if (hydratedFromCache || typeof window === 'undefined') return;
  hydratedFromCache = true;

  const cached = getCache<Creator[]>(CACHE_KEY, TTL);
  if (cached) {
    snapshot = cached;
    fetchedAt = Date.now();
  }
}

hydrate();

/**
 * Fetch, unless a fresh snapshot is already in hand or a request is already out.
 *
 * The in-flight guard is what makes thirty simultaneous chip mounts cost one
 * request instead of thirty.
 */
function ensureLoaded(getToken: () => Promise<string>): void {
  if (inFlight) return;
  if (snapshot !== EMPTY && Date.now() - fetchedAt < TTL) return;

  inFlight = (async () => {
    try {
      const token = await getToken();
      const res = await fetch('/api/creators', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`Creators failed to load: ${res.status}`);

      const data = (await res.json()) as { creators?: Creator[] };

      // Everything, archived included — the views below decide what a picker
      // sees. An inactive (portal-login-disabled) creator is not archived.
      const all = data.creators ?? [];

      setCache(CACHE_KEY, all);
      setSnapshot(all);
    } catch {
      // A failed load leaves the previous snapshot in place. Creator names are
      // decoration on most surfaces; blanking them on a transient error would be
      // worse than showing slightly stale ones. A page whose rows *are* the
      // creators reads `useCreatorsStatus` instead of guessing from an empty list.
      loadFailed = true;
      emit();
    } finally {
      inFlight = null;
    }
  })();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getIndex(): Map<string, Creator> {
  if (indexSource !== snapshot) {
    indexSource = snapshot;
    index = new Map(snapshot.map(creator => [creator.creatorID, creator]));
  }
  return index;
}

/** Accounts that are not archived — what a picker may offer. */
function getActive(): Creator[] {
  if (activeSource !== snapshot) {
    activeSource = snapshot;
    const filtered = snapshot.filter(c => c.isArchived !== true);
    active = filtered.length === snapshot.length ? snapshot : filtered;
  }
  return active;
}

/**
 * Active creators without their sub-accounts.
 *
 * Cached on the snapshot's identity rather than filtered per consumer: a fresh
 * `.filter()` inside `getSnapshot` returns a new array every call, which is the
 * one thing `useSyncExternalStore` cannot tolerate — it would re-render forever.
 */
function getCreatorsOnly(): Creator[] {
  const source = getActive();
  if (creatorsOnlySource !== source) {
    creatorsOnlySource = source;
    const filtered = source.filter(c => !c.isSubAccount);
    // Reuse the active view when nothing was filtered, so the two share an
    // identity for the (common) case of no sub-accounts at all.
    creatorsOnly = filtered.length === source.length ? source : filtered;
  }
  return creatorsOnly;
}

/** Derived real-creators-only view (no sub-accounts, no AI creators). */
let contentCreatorsSource: Creator[] = EMPTY;
let contentCreators: Creator[] = EMPTY;

/**
 * {@link getCreatorsOnly} without AI creators — the accounts a custom request
 * or content plan can be raised against. Identity-cached for the same
 * reason as the views above.
 */
function getContentCreators(): Creator[] {
  const source = getCreatorsOnly();
  if (contentCreatorsSource !== source) {
    contentCreatorsSource = source;
    const filtered = source.filter(c => c.isAiCreator !== true);
    contentCreators = filtered.length === source.length ? source : filtered;
  }
  return contentCreators;
}

const getActiveSnapshot = () => getActive();
const getContentCreatorsSnapshot = () => getContentCreators();
const getCreatorsOnlySnapshot = () => getCreatorsOnly();
const getIndexSnapshot = () => getIndex();
/** SSR: a stable empty index, for the same reason as the empty list. */
const EMPTY_INDEX: Map<string, Creator> = new Map();
const getServerIndexSnapshot = () => EMPTY_INDEX;
/** SSR has no creators and no sessionStorage; the stable empty list is correct. */
const getServerSnapshot = () => EMPTY;

/**
 * Active creators, **without** their sub-accounts (5-min sessionStorage TTL).
 *
 * The default view, because most surfaces are about the creator as a brand — a
 * custom request, a campaign, a content plan are raised against Cole, not
 * against "Cole (Fansly)". Shift assignment wants the lot and uses
 * {@link useAssignableAccounts}.
 */
export function useCreators(): Creator[] {
  const { user } = useAuth();

  const creators = useSyncExternalStore(subscribe, getCreatorsOnlySnapshot, getServerSnapshot);

  // The one piece of per-consumer work left, and it is a guarded no-op after the
  // first: `ensureLoaded` returns immediately when the snapshot is fresh or a
  // request is already out. It never sets state synchronously — the store
  // updates from the resolved promise.
  useEffect(() => {
    if (user) ensureLoaded(() => user.getIdToken());
  }, [user]);

  return creators;
}

/**
 * Active **real** creators — {@link useCreators} without AI creators.
 *
 * For Custom Requests and Content Planning: an AI creator has no person behind
 * it to fulfil a request or post content, and exists only so its sales import.
 * Everything that is about the account's *sales* or its fans — Campaigns,
 * OnlyFans Analytics, the creator combobox on sales/fans/disputes, shift
 * assignment — keeps using the broader views, where AI creators belong.
 */
export function useContentCreators(): Creator[] {
  const { user } = useAuth();

  const creators = useSyncExternalStore(subscribe, getContentCreatorsSnapshot, getServerSnapshot);

  useEffect(() => {
    if (user) ensureLoaded(() => user.getIdToken());
  }, [user]);

  return creators;
}

/**
 * Every assignable account — creators **and** their sub-accounts, grouped so
 * each creator is followed by its own.
 *
 * This is the list a shift assignment picker needs: a sub-account is a peer for
 * assignment and pay, and one agent can hold Cole while another holds
 * Cole (Fansly).
 */
export function useAssignableAccounts(): Creator[] {
  const { user } = useAuth();

  const accounts = useSyncExternalStore(subscribe, getActiveSnapshot, getServerSnapshot);

  useEffect(() => {
    if (user) ensureLoaded(() => user.getIdToken());
  }, [user]);

  return accounts;
}

/**
 * Every account keyed by id — creators and sub-accounts both, **archived
 * included** (check `isArchived`). A lookup, never a list to pick from.
 *
 * For surfaces that look an id up rather than iterate: a chip resolving one, a
 * calendar cell resolving four. It must span both kinds, because
 * `shifts.creatorIds` does. The Map is memoised on the snapshot's identity, so
 * it is rebuilt when the list actually changes and shared by every consumer in
 * between.
 */
export function useCreatorMap(): Map<string, Creator> {
  const { user } = useAuth();

  const map = useSyncExternalStore(subscribe, getIndexSnapshot, getServerIndexSnapshot);

  useEffect(() => {
    if (user) ensureLoaded(() => user.getIdToken());
  }, [user]);

  return map;
}

export type CreatorsStatus = 'loading' | 'ready' | 'failed';

const getStatusSnapshot = (): CreatorsStatus =>
  snapshot !== EMPTY ? 'ready' : loadFailed ? 'failed' : 'loading';
const getServerStatusSnapshot = (): CreatorsStatus => 'loading';

/**
 * Whether the roster has an answer — for a page that would otherwise show a
 * failed load as "no creators". Does not load it; pair it with a list hook.
 */
export function useCreatorsStatus(): CreatorsStatus {
  return useSyncExternalStore(subscribe, getStatusSnapshot, getServerStatusSnapshot);
}

/**
 * Force a refetch after changing the roster — adding, archiving or deleting a
 * creator or one of their sub-accounts.
 *
 * **Any surface that mutates the roster must call this.** The admin screens have
 * their own `/api/admin/creators` fetch, which is a completely separate data
 * path from this store; refreshing that one leaves every picker in the app
 * holding the old list. A deleted sub-account then stays selectable and the
 * shift route rejects it as an unknown account — which is exactly the bug that
 * put this comment here.
 *
 * Clearing `sessionStorage` matters as much as resetting the timestamp: the
 * cache outlives a page reload, and `hydrate()` reads it once at module init, so
 * a stale entry would survive the very reload someone reaches for when a picker
 * looks wrong.
 */
export function useRefreshCreators(): () => void {
  const { user } = useAuth();
  return useCallback(() => {
    if (!user) return;
    invalidateCache(CACHE_KEY);
    fetchedAt = 0;
    ensureLoaded(() => user.getIdToken());
  }, [user]);
}
