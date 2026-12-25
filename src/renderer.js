const $ = id => document.getElementById(id);
const api = window.recorderAPI;
let sources = [], recorder, streams = [], audioContext, writeQueue, writeError;
let active = false, busy = false, elapsed = 0, startedAt = 0, lastFile;
let composition;
let pendingBytes = 0;
let previewing = false;
let micTest;
const avatar = { size: 22, zoom: 1, panX: 0, panY: 0, x: 1, y: 1 };
function message(text) { $('message').textContent = text; }
function remember(changes) {
  void api.savePreferences(changes).catch(() => message('無法記住錄影設定，下次開啟時可能會使用先前的設定。'));
}
function setState(mode, text) {
  const cleanText = text.replace(/^[●Ⅱ]\s*/, '');
  $('app').dataset.mode = mode;
  $('state').dataset.mode = mode;
  $('statePill').dataset.mode = mode;
  $('stageStatus').dataset.mode = mode;
  $('state').textContent = cleanText;
  $('stageStatusText').textContent = mode === 'preview' ? '預覽中' : cleanText;
  if (['recording', 'paused', 'saving'].includes(mode)) {
    api.updateTray(mode, updateTimer());
  }
}
function syncSegmentedType() {
  const current = $('type').value;
  for (const button of document.querySelectorAll('.seg-btn')) {
    button.setAttribute('aria-pressed', String(button.dataset.type === current));
    button.disabled = active || busy;
  }
}
function syncSummaries() {
  $('stageFps').textContent = `${$('fps').value} FPS`;
  const micLabel = $('microphone').selectedOptions[0]?.textContent || '系統預設';
  const shortMic = micLabel.length > 10 ? '已選裝置' : micLabel;
  $('deviceSummary').textContent = `${$('fps').value} FPS · ${shortMic}`;
  $('avatarSummary').textContent = `大小 ${avatar.size}% · ${avatar.zoom.toFixed(1)}×`;
}
function controls() {
  for (const id of ['type', 'source', 'refresh', 'systemAudio', 'mic', 'microphone', 'fps', 'camera', 'cameraDevice']) $(id).disabled = active || busy;
  syncSegmentedType();
  syncSummaries();
  $('lockBadge').hidden = !active;
  $('start').disabled = active || busy || !$('source').value;
  $('pause').disabled = !active || busy;
  $('stop').disabled = !active || busy;
  $('previewToggle').disabled = active || busy || !$('source').value;
  $('previewToggle').textContent = previewing ? '關閉預覽' : '預覽與調整';
  $('previewToggle').hidden = $('start').hidden = active;
  $('pause').hidden = $('stop').hidden = !active;
  $('avatarSettings').disabled = active || busy || !$('camera').checked;
  $('avatarDrag').hidden = !previewing || active || busy || !$('camera').checked;
  $('micTestToggle').disabled = active || busy || !$('mic').checked;
}
function renderSources() {
  const previous = $('source').value;
  $('source').replaceChildren();
  for (const source of sources.filter(item => item.id.startsWith(`${$('type').value}:`))) {
    $('source').add(new Option(source.name, source.id));
  }
  if ([...$('source').options].some(option => option.value === previous)) $('source').value = previous;
  if (!$('source').options.length) $('source').add(new Option('沒有可錄製的來源，請重新整理', ''));
  updateThumbnail(); controls();
}
function updateThumbnail() {
  const source = sources.find(item => item.id === $('source').value);
  $('thumbnail').hidden = !source;
  if (source) $('thumbnail').src = source.thumbnail;
}
async function refresh() {
  busy = true; controls();
  try { sources = await api.sources(); renderSources(); }
  catch (error) { message(`無法讀取畫面：${error.message}`); }
  finally { busy = false; controls(); }
}
async function microphones() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const previous = $('microphone').value;
    $('microphone').replaceChildren(new Option('系統預設', ''));
    for (const device of devices.filter(device => device.kind === 'audioinput' && device.deviceId !== 'default')) {
      $('microphone').add(new Option(device.label || `麥克風 ${$('microphone').options.length}`, device.deviceId));
    }
    if ([...$('microphone').options].some(option => option.value === previous)) $('microphone').value = previous;
    const previousCamera = $('cameraDevice').value;
    $('cameraDevice').replaceChildren(new Option('系統預設', ''));
    for (const device of devices.filter(device => device.kind === 'videoinput')) {
      $('cameraDevice').add(new Option(device.label || `攝影機 ${$('cameraDevice').options.length}`, device.deviceId));
    }
    if ([...$('cameraDevice').options].some(option => option.value === previousCamera)) $('cameraDevice').value = previousCamera;
  } catch { /* Device access is requested when testing the mic or starting a recording. */ }
}
function openMicrophone(deviceId = $('microphone').value) {
  return navigator.mediaDevices.getUserMedia({ video: false, audio: {
    deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true
  } });
}
function stopMicTest(status = '') {
  const session = micTest;
  micTest = undefined;
  if (session) {
    clearInterval(session.timer);
    session.stream?.getTracks().forEach(track => track.stop());
    session.context?.close().catch(() => {});
  }
  $('micTestReading').hidden = true;
  $('micTestFeedback').hidden = true;
  $('micTestFeedback').removeAttribute('data-loud');
  $('micTestDevice').textContent = status;
  $('micTestDevice').removeAttribute('title');
  $('micTestPanel').hidden = !status;
  $('micTestToggle').textContent = '測試麥克風';
  $('micTestToggle').setAttribute('aria-expanded', String(Boolean(status)));
}
async function toggleMicTest() {
  if (active || busy || !$('mic').checked) return;
  if (micTest) { stopMicTest(); return; }
  const session = {};
  micTest = session;
  const device = $('microphone').selectedOptions[0];
  $('micTestPanel').hidden = false;
  $('micTestDevice').textContent = '正在開啟麥克風…';
  $('micTestToggle').textContent = '停止測試';
  $('micTestToggle').setAttribute('aria-expanded', 'true');
  try {
    const stream = await openMicrophone(device?.value);
    if (micTest !== session) { stream.getTracks().forEach(track => track.stop()); return; }
    session.stream = stream;
    const [track] = stream.getAudioTracks();
    if (!track || track.readyState === 'ended') throw new Error('沒有可用的麥克風訊號');
    track.onended = () => {
      if (micTest === session) stopMicTest('麥克風已中斷，請重新選擇裝置。');
    };
    const context = new AudioContext();
    session.context = context;
    const analyser = context.createAnalyser();
    // Inspect microphone samples without connecting them to the speakers.
    context.createMediaStreamSource(stream).connect(analyser);
    await context.resume();
    if (micTest !== session) return;

    const meter = $('micTestLevel');
    const feedback = $('micTestFeedback');
    const samples = new Float32Array(analyser.fftSize);
    let peakLevel = 0;
    function updateLevel() {
      analyser.getFloatTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      const level = Math.min(60, Math.max(0, 60 + 20 * Math.log10(peak)));
      peakLevel = Math.max(level, peakLevel - 3);
      meter.value = peakLevel;
      const loud = peakLevel > meter.high;
      meter.toggleAttribute('data-loud', loud);
      feedback.toggleAttribute('data-loud', loud);
      const text = loud ? '聲音過大' : peakLevel >= meter.low ? '收音正常' : '聲音偏低或無聲';
      if (feedback.textContent !== text) feedback.textContent = text;
    }
    updateLevel();
    const name = track.label || device?.textContent || '系統預設麥克風';
    $('micTestDevice').textContent = name;
    $('micTestDevice').title = name;
    $('micTestFeedback').hidden = false;
    $('micTestReading').hidden = false;
    session.timer = setInterval(updateLevel, 80);
    void microphones();
  } catch (error) {
    if (micTest !== session) return;
    const status = error.name === 'NotAllowedError'
      ? '無法存取麥克風，請檢查 Windows 的麥克風權限。'
      : `無法測試麥克風：${error.message}`;
    stopMicTest(status);
  }
}
async function cleanup() {
  previewing = false;
  if (composition) { composition.dispose(); composition = undefined; }
  for (const stream of streams) stream.getTracks().forEach(track => track.stop());
  streams = [];
  if (audioContext) { await audioContext.close().catch(() => {}); audioContext = undefined; }
  $('preview').srcObject = null; $('placeholder').hidden = false;
  $('avatarDrag').hidden = true;
  $('stageRes').hidden = true;
}
async function captureVideo(systemAudio) {
  await api.select($('source').value, systemAudio);
  const desktop = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: Number($('fps').value) }, audio: systemAudio });
  streams.push(desktop);
  if (systemAudio && !desktop.getAudioTracks().length) throw new Error('無法取得電腦聲音。請確認音訊輸出裝置，或取消勾選後重試。');
  let videoStream = desktop;
  if ($('camera').checked) {
    let camera;
    try {
      camera = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        deviceId: $('cameraDevice').value ? { exact: $('cameraDevice').value } : undefined,
        width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }
      } });
    } catch (error) { throw new Error(`無法開啟攝影機：${error.message}。請確認權限或取消勾選圓形攝影機頭像。`); }
    streams.push(camera); await microphones();
    composition = await window.createCameraComposition(desktop, camera, Number($('fps').value), () => avatar);
    videoStream = composition.stream;
    camera.getVideoTracks()[0].onended = captureEnded;
  }
  desktop.getVideoTracks()[0].onended = captureEnded;
  return videoStream;
}
function captureEnded() {
  if (active) { message('錄影來源已中斷，正在停止錄影。'); stop(); }
  else if (previewing) closePreview();
}
async function closePreview() {
  await cleanup(); setState('ready', '準備就緒'); controls();
}
async function togglePreview() {
  if (active || busy) return;
  busy = true; controls();
  try {
    if (previewing) { await cleanup(); setState('ready', '準備就緒'); message('預覽已關閉，頭像調整已保留。'); }
    else {
      const videoStream = await captureVideo(false);
      $('preview').srcObject = videoStream; $('placeholder').hidden = true;
      await $('preview').play(); previewing = true;
      setState('preview', '預覽中 · 尚未錄影');
      message($('camera').checked ? '可拖曳頭像，或展開「頭像調整」微調構圖。' : '確認畫面後，按「開始錄影」。');
      updateAvatarHandle();
    }
  } catch (error) { await cleanup(); message(`無法預覽：${error.message}`); }
  finally { busy = false; controls(); }
}
function previewBounds() {
  const video = $('preview'), rect = video.getBoundingClientRect();
  if (!video.videoWidth || !video.videoHeight) return null;
  const scale = Math.min(rect.width / video.videoWidth, rect.height / video.videoHeight);
  return { scale, width: video.videoWidth, height: video.videoHeight,
    left: rect.left + (rect.width - video.videoWidth * scale) / 2,
    top: rect.top + (rect.height - video.videoHeight * scale) / 2 };
}
function updateAvatarHandle() {
  const bounds = previewBounds();
  if (!bounds) return;
  $('stageRes').textContent = `${bounds.width}×${bounds.height}`;
  $('stageRes').hidden = false;
  const stage = $('previewStage').getBoundingClientRect();
  const { x, y, radius } = window.cameraLayout(bounds.width, bounds.height, 640, 480, avatar);
  Object.assign($('avatarDrag').style, {
    left: `${bounds.left - stage.left + (x - radius) * bounds.scale}px`,
    top: `${bounds.top - stage.top + (y - radius) * bounds.scale}px`,
    width: `${radius * 2 * bounds.scale}px`, height: `${radius * 2 * bounds.scale}px`
  });
}
function updateAvatarSettings() {
  avatar.size = Number($('avatarSize').value); avatar.zoom = Number($('avatarZoom').value);
  avatar.panX = Number($('avatarPanX').value) / 100; avatar.panY = Number($('avatarPanY').value) / 100;
  $('avatarSizeValue').textContent = `${avatar.size}%`; $('avatarZoomValue').textContent = `${avatar.zoom.toFixed(1)}×`;
  syncSummaries();
  updateAvatarHandle();
}
let drag;
$('avatarDrag').onpointerdown = event => {
  if (!previewing || active || busy) return;
  const bounds = previewBounds();
  if (!bounds) return;
  const layout = window.cameraLayout(bounds.width, bounds.height, 640, 480, avatar);
  drag = { dx: (event.clientX - bounds.left) / bounds.scale - layout.x, dy: (event.clientY - bounds.top) / bounds.scale - layout.y };
  $('avatarDrag').setPointerCapture(event.pointerId); event.preventDefault();
};
$('avatarDrag').onpointermove = event => {
  if (!drag || !previewing || active || busy) return;
  const bounds = previewBounds();
  if (!bounds) return;
  const short = Math.min(bounds.width, bounds.height);
  const edge = Math.round(short * avatar.size / 200) + Math.round(short * 0.03);
  avatar.x = Math.max(0, Math.min(1, ((event.clientX - bounds.left) / bounds.scale - drag.dx - edge) / (bounds.width - edge * 2)));
  avatar.y = Math.max(0, Math.min(1, ((event.clientY - bounds.top) / bounds.scale - drag.dy - edge) / (bounds.height - edge * 2)));
  updateAvatarHandle();
};
$('avatarDrag').onpointerup = $('avatarDrag').onpointercancel = $('avatarDrag').onlostpointercapture = () => {
  if (!drag) return;
  drag = undefined;
  remember({ avatar });
};
$('avatarDrag').onkeydown = event => {
  if (!previewing || active || busy) return;
  const step = event.shiftKey ? 0.1 : 0.02;
  const deltas = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (!deltas[event.key]) return;
  event.preventDefault();
  avatar.x = Math.max(0, Math.min(1, avatar.x + deltas[event.key][0]));
  avatar.y = Math.max(0, Math.min(1, avatar.y + deltas[event.key][1])); updateAvatarHandle();
};
$('avatarDrag').onkeyup = event => {
  if (previewing && event.key.startsWith('Arrow')) remember({ avatar });
};
for (const id of ['avatarSize', 'avatarZoom', 'avatarPanX', 'avatarPanY']) {
  $(id).oninput = updateAvatarSettings;
  $(id).onchange = () => remember({ avatar });
}
$('avatarReset').onclick = () => {
  $('avatarSize').value = 22; $('avatarZoom').value = 1; $('avatarPanX').value = 0; $('avatarPanY').value = 0;
  avatar.x = 1; avatar.y = 1; updateAvatarSettings();
  remember({ avatar });
};
new ResizeObserver(updateAvatarHandle).observe($('previewStage'));
$('preview').onloadedmetadata = updateAvatarHandle;
async function start() {
  if (active || busy) return;
  stopMicTest();
  busy = true; controls(); $('reveal').hidden = true; $('uploadYoutube').hidden = true;
  let begun = false;
  try {
    await cleanup();
    const videoStream = await captureVideo($('systemAudio').checked);
    if ($('mic').checked) {
      const mic = await openMicrophone();
      streams.push(mic); await microphones();
    }
    const output = new MediaStream(videoStream.getVideoTracks());
    const audible = streams.filter(stream => stream.getAudioTracks().length);
    if (audible.length) {
      audioContext = new AudioContext(); await audioContext.resume();
      const destination = audioContext.createMediaStreamDestination();
      for (const stream of audible) audioContext.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(destination);
      output.addTrack(destination.stream.getAudioTracks()[0]);
    }
    const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('此環境沒有可用的錄影編碼器');
    recorder = new MediaRecorder(output, { mimeType, videoBitsPerSecond: 8000000 });
    writeQueue = Promise.resolve(); writeError = null; pendingBytes = 0;
    recorder.ondataavailable = event => {
      if (!event.data.size) return;
      pendingBytes += event.data.size;
      writeQueue = writeQueue.then(async () => {
        if (writeError) return;
        await api.chunk(await event.data.arrayBuffer());
      }).catch(error => { writeError = error; message(`寫入失敗：${error.message}`); stop(); })
        .finally(() => { pendingBytes -= event.data.size; });
      if (pendingBytes > 64 * 1024 * 1024) { message('編碼速度跟不上畫面擷取，正在停止錄影。請降低 FPS 或錄製範圍後重試。'); stop(); }
    };
    recorder.onstop = finish;
    recorder.onerror = event => { message(`錄影中斷：${event.error?.message || '未知錯誤'}`); stop(); };
    await api.begin(); begun = true;
    recorder.start(1000); active = true; elapsed = 0; startedAt = performance.now();
    $('preview').srcObject = videoStream; $('placeholder').hidden = true;
    setState('recording', '● 錄影中'); $('pause').textContent = '暫停';
    message('最小化後，可在 Windows 通知區查看錄影狀態，或按右鍵暫停與停止。');
    return true;
  } catch (error) {
    await cleanup();
    if (begun) await api.finish();
    setState('ready', '準備就緒');
    message(`無法開始錄影：${error.message}`);
  } finally { busy = false; controls(); }
}
function pause() {
  if (!active || busy) return;
  if (recorder.state === 'recording') {
    recorder.pause(); elapsed += performance.now() - startedAt; startedAt = 0;
    setState('paused', 'Ⅱ 已暫停'); $('pause').textContent = '繼續錄影';
  } else if (recorder.state === 'paused') {
    recorder.resume(); startedAt = performance.now();
    setState('recording', '● 錄影中'); $('pause').textContent = '暫停';
  }
}
function stop() {
  if (!active || busy) return;
  busy = true;
  if (startedAt) elapsed += performance.now() - startedAt;
  startedAt = 0; controls();
  if (recorder.state !== 'inactive') recorder.stop();
  else finish();
}
async function finish() {
  active = false; busy = true; controls();
  setState('saving', '正在儲存'); message('正在完成 MP4 收尾，接著可選擇儲存位置。');
  await cleanup(); await writeQueue;
  try {
    const result = await api.finish();
    lastFile = result.output || result.recovery;
    if (result.error || writeError) message(`儲存未完成：${result.error || writeError.message}。原始檔保留於：${result.recovery || lastFile}`);
    else if (result.output) message(`MP4 已儲存：${result.output}`);
    else message(`已取消另存，完成的 MP4 保留於：${result.recovery}`);
    $('reveal').hidden = !lastFile;
    $('uploadYoutube').hidden = !/\.mp4$/i.test(lastFile || '');
  } catch (error) { message(`儲存失敗：${error.message}。請查看「影片 / Screen Recorder」內的原始 WebM。`); }
  finally { busy = false; setState('ready', '準備就緒'); controls(); }
}
$('type').onchange = async () => { syncSegmentedType(); if (previewing) await closePreview(); renderSources(); };
for (const button of document.querySelectorAll('.seg-btn')) {
  button.onclick = () => {
    if (active || busy || $('type').value === button.dataset.type) return;
    $('type').value = button.dataset.type;
    $('type').dispatchEvent(new Event('change'));
  };
}
$('source').onchange = async () => { if (previewing) await closePreview(); updateThumbnail(); };
$('refresh').onclick = async () => { if (previewing) await closePreview(); await refresh(); };
$('systemAudio').onchange = () => remember({ systemAudio: $('systemAudio').checked });
$('mic').onchange = () => {
  if (!$('mic').checked) stopMicTest();
  remember({ mic: $('mic').checked });
  controls();
};
$('microphone').onchange = () => { stopMicTest(); syncSummaries(); };
$('micTestToggle').onclick = toggleMicTest;
window.addEventListener('beforeunload', () => stopMicTest());
for (const id of ['camera', 'cameraDevice', 'fps']) $(id).onchange = async () => {
  if (id === 'fps') remember({ fps: Number($('fps').value) });
  if (previewing) await closePreview();
  controls();
};
$('previewToggle').onclick = togglePreview;
$('start').onclick = start;
$('pause').onclick = pause;
$('stop').onclick = stop;
$('reveal').onclick = () => api.showFile(lastFile);
$('uploadYoutube').onclick = async () => {
  if (!lastFile || !/\.mp4$/i.test(lastFile)) return;
  try {
    await api.openYouTubeUpload(lastFile);
    message('已開啟 YouTube 上傳頁面與檔案資料夾，請將 MP4 拖曳至瀏覽器上傳。');
  } catch (error) {
    message(`無法開啟 YouTube 上傳頁面：${error.message}`);
  }
};
api.onRecordingCommand(async command => {
  if (busy) return;
  if (command === 'start' && !active) {
    if (!$('source').value) {
      message('請先選擇錄影來源，再按開始錄影快捷鍵。');
      await api.focusRecorder();
    } else if (!(await start())) {
      await api.focusRecorder();
    }
    return;
  }
  if (!active) return;
  if (command === 'stop') stop();
  else if ((command === 'pause' && recorder.state === 'recording') ||
           (command === 'resume' && recorder.state === 'paused')) pause();
});
function updateTimer() {
  const seconds = Math.floor((elapsed + (startedAt ? performance.now() - startedAt : 0)) / 1000);
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
  $('timer').textContent = time;
  return time;
}
setInterval(() => {
  if (!startedAt) return;
  const previous = $('timer').textContent;
  const time = updateTimer();
  if (time !== previous) api.updateTray('recording', time);
}, 250);
async function initialize() {
  busy = true;
  controls();
  try {
    const saved = await api.getPreferences();
    $('systemAudio').checked = saved.systemAudio;
    $('mic').checked = saved.mic;
    $('fps').value = saved.fps;
    $('avatarSize').value = saved.avatar.size;
    $('avatarZoom').value = saved.avatar.zoom;
    $('avatarPanX').value = Math.round(saved.avatar.panX * 100);
    $('avatarPanY').value = Math.round(saved.avatar.panY * 100);
    avatar.x = saved.avatar.x;
    avatar.y = saved.avatar.y;
    updateAvatarSettings();
  } catch { message('無法載入上次的錄影設定，已使用預設值。'); }
  void refresh();
  void microphones();
  try {
    const shortcuts = await api.getShortcuts();
    const hint = $('shortcutHint');
    hint.replaceChildren();
    for (const { action, keys, registered } of shortcuts) {
      const label = action === 'start' ? '開始' : '停止';
      const pill = document.createElement('span');
      pill.className = registered ? 'shortcut-pill' : 'shortcut-pill is-unavailable';
      if (registered) {
        $(action).setAttribute('aria-keyshortcuts', keys.replace('Ctrl', 'Control'));
        $(action).title = `${label}錄影（${keys}）`;
        const text = document.createTextNode(`${label} `);
        const kbd = document.createElement('kbd');
        kbd.textContent = keys;
        pill.append(text, kbd);
      } else {
        pill.textContent = `${keys} 無法啟用`;
      }
      hint.append(pill);
    }
    hint.hidden = false;
  } catch { /* The recording controls work without shortcuts. */ }
}
void initialize();
