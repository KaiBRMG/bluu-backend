import type { BluuHostAPI } from '@/types/electron';

type Bridge = NonNullable<Window['electronAPI']>;

/** The host has no window to bring forward, so a click on a banner opens the app. */
export function hostNotifications(host: BluuHostAPI): Pick<Bridge['notifications'], 'show'> {
  return {
    show: options => host.native.notifications.show({ ...options, target: 'main' }) as Promise<{ success: boolean }>,
  };
}

/**
 * Gives the service host a `window.electronAPI`, so code written for a page runs
 * there unchanged. Each service adds the parts it needs over a common base;
 * nothing it does not add exists, so a call the host cannot make is a missing
 * bridge, as on an old shell.
 */
export function installHostBridge(host: BluuHostAPI, parts: object = {}): void {
  window.electronAPI = {
    isElectron: true,
    app: host.native.app,
    notifications: hostNotifications(host),
    ...window.electronAPI,
    ...parts,
  } as unknown as Bridge;
}
