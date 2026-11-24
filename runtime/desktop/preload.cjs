const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ticketkitDesktop', {
  getAlwaysOnTop: () => ipcRenderer.invoke('desktop:always-on-top:get'),
  setAlwaysOnTop: (value) => ipcRenderer.invoke('desktop:always-on-top:set', Boolean(value)),
});
