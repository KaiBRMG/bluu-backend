/**
 * Page state kept in the address (REDESIGN.md §4.7) — a tab, a search, a filter —
 * so a reload or a shared link lands on the same view.
 *
 * **Read once, when the page mounts, from `window.location`; written back with
 * `history.replaceState`.** Deliberately not `useSearchParams`: Next keeps that
 * hook in step with `replaceState`, so a page that reads it re-renders on every
 * write — once per keystroke in a search box. Every framed page renders on the
 * client only (LazyProviders' `ssr:false` boundary), so `window` is there on the
 * first render and no Suspense boundary is needed.
 */

/** The address's query, as it is now. Empty outside a browser. */
export function readUrlParams(): URLSearchParams {
  return new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
}

/**
 * Replace the address's query with `params` — no history entry, no request.
 * An empty query leaves the bare path. A write that changes nothing is skipped.
 */
export function writeUrlParams(params: URLSearchParams): void {
  const qs = params.toString();
  if (qs === window.location.search.replace(/^\?/, '')) return;
  // `null` state on purpose: Next's patched `replaceState` copies its own router
  // state in when given none. Passing `history.state` would skip that sync.
  window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
}
