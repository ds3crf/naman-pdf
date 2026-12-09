const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('radial', {
  drop: (action, files) => ipcRenderer.send('radial', action, Array.from(files || [], f => { try { return webUtils.getPathForFile(f); } catch { return ''; } }).filter(Boolean)),
  onShow: f => ipcRenderer.on('radial-show', () => f()),
});
