const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('host', {
  call: async (fn, ...a) => { const r = await ipcRenderer.invoke('api', fn, ...a); if (r.err) throw new Error(r.err); return r.ok; },
  on: (n, f) => { if (['open-files', 'closing', 'job', 'update-ready'].includes(n)) ipcRenderer.on(n, (e, d) => f(d)); },
  pathOf: f => webUtils.getPathForFile(f),
});
