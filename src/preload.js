const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('recorderAPI', {
  sources: () => ipcRenderer.invoke('sources'),
  select: (id, audio) => ipcRenderer.invoke('select', id, audio),
  begin: () => ipcRenderer.invoke('begin'),
  chunk: bytes => ipcRenderer.invoke('chunk', bytes),
  finish: () => ipcRenderer.invoke('finish'),
  showFile: file => ipcRenderer.invoke('show-file', file),
  openYouTubeUpload: file => ipcRenderer.invoke('open-youtube-upload', file),
  getShortcuts: () => ipcRenderer.invoke('get-shortcuts'),
  focusRecorder: () => ipcRenderer.invoke('focus-recorder'),
  getPreferences: () => ipcRenderer.invoke('get-preferences'),
  savePreferences: changes => ipcRenderer.invoke('save-preferences', changes),
  updateTray: (mode, time) => ipcRenderer.send('tray-update', mode, time),
  onRecordingCommand: callback => {
    ipcRenderer.on('recording-command', (_event, command) => callback(command));
  }
});
