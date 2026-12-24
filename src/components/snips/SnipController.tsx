'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { closeKeyedToast, showKeyedToast } from '@/lib/keyedToast';
import { useAuth } from '@/components/AuthProvider';
import { openPage } from '@/lib/openPage';
import { useServiceOwner } from '@/lib/services/useServiceOwner';
import type { SnipRow } from '@/types/snips';
import { SNIPS_SERVICE, type SnipNotice, type SnipSink, type SnipToast } from './protocol';
import { onRetryRequested } from './snipClient';
import { useSnipEngine } from './useSnipEngine';

const TOAST_VARIANT = { loading: 'default', success: 'success', info: 'accent', error: 'danger' } as const;

function showToast(message: SnipToast) {
  if (message.kind === 'dismiss') {
    closeKeyedToast(message.id);
    return;
  }
  const openSettings = window.electronAPI?.permissions?.requestScreenAccess;
  const loading = message.kind === 'loading';
  const name = message.id ?? 'snip';
  showKeyedToast(name, message.title, {
    description: message.description,
    variant: TOAST_VARIANT[message.kind],
    isLoading: loading,
    timeout: loading ? 0 : undefined,
    actionProps: message.kind !== 'loading' && message.action === 'screen-settings' && openSettings
      ? { children: 'Open Settings', onPress: () => { closeKeyedToast(name); void openSettings(); } }
      : undefined,
  });
}

const announceCreated = (snip: SnipRow) => {
  window.dispatchEvent(new CustomEvent('bluu:snip-created', { detail: snip }));
};

/**
 * The page's side of the Snipping Tool: it runs the engine unless the desktop
 * shell's host does, shows the engine's messages either way, and follows the
 * tray's "My Snips".
 *
 * Mounted once on `(main)/layout.tsx` rather than on the Snipping Tool page,
 * because a capture has to work with no page open. Renders nothing.
 */
export default function SnipController() {
  const { user } = useAuth();
  const router = useRouter();
  const owner = useServiceOwner(SNIPS_SERVICE, user?.uid ?? null, 'The Snipping Tool');

  // Signing out leaves no service to ask about, and still has to switch the
  // shortcut and the tray item off when they were switched on from here.
  const inPage = owner === 'page' || !user;
  const { retryUploads } = useSnipEngine(IN_PAGE_SINK, inPage);
  useEffect(() => (inPage ? onRetryRequested(retryUploads) : undefined), [inPage, retryUploads]);

  useEffect(() => window.electronAPI?.services?.onNotice(({ service, payload }) => {
    if (service !== SNIPS_SERVICE) return;
    const notice = payload as SnipNotice;
    if (notice.type === 'toast') showToast(notice.toast);
    else if (notice.type === 'created') announceCreated(notice.snip);
  }), []);

  // ── The tray's "My Snips" ──────────────────────────────────────────
  useEffect(() => {
    const api = window.electronAPI?.snip;
    if (!api?.onNavigate) return;
    api.onNavigate(href => {
      // Relative, same-app paths only. The channel comes from our own main
      // process, but a navigation target is exactly the kind of value that
      // should not be taken on trust.
      if (typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')) {
        openPage(router, href);
      }
    });
    return () => api.removeNavigateListeners?.();
  }, [router]);

  return null;
}

/** `busy` tells the shell not to move snips to the host mid-upload. */
const IN_PAGE_SINK: SnipSink = {
  toast: showToast,
  created: announceCreated,
  busy: hold => window.electronAPI?.services?.report(SNIPS_SERVICE, { hold }),
};
