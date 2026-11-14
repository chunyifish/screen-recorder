const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/composition.js'), 'utf8'), context);
const layout = context.window.cameraLayout;

test('avatar remains inside landscape and portrait recordings, and framing never samples outside camera', () => {
  for (const [width, height] of [[1920, 1080], [800, 1200], [321, 241]]) {
    for (const size of [12, 22, 45]) for (const position of [0, 0.5, 1]) {
      for (const zoom of [1, 2, 3]) for (const pan of [-1, 0, 1]) {
        const result = layout(width, height, 640, 480, { size, zoom, x: position, y: position, panX: pan, panY: pan });
        assert.ok(result.x - result.radius >= 0 && result.x + result.radius <= width);
        assert.ok(result.y - result.radius >= 0 && result.y + result.radius <= height);
        assert.ok(result.sx >= 0 && result.sx + result.crop <= 640);
        assert.ok(result.sy >= 0 && result.sy + result.crop <= 480);
      }
    }
  }
});

test('zoom enlarges camera content, and framing moves it in the labeled direction', () => {
  const settings = { size: 22, zoom: 1, x: 1, y: 1, panX: 0, panY: 0 };
  const normal = layout(1920, 1080, 640, 480, settings);
  const zoomed = layout(1920, 1080, 640, 480, { ...settings, zoom: 2 });
  assert.equal(zoomed.crop, normal.crop / 2);
  assert.equal(zoomed.radius, normal.radius, 'zoom keeps circle size unchanged');
  const moved = layout(1920, 1080, 640, 480, { ...settings, zoom: 2, panX: 1, panY: 1 });
  assert.ok(moved.sx < zoomed.sx && moved.sy < zoomed.sy, 'sampling further left/up moves camera content right/down');
});
