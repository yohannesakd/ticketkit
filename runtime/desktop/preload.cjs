const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aceticketDesktop', {
  getAlwaysOnTop: () => ipcRenderer.invoke('desktop:always-on-top:get'),
  setAlwaysOnTop: (value) => ipcRenderer.invoke('desktop:always-on-top:set', Boolean(value)),
});
