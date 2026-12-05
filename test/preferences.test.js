const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readPreferences, writePreferences } = require('../src/preferences');

function testFile(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'recorder-preferences-'));
  const file = path.join(directory, 'recording-preferences.json');
  t.after(() => {
    fs.rmSync(file, { force: true });
    fs.rmdirSync(directory);
  });
  return file;
}

test('preference updates preserve other settings and the last successful destination', t => {
  const file = testFile(t);
  const saveDirectory = path.dirname(file);
  const avatar = { size: 31, zoom: 1.7, panX: -.33, panY: .5, x: .18, y: .71 };
  writePreferences(file, { systemAudio: false, mic: false, fps: 60 });
  writePreferences(file, { saveDirectory });
  writePreferences(file, { avatar });
  assert.deepEqual(readPreferences(file), { systemAudio: false, mic: false, fps: 60, saveDirectory, avatar });
  assert.deepEqual(fs.readdirSync(saveDirectory), [path.basename(file)]);
});

test('missing, damaged and partial preferences keep the recorder usable', t => {
  const file = testFile(t);
  const defaults = {
    systemAudio: true, mic: true, fps: 30,
    avatar: { size: 22, zoom: 1, panX: 0, panY: 0, x: 1, y: 1 },
    saveDirectory: null
  };
  assert.deepEqual(readPreferences(file), defaults);
  fs.writeFileSync(file, '{"mic"');
  assert.deepEqual(readPreferences(file), defaults);
  writePreferences(file, { fps: 60 });
  assert.deepEqual(readPreferences(file), { ...defaults, fps: 60 });

  fs.writeFileSync(file, JSON.stringify({
    mic: false, systemAudio: 'off', fps: 240, saveDirectory: 'relative',
    avatar: { size: 100, zoom: 1.8, x: -2, y: .5 }, source: 'window:123'
  }));
  assert.deepEqual(readPreferences(file), {
    ...defaults, mic: false, avatar: { ...defaults.avatar, zoom: 1.8, y: .5 }
  });
});
