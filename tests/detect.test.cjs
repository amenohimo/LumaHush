const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseColor, luminance, isDark, smallBackdrop } = require('../extension/src/detect.js');

test('computed sRGB colors, alpha and hex', () => {
  assert.deepEqual(parseColor('rgb(255, 0, 0)'), [1, 0, 0, 1]);
  assert.deepEqual(parseColor('rgba(255, 0, 0, 0.25)'), [1, 0, 0, 0.25]);
  assert.deepEqual(parseColor('rgb(100% 50% 0% / 25%)'), [1, 0.5, 0, 0.25]);
  assert.deepEqual(parseColor('color(srgb 1 .5 0 / 0.25)'), [1, 0.5, 0, 0.25]);
  assert.deepEqual(parseColor('#f008'), [1, 0, 0, 136 / 255]);
  assert.deepEqual(parseColor('#0000ff80'), [0, 0, 1, 128 / 255]);
  assert.deepEqual(parseColor('transparent'), [0, 0, 0, 0]);
  assert.equal(parseColor('rgb(0 nope 0)'), null);
  assert.equal(parseColor('color(display-p3 1 0 0)'), null);
});

test('WCAG relative luminance uses linearized sRGB', () => {
  assert.equal(luminance([0, 0, 0]), 0);
  assert.equal(luminance([1, 1, 1]), 1);
  assert.equal(luminance([1, 0, 0]), 0.2126);
  assert.ok(Math.abs(luminance([0.5, 0.5, 0.5]) - 0.21404114) < 1e-7);
});

const white = parseColor('#fff');
const dark = parseColor('#1a1b1e');
const clear = parseColor('transparent');

test('detects either background and uses white behind transparency', () => {
  assert.equal(isDark({ root: clear, body: clear }), false);
  assert.equal(isDark({ root: clear, body: dark }), true);
  assert.equal(isDark({ root: dark, body: clear }), true);
  assert.equal(isDark({ root: dark, body: white }), false);
  assert.equal(isDark({ root: dark, body: parseColor('rgb(255 255 255 / 20%)') }), true);
});

test('samples detect a dominant foreground and fall back to the document background', () => {
  assert.equal(isDark({ root: white, samples: [dark, dark, dark, null] }), true);
  assert.equal(isDark({ root: dark, samples: [white, white, dark, null] }), false);
});

test('dark color scheme changes the decision only near the threshold', () => {
  const body = parseColor('#a6a6a6');
  assert.equal(isDark({ body }), false);
  assert.equal(isDark({ body, darkHint: true }), true);
  assert.equal(isDark({ body: white, darkHint: true }), false);
});

test('only the visible portion counts toward the 12% media backdrop threshold', () => {
  const box = { left: 0, top: 0, right: 40, bottom: 30 };
  assert.equal(smallBackdrop(box, 100, 100), false);
  assert.equal(smallBackdrop({ ...box, right: 39 }, 100, 100), true);
  assert.equal(smallBackdrop({ ...box, left: -30, right: 10 }, 100, 100), true);
  assert.equal(smallBackdrop({ ...box, top: 80, bottom: 110 }, 100, 100), true);
});
