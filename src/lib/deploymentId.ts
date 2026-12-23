import { askOncePerMachine } from '@/lib/tabRequests';

/** `maxAgeMs` for a repeat check on a timer: one request per half hour, however many pages are open. */
export const DEPLOYMENT_BACKSTOP_AGE_MS = 29 * 60 * 1000;

/**
 * The deployment now being served. Null means the server could not tell us,
 * which must never be read as "changed": that would reload in a loop. Throws
 * when offline.
 *
 * `maxAgeMs` accepts what another page on this machine was told that recently.
 * **Leave it out for a page's first check:** that one learns which deployment
 * the page came from, and an answer from before it loaded could name the last one.
 */
export function fetchDeploymentId(maxAgeMs = 0): Promise<string | null> {
  return askOncePerMachine('deployment', maxAgeMs, async () => {
    const res = await fetch('/api/deployment', { cache: 'no-store' });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    const id = data && typeof data === 'object' ? (data as { id?: unknown }).id : null;
    return typeof id === 'string' && id ? id : null;
  });
}
