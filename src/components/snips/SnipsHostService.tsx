'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { installHostBridge } from '@/lib/services/hostBridge';
import type { HostServiceProps } from '@/lib/services/hostServices';
import { useHostClaim } from '@/lib/services/useHostClaim';
import type { BluuHostAPI, PendingRecording } from '@/types/electron';
import { SNIPS_SERVICE, SNIPS_VERSION, type SnipNotice, type SnipSink } from './protocol';
import { useSnipEngine } from './useSnipEngine';

/**
 * The Snipping Tool in the service host: one shortcut, one tray item and one
 * upload per capture, and an upload that outlives the tab it was started from.
 */
export default function SnipsHostService({ host, generation, uid, onIdle }: HostServiceProps) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingRecording[] | null>(null);

  const sink = useMemo(() => createSink(host, setBusy), [host]);
  useEffect(() => { installHostBridge(host, { snip: pageShaped(host), clipboard: host.native.clipboard }); }, [host]);
  // Listening before the claim below: the shell answers it with whatever was
  // captured while no copy was running.
  const { retryUploads } = useSnipEngine(sink, true);

  // The page may no longer ask the shell for these itself, so relay them.
  useEffect(() => {
    const { snip } = host.native;
    const offs = [
      snip.onPendingChanged(setPending),
      snip.onUploadProgress(progress => { void host.notice(SNIPS_SERVICE, { type: 'progress', progress } satisfies SnipNotice, 'all'); }),
      host.onCommand(async ({ service, id, op, args }) => {
        if (service !== SNIPS_SERVICE) return;
        const reply = (value?: unknown) => host.commandResult(SNIPS_SERVICE, id, { ok: true, value });
        try {
          if (op === 'start') await reply(await snip.start());
          else if (op === 'discard') await reply(await snip.discardRecording(tokenOf(args)));
          else if (op === 'retryUploads') {
            retryUploads();
            await reply();
          } else await host.commandResult(SNIPS_SERVICE, id, { ok: false, error: 'unknown-command' });
        } catch (err) {
          await host.commandResult(SNIPS_SERVICE, id, { ok: false, error: err instanceof Error ? err.message : 'failed' });
        }
      }),
    ];
    void snip.listPendingRecordings().then(list => setPending(current => current ?? list));
    return () => offs.forEach(off => off());
  }, [host, retryUploads]);

  const claimed = useHostClaim({ host, generation }, SNIPS_SERVICE, SNIPS_VERSION);

  const wasBusyRef = useRef(false);
  useEffect(() => {
    if (!claimed) return;
    void host.publish(SNIPS_SERVICE, { uid, pending: pending ?? [] }, { hold: busy, resume: null });
    if (wasBusyRef.current && !busy) onIdle();
    wasBusyRef.current = busy;
  }, [host, claimed, uid, pending, busy, onIdle]);

  return null;
}

function tokenOf(args: unknown): string {
  const token = (args as { token?: unknown } | null)?.token;
  if (typeof token !== 'string') throw new Error('bad-token');
  return token;
}

function createSink(host: BluuHostAPI, busy: (value: boolean) => void): SnipSink {
  const send = (notice: SnipNotice, audience: 'active' | 'all') => { void host.notice(SNIPS_SERVICE, notice, audience); };
  return {
    busy,
    created: snip => send({ type: 'created', snip }, 'all'),
    // The person may have changed tab since the loading toast went up, so clear
    // it everywhere and say how it ended in the tab they are looking at.
    toast: toast => {
      if (toast.kind === 'loading') return send({ type: 'toast', toast }, 'active');
      if (toast.id) send({ type: 'toast', toast: { kind: 'dismiss', id: toast.id } }, 'all');
      if (toast.kind !== 'dismiss') send({ type: 'toast', toast: { ...toast, id: undefined } }, 'active');
    },
  };
}

/** The host's snip calls in the shape the page's bridge has, for the engine. */
function pageShaped({ native: { snip } }: BluuHostAPI) {
  const captured: (() => void)[] = [];
  const recorded: (() => void)[] = [];
  const prefs: (() => void)[] = [];
  const into = <A extends unknown[]>(offs: (() => void)[], subscribe: (...args: A) => () => void) =>
    (...args: A) => { offs.push(subscribe(...args)); };
  const clear = (offs: (() => void)[]) => () => { offs.splice(0).forEach(off => off()); };
  return {
    configure: snip.configure,
    start: snip.start,
    uploadRecording: snip.uploadRecording,
    discardRecording: snip.discardRecording,
    listPendingRecordings: snip.listPendingRecordings,
    onCaptured: into(captured, snip.onCaptured),
    onFailed: into(captured, snip.onFailed),
    onShutter: into(captured, snip.onShutter),
    onRecordingStarted: into(captured, snip.onRecordingStarted),
    removeCapturedListeners: clear(captured),
    onRecorded: into(recorded, snip.onRecorded),
    removeRecordedListeners: clear(recorded),
    onAudioPrefs: into(prefs, snip.onAudioPrefs),
    removeAudioPrefsListeners: clear(prefs),
  };
}
