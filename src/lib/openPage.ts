'use client';

import { watchNavigation, type NavigationSource } from '@/components/NavigationWatchdog';
import { resolveRoute } from '@/lib/routes';

/** The slice of `useRouter()` this needs. */
type PushRouter = { push: (href: string) => void };

/**
 * Go to an address inside the app the way the desktop shell's tabs want it: in
 * the tab already showing that page, or a new one. With one tab allowed, in a
 * browser or on an older shell it navigates here, with NavigationWatchdog armed.
 *
 * For the sidebar, *Go to*, notification actions and deep links (REDESIGN.md D3).
 * A link inside a page navigates its own tab: use a plain link for that.
 *
 * `exact`: the address matters and not only its page (one prompt, one request),
 * so a tab that is already open moves to it.
 */
export function openPage(
  router: PushRouter,
  href: string,
  { source = 'link', exact = false }: { source?: NavigationSource; exact?: boolean } = {},
): void {
  const here = () => {
    watchNavigation(href, source);
    router.push(href);
  };
  const shellTabs = window.electronAPI?.shellTabs;
  const route = resolveRoute(href);
  if (!shellTabs || !route || route.opensWindow) return here();
  shellTabs.open({ pageId: route.id, path: href, exact }).then(({ handled }) => { if (!handled) here(); }, here);
}
