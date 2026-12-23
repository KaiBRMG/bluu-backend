'use client';

/**
 * What the pages on this machine tell each other. With several tabs in the
 * desktop window each is a full copy of the app, and a few decisions belong to
 * the person rather than to one page: a prompt they have dismissed, and whether
 * they are still working. One page alone hears nothing and behaves as always.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { hasUnsavedTyping } from '@/lib/unsavedTyping';

type TabMessage =
  | { type: 'value'; key: string; value: unknown }
  | { type: 'ask'; key: string }
  | { type: 'active' }
  | { type: 'typing?' }
  | { type: 'typing' };

const CHANNEL = 'bluu:tabs';

function openChannel(onMessage: (message: TabMessage) => void) {
  if (typeof BroadcastChannel === 'undefined') return { send: () => {}, close: () => {} };
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = event => onMessage(event.data as TabMessage);
  return {
    send: (message: TabMessage) => channel.postMessage(message),
    close: () => channel.close(),
  };
}

/** `useState` whose value every open tab shares. A new tab picks up what the others hold. */
export function useTabShared<T>(key: string, initial: T | (() => T)): [T, (next: T) => void] {
  const [value, setValue] = useState(initial);
  const heldRef = useRef<{ value: T } | null>(null); // what this tab knows, null until set or told
  const channelRef = useRef<ReturnType<typeof openChannel> | null>(null);

  useEffect(() => {
    const channel = openChannel(message => {
      if (message.type === 'ask' && message.key === key && heldRef.current) {
        channel.send({ type: 'value', key, value: heldRef.current.value });
      } else if (message.type === 'value' && message.key === key) {
        heldRef.current = { value: message.value as T };
        setValue(message.value as T);
      }
    });
    channelRef.current = channel;
    channel.send({ type: 'ask', key });
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [key]);

  const share = useCallback((next: T) => {
    heldRef.current = { value: next };
    setValue(next);
    channelRef.current?.send({ type: 'value', key, value: next });
  }, [key]);
  return [value, share];
}

const ACTIVE_EVERY_MS = 30_000;
const TYPING_WAIT_MS = 300;

/** Lets the pages speak for one person: input in any of them, and unsaved typing in any of them. */
export function joinTabs(onActiveElsewhere: () => void) {
  let lastSent = 0;
  let heardTyping = false;
  const channel = openChannel(message => {
    if (message.type === 'active') onActiveElsewhere();
    else if (message.type === 'typing?' && hasUnsavedTyping()) channel.send({ type: 'typing' });
    else if (message.type === 'typing') heardTyping = true;
  });
  return {
    /** Call on every input; it tells the others at most twice a minute. */
    active() {
      if (Date.now() - lastSent < ACTIVE_EVERY_MS) return;
      lastSent = Date.now();
      channel.send({ type: 'active' });
    },
    async typingElsewhere(): Promise<boolean> {
      heardTyping = false;
      channel.send({ type: 'typing?' });
      await new Promise(resolve => setTimeout(resolve, TYPING_WAIT_MS));
      return heardTyping;
    },
    leave: channel.close,
  };
}
