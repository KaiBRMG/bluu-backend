/**
 * TEMPORARY, for the jump to v2.0.0: nobody sees the new design until their
 * desktop app is 2.0. In an older shell the whole window is black, with only the
 * update dialog on it, unless the person is clocked in (an open shift is never
 * blocked) or no mandatory update is targeted at them.
 *
 * `UpdateAvailableBanner` decides; `V2ShellGate` keeps the app from mounting.
 * To remove: electron.md, "The v2.0 blackout".
 */

/** On <html> while the window is black. */
const ATTRIBUTE = 'data-v2-gate';

/**
 * Runs before the first paint, so it cannot ask for the version (that answer is
 * asynchronous). `isSplashUp` first shipped in the 2.0 shell; no earlier release has it.
 */
export const V2_GATE_SCRIPT = `try{
var e=window.electronAPI;
if(e&&e.isElectron&&!(e.app&&e.app.isSplashUp))document.documentElement.setAttribute('${ATTRIBUTE}','')
}catch(x){}`;

export function isPreV2Shell(): boolean {
  if (typeof window === 'undefined') return false;
  const api = window.electronAPI;
  return !!api?.isElectron && !api.app?.isSplashUp;
}

let blackedOut: boolean | null = null;
const listeners = new Set<() => void>();

/** Black until something says otherwise, so the app never mounts for a frame first. */
export function isBlackedOut(): boolean {
  blackedOut ??= isPreV2Shell();
  return blackedOut;
}

export function setBlackedOut(value: boolean): void {
  if (isBlackedOut() === value) return;
  blackedOut = value;
  document.documentElement.toggleAttribute(ATTRIBUTE, value);
  listeners.forEach(notify => notify());
}

export function subscribeBlackout(notify: () => void): () => void {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}
