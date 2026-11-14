const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// Feed recorded fragments immediately; encoding runs during recording.
function createLiveEncoder(ffmpeg, output) {
  const child = spawn(ffmpeg, ['-hide_banner', '-y', '-fflags', '+genpts',
    '-probesize', '65536', '-analyzeduration', '0', '-i', 'pipe:0',
    '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '192k', '-fps_mode', 'vfr', '-movflags', '+faststart', output], { windowsHide: true });
  let log = '', failure;
  const done = new Promise((resolve, reject) => {
    child.stderr.on('data', data => { log = (log + data).slice(-6000); });
    child.on('error', error => { failure = error; reject(error); });
    child.stdin.on('error', error => { failure = error; });
    child.on('close', code => {
      if (code === 0 && !failure) resolve();
      else { failure ||= new Error(`即時 MP4 編碼失敗 (${code})：${log}`); reject(failure); }
    });
  });
  done.catch(() => {});
  return {
    write(buffer) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => child.stdin.write(buffer, error => error ? reject(error) : resolve()));
    },
    async finish() { child.stdin.end(); await done; }
  };
}

async function saveRecording(input, output) {
  if (path.resolve(input) === path.resolve(output)) return;
  try { await fs.rename(input, output); }
  catch (error) {
    if (error.code !== 'EXDEV') throw error;
    const temporary = path.join(path.dirname(output), `.${randomUUID()}.mp4`);
    try { await fs.copyFile(input, temporary); await fs.rename(temporary, output); }
    catch (copyError) { await fs.rm(temporary, { force: true }).catch(() => {}); throw copyError; }
    await fs.rm(input).catch(() => {});
  }
}
module.exports = { createLiveEncoder, saveRecording };
