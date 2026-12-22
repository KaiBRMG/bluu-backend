// electron/shell-bar-preload.js
//
// The embed bar's whole bridge: what to draw comes in, and a named action goes
// out. No URL crosses it in either direction, and main accepts these channels
// from the bar's own view only.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shellBar', {
  onState: (callback) => { ipcRenderer.on('shell-bar:state', (_event, state) => callback(state)); },
  ready: () => ipcRenderer.send('shell-bar:ready'),
  act: (action, tabId) => ipcRenderer.send('shell-bar:action', action, tabId),
});
