/**
 * What to tell someone when a request failed. A `fetch` that never reached us
 * rejects with a `TypeError` whose text is the browser's own ("Failed to
 * fetch", "Load failed"), which means nothing to the person reading it.
 */
export function sendError(error: unknown, fallback: string): string {
  if (error instanceof TypeError) return 'You look to be offline. Check your connection and try again.';
  return error instanceof Error ? error.message : fallback;
}
