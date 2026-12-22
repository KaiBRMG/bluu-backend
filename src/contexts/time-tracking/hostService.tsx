'use client';

/**
 * Time tracking as a service of the hidden host (`/shell/host`): the same
 * engine a page mounts, with its state published and its actions driven by
 * commands. See documentation/time-tracking.md §9.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useUserData } from '@/hooks/useUserData';
import type { BluuHostAPI } from '@/types/electron';
import type { HostServiceProps } from '@/lib/services/hostServices';
import { useTimeTrackingEngine } from './engine';
import { createHostShim } from './hostShim';
import {
  TRACKING_COMMANDS, TRACKING_SERVICE, TRACKING_VERSION, resumeSessionIdOf,
  type PublishedTracking, type TrackingCommand, type TrackingNotice,
} from './protocol';
import type { TimeTrackingSink } from './types';

type Claim = { resumeSessionId: string | null };
type Shim = ReturnType<typeof createHostShim>;
interface IncomingCommand { id: number; op: string }

export default function TrackingHostService({ host, generation, uid, onIdle }: HostServiceProps) {
  const [shim] = useState(() => createHostShim(host));
  const [claim, setClaim] = useState<Claim | null>(null);
  const claimedRef = useRef(false);
  const inbox = useMemo(() => createInbox(), []);

  // Subscribed before claiming: the shell starts sending as soon as it answers.
  // The bridge goes in first too, since the engine mounts once the claim lands.
  useEffect(() => {
    shim.install();
    const offs = [
      host.onCommand(cmd => { if (cmd.service === TRACKING_SERVICE) inbox.push(cmd); }),
      host.onEvent(data => { if (data.service === TRACKING_SERVICE) shim.onHostEvent(data); }),
    ];
    if (!claimedRef.current) {
      claimedRef.current = true;
      void host
        .claim(TRACKING_SERVICE, { version: TRACKING_VERSION, capabilities: [...TRACKING_COMMANDS], generation })
        .then(res => {
          if (!res.ok) {
            console.warn('[host] tracking claim refused:', res.error);
            return;
          }
          res.events?.forEach(shim.onHostEvent);
          setClaim({ resumeSessionId: resumeSessionIdOf(res.resume) });
        });
    }
    return () => offs.forEach(off => off());
  }, [host, generation, inbox, shim]);

  if (!claim) return null;
  return <Engine host={host} shim={shim} inbox={inbox} uid={uid} onIdle={onIdle} {...claim} />;
}

function Engine({ host, shim, inbox, uid, onIdle, resumeSessionId }: Claim & {
  host: BluuHostAPI;
  shim: Shim;
  inbox: ReturnType<typeof createInbox>;
  uid: string;
  onIdle: () => void;
}) {
  const [sink] = useState(() => createHostSink(host));
  const { displaced } = useUserData();
  const engine = useTimeTrackingEngine(sink, { resumeSessionId });
  const { displayState, sessionId, anchor, breakBlock, isLoading, isHydrating } = engine;

  const engineRef = useRef(engine);
  useEffect(() => { engineRef.current = engine; });

  // The anchor follows a transition one commit later; publishing the pair
  // mid-way would show a page a clock for a state it is not in.
  const consistent = displayState === 'clocked-out' ? anchor === null : anchor?.state === displayState;
  const wasHeldRef = useRef(false);
  useEffect(() => {
    if (isHydrating || !consistent) return;
    const state: PublishedTracking = { uid, displayState, sessionId, anchor, breakBlock, isLoading };
    const hold = displayState !== 'clocked-out' || isLoading;
    void host.publish(TRACKING_SERVICE, state, { hold, resume: sessionId ? { sessionId } : null });
    if (wasHeldRef.current && !hold) onIdle();
    wasHeldRef.current = hold;
  }, [host, uid, displayState, sessionId, anchor, breakBlock, isLoading, isHydrating, consistent, onIdle]);

  // Resolves once every state change made before the call has been committed
  // (React batches this update with them).
  const [settled, setSettled] = useState<{ resolve: () => void } | null>(null);
  useEffect(() => { settled?.resolve(); }, [settled]);

  useEffect(() => {
    if (isHydrating) return;
    shim.setReady();
    const settle = () => new Promise<void>(resolve => setSettled({ resolve }));
    // One command at a time, each against the state the last one left behind.
    return inbox.consume(async ({ id, op }) => {
      if (!isTrackingCommand(op)) {
        await host.commandResult(TRACKING_SERVICE, id, { ok: false, error: 'unknown-command' });
        return;
      }
      try {
        await engineRef.current[op]();
        // Twice, because the anchor lands in the commit after the state's: the
        // caller must find the new state already published when this resolves.
        await settle();
        await settle();
        await host.commandResult(TRACKING_SERVICE, id, { ok: true });
      } catch (err) {
        await host.commandResult(TRACKING_SERVICE, id, { ok: false, error: err instanceof Error ? err.message : 'failed' });
      }
    });
  }, [isHydrating, host, inbox, shim]);

  // Signed in on another device. The page signs out too, but this may be the
  // only copy of the app awake, so close the session here as well.
  useEffect(() => {
    if (displaced && !isHydrating) inbox.run(() => engineRef.current.clockOutAndFlush());
  }, [displaced, isHydrating, inbox]);

  return null;
}

function isTrackingCommand(op: string): op is TrackingCommand {
  return (TRACKING_COMMANDS as readonly string[]).includes(op);
}

function createHostSink(host: BluuHostAPI): TimeTrackingSink {
  const send = (payload: TrackingNotice, audience: 'active' | 'all') => {
    void host.notice(TRACKING_SERVICE, payload, audience);
  };
  return {
    notice: notice => send({ type: 'notice', notice }, 'active'),
    timesheetChanged: uid => send({ type: 'timesheetChanged', uid }, 'all'),
    clockedOut: () => send({ type: 'clockedOut' }, 'all'),
  };
}

/** Commands held until the engine can take them, then run strictly in order. */
function createInbox() {
  const waiting: IncomingCommand[] = [];
  let handler: ((cmd: IncomingCommand) => Promise<void>) | null = null;
  let chain: Promise<unknown> = Promise.resolve();

  const run = (task: () => Promise<unknown>) => {
    chain = chain.then(task).catch(err => { console.error('[host] tracking command failed:', err); });
  };
  const drain = () => {
    const current = handler;
    if (!current) return;
    for (const cmd of waiting.splice(0)) run(() => current(cmd));
  };
  return {
    run,
    push(cmd: IncomingCommand) {
      waiting.push(cmd);
      drain();
    },
    consume(next: (cmd: IncomingCommand) => Promise<void>) {
      handler = next;
      drain();
      return () => { handler = null; };
    },
  };
}
