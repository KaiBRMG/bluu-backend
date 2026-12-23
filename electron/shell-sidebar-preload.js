// electron/shell-sidebar-preload.js
//
// The sidebar's whole bridge: what to draw comes in, and a named action goes
// out. A row is opened by its id; no address leaves this page, and main accepts
// these channels from the sidebar's own view only.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shellSidebar', {
  onList: (callback) => { ipcRenderer.on('shell-sidebar:list', (_event, list) => callback(list)); },
  onState: (callback) => { ipcRenderer.on('shell-sidebar:state', (_event, state) => callback(state)); },
  onFocus: (callback) => { ipcRenderer.on('shell-sidebar:focus', () => callback()); },
  ready: () => ipcRenderer.send('shell-sidebar:ready'),
  act: (action, value) => ipcRenderer.send('shell-sidebar:action', action, value),
});
