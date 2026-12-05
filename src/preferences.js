const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function bounded(value, min, max, fallback) {
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

function normalizePreferences(value) {
  const avatar = value?.avatar;
  return {
    systemAudio: typeof value?.systemAudio === 'boolean' ? value.systemAudio : true,
    mic: typeof value?.mic === 'boolean' ? value.mic : true,
    fps: value?.fps === 60 ? 60 : 30,
    avatar: {
      size: Math.round(bounded(avatar?.size, 12, 45, 22)),
      zoom: Math.round(bounded(avatar?.zoom, 1, 3, 1) * 10) / 10,
      panX: Math.round(bounded(avatar?.panX, -1, 1, 0) * 100) / 100,
      panY: Math.round(bounded(avatar?.panY, -1, 1, 0) * 100) / 100,
      x: bounded(avatar?.x, 0, 1, 1),
      y: bounded(avatar?.y, 0, 1, 1)
    },
    saveDirectory: typeof value?.saveDirectory === 'string' && path.isAbsolute(value.saveDirectory)
      ? value.saveDirectory : null
  };
}

function readPreferences(file) {
  try {
    return normalizePreferences(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    return normalizePreferences();
  }
}

function writePreferences(file, changes) {
  const previous = readPreferences(file);
  const next = JSON.stringify(normalizePreferences({ ...previous, ...changes }));
  if (next === JSON.stringify(previous)) return;

  // Keep the previous preferences intact if writing the new file is interrupted.
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, next, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }); } catch { /* Keep the original write error. */ }
    throw error;
  }
}

module.exports = { readPreferences, writePreferences };
