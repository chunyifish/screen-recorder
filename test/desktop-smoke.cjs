// Runs the real UI and capture APIs. Only the save dialog is automated.
const { app, BrowserWindow, dialog, nativeImage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const ffmpeg = require('ffmpeg-static');
const folder = path.join(__dirname, '..', 'test-output');
let output;
const cameraTest = process.argv.includes('--camera-test');
const realCameraTest = process.argv.includes('--real-camera');
const avatarTest = process.argv.includes('--avatar-test');
const durationTest = process.argv.includes('--duration-test');
if (cameraTest) {
  require('node:fs').mkdirSync(folder, { recursive: true });
  const pattern = 'color=red:size=640x480:rate=30' + (avatarTest ? ',drawbox=x=0:y=0:w=160:h=240:color=yellow:t=fill,drawbox=x=0:y=240:w=160:h=240:color=blue:t=fill' : '');
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', pattern, '-t', '2', '-pix_fmt', 'yuv420p', path.join(folder, 'camera-red.y4m')], { windowsHide: true });
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-video-capture', path.join(folder, 'camera-red.y4m'));
}
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
require(process.argv.includes('--packaged-realtime') ? '../dist/realtime-mp4/win-unpacked/resources/app.asar/src/main.js' : process.argv.includes('--packaged-preview') ? '../dist/preview-update/win-unpacked/resources/app.asar/src/main.js' : process.argv.includes('--packaged-source') ? '../dist/win-unpacked/resources/app.asar/src/main.js' : '../src/main');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await fn()) return; await wait(250); }
  throw new Error('等待錄影狀態逾時');
}
app.whenReady().then(async () => {
  try {
    await fs.mkdir(folder, { recursive: true });
    const win = BrowserWindow.getAllWindows()[0];
    win.webContents.on('console-message', event => console.log('UI:', event.message));
    await until(() => win.webContents.executeJavaScript('document.getElementById("start") && !document.getElementById("start").disabled'));
    assert.ok(await win.webContents.executeJavaScript('$("start").getBoundingClientRect().bottom < innerHeight'), 'recording controls remain visible');
    await fs.writeFile(path.join(folder, 'interface.png'), (await win.webContents.capturePage()).toPNG());
    const target = new BrowserWindow({ width: 640, height: 420, title: 'Recorder Test Pattern', alwaysOnTop: true, webPreferences: { autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false } });
    await target.loadURL('data:text/html,<title>Recorder Test Pattern</title><body style="background:teal;color:white;font:40px sans-serif">Screen Recorder Test<div id="clock"></div><script>setInterval(()=>document.getElementById("clock").textContent=Date.now(),100);const ctx=new AudioContext();const osc=ctx.createOscillator();const gain=ctx.createGain();gain.gain.value=0.1;osc.connect(gain).connect(ctx.destination);osc.start();ctx.resume();</script>');
    await until(() => target.webContents.executeJavaScript('!!document.getElementById("clock").textContent'));
    const cases = [
      { name: 'screen-silent', type: 'screen', system: false, mic: false },
      { name: 'window-system', type: 'window', system: true, mic: false },
      { name: 'screen-mic-system', type: 'screen', system: true, mic: true }
    ];
    if (cameraTest) cases.push({ name: 'window-camera', type: 'window', system: false, mic: false, camera: true });
    if (realCameraTest) cases.splice(0, cases.length, { name: 'window-real-camera', type: 'window', system: false, mic: false, camera: true });
    if (durationTest) cases.splice(0, cases.length, { name: 'screen-realtime-30s', type: 'screen', system: true, mic: true, camera: true });
    const results = [];
    if (avatarTest) {
      output = path.join(folder, 'adjusted-avatar.mp4');
      await win.webContents.executeJavaScript(`(async()=>{await refresh();$('type').value='window';renderSources();$('source').value=sources.find(s=>s.name==='Recorder Test Pattern').id;$('camera').checked=true;$('mic').checked=false;$('systemAudio').checked=false;await togglePreview();})()`);
      assert.ok(await win.webContents.executeJavaScript('previewing && !active && !$("avatarDrag").hidden'), 'live preview opens before recording');
      assert.ok(await win.webContents.executeJavaScript('elapsed===0 && streams.every(s=>s.getAudioTracks().length===0)'), 'preview is silent and does not start recording');
      await win.webContents.executeJavaScript(`$('avatarSize').value=36;$('avatarZoom').value=2;$('avatarPanX').value=100;$('avatarPanY').value=100;updateAvatarSettings();`);
      // Send real input events so pointer capture and letterbox coordinate mapping are exercised.
      const from = await win.webContents.executeJavaScript(`(()=>{const r=$('avatarDrag').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
      const to = await win.webContents.executeJavaScript(`(()=>{const b=previewBounds();return {x:Math.round(b.left+b.width*b.scale*.3),y:Math.round(b.top+b.height*b.scale*.35)}})()`);
      win.webContents.sendInputEvent({ type: 'mouseDown', x: from.x, y: from.y, button: 'left', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseMove', x: to.x, y: to.y, movementX: to.x-from.x, movementY: to.y-from.y });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: to.x, y: to.y, button: 'left', clickCount: 1 });
      await wait(350);
      const position = await win.webContents.executeJavaScript('({...avatar})');
      assert.ok(position.x < .5 && position.y < .5, 'drag moves avatar away from bottom right');
      await fs.writeFile(path.join(folder, 'adjusted-avatar-preview.png'), (await win.webContents.capturePage()).toPNG());
      // Exercise vertical framing live: top left is yellow, bottom left is blue.
      async function previewPixel() {
        return win.webContents.executeJavaScript(`(()=>{const v=$('preview'),c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d');ctx.drawImage(v,0,0);const g=window.cameraLayout(c.width,c.height,640,480,avatar);return [...ctx.getImageData(Math.round(g.x),Math.round(g.y),1,1).data]})()`);
      }
      const top = await previewPixel(); assert.ok(top[0]>180 && top[1]>180 && top[2]<70, 'zoom and horizontal framing select yellow camera region');
      await win.webContents.executeJavaScript(`$('avatarPanY').value=-100;updateAvatarSettings()`); await wait(200);
      const bottom = await previewPixel(); assert.ok(bottom[2]>180 && bottom[0]<70, 'vertical framing selects blue camera region');
      await win.webContents.executeJavaScript(`(async()=>{$('avatarPanY').value=100;updateAvatarSettings();await start()})()`);
      assert.ok(await win.webContents.executeJavaScript('active && !previewing && $("avatarSettings").disabled'), 'recording starts from preview and locks adjustments');
      await wait(1400); await win.webContents.executeJavaScript('stop()');
      await until(() => win.webContents.executeJavaScript('!busy && !active'), 60000);
      const png = execFileSync(ffmpeg, ['-v','error','-ss','0.5','-i',output,'-frames:v','1','-f','image2pipe','-vcodec','png','-'], { windowsHide: true });
      const image = nativeImage.createFromBuffer(png), bitmap = image.toBitmap(), { width, height } = image.getSize();
      const edge = Math.round(Math.min(width,height)*.18)+Math.round(Math.min(width,height)*.03);
      const cx=Math.round(edge+position.x*(width-2*edge)), cy=Math.round(edge+position.y*(height-2*edge));
      const pixel = (x,y) => [...bitmap.subarray((y*width+x)*4,(y*width+x)*4+3)];
      const center = pixel(cx,cy), oldCorner = pixel(width-45,height-45);
      assert.ok(center[2]>180 && center[1]>180 && center[0]<70, 'export matches adjusted yellow avatar position and framing');
      assert.ok(oldCorner[2]<70 && oldCorner[1]>60 && oldCorner[0]>60, 'old bottom-right location stays desktop');
      await fs.writeFile(path.join(folder,'adjusted-avatar-frame.png'),png);
      await win.webContents.executeJavaScript(`(async()=>{$('avatarReset').click();await togglePreview();await togglePreview()})()`);
      assert.ok(await win.webContents.executeJavaScript('!previewing && streams.length===0 && composition===undefined && avatar.x===1 && avatar.size===22'), 'reset and closing preview release resources');
      results.push({name:'preview-drag-size-zoom-framing-export',passed:true,position});
    }
    for (const item of cases) {
      output = path.join(folder, `${item.name}.mp4`);
      await win.webContents.executeJavaScript(`(async()=>{await refresh();$('type').value=${JSON.stringify(item.type)};renderSources();${item.type === 'window' ? "$('source').value=sources.find(s=>s.name==='Recorder Test Pattern').id;" : ''}$('camera').checked=${!!item.camera};$('systemAudio').checked=${item.system};$('mic').checked=${item.mic};${realCameraTest ? "await togglePreview();if(!previewing)throw new Error($('message').textContent);$('avatarSize').value=30;$('avatarZoom').value=1.3;updateAvatarSettings();" : ''}await start();})()`);
      const state = await win.webContents.executeJavaScript('({active,message:$("message").textContent})');
      if (!state.active) { results.push({ ...item, passed: false, error: state.message }); continue; }
      await wait(durationTest ? 15000 : 1700);
      if (item.camera) {
        await fs.writeFile(path.join(folder, realCameraTest ? 'real-camera-preview.png' : 'camera-preview.png'), (await win.webContents.capturePage()).toPNG());
        win.minimize();
      }
      await win.webContents.executeJavaScript('pause()');
      await wait(1400);
      await win.webContents.executeJavaScript('pause()');
      await wait(durationTest ? 15000 : 1700);
      let growingMp4Bytes;
      if (durationTest) {
        const candidates = await fs.readdir(path.join(app.getPath('videos'), 'Screen Recorder'));
        const files = await Promise.all(candidates.filter(name=>name.endsWith('.mp4')).map(async name=>({name,...await fs.stat(path.join(app.getPath('videos'),'Screen Recorder',name))})));
        files.sort((a,b)=>b.mtimeMs-a.mtimeMs); growingMp4Bytes=files[0]?.size;
        assert.ok(growingMp4Bytes>1024, 'MP4 data is written while recording is still active');
      }
      const stoppedAt = performance.now();
      await win.webContents.executeJavaScript('stop()');
      if (item.camera) win.restore();
      await until(() => win.webContents.executeJavaScript('!busy && !active'), 60000);
      const status = await win.webContents.executeJavaScript('$("message").textContent');
      const stopToSavedMs = Math.round(performance.now() - stoppedAt);
      assert.ok(status.startsWith('MP4 已儲存'), status);
      const details = execFileSync(ffmpeg, ['-hide_banner', '-i', output, '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const audio = item.system || item.mic;
      if (audio) {
        const pcm = execFileSync(ffmpeg, ['-v', 'error', '-i', output, '-map', '0:a:0', '-f', 's16le', '-'], { windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
        assert.ok(pcm.some(byte => byte !== 0), 'recorded system tone is audible');
      }
      const probe = require('node:child_process').spawnSync(ffmpeg, ['-hide_banner', '-i', output], { encoding: 'utf8', windowsHide: true }).stderr;
      const match = probe.match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
      const duration = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      assert.ok(durationTest ? duration > 28 && duration < 32 : duration < 4.5 && duration > 2.5, `pause excluded: ${duration}s`);
      if (item.camera && cameraTest && !durationTest) {
        let firstBitmap;
        for (const at of ['0.5', '2.8']) {
          const png = execFileSync(ffmpeg, ['-v', 'error', '-ss', at, '-i', output, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-'], { windowsHide: true });
          const image = nativeImage.createFromBuffer(png), bitmap = image.toBitmap(), { width, height } = image.getSize();
          const short = Math.min(width, height), radius = Math.round(short * 0.11), margin = Math.round(short * 0.03);
          const cx = width - margin - radius, cy = height - margin - radius;
          const pixel = (x, y) => [...bitmap.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
          const center = pixel(cx, cy), corner = pixel(cx - radius + 3, cy - radius + 3);
          assert.ok(center[2] > 180 && center[1] < 60 && center[0] < 60, `camera is visible at ${at}s`);
          assert.ok(corner[2] < 80 && corner[1] > 60 && corner[0] > 60, 'outside circular crop retains desktop');
          if (!firstBitmap) firstBitmap = bitmap;
          else assert.ok(!bitmap.equals(firstBitmap), 'desktop keeps updating while recorder is minimized');
          await fs.writeFile(path.join(folder, `camera-frame-${at}.png`), png);
        }
        assert.ok(await win.webContents.executeJavaScript('streams.length===0 && composition===undefined'), 'camera and compositor released');
      }
      results.push({ ...item, passed: true, duration, stopToSavedMs, growingMp4Bytes, bytes: (await fs.stat(output)).size });
    }
    // Save cancellation must preserve a recoverable recording.
    dialog.showSaveDialog = async () => ({ canceled: true });
    await win.webContents.executeJavaScript(`(async()=>{$('camera').checked=false;$('mic').checked=false;$('systemAudio').checked=false;await start();})()`);
    await wait(1300); await win.webContents.executeJavaScript('stop()');
    await until(() => win.webContents.executeJavaScript('!busy && !active'));
    const recovery = await win.webContents.executeJavaScript('lastFile');
    assert.ok((await fs.stat(recovery)).size > 0);
    assert.equal(path.extname(recovery), '.mp4');
    execFileSync(ffmpeg, ['-v','error','-i',recovery,'-map','0:v:0','-f','null','-'], { windowsHide: true });
    await fs.rename(recovery, path.join(folder, 'canceled-recovery.mp4'));
    results.push({ name: 'cancel-save-keeps-playable-mp4', passed: true });
    await fs.writeFile(path.join(folder, durationTest ? 'duration-results.json' : realCameraTest ? 'real-camera-results.json' : 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    target.destroy(); win.destroy(); app.exit(results.some(item => !item.passed) ? 1 : 0);
  } catch (error) { console.error(error); app.exit(1); }
});
