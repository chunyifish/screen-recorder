const { app, BrowserWindow, desktopCapturer, ipcMain, session, dialog, shell, powerSaveBlocker, Tray, Menu, globalShortcut } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createLiveEncoder, saveRecording } = require('./converter');
const { readPreferences, writePreferences } = require('./preferences');
let window, selection, recording, blocker;
const ffmpeg = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

function isTrusted(event) {
  return event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame;
}
function handle(name, fn) {
  ipcMain.handle(name, (event, ...args) => {
    if (!isTrusted(event)) throw new Error('無效來源');
    return fn(...args);
  });
}
function releaseBlocker() { if (blocker !== undefined && powerSaveBlocker.isStarted(blocker)) powerSaveBlocker.stop(blocker); blocker = undefined; }

function showRecorder() {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
function sendRecordingCommand(command) {
  if (!window.isDestroyed()) window.webContents.send('recording-command', command);
}
function removeTray(current) {
  current.tray?.destroy();
  current.tray = undefined;
}
async function saveDialogDirectory(preferencesFile, fallback) {
  try {
    const directory = readPreferences(preferencesFile).saveDirectory;
    if (directory && (await fs.stat(directory)).isDirectory()) return directory;
  } catch { /* The remembered directory may have been moved or disconnected. */ }
  return fallback;
}
function updateTray(current, mode, time) {
  if (current.trayMode === 'saving') return;
  if (mode === 'saving') {
    current.trayMode = 'saving';
    removeTray(current);
    return;
  }
  if (!['recording', 'paused'].includes(mode) || typeof time !== 'string' || !/^\d{2,}:\d{2}:\d{2}$/.test(time)) return;

  const paused = mode === 'paused';
  const status = paused ? '已暫停' : '錄影中';
  try {
    if (current.trayMode !== mode) {
      const icon = path.join(__dirname, paused ? 'tray-paused.png' : 'tray-recording.png');
      if (current.tray) current.tray.setImage(icon);
      else {
        current.tray = new Tray(icon);
        current.tray.on('click', showRecorder);
      }
      const send = command => {
        if (recording === current && !current.finishing) sendRecordingCommand(command);
      };
      current.tray.setContextMenu(Menu.buildFromTemplate([
        { label: status, enabled: false },
        { type: 'separator' },
        { label: paused ? '繼續錄影' : '暫停錄影', click: () => send(paused ? 'resume' : 'pause') },
        { label: '停止並儲存', click: () => send('stop') },
        { label: '開啟錄影視窗', click: showRecorder }
      ]));
      current.trayMode = mode;
    }
    current.tray.setToolTip(`SOIL 教學錄影 · ${status} ${time}`);
  } catch (error) {
    removeTray(current);
    current.trayUnavailable = true;
    console.error('無法更新錄影通知區圖示：', error);
  }
}

app.whenReady().then(() => {
  const preferencesFile = path.join(app.getPath('userData'), 'recording-preferences.json');
  window = new BrowserWindow({ width: 1220, height: 780, minWidth: 880, minHeight: 660,
    backgroundColor: '#f6f5ee', icon: path.join(__dirname, 'icon.ico'), title: 'Screen Recorder · 即時 MP4 版', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(contents === window.webContents && ['media', 'display-capture'].includes(permission)));
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const chosen = selection; selection = undefined;
    try {
      if (!chosen || request.frame !== window.webContents.mainFrame) return callback({});
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const source = sources.find(source => source.id === chosen.id);
      callback(source ? { video: source, ...(chosen.audio ? { audio: 'loopback' } : {}) } : {});
    } catch { callback({}); }
  });
  handle('sources', async () => (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } }))
    .filter(source => !source.name.includes('Screen Recorder'))
    .map(source => ({ id: source.id, name: source.name, thumbnail: source.thumbnail.toDataURL() })));
  handle('select', (id, audio) => { if (typeof id !== 'string') throw new Error('請選擇錄影來源'); selection = { id, audio: audio === true }; });
  const shortcuts = Object.entries({ start: 'Ctrl+Alt+F7', stop: 'Ctrl+Alt+F8' }).map(([action, keys]) => {
    let registered = false;
    try { registered = globalShortcut.register(keys, () => sendRecordingCommand(action)); }
    catch (error) { console.error(`無法註冊快捷鍵 ${keys}：`, error); }
    return { action, keys, registered };
  });
  handle('get-shortcuts', () => shortcuts);
  handle('focus-recorder', showRecorder);
  handle('get-preferences', () => {
    const { systemAudio, mic, fps, avatar } = readPreferences(preferencesFile);
    return { systemAudio, mic, fps, avatar };
  });
  handle('save-preferences', changes => {
    const allowed = {};
    for (const key of ['systemAudio', 'mic', 'fps', 'avatar']) {
      if (changes && Object.hasOwn(changes, key)) allowed[key] = changes[key];
    }
    writePreferences(preferencesFile, allowed);
  });
  handle('begin', async () => {
    if (recording) throw new Error('已有錄影正在處理');
    const folder = path.join(app.getPath('videos'), 'Screen Recorder');
    await fs.mkdir(folder, { recursive: true });
    const input = path.join(folder, `recording-${randomUUID()}.webm`);
    const file = await fs.open(input, 'wx');
    const encoded = input.replace(/\.webm$/, '.mp4');
    recording = { file, input, encoded, encoder: createLiveEncoder(ffmpeg, encoded), queue: Promise.resolve(), error: null };
    blocker = powerSaveBlocker.start('prevent-display-sleep');
  });
  ipcMain.on('tray-update', (event, mode, time) => {
    if (!isTrusted(event) || !recording || recording.finishing || recording.trayUnavailable) return;
    updateTray(recording, mode, time);
  });
  handle('chunk', async bytes => {
    const current = recording;
    if (!current || current.finishing) throw new Error('錄影未開始');
    const buffer = Buffer.from(bytes);
    if (buffer.length > 32 * 1024 * 1024) throw new Error('錄影片段過大');
    current.queue = current.queue.then(async () => {
      let offset = 0;
      while (offset < buffer.length) { const { bytesWritten } = await current.file.write(buffer, offset, buffer.length - offset); if (!bytesWritten) throw new Error('無法寫入錄影'); offset += bytesWritten; }
      await current.encoder.write(buffer);
    });
    try { await current.queue; } catch (error) { current.error = error; throw error; }
  });
  handle('finish', async () => {
    const current = recording;
    if (!current || current.finishing) throw new Error('沒有可儲存的錄影');
    current.finishing = true;
    try {
      removeTray(current);
      showRecorder();
      await current.queue.catch(() => {}); await current.file.close();
      const encodingError = await current.encoder.finish().then(() => null, error => error);
      releaseBlocker();
      if (current.error) throw current.error;
      if (encodingError) throw encodingError;
      current.ready = true;
      const directory = await saveDialogDirectory(preferencesFile, path.dirname(current.input));
      const result = await dialog.showSaveDialog(window, { title: '儲存 MP4 錄影', defaultPath: path.join(directory, `錄影-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`), filters: [{ name: 'MP4 影片', extensions: ['mp4'] }] });
      if (result.canceled) return { recovery: current.encoded, original: current.input };
      const output = /\.mp4$/i.test(result.filePath) ? result.filePath : `${result.filePath}.mp4`;
      await saveRecording(current.encoded, output);
      await fs.rm(current.input).catch(() => {});
      try { writePreferences(preferencesFile, { saveDirectory: path.dirname(output) }); }
      catch (error) { console.error('無法記住儲存資料夾：', error); }
      return { output };
    } catch (error) { return { error: error.message, recovery: current.ready ? current.encoded : current.input, original: current.input }; }
    finally { recording = undefined; releaseBlocker(); }
  });
  handle('show-file', file => { if (typeof file === 'string') shell.showItemInFolder(file); });
  handle('open-youtube-upload', async file => {
    if (typeof file === 'string' && path.isAbsolute(file) && /\.mp4$/i.test(file)) {
      shell.showItemInFolder(file);
    }
    await shell.openExternal('https://www.youtube.com/upload');
  });
  window.on('close', event => {
    if (recording) { event.preventDefault(); dialog.showMessageBox(window, { type: 'info', message: '請先停止錄影並完成儲存，再關閉程式。' }); }
  });
  window.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());
