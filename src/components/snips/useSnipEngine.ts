'use client';

import { useCallback, useEffect, useRef } from 'react';
import { auth } from '@/firebase-config';
import { useAuth } from '@/components/AuthProvider';
import { useUserData } from '@/hooks/useUserData';
import { copyText } from '@/lib/copyText';
import {
  SNIPPING_TOOL_PAGE_ID,
  formatSnipDuration,
  resolveSnipSettings,
  snipExpiryLabel,
} from '@/lib/snips';
import {
  SNIP_CAPTURE_SOUND,
  SNIP_RECORDING_SOUND,
  playSnipSound,
} from '@/lib/snipSounds';
import { uploadSnip, uploadSnipRecording } from '@/lib/snipUpload';
import type { SnipRow } from '@/types/snips';
import type { SnipSink, SnipToast } from './protocol';

/**
 * The bridge between the native capture and the app:
 *
 *   1. **Arms the shell.** Pushes `{enabled, trayIconEnabled, shortcutEnabled,
 *      shortcut}` to Electron whenever any of them changes. `enabled` is the
 *      page permission — pushing `false` is how a user who loses the grant has
 *      the tray item and the global shortcut *taken away*, which is the reason
 *      main deliberately never caches this config to disk.
 *   2. **Uploads a capture.** Main hands down the cropped PNG; this uploads it,
 *      puts the link on the clipboard and says so.
 *
 * One copy per machine: in the page (`SnipController`) or in the desktop
 * shell's service host (`SnipsHostService`). `active` says whether this is it.
 * What a person sees goes through `sink`, because the host has no window.
 */
/**
 * Whether this machine has a Screen Recording permission at all.
 *
 * The user agent rather than the `app:getPlatform` IPC, deliberately: this is
 * read inside a toast callback at the moment a capture has already failed, and
 * an async round-trip there would either delay the toast or race it. A wrong
 * answer costs one button's visibility, not correctness — main has already
 * rewritten the reason for non-macOS, so this is the second belt.
 */
function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent);
}

/**
 * A current sign-in token for the finalise step of a recording upload. The
 * Firebase SDK returns the cached token while it is valid and refreshes it on
 * its own near expiry; `forceRefresh` is for answering a 401.
 */
const freshToken = (forceRefresh?: boolean) =>
  auth.currentUser?.getIdToken(forceRefresh === true) ?? Promise.resolve(undefined);

let toastCount = 0;

export function useSnipEngine(sink: SnipSink, active: boolean): { retryUploads: () => void } {
  const { user, loading: authLoading } = useAuth();
  const { userData } = useUserData();
  // Signed in, but the user's settings have not arrived. Nothing is known yet,
  // and saying "off" would stop a recording that outlived a page reload.
  const settingsPending = authLoading || (!!user && !userData);

  const sinkRef = useRef(sink);
  useEffect(() => { sinkRef.current = sink; });
  const say = useCallback((toast: SnipToast) => sinkRef.current.toast(toast), []);
  const sayLoading = useCallback((title: string, description?: string): string => {
    const id = `snip-${Date.now()}-${++toastCount}`;
    say({ kind: 'loading', id, title, description });
    return id;
  }, [say]);

  // Rule 9i: never key an effect on the snapshot object. `users/{uid}` is
  // rewritten by presence every ten minutes, which would re-arm the shortcut
  // (and re-register it with the OS) on a timer for no reason. Each of these is
  // a primitive, so the effects below fire only when the value actually changes.
  const enabled = !!userData?.permittedPageIds?.includes(SNIPPING_TOOL_PAGE_ID);
  const settings = resolveSnipSettings(userData?.snipSettings);
  const {
    trayIconEnabled,
    shortcutEnabled,
    shortcut,
    systemAudioEnabled,
    autoCopyEnabled,
    micEnabled,
    micDeviceId,
  } = settings;

  // Read through a ref rather than closed over. `announce` is a dependency of
  // both upload handlers and of the drain, and those in turn are dependencies
  // of the `useEffect` that subscribes to main's channels — where
  // `removeCapturedListeners` is a `removeAllListeners`. Putting a setting that
  // the user can flip into that chain would tear the capture listener out and
  // re-register it on every toggle, which is the one subscription in this file
  // that must be made once.
  const autoCopyRef = useRef(autoCopyEnabled);
  useEffect(() => { autoCopyRef.current = autoCopyEnabled; });

  // ── 1. Arm / disarm the shell ──────────────────────────────────────
  useEffect(() => {
    const api = window.electronAPI?.snip;
    // Feature-detected: a browser has no shell, and an installed build older
    // than this feature has no `snip` bridge (rule 9c). Both are no-ops.
    if (!active || settingsPending || !api?.configure) return;

    api
      .configure({
        enabled,
        trayIconEnabled,
        shortcutEnabled,
        shortcut,
        systemAudioEnabled,
        // Seeds the selection surface's Microphone toggle and its device
        // picker, so the bar opens where the user left it. The *permission*
        // is never seeded from here — main reads it from the OS on every
        // surface, because a grant made in System Settings since the last
        // capture has to be picked up immediately.
        micEnabled,
        micDeviceId,
        // Capability negotiation, and it protects the OPPOSITE case to the
        // version floor. The floor keeps a new renderer off an old shell;
        // this keeps a NEW shell from offering Video to an OLD renderer —
        // a page bundle can be weeks older than the app around it (rule 9c),
        // and one with no `onRecorded` listener would let the user record for
        // two minutes and then silently drop the result. Main draws the Video
        // toggle only when this is true.
        supportsRecording: typeof api.onRecorded === 'function',
        // `uploadSnip` reads either shape, so raw bytes are safe to accept. A
        // shell that predates the flag ignores it and keeps sending base64.
        acceptsBinaryCapture: true,
      })
      .then(result => {
        // `register` returns false when another application already owns the
        // combination. Saying nothing would leave the user pressing a key that
        // belongs to someone else and concluding the feature is broken.
        if (enabled && shortcutEnabled && result?.ok && result.shortcutRegistered === false) {
          say({ kind: 'error', title: 'That snip shortcut is already used by another app. Pick another in Snipping Tool → Settings.' });
        }
      })
      .catch(() => {
        // An IPC failure here costs the shortcut, not the app. The in-page
        // "New Snip" button still works.
      });
  }, [
    active,
    settingsPending,
    say,
    enabled,
    trayIconEnabled,
    shortcutEnabled,
    shortcut,
    systemAudioEnabled,
    micEnabled,
    micDeviceId,
  ]);

  // ── 2. Upload a capture ────────────────────────────────────────────

  // One upload at a time. Main already refuses to open a second set of overlays
  // while one is in flight, but a slow upload and a fast second capture are not
  // the same race — this one is about two toasts fighting over the clipboard.
  const uploadingRef = useRef(false);
  const setUploading = useCallback((value: boolean) => {
    uploadingRef.current = value;
    sinkRef.current.busy(value);
  }, []);

  /**
   * Everything after the bytes have landed, shared by both kinds.
   *
   * The link goes on the clipboard the moment the upload lands — that is the
   * deliverable, not the snip itself. `copyText` prefers the main process
   * because `navigator.clipboard` needs the document focused and this window
   * is usually behind whatever the user was looking at.
   *
   * The OS notification is the one that will actually be seen: the app is very
   * likely not the front window, so an in-app toast lands on a surface nobody
   * is looking at. Silent — it confirms, it does not interrupt. Clicking it
   * opens the library.
   *
   * It states the *outcome* rather than the event ("Link copied", not "Snip
   * uploaded"), because the clipboard is the only thing the user needs to act
   * on, and it never claims a copy that did not happen.
   *
   * ## `interactive: false` is for uploads the user did not just ask for
   *
   * Everything above is true of a capture the user *took*: they pressed the
   * shortcut a second ago and the clipboard is the thing they are waiting for.
   * It is all wrong for the background drain, which runs four seconds after
   * every mount and on every `online` event. There, taking the clipboard means
   * silently destroying whatever the user had copied — they did not ask for
   * this upload and are very likely in the middle of something else — and an
   * in-app toast is noise about a queue the library page already lists.
   *
   * So a non-interactive announce writes nothing to the clipboard and raises no
   * toast. It still fires the OS notification, because the user does need to
   * learn the recording finally landed, and it still emits `bluu:snip-created`
   * so an open library page updates.
   *
   * **Never print `shareUrl` in the toast.** The share token IS the access
   * control, and this is a screenshot tool — a secret on screen ends up inside
   * the next capture. The expiry goes there instead: it is the fact the user
   * needs before handing the link over, and it is not a secret.
   */
  const announce = useCallback(
    async (
      snip: SnipRow,
      toastId: string | undefined,
      options: { interactive?: boolean } = {},
    ) => {
      const interactive = options.interactive !== false;
      const recording = snip.kind === 'video';
      const noun = recording ? 'Recording' : 'Snip';

      // Two conditions, and they are not the same one. `interactive` asks
      // whether the user is waiting on this upload at all; `autoCopyEnabled`
      // is their standing choice about whether a finished one takes the
      // clipboard. The background drain never copies regardless — an upload
      // nobody asked for must not replace what they have copied — so the
      // setting only ever narrows the interactive case further.
      const copied =
        interactive && autoCopyRef.current ? await copyText(snip.shareUrl) : false;

      if (interactive) {
        say({
          kind: 'success',
          id: toastId,
          title: copied
            ? 'Link copied — anyone with it can view'
            : autoCopyRef.current
              ? `${noun} saved`
              : `${noun} uploaded`,
          description: copied
              ? snip.expiresAt
                ? snipExpiryLabel(snip.expiresAt)
                : undefined
              : autoCopyRef.current
                ? 'Open Snipping Tool to copy the link.'
                : // Not a failure, so it must not read like one. Auto-copy is
                  // off by the user's own choice, and the card is one click
                  // away — saying where the link is beats apologising.
                  'Auto-copy is off — copy the link from Snipping Tool.',
        });
      } else if (toastId !== undefined) {
        // Nothing should be left spinning: an automatic pass that borrowed a
        // toast id still has to resolve it.
        say({ kind: 'dismiss', id: toastId });
      }

      window.electronAPI?.notifications?.show?.({
        id: `snip-${snip.id}`,
        playSound: false,
        // **One title for every outcome.** It used to branch on whether the
        // clipboard write landed, which made the OS toast a second, competing
        // account of what happened — and with auto-copy off that account was
        // simply wrong. The thing that is always true at this point is that
        // the upload finished; the detail line carries the rest.
        title: 'Upload Complete',
        body: copied
          ? `The link is on your clipboard — paste anywhere to share this ${recording ? 'recording' : 'screenshot'}.`
          : 'Open Snipping Tool to copy the link.',
        actionUrl: '/applications/snipping-tool',
      });

      // Lets an open Snipping Tool page prepend the new row without polling.
      sinkRef.current.created(snip);
    },
    [say],
  );

  const handleCapture = useCallback(
    async (capture: {
      data?: Uint8Array;
      dataBase64?: string;
      width: number;
      height: number;
    }) => {
      if (uploadingRef.current) return;
      setUploading(true);

      const toastId = sayLoading('Uploading snip…');
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) throw new Error('Session expired — sign in again.');

        await announce(await uploadSnip(idToken, capture), toastId);
      } catch (error) {
        say({ kind: 'error', id: toastId, title: error instanceof Error ? error.message : 'The snip could not be saved' });
      } finally {
        setUploading(false);
      }
    },
    [announce, say, sayLoading, setUploading],
  );

  /**
   * A finished recording, handed over by main as a token rather than bytes.
   *
   * **This one announces itself before it starts, which the still path does
   * not**, and that is the substantive difference between them. A screenshot
   * uploads in a second or two; a ten-minute recording is tens of megabytes
   * and can take a minute on a normal connection — during which the control
   * bar has already vanished, the app window is behind whatever the user went
   * back to, and there is nothing on screen to say anything is happening. An
   * in-app toast does not cover that: the app is not the front window. So the
   * OS notification fires at the *start* of the upload as well as at the end.
   *
   * The two notifications share an id on purpose, so the second replaces the
   * first in the notification centre rather than stacking beside it and
   * leaving "uploading" sitting there after it finished.
   */
  const handleRecorded = useCallback(
    async (recording: {
      token: string;
      durationMs: number;
      width: number;
      height: number;
      bytes: number;
      hasPoster: boolean;
    }) => {
      if (uploadingRef.current) {
        // **Left in the queue, not discarded.** This used to throw the file
        // away to avoid two uploads at once, which meant a recording could be
        // lost to nothing worse than bad timing. It now stays on disk as a
        // pending row and the sweep below picks it up as soon as the current
        // upload finishes.
        say({ kind: 'info', title: 'That recording is queued — it will upload once the current one finishes.' });
        return;
      }
      setUploading(true);

      const notificationId = `snip-upload-${recording.token}`;
      window.electronAPI?.notifications?.show?.({
        id: notificationId,
        playSound: false,
        title: 'Video recording uploading',
        body: 'You will get the link on your clipboard when it finishes.',
        actionUrl: '/applications/snipping-tool',
      });

      const toastId = sayLoading('Uploading recording…', 'This can take a moment for a long recording.');
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) throw new Error('Session expired — sign in again.');

        await announce(await uploadSnipRecording(idToken, recording, freshToken), toastId);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'The recording could not be saved';
        say({ kind: 'error', id: toastId, title: message });
        // The failure needs an OS notification for exactly the reason the
        // start did: the user walked away from this window a minute ago, and a
        // toast on a hidden surface is a failure they never learn about.
        window.electronAPI?.notifications?.show?.({
          id: notificationId,
          playSound: false,
          title: 'Recording not uploaded',
          body: message,
          actionUrl: '/applications/snipping-tool',
        });
      } finally {
        setUploading(false);
      }
    },
    [announce, say, sayLoading, setUploading],
  );

  /**
   * Retries anything sitting in main's on-disk queue.
   *
   * The queue survives a quit, a crash and a reboot, so this runs on mount as
   * well as on demand — the commonest way an upload fails is the app being
   * closed while one is in flight, and the user's next launch is exactly when
   * they want it finished.
   *
   * **One at a time, oldest first.** These are hundred-megabyte files; three
   * in parallel would starve each other and make every one of them more
   * likely to time out. `uploadingRef` is shared with the live path so a
   * retry can never race a fresh recording.
   */
  const drainQueue = useCallback(
    async (options: { announce?: boolean } = {}) => {
      const api = window.electronAPI?.snip;
      if (!api?.listPendingRecordings || uploadingRef.current) return;

      let pending: Awaited<ReturnType<NonNullable<typeof api.listPendingRecordings>>> = [];
      try {
        pending = await api.listPendingRecordings();
      } catch {
        return;
      }
      // Oldest first: the one that has been waiting longest is the one most
      // likely to be about to age out of the queue.
      const queue = [...pending]
        .filter(item => item.state !== 'uploading')
        .sort((a, b) => a.createdAt - b.createdAt);
      if (queue.length === 0) return;

      for (const item of queue) {
        if (uploadingRef.current) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        setUploading(true);
        const toastId = options.announce
          ? sayLoading(`Retrying an unsent recording (${formatSnipDuration(item.durationMs)})…`)
          : undefined;
        try {
          const idToken = await auth.currentUser?.getIdToken();
          if (!idToken) return;
          const snip = await uploadSnipRecording(idToken, item, freshToken);
          // The automatic pass is genuinely quiet: no clipboard write, no
          // toast, just the OS notification. It used to open a loading toast
          // here and fall through to a full announce, which took the user's
          // clipboard on every app launch and every wifi reconnect — the exact
          // opposite of what the comment below has always claimed.
          await announce(snip, toastId, { interactive: options.announce === true });
        } catch (error) {
          // Quiet on an automatic pass. The page lists the failure with its
          // reason and a Retry, and a toast per queued item at every app
          // launch would be noise about something already visible.
          if (toastId !== undefined) {
            say({ kind: 'error', id: toastId, title: error instanceof Error ? error.message : 'That recording did not upload' });
          }
          return;
        } finally {
          setUploading(false);
        }
      }
    },
    [announce, say, sayLoading, setUploading],
  );

  // On mount, and whenever the machine comes back online. Not on a timer:
  // a failed upload is already visible on the page with a Retry, and polling
  // a queue that is almost always empty costs a wake-up for nothing.
  useEffect(() => {
    const api = window.electronAPI?.snip;
    if (!active || !api?.listPendingRecordings) return;

    // A beat after mount so a fresh capture, a sign-in or a navigation is not
    // competing with a several-hundred-megabyte upload for the connection.
    const timer = setTimeout(() => { void drainQueue(); }, 4000);
    const onOnline = () => { void drainQueue(); };
    window.addEventListener('online', onOnline);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [active, drainQueue]);

  /**
   * Whether the shell told us the shutter fired.
   *
   * A shell older than this change has no `snip:shutter` channel (rule 9c — a
   * renderer and the app around it update independently, in both directions).
   * There the sound falls back to `snip:captured`, which is the same capture a
   * PNG encode later — late, but present. The latch is what stops the two
   * firing together on a shell that does have the channel.
   */
  const shutterHeardRef = useRef(false);

  // `handleCapture` is stable (no deps), so this subscribes once and does not
  // re-register on every render. That matters: `removeCapturedListeners` is a
  // `removeAllListeners`, so a churning subscription would race itself.
  useEffect(() => {
    const api = window.electronAPI?.snip;
    if (!active || !api?.onCaptured) return;
    // The shutter, at the moment the screen is actually photographed — main
    // emits this the instant `desktopCapturer` returns, ahead of the crop and
    // the PNG encode. See `src/lib/snipSounds.ts` for why the renderer is the
    // one that plays it.
    api.onShutter?.(() => {
      shutterHeardRef.current = true;
      playSnipSound(SNIP_CAPTURE_SOUND);
    });
    // Before the recorder window even opens, which on Windows matters: system
    // audio is captured by loopback, so a cue played after `MediaRecorder`
    // starts would be the first thing on the recording's own soundtrack.
    api.onRecordingStarted?.(() => { playSnipSound(SNIP_RECORDING_SOUND); });
    api.onCaptured(capture => {
      if (!shutterHeardRef.current) playSnipSound(SNIP_CAPTURE_SOUND);
      shutterHeardRef.current = false;
      void handleCapture(capture);
    });
    api.onRecorded?.(handleRecorded);
    // The screen is photographed after the box is drawn, so a capture failure
    // costs the user work they have already done. Saying nothing would look
    // like the tool ignored them — and saying only "try again" is barely
    // better, because the most common cause on macOS is a permission that no
    // amount of retrying will grant.
    api.onFailed?.(payload => {
      // A shutter that fired and then failed to crop must not leave the latch
      // set, or the next capture on a shell with no shutter channel is silent.
      shutterHeardRef.current = false;
      // Screen Recording, from either path — the still capture's up-front
      // check or the recorder's stream request. Retrying cannot fix it, which
      // is why this is the one failure that carries an action instead of an
      // invitation to try again.
      //
      // **Both reasons are macOS-only by the time they reach here.** Windows
      // has no per-app Screen Recording permission, so there is no setting to
      // open and nothing to grant; main rewrites a Windows `screen-permission`
      // to `stream-refused` rather than letting this toast offer a button that
      // cannot do anything. The `isMac` guard below is the second belt — an
      // "Open Settings" action that no-ops is worse than no action at all,
      // because the user presses it and concludes the app is broken.
      if (payload?.reason === 'permission' || payload?.reason === 'screen-permission') {
        say({
          kind: 'error',
          title: 'Bluu needs Screen Recording permission to capture.',
          description: 'Turn it on in System Settings → Privacy & Security → Screen Recording, then try again.',
          action: isMac() ? 'screen-settings' : undefined,
        });
        return;
      }
      // Our own display-media handler refused, or the OS produced no screen
      // source. Neither is a permission the user can go and switch on, so this
      // says what it actually is and offers a retry rather than a dead button.
      if (payload?.reason === 'stream-refused' || payload?.reason === 'no-activation') {
        // Deliberately does not tell the user to change anything. Both of
        // these are our own plumbing failing, not something on their machine,
        // and the previous wording ("restart the app") sent people to do
        // housekeeping that could not have helped.
        say({
          kind: 'error',
          title: 'The screen could not be captured for recording.',
          description: 'This one is on us, not your settings. Try once more, and report it if it keeps happening.',
        });
        return;
      }
      if (payload?.reason === 'empty' || payload?.reason === 'no-sources') {
        // Realistically a display that changed underneath us — unplugged, or a
        // resolution switch — inside the window between the drag and the shot.
        say({
          kind: 'error',
          title: 'That screen could not be read.',
          description: 'If you changed displays mid-capture, try again.',
        });
        return;
      }
      // A recording that died says so as a recording. "That region could not
      // be captured" is wrong and confusing for a take the user watched run
      // for two minutes, and each of these has its own cause.
      if (payload?.reason === 'recorder-lost') {
        say({ kind: 'error', title: 'The recording stopped unexpectedly and was not saved.' });
        return;
      }
      if (payload?.reason === 'empty-recording') {
        say({
          kind: 'error',
          title: 'That recording came out empty — nothing was saved.',
          description: 'Try again, and check the region is on a screen that is still connected.',
        });
        return;
      }
      if (payload?.reason === 'encoder') {
        say({
          kind: 'error',
          title: 'This machine could not encode the recording.',
          description: 'Capture an image instead, or report this — it is not something a retry will fix.',
        });
        return;
      }
      if (payload?.reason === 'storage') {
        say({
          kind: 'error',
          title: 'There was no room to write the recording.',
          description: 'Free some disk space and try again.',
        });
        return;
      }
      say({ kind: 'error', title: 'That region could not be captured — try again.' });
    });
    return () => {
      api.removeCapturedListeners?.();
      api.removeRecordedListeners?.();
    };
  }, [active, say, handleCapture, handleRecorded]);

  // ── 2b. Remember the Video audio toggles ───────────────────────────
  //
  // Set on the selection surface, which has no session; relayed here through
  // main, because this is the only window that can write to Firestore. The
  // write is fire-and-forget: the toggles have already taken effect for the
  // capture the user is about to make, and this is only what makes the choice
  // survive to the next one.
  useEffect(() => {
    const api = window.electronAPI?.snip;
    if (!active || !api?.onAudioPrefs) return;
    api.onAudioPrefs(async prefs => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return;
        await fetch('/api/snips/settings', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(prefs),
        });
      } catch {
        // Losing the preference costs one toggle next time. It must never
        // surface as an error over the capture the user is in the middle of.
      }
    });
    return () => api.removeAudioPrefsListeners?.();
  }, [active]);

  return { retryUploads: useCallback(() => { void drainQueue({ announce: true }); }, [drainQueue]) };
}
