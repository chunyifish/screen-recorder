const { app, BrowserWindow, desktopCapturer, ipcMain, session, dialog, shell, powerSaveBlocker } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createLiveEncoder, saveRecording } = require('./converter');
let window, selection, recording, blocker;
const ffmpeg = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');

function trusted(event) {
  if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw new Error('無效來源');
}
function handle(name, fn) { ipcMain.handle(name, (event, ...args) => { trusted(event); return fn(...args); }); }
function releaseBlocker() { if (blocker !== undefined && powerSaveBlocker.isStarted(blocker)) powerSaveBlocker.stop(blocker); blocker = undefined; }

app.whenReady().then(() => {
  window = new BrowserWindow({ width: 1100, height: 830, minWidth: 850, minHeight: 680,
    backgroundColor: '#101622', title: 'Screen Recorder · 即時 MP4 版', autoHideMenuBar: true,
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
      await current.queue.catch(() => {}); await current.file.close();
      const encodingError = await current.encoder.finish().then(() => null, error => error);
      releaseBlocker();
      if (current.error) throw current.error;
      if (encodingError) throw encodingError;
      current.ready = true;
      const result = await dialog.showSaveDialog(window, { title: '儲存 MP4 錄影', defaultPath: path.join(path.dirname(current.input), `錄影-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`), filters: [{ name: 'MP4 影片', extensions: ['mp4'] }] });
      if (result.canceled) return { recovery: current.encoded, original: current.input };
      const output = /\.mp4$/i.test(result.filePath) ? result.filePath : `${result.filePath}.mp4`;
      await saveRecording(current.encoded, output);
      await fs.rm(current.input).catch(() => {});
      return { output };
    } catch (error) { return { error: error.message, recovery: current.ready ? current.encoded : current.input, original: current.input }; }
    finally { recording = undefined; releaseBlocker(); }
  });
  handle('show-file', file => { if (typeof file === 'string') shell.showItemInFolder(file); });
  window.on('close', event => {
    if (recording) { event.preventDefault(); dialog.showMessageBox(window, { type: 'info', message: '請先停止錄影並完成儲存，再關閉程式。' }); }
  });
  window.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
