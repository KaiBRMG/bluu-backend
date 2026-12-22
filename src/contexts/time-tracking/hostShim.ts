import type { BluuHostAPI, HostEvent, PowerEventName, TimerWidgetPayload } from '@/types/electron';

type PowerCallback = (data: { event: PowerEventName; at: number; replayed?: boolean }) => unknown;

/**
 * `window.electronAPI`, for the service host. The engine calls the page's
 * bridge; this gives it the same surface over `bluuHost.native`, so its rules
 * stay one implementation in both places. Only what the engine touches exists.
 *
 * Two things differ from a page, and both are about a copy that has just
 * replaced a dead one: the timer widget is left as it was, and power events
 * wait, until the engine has resumed the session (`setReady`).
 */
export function createHostShim(host: BluuHostAPI) {
  const { native } = host;
  let ready = false;
  let heldWidget: TimerWidgetPayload | null = null;
  let powerCallback: PowerCallback | null = null;
  const queued: { event: PowerEventName; at: number }[] = [];
  let delivering: Promise<unknown> = Promise.resolve();
  let offClosing: (() => void) | null = null;
  let offInstall: (() => void) | null = null;

  const deliver = (data: Parameters<PowerCallback>[0]) => {
    // One at a time: a resume must not overtake the suspend before it.
    delivering = delivering.then(() => powerCallback?.(data)).catch(() => {});
  };

  const bridge = {
    isElectron: true,
    timeTracking: native.timeTracking,
    timerWidget: {
      update: (payload: TimerWidgetPayload) => {
        if (ready) native.timerWidget.update(payload);
        else heldWidget = payload;
      },
    },
    notifications: {
      // The host has no window to bring forward, so a click opens the app.
      show: (options: Parameters<typeof native.notifications.show>[0]) =>
        native.notifications.show({ ...options, target: 'main' }),
    },
    power: {
      onEvent: (callback: PowerCallback) => { powerCallback = callback; },
      removeEventListener: () => { powerCallback = null; },
    },
    onAppClosing: (callback: () => void) => {
      offClosing?.();
      offClosing = native.lifecycle.onAppClosing(callback);
    },
    removeAppClosingListeners: () => {
      offClosing?.();
      offClosing = null;
    },
    app: { ...native.app, closingFlushed: native.lifecycle.closingFlushed },
    updater: {
      onBeforeInstall: (callback: () => void) => {
        offInstall?.();
        offInstall = native.lifecycle.onBeforeInstall(callback);
      },
      readyToInstall: native.lifecycle.readyToInstall,
    },
    permissions: { resetScreenCapture: native.permissions.resetScreenCapture },
  } as unknown as NonNullable<Window['electronAPI']>;

  return {
    /** Separate from creation, which React may run twice and keep only one of. */
    install() {
      window.electronAPI = bridge;
    },
    onHostEvent(data: Pick<HostEvent, 'event' | 'at'>) {
      if (data.event === 'focus') {
        if (ready) window.dispatchEvent(new Event('focus'));
      } else if (ready) {
        deliver({ event: data.event, at: data.at });
      } else {
        queued.push({ event: data.event, at: data.at });
      }
    },
    setReady() {
      if (ready) return;
      ready = true;
      if (heldWidget) native.timerWidget.update(heldWidget);
      for (const data of queued.splice(0)) deliver({ ...data, replayed: true });
    },
  };
}
