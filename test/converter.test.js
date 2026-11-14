const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ffmpeg = require('ffmpeg-static');
const { createLiveEncoder, saveRecording } = require('../src/converter');

test('live MP4 encoding keeps picture and audio; silent recordings also work', async () => {
  await fs.mkdir(path.join(__dirname, '../test-output'), { recursive: true });
  const dir = await fs.mkdtemp(path.join(__dirname, '../test-output/encoder-'));
  try {
    for (const audio of [false, true]) {
      const input = path.join(dir, `${audio}.webm`), output = path.join(dir, `${audio}.mp4`);
      const args = ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=321x241:rate=15'];
      if (audio) args.push('-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000');
      execFileSync(ffmpeg, [...args, '-t', '1', '-c:v', 'libvpx', ...(audio ? ['-c:a', 'libopus'] : []), input], { windowsHide: true });
      const encoder = createLiveEncoder(ffmpeg, output);
      for await (const fragment of require('node:fs').createReadStream(input, { highWaterMark: 16384 })) await encoder.write(fragment);
      await encoder.finish();
      const decoded = execFileSync(ffmpeg, ['-v', 'error', '-i', output, '-map', '0:v:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true });
      assert.equal(decoded.length, 322 * 242 * 3, 'odd dimensions are padded to a playable frame');
      if (audio) {
        const pcm = execFileSync(ffmpeg, ['-v', 'error', '-i', output, '-map', '0:a:0', '-f', 's16le', '-'], { windowsHide: true });
        assert.ok(pcm.some(byte => byte !== 0), 'audio survives conversion');
      }
      const saved = path.join(dir, `saved-${audio}.mp4`), before = await fs.readFile(output);
      await saveRecording(output, saved);
      assert.deepEqual(await fs.readFile(saved), before, 'saving moves the finished MP4 without re-encoding');
      await assert.rejects(fs.stat(output), { code: 'ENOENT' });
    }
    const failed = createLiveEncoder(ffmpeg, path.join(dir, 'failed.mp4'));
    await failed.write(Buffer.from('invalid recording')).catch(() => {});
    await assert.rejects(failed.finish(), /編碼失敗/);
    const source = path.join(dir, 'source.mp4'); await fs.writeFile(source, 'keep me');
    await assert.rejects(saveRecording(source, path.join(dir, 'missing-folder', 'saved.mp4')));
    assert.equal(await fs.readFile(source, 'utf8'), 'keep me', 'failed save preserves original');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
