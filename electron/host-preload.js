// electron/host-preload.js
//
// The bridge for the hidden service host (`/shell/host`) and nothing else.
// Separate from preload.js because the two windows have opposite needs: this one
// may publish service state and must have no window, sign-in, satellite, GoLogin
// or file surface at all. Main re-checks the sender on every `host:*` channel.
//
// `native` groups are named and shaped as in preload.js, so a service moved here
// keeps its calls. Several cover services that have not moved yet: they are here
// so moving one is a web deploy, not another native release.
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const send = (channel) => (...args) => ipcRenderer.send(channel, ...args);
const on = (channel) => (callback) => subscribe(channel, callback);

contextBridge.exposeInMainWorld('bluuHost', {
  // ── The service contract ──
  getWanted: invoke('host:wanted'),
  onWanted: on('host:wanted'),
  claim: invoke('host:claim'), // (name, { version, capabilities, generation })
  publish: invoke('host:publish'), // (name, state, { hold, resume })
  onCommand: on('host:command'), // { service, id, op, args }
  commandResult: invoke('host:command-result'), // (name, id, { ok, value?, error? })
  onEvent: on('host:event'), // { service, event, at }
  serviceFailed: invoke('host:service-failed'),
  signedOut: invoke('host:signed-out'),
  requestReload: invoke('host:request-reload'),
  notice: invoke('host:notice'), // (name, payload, 'active' | 'all')
  openPath: invoke('host:open-path'),

  native: {
    timeTracking: {
      getIdleTime: invoke('timeTracking:getIdleTime'),
      getInputIdleTimes: invoke('timeTracking:getInputIdleTimes'),
      captureScreenshot: invoke('timeTracking:captureScreenshot'),
      setPowerSaveBlocker: invoke('timeTracking:setPowerSaveBlocker'),
      getActivitySince: invoke('timeTracking:getActivitySince'),
      setInputMonitoring: invoke('timeTracking:setInputMonitoring'),
      getInputEvents: invoke('timeTracking:getInputEvents'),
    },
    timerWidget: { update: send('timer-widget:update') },
    lifecycle: {
      onAppClosing: on('app-closing'),
      closingFlushed: send('app:closing-flushed'),
      onBeforeInstall: on('updater:before-install'),
      readyToInstall: send('updater:ready-to-install'),
    },
    app: {
      getPlatform: invoke('app:getPlatform'),
      getVersion: invoke('app:getVersion'),
      setBadgeCount: invoke('app:setBadgeCount'),
      getPendingDeepLink: invoke('app:getPendingDeepLink'),
      onDeepLink: on('deeplink:route'),
    },
    window: {
      setOverlayIcon: (dataUrl, description) =>
        ipcRenderer.send('window:set-overlay-icon', { dataUrl, description }),
      flashFrame: send('window:flash-frame'),
    },
    notifications: {
      show: invoke('notifications:show'), // `target` is required here
      close: invoke('notifications:close'),
      onNavigate: on('notification:navigate'),
      onPlaySound: on('notifications:play-sound'),
      onActivated: on('notification:activated'),
      onReply: on('notification:reply'),
      onAction: on('notification:action'),
    },
    clipboard: { writeText: invoke('clipboard:writeText') },
    snip: {
      configure: invoke('snip:configure'),
      start: invoke('snip:start'),
      onCaptured: on('snip:captured'),
      onFailed: on('snip:failed'),
      onShutter: on('snip:shutter'),
      onRecordingStarted: on('snip:rec-started'),
      onNavigate: on('snip:navigate'),
      onRecorded: on('snip:recorded'),
      uploadRecording: invoke('snip:uploadRecording'),
      discardRecording: invoke('snip:discardRecording'),
      listPendingRecordings: invoke('snip:listPendingRecordings'),
      onPendingChanged: on('snip:pending-changed'),
      onUploadProgress: on('snip:upload-progress'),
      onAudioPrefs: on('snip:audio-prefs'),
    },
    permissions: {
      microphoneStatus: invoke('permissions:microphoneStatus'),
      inputMonitoringStatus: invoke('permissions:inputMonitoringStatus'),
      resetScreenCapture: invoke('permissions:resetScreenCapture'), // TEMPORARY, see CLAUDE.md
    },
    updater: {
      isSupported: invoke('updater:isSupported'),
      getPending: invoke('updater:getPending'),
      check: invoke('updater:check'),
      onAvailable: on('updater:available'),
      onStatus: on('updater:status'),
    },
  },
});
