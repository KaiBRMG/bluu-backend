// electron/update-window-preload.js
//
// The update window's whole bridge: what to draw comes in. Nothing goes out.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('updateWindow', {
  onState: (callback) => { ipcRenderer.on('update-window:state', (_event, state) => callback(state)); },
});
