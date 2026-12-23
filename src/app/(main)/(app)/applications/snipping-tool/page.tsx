'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, ImageUpscale, MonitorDown, SearchX, Upload } from 'lucide-react';
import { AlertDialog, Button, Skeleton, toast } from '@heroui/react';
import { PageActions } from '@/components/frame/PageTitleContext';
import { PageEmptyState } from '@/components/states/PageEmptyState';
import { auth } from '@/firebase-config';
import { useUserData } from '@/hooks/useUserData';
import { useViewerTimezone } from '@/hooks/useViewerTimezone';
import { getDayBoundsUTC } from '@/lib/utils/timezone';
import { startSnip } from '@/components/snips/snipClient';
import { copyText } from '@/lib/copyText';
import {
  SNIP_MIC_MIN_APP_VERSION,
  SNIP_VIDEO_MIN_APP_VERSION,
  SNIPPING_TOOL_MIN_APP_VERSION,
  formatSnipShortcut,
  resolveSnipSettings,
  snipExpiryLabel,
  snipRetentionLabel,
} from '@/lib/snips';
import { importSnip, type SnipImportMeta } from '@/lib/snipUpload';
import { meetsMinVersion } from '@/lib/appVersion';
import { useAppVersion } from '@/hooks/useAppVersion';
import type { SnipPage, SnipRow } from '@/types/snips';
import { PendingUploads } from './_components/PendingUploads';
import { SnipCard } from './_components/SnipCard';
import { SnipDetailsDialog } from './_components/SnipDetailsDialog';
import { SnipDateRangeFilter, snipRangeLabel, type SnipDayRange } from './_components/SnipDateRangeFilter';
import { SnipImportDialog } from './_components/SnipImportDialog';
import { SnipSettingsPopover } from './_components/SnipSettingsPopover';

/**
 * Snipping Tool — the library.
 *
 * **Capture does not happen here.** The shortcut and the tray item are native
 * and work with no window open (see `SnipController` and the snip section of
 * `electron/main.js`); this page is where the results live, where links are
 * copied, and where the settings that arm those native surfaces are changed. The
 * "New Snip" button is a convenience for a user who is already looking at it,
 * not the primary path.
 */
/**
 * What a user on too old a shell sees instead of the library (REDESIGN.md
 * §4.6, "Shell too old").
 *
 * A whole-page state rather than a disabled button because *nothing* here
 * works on an old build: the shortcut cannot be armed, the tray item cannot be
 * planted, and New Snip has no IPC to call. The version is stated because
 * "update the app" is unactionable if you cannot tell whether you already did.
 */
function UpdateRequired({ version }: { version: string | null }) {
  return (
    <PageEmptyState
      icon={MonitorDown}
      title={`Needs desktop app version ${SNIPPING_TOOL_MIN_APP_VERSION} or newer`}
      description={
        <>
          {version ? <>You are on <span className="tabular-nums">{version}</span>. </> : null}
          Screen capture runs in the desktop app itself, so it cannot arrive with a
          page refresh. You will be prompted to update when the build is released;
          quit and reopen the app if you have already installed it.
        </>
      }
    />
  );
}

/** The grid's loading shape, so nothing jumps when the rows land. */
function GridSkeleton({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <li key={i} aria-hidden="true">
          <Skeleton className="h-[13.5rem] rounded-xl" />
        </li>
      ))}
    </>
  );
}

const GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';

export default function SnippingToolPage() {
  const { userData } = useUserData();
  const { version, status: versionStatus } = useAppVersion();
  const { timezone } = useViewerTimezone();

  const [snips, setSnips] = useState<SnipRow[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [importing, setImporting] = useState(false);
  // One dialog for the whole grid, holding the row being edited — not one
  // mounted per card, which on a 24-cell page would be 24 `Dialog` portals for
  // a surface at most one of them ever opens.
  //
  // Each dialog keeps its row after closing and has its own open flag, so the
  // exit animation still shows the row it was about rather than going blank.
  const [editing, setEditing] = useState<SnipRow | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  // The row awaiting delete confirmation — one dialog for the grid, likewise.
  const [deleting, setDeleting] = useState<SnipRow | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // The date filter, as calendar days in the viewer's zone. Null = the whole
  // library. Resolved to UTC instants below, where the request is built.
  const [dayRange, setDayRange] = useState<SnipDayRange | null>(null);
  // Seeded from the user agent rather than defaulting to `other`: the IPC answer
  // arrives a tick later, and until it does a Mac would render the shortcut as
  // "Ctrl + Shift + S" in the page's own description — wrong, and prominent.
  const [platform, setPlatform] = useState<'darwin' | 'other'>(() =>
    typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent) ? 'darwin' : 'other',
  );

  // Settings ride down on the `users/{uid}` snapshot, which is already open — no
  // fetch, and a change made in another window arrives live. Only the *save*
  // goes over HTTP.
  //
  // DERIVED, not mirrored into state. `users/{uid}` is rewritten by presence
  // every ten minutes, so an effect keyed on the snapshot would re-set identical
  // state on a timer (rule 9i's dependency trap, in its re-render form). The
  // popover keeps its own optimistic draft for the instant a save is in flight;
  // this is the authority it reconciles back to.
  const settings = useMemo(
    () => resolveSnipSettings(userData?.snipSettings),
    [userData?.snipSettings],
  );

  // The filter as the server understands it: inclusive UTC bounds. Two numbers
  // (not an object) so everything downstream can depend on them by value — an
  // object rebuilt each render would refetch the library on every one.
  const fromMs = dayRange ? getDayBoundsUTC(dayRange.from, timezone).start : null;
  const toMs = dayRange ? getDayBoundsUTC(dayRange.to, timezone).end : null;

  /** Whether a row created just now belongs in the grid under the current filter. */
  const inRange = useCallback(
    (snip: SnipRow) => {
      if (fromMs === null || toMs === null) return true;
      const ms = Date.parse(snip.createdAt);
      return ms >= fromMs && ms <= toMs;
    },
    [fromMs, toMs],
  );

  useEffect(() => {
    let cancelled = false;
    window.electronAPI?.app?.getPlatform?.()
      .then(p => { if (!cancelled) setPlatform(p === 'darwin' ? 'darwin' : 'other'); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Two guards, because the two kinds of load want opposite answers to "one is
  // already running". A *next page* stands down — the observer fires more than
  // once for the same sentinel and a second request would fetch the same rows.
  // A *reload* preempts, so Try again is never a click that does nothing; the
  // sequence stamp is what stops the abandoned response landing on top of it.
  const inFlight = useRef(false);
  const sequence = useRef(0);

  const loadPage = useCallback(async (from: string | null) => {
    if (from !== null && inFlight.current) return;
    const stamp = from === null ? ++sequence.current : sequence.current;
    inFlight.current = true;
    if (from !== null) setLoadingMore(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired — sign in again.');
      const params = new URLSearchParams();
      if (from) params.set('cursor', from);
      if (fromMs !== null && toMs !== null) {
        params.set('from', String(fromMs));
        params.set('to', String(toMs));
      }
      const query = params.toString();
      const url = query ? `/api/snips?${query}` : '/api/snips';
      const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
      if (!res.ok) throw new Error(from ? 'Could not load more snips' : 'Could not load your snips');
      const page = (await res.json()) as SnipPage;
      if (stamp !== sequence.current) return;

      setSnips(prev => {
        if (from === null || !prev) return page.snips;
        // A capture taken mid-scroll is already at the top of the list; the
        // page that follows must not put a second copy of it further down.
        const seen = new Set(prev.map(s => s.id));
        return [...prev, ...page.snips.filter(s => !seen.has(s.id))];
      });
      setCursor(page.nextCursor);
      if (page.total !== null) setTotal(page.total);
      setError(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : from
            ? 'Could not load more snips'
            : 'Could not load your snips';
      if (stamp !== sequence.current) return;
      setError(message);
      // A failed *next* page keeps the rows already on screen — only the first
      // one has nothing to preserve.
      if (from === null) setSnips([]);
    } finally {
      // Only the current attempt clears the flag — a preempted one finishing
      // late must not reopen the door on the request that replaced it.
      if (stamp === sequence.current) {
        inFlight.current = false;
        setLoadingMore(false);
      }
    }
  }, [fromMs, toMs]);

  const load = useCallback(() => loadPage(null), [loadPage]);

  // `loadPage` sets state only after its first `await` (and never synchronously
  // for a first page), which the rule cannot see through the callback.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  // The next page arrives before the user reaches the end of this one: the
  // sentinel sits under the grid with 600px of lead, so scrolling is continuous
  // rather than punctuated by a wait. It is attached to the same element the
  // "Load more" button lives in, which is what keeps the keyboard path — and a
  // browser with no observer — on exactly one control instead of a hidden one.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  // `total` is what lets an exactly-divisible library stop cleanly: without it
  // a full last page always leaves a cursor, and the grid ends on one request
  // that returns nothing.
  const hasMore =
    cursor !== null && snips !== null && (total === null || snips.length < total);
  const canLoadMore = hasMore && !error;
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !canLoadMore || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      entries => { if (entries.some(e => e.isIntersecting)) loadPage(cursor); },
      { rootMargin: '600px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [canLoadMore, cursor, loadPage]);

  /**
   * Changing the filter starts the list over. The rows on screen belong to the
   * previous filter, so they go (back to the skeleton) rather than lingering
   * under a label that no longer describes them; the load effect below refetches
   * because `loadPage` changes with the bounds.
   */
  const changeRange = useCallback((next: SnipDayRange | null) => {
    setDayRange(next);
    setSnips(null);
    setCursor(null);
    setTotal(null);
    setError(null);
  }, []);

  // A capture taken while this page is open belongs at the top of it
  // immediately. The snip engine owns the upload wherever the user is, so it
  // announces the result rather than this page polling for it.
  useEffect(() => {
    const onCreated = (event: Event) => {
      const snip = (event as CustomEvent<SnipRow>).detail;
      // Outside the active range it is not part of this view — it will be there
      // when the filter is cleared.
      if (!snip?.id || !inRange(snip)) return;
      setSnips(prev => {
        if (!prev) return [snip];
        const existing = prev.filter(s => s.id !== snip.id);
        if (existing.length === prev.length) setTotal(t => (t === null ? t : t + 1));
        return [snip, ...existing];
      });
    };
    window.addEventListener('bluu:snip-created', onCreated);
    return () => window.removeEventListener('bluu:snip-created', onCreated);
  }, [inRange]);

  const startCapture = useCallback(async () => {
    if (!window.electronAPI?.snip?.start) {
      toast.danger('Update the desktop app to use the Snipping Tool.');
      return;
    }
    setCapturing(true);
    try {
      const result = await startSnip();
      if (result?.error === 'recording') {
        // Not a failure — the tool is busy doing the other thing it does, and
        // the control bar for it is on screen right now.
        toast.danger('A recording is already running. Stop it first.');
      } else if (!result?.success && result?.error !== 'busy') {
        // 'busy' is a second click while the overlay is already up — the tool
        // is working, so reporting a failure would be wrong.
        toast.danger('Could not start a snip.');
      }
    } catch {
      toast.danger('Could not start a snip.');
    } finally {
      setCapturing(false);
    }
  }, []);

  // The description is the EXPIRY, never the URL. Two reasons, and the second
  // is the load-bearing one:
  //
  //  1. The expiry is what the user needs at the moment they are about to hand
  //     the link over — "Deletes tomorrow" changes whether they send it.
  //  2. The share URL contains the share token, and the token IS the access
  //     control (see the spoke). This is a *screenshot tool*: a secret rendered
  //     on screen for several seconds is a secret that ends up inside somebody's
  //     next capture or screen share. The rule against printing a token in a log
  //     or an error message applies just as much to a toast.
  //
  // **This copies whether or not auto-copy is on.** That setting governs what
  // happens automatically once an upload finishes; this button is the user
  // asking, and a preference about unattended behaviour must never disable an
  // explicit request. It is also what makes turning auto-copy off safe — the
  // link stays one click away on every card.
  const copyLink = useCallback(async (snip: SnipRow) => {
    const copied = await copyText(snip.shareUrl);
    if (copied) {
      toast.success('Link copied — anyone with it can view', {
        description: snip.expiresAt ? snipExpiryLabel(snip.expiresAt) : undefined,
      });
    } else {
      toast.danger('Could not copy the link');
    }
  }, []);

  /** Writes a title and a description onto a snip the user already has. */
  const saveDetails = useCallback(
    async (snip: SnipRow, values: { title: string; description: string }) => {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired — sign in again.');
      const res = await fetch(`/api/snips/${snip.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        let message = 'Could not save those details';
        // Guarded: a non-JSON error body (an HTML 500, a proxy timeout) would
        // otherwise throw a SyntaxError that replaces the real failure.
        try {
          const body = await res.json();
          if (typeof body?.error === 'string' && body.error) message = body.error;
        } catch {}
        throw new Error(message);
      }
      // The SERVER's row, not the draft — its normalisers decide what "empty"
      // is, and a title of three spaces has to come back as absent rather than
      // sit in the grid as a saved value.
      const { snip: saved } = (await res.json()) as { snip: SnipRow };
      setSnips(prev => (prev ? prev.map(s => (s.id === saved.id ? saved : s)) : prev));
      toast.success('Details saved');
    },
    [],
  );

  /**
   * Import — an image or video the user already has, given the same treatment as a
   * capture: a reservation, a share token, a retention stamp and a card.
   *
   * The new row is prepended rather than the list reloaded, exactly as a fresh
   * capture is (`bluu:snip-created` above) — a reload would re-fetch a page the
   * user is already looking at to move one row to the top of it (rule 9i).
   *
   * One call per file; the dialog runs a batch through it in order and reports
   * the successes once, to `handleImported`, so a batch of eight is one toast
   * and one clipboard write rather than eight of each.
   */
  const handleImport = useCallback(
    async (
      file: File,
      meta: SnipImportMeta,
      onProgress?: (fraction: number) => void,
    ) => {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired — sign in again.');
      const snip = await importSnip(idToken, file, meta, onProgress);

      if (inRange(snip)) {
        setSnips(prev => (prev ? [snip, ...prev] : [snip]));
        setTotal(t => (t === null ? t : t + 1));
      }
      return snip;
    },
    [inRange],
  );

  const handleImported = useCallback(
    async (imported: SnipRow[]) => {
      if (imported.length === 0) return;
      // Same rule the capture path follows: the links go on the clipboard only
      // if the user has auto-copy on, and the toast never claims a copy it did
      // not make. A batch copies every link, one per line, in import order.
      const copied = settings.autoCopyEnabled
        ? await copyText(imported.map(s => s.shareUrl).join('\n'))
        : false;

      // Named for what actually landed: a batch can mix stills and recordings.
      const noun = imported.every(s => s.kind === 'video')
        ? 'video'
        : imported.every(s => s.kind === 'image')
          ? 'image'
          : 'file';
      if (imported.length === 1) {
        const [snip] = imported;
        toast.success(copied ? 'Imported — link copied' : `${noun[0].toUpperCase()}${noun.slice(1)} imported`, {
          description: copied
            ? snip.expiresAt
              ? snipExpiryLabel(snip.expiresAt)
              : undefined
            : 'Use the link button on its card to copy the share link.',
        });
        return;
      }
      toast.success(
        copied
          ? `${imported.length} ${noun}s imported — links copied`
          : `${imported.length} ${noun}s imported`,
        {
          description: copied
            ? 'One link per line, in the order they were imported.'
            : 'Use the link button on each card to copy its share link.',
        },
      );
    },
    [settings.autoCopyEnabled],
  );

  const removeSnip = useCallback(async (snip: SnipRow) => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Session expired — sign in again.');
      const res = await fetch(`/api/snips/${snip.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) throw new Error('Could not delete that snip');
      setSnips(prev => (prev ? prev.filter(s => s.id !== snip.id) : prev));
      setTotal(t => (t === null ? t : Math.max(0, t - 1)));
      toast.success('Snip deleted');
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not delete that snip');
    }
  }, []);

  // The version floor, checked here and not only in the sidebar: this route is
  // reachable by deep link, by the completion notification's `actionUrl`, and by
  // typing it. `versionStatus` is what keeps the refusal from flashing for
  // everyone during the tick before the IPC answer lands — `meetsMinVersion`
  // treats "unknown" as failing, which is right for a decision and wrong to
  // render. An old shell that cannot even answer resolves to `null`, which
  // fails the floor, which is the correct outcome.
  const tooOld = versionStatus === 'resolved' && !meetsMinVersion(version, SNIPPING_TOOL_MIN_APP_VERSION);

  // A SECOND floor, for the video mode only — see `SNIP_VIDEO_MIN_APP_VERSION`.
  // Deliberately not folded into `tooOld`: a user on 0.13.x keeps their whole
  // library and every image capture, and is told one line about the mode they
  // are missing rather than being shut out of a page that works.
  const canRecord =
    versionStatus === 'resolved' && meetsMinVersion(version, SNIP_VIDEO_MIN_APP_VERSION);

  // A THIRD floor, for narration alone — see `SNIP_MIC_MIN_APP_VERSION`. Kept
  // separate from `canRecord` for the same reason that one is separate from
  // `tooOld`: a 0.14.x user keeps screen recording and is told one line about
  // the audio source they are missing, rather than losing a mode that works.
  const canNarrate =
    versionStatus === 'resolved' && meetsMinVersion(version, SNIP_MIC_MIN_APP_VERSION);

  if (versionStatus === 'checking') {
    // Shaped to the page it becomes — the description line, then the grid —
    // so resolving the version swaps content in rather than reflowing.
    return (
      <div className="flex max-w-6xl flex-col gap-6">
        <Skeleton className="h-4 w-80 rounded-md" />
        <ul className={GRID}><GridSkeleton count={6} /></ul>
      </div>
    );
  }

  if (tooOld) return <UpdateRequired version={version} />;

  const shortcutLabel = settings.shortcutEnabled ? formatSnipShortcut(settings.shortcut, platform) : null;

  return (
    <>
      <PageActions>
        <Button variant="primary" size="sm" isPending={capturing} onPress={startCapture}>
          <ImageUpscale className="size-4" aria-hidden />
          New Snip
        </Button>
        {/* Beside New Snip rather than in the settings popover: importing is
            something a user *does* on this page, not a preference they set. */}
        <Button variant="secondary" size="sm" onPress={() => setImporting(true)}>
          <Upload className="size-4" aria-hidden />
          Import
        </Button>
        <SnipSettingsPopover settings={settings} platform={platform} />
      </PageActions>

      <div className="flex max-w-6xl flex-col gap-6">
        <div className="flex flex-col gap-1.5 text-sm text-muted">
          <p>
            {shortcutLabel ? (
              <>
                Capture any part of your screen with{' '}
                <span className="font-medium text-foreground">{shortcutLabel}</span> and share it with a link.
              </>
            ) : (
              'Capture any part of your screen and share it with a link.'
            )}
          </p>
          {/* Shown ONLY to a shell too old to record. `SNIP_VIDEO_MIN_APP_VERSION`
              is a separate floor from the page's own, so a 0.13.x user keeps
              their whole library and simply never gets the Image/Video toggle;
              with nothing said here, there is no surface anywhere that
              explains why. */}
          {!canRecord && (
            <p>
              Screen recording needs desktop app version{' '}
              <span className="tabular-nums text-foreground">{SNIP_VIDEO_MIN_APP_VERSION}</span> or
              newer. Image capture works as it always has.
            </p>
          )}
          {/* Mutually exclusive with the line above, so the page never carries
              two version notices. */}
          {canRecord && !canNarrate && (
            <p>
              Recording with your microphone needs desktop app version{' '}
              <span className="tabular-nums text-foreground">{SNIP_MIC_MIN_APP_VERSION}</span> or
              newer. Everything else here works as it does now.
            </p>
          )}
        </div>

        {/* Above the grid, not in it. A recording that never uploaded is a
            state the user has to resolve, not a row to browse — and it is the
            only place the app can say "it is not lost". Renders nothing when
            the queue is empty, which is almost always. */}
        <PendingUploads timezone={timezone} />

        {/* Only for a library worth filtering: an empty one has nothing to
            narrow. While the first page loads it holds its place as a skeleton
            so the grid does not shift when it arrives. */}
        {dayRange || (snips !== null && snips.length > 0) ? (
          <SnipDateRangeFilter value={dayRange} onChange={changeRange} timezone={timezone} />
        ) : snips === null ? (
          <Skeleton className="h-9 w-24 rounded-xl" />
        ) : null}

        {snips === null ? (
          <ul className={GRID}><GridSkeleton count={6} /></ul>
        ) : error && snips.length === 0 ? (
          <PageEmptyState
            tone="danger"
            icon={CircleAlert}
            title="Couldn't load your snips"
            description={error}
            action={<Button variant="secondary" onPress={load}>Retry</Button>}
          />
        ) : snips.length === 0 && dayRange ? (
          // The library is not empty; the filter just matches nothing.
          <PageEmptyState
            icon={SearchX}
            title={`No snips from ${snipRangeLabel(dayRange, timezone)}`}
            description="The date filter is hiding the rest of your library."
            action={<Button variant="secondary" onPress={() => changeRange(null)}>Clear filter</Button>}
          />
        ) : snips.length === 0 ? (
          <PageEmptyState
            icon={ImageUpscale}
            title="No snips yet"
            description={shortcutLabel
              ? <>Press <span className="font-medium text-foreground">{shortcutLabel}</span> anywhere to take one.</>
              : 'Use New Snip to take one.'}
            action={
              <Button variant="primary" isPending={capturing} onPress={startCapture}>
                <ImageUpscale className="size-4" aria-hidden /> New Snip
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            {/* A list, not a bag of divs: a screen reader announces how many
                snips are on the page, which the grid's visual layout conveys
                for free and its markup otherwise would not. */}
            <ul className={GRID}>
              {snips.map(snip => (
                <SnipCard
                  key={snip.id}
                  snip={snip}
                  timezone={timezone}
                  onCopy={copyLink}
                  onDelete={row => { setDeleting(row); setDeleteOpen(true); }}
                  onEdit={row => { setEditing(row); setEditOpen(true); }}
                />
              ))}
              {/* The next page arriving, in the shape it will arrive in. */}
              {loadingMore && <GridSkeleton count={3} />}
            </ul>

            {/* The observer's target and the keyboard's control are the same
                element on purpose. Scrolling loads the next page before the
                button is ever reached; a user who tabs, or a browser without an
                observer, gets a real control rather than a dead sentinel. */}
            <div ref={sentinelRef} className="flex flex-wrap items-center gap-3">
              {error ? (
                <>
                  <p className="text-sm text-danger-soft-foreground" role="alert">{error}</p>
                  <Button variant="secondary" size="sm" onPress={() => { setError(null); loadPage(cursor); }}>
                    Try again
                  </Button>
                </>
              ) : hasMore && !loadingMore ? (
                <Button variant="secondary" size="sm" onPress={() => loadPage(cursor)}>
                  Load more
                </Button>
              ) : null}

              {/* The live region wraps the COUNT only, so an appended page does
                  not re-announce the standing retention note. */}
              <p className="text-xs text-muted">
                <span aria-live="polite">
                  {total !== null && total > snips.length ? (
                    <>
                      Showing <span className="tabular-nums">{snips.length}</span> of{' '}
                      <span className="tabular-nums">{total}</span> snips
                    </>
                  ) : (
                    <>
                      <span className="tabular-nums">{total ?? snips.length}</span>
                      {(total ?? snips.length) === 1 ? ' snip' : ' snips'}
                      {dayRange && ' in this range'}
                    </>
                  )}
                </span>
                {/* Names the value instead of pointing at the popover. */}
                {settings.retention !== 'never' &&
                  ` · deleted automatically after ${snipRetentionLabel(settings.retention)}`}
              </p>
            </div>
          </div>
        )}
      </div>

      <SnipImportDialog
        open={importing}
        onOpenChange={setImporting}
        onImport={handleImport}
        onImported={handleImported}
      />
      <SnipDetailsDialog
        snip={editing}
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        onSave={saveDetails}
      />

      {/* Confirmed, not undoable. The bytes go from the bucket and the link
          dies for everyone holding it, so there is nothing an Undo could put
          back. Held open while the delete is in flight, so a second press
          cannot fire a second request against a row that is already gone. */}
      <AlertDialog.Backdrop
        isOpen={deleteOpen}
        isKeyboardDismissDisabled={deleteBusy}
        onOpenChange={open => { if (!open && !deleteBusy) setDeleteOpen(false); }}
      >
        <AlertDialog.Container size="sm">
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>
                Delete {deleting?.title ? `“${deleting.title}”` : `this ${deleting?.kind === 'video' ? 'recording' : 'snip'}`}?
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              The {deleting?.kind === 'video' ? 'recording' : 'image'} is deleted permanently and the
              link stops working for anyone you have already sent it to. This cannot be undone.
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="tertiary" isDisabled={deleteBusy} onPress={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                isPending={deleteBusy}
                onPress={async () => {
                  if (!deleting) return;
                  setDeleteBusy(true);
                  try {
                    await removeSnip(deleting);
                    setDeleteOpen(false);
                  } finally {
                    setDeleteBusy(false);
                  }
                }}
              >
                {deleteBusy ? 'Deleting…' : 'Delete'}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </>
  );
}
