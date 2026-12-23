/**
 * What covers the window while a page loads (documentation/boot-loading-screen.md).
 * Every desktop tab is a full page load, so there are two kinds:
 *
 *  - the app starting: the boot animation, once per launch;
 *  - any later load (a new tab, a reload): the frame's skeleton, which is in the
 *    page's HTML and shown by `PAGE_LOAD_SCRIPT` before any bundle has run.
 *
 * "Has the app started" is a cookie with no expiry: every tab shares it, it can
 * be read before the first paint, and Electron drops it when the app quits.
 */

import { readCollapsed } from '@/components/frame/sidebarList';

const STARTED_COOKIE = 'bluu_started';
/** On <html> while the skeleton shows. Its value is the sidebar to draw: `full`, `rail` or `none`. */
const ATTRIBUTE = 'data-page-load';

/**
 * Runs while the HTML is parsed. No skeleton at sign-in (no `sessionToken`) or on
 * the pages without a frame. The sidebar rule is the one in `showPageSkeleton`.
 */
export const PAGE_LOAD_SCRIPT = `try{
if(/(?:^|; )${STARTED_COOKIE}=1/.test(document.cookie)&&localStorage.getItem('sessionToken')&&!/^\\/(auth|onboarding)\\//.test(location.pathname)){
var s=window.electronAPI&&window.electronAPI.shellSidebar;
document.documentElement.setAttribute('${ATTRIBUTE}',s&&s.isShown()?'none':localStorage.getItem('sidebar_collapsed')==='1'?'rail':'full')}
}catch(e){}`;

export function isAppStart(): boolean {
  return !document.cookie.split('; ').includes(`${STARTED_COOKIE}=1`);
}

export function markAppStarted(): void {
  document.cookie = `${STARTED_COOKIE}=1; path=/; SameSite=Lax`;
}

export function showPageSkeleton(): void {
  const sidebar = window.electronAPI?.shellSidebar?.isShown() ? 'none' : readCollapsed() ? 'rail' : 'full';
  document.documentElement.setAttribute(ATTRIBUTE, sidebar);
}

export function hidePageSkeleton(): void {
  document.documentElement.removeAttribute(ATTRIBUTE);
}
