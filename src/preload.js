const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('recorderAPI', {
  sources: () => ipcRenderer.invoke('sources'),
  select: (id, audio) => ipcRenderer.invoke('select', id, audio),
  begin: () => ipcRenderer.invoke('begin'),
  chunk: bytes => ipcRenderer.invoke('chunk', bytes),
  finish: () => ipcRenderer.invoke('finish'),
  showFile: file => ipcRenderer.invoke('show-file', file)
});
