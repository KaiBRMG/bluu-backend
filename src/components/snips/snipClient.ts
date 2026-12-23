import type { PendingRecording } from '@/types/electron';
import { SNIPS_SERVICE, type PublishedSnips, type SnipCommand, type SnipNotice, type SnipProgress } from './protocol';

/**
 * The Snipping Tool page's calls to the shell. The shell answers only the side
 * that runs snips, so each goes straight there or through the service host.
 */

const RETRY_EVENT = 'bluu:snip-retry-uploads';
const servicesApi = () => window.electronAPI?.services;

async function isHosted(): Promise<boolean> {
  return (await servicesApi()?.status())?.services[SNIPS_SERVICE]?.owner === 'host';
}

/** Rejects when the host cannot be reached or refuses. */
async function askHost<T>(op: SnipCommand, args?: unknown): Promise<T> {
  const answer = await servicesApi()!.command(SNIPS_SERVICE, op, args);
  if (!answer.ok) throw new Error(answer.error);
  return answer.value as T;
}

export async function startSnip(): Promise<{ success: boolean; error?: string } | undefined> {
  return (await isHosted()) ? askHost('start') : window.electronAPI?.snip?.start();
}

/** `undefined` on a shell that cannot delete one. */
export async function discardPendingSnip(token: string): Promise<{ success: boolean } | undefined> {
  return (await isHosted()) ? askHost('discard', { token }) : window.electronAPI?.snip?.discardRecording?.(token);
}

/** `null` when there is nothing to say: an old shell, or a host still starting. */
export async function listPendingSnips(): Promise<PendingRecording[] | null> {
  if (await isHosted()) {
    const state = (await servicesApi()!.getState(SNIPS_SERVICE)) as PublishedSnips | null;
    return state?.pending ?? null;
  }
  return (await window.electronAPI?.snip?.listPendingRecordings?.()) ?? null;
}

export function watchPendingSnips(
  onList: (list: PendingRecording[]) => void,
  onProgress: (progress: SnipProgress) => void,
): () => void {
  const api = window.electronAPI?.snip;
  api?.onPendingChanged?.(onList);
  api?.onUploadProgress?.(onProgress);
  const services = servicesApi();
  const offs = [
    services?.onState(({ service, state }) => {
      if (service === SNIPS_SERVICE && state) onList((state as PublishedSnips).pending);
    }),
    services?.onNotice(({ service, payload }) => {
      const notice = payload as SnipNotice;
      if (service === SNIPS_SERVICE && notice.type === 'progress') onProgress(notice.progress);
    }),
  ];
  return () => {
    api?.removePendingListeners?.();
    offs.forEach(off => off?.());
  };
}

export function retrySnipUploads(): void {
  void isHosted().then(hosted => {
    if (hosted) return askHost('retryUploads');
    window.dispatchEvent(new Event(RETRY_EVENT));
  }).catch(err => console.error('[snips] Retry could not be sent:', err));
}

/** The page's own engine, when it runs here. */
export function onRetryRequested(callback: () => void): () => void {
  window.addEventListener(RETRY_EVENT, callback);
  return () => window.removeEventListener(RETRY_EVENT, callback);
}
