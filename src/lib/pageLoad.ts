/**
 * What covers the window while a page loads (documentation/boot-loading-screen.md).
 * Every desktop tab is a full page load, so there are two kinds:
 *
 *  - the app starting: the loader, once per launch. A 1.2.0+ shell draws it
 *    itself, over the whole launch; otherwise it is in the page's HTML;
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

/** `data-page-load` while the page's own start-up loader shows (`StartLoader`). */
const START = 'start';
/** When that loader appeared, for its minimum time. */
const STARTED_AT = '__bluuLoaderAt';

/**
 * Runs while the HTML is parsed. At app start it shows the loader, unless the
 * shell is already drawing one. Every other load gets the skeleton, except at
 * sign-in (no `sessionToken`). Neither on the pages without a frame. The sidebar
 * rule is the one in `showPageSkeleton`.
 */
export const PAGE_LOAD_SCRIPT = `try{
if(!/^\\/(auth|onboarding)\\//.test(location.pathname)){
var e=window.electronAPI,s=e&&e.shellSidebar,d=document.documentElement;
if(!/(?:^|; )${STARTED_COOKIE}=1/.test(document.cookie)&&!(e&&e.app&&e.app.isSplashUp&&e.app.isSplashUp())){
d.setAttribute('${ATTRIBUTE}','${START}');window.${STARTED_AT}=performance.now()}
else if(localStorage.getItem('sessionToken'))
d.setAttribute('${ATTRIBUTE}',s&&s.isShown()?'none':localStorage.getItem('sidebar_collapsed')==='1'?'rail':'full')}
}catch(x){}`;

/** Runs straight after the loader's markup: fetches the video only if it shows. */
export const START_LOADER_SCRIPT = `try{
if(document.documentElement.getAttribute('${ATTRIBUTE}')==='${START}'){
var v=document.querySelector('video[data-start-loader]');
v.muted=true;v.src='/loader.webm';v.play().catch(function(){})}
}catch(x){}`;

/** The shell covers the launch itself (1.2.0+). */
export function isShellSplashUp(): boolean {
  return window.electronAPI?.app.isSplashUp?.() === true;
}

/** When the page's own loader appeared, or null if it is not showing one. */
export function startLoaderShownAt(): number | null {
  return (window as { [STARTED_AT]?: number })[STARTED_AT] ?? null;
}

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

/** Lifts whichever cover is up, and stops the loader decoding behind the page. */
export function hidePageSkeleton(): void {
  document.documentElement.removeAttribute(ATTRIBUTE);
  document.querySelector<HTMLVideoElement>('video[data-start-loader]')?.pause();
}
