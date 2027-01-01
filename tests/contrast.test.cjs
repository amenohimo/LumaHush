const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseColor, photoBackground, overlayText, textCorrection } = require('../extension/src/detect.js');
const { colorMatrices } = require('../extension/src/filters.js');
const { isTransparentLineArt } = require('../extension/src/media.js');

const banner = {
  width: 800, height: 320, viewportHeight: 900, size: 'auto', position: '50% 50%',
  repeat: 'no-repeat', text: [[200, 200]], intrinsic: [800, 320],
};

test('a photograph fills the banner and covers the text', () => {
  for (const size of ['cover', 'contain', 'auto', '100% 100%', '800px auto', 'auto 320px']) {
    assert.equal(photoBackground({ ...banner, size }), true, size);
  }
  assert.equal(photoBackground({ ...banner, size: 'contain', intrinsic: [400, 400] }), false);
  assert.equal(photoBackground({ ...banner, position: '80px 0px', text: [[30, 100]] }), false);
  assert.equal(photoBackground({ ...banner, position: '80px 0px' }), true);
  assert.equal(photoBackground({ ...banner, size: 'auto', intrinsic: undefined }), false);
});

test('do not restore wrappers, repeating strips, tiled motifs or small decorations', () => {
  for (const options of [
    { size: 'cover', height: 3831 }, { width: 32 }, { size: '60px 48px' },
    { repeat: 'repeat-x', intrinsic: [800, 40] }, { repeat: 'repeat-y', intrinsic: [20, 320] },
    { repeat: 'repeat', intrinsic: [48, 48] }, { size: 'cover', position: '900px 0px' },
  ]) assert.equal(photoBackground({ ...banner, ...options }), false);
  assert.equal(photoBackground({ ...banner, width: 160, height: 96, text: [], repeat: 'repeat' }), true);
});

test('only preserve overlay text fully inside a large image with a contrasting fallback', () => {
  const title = { left: 20, top: 20, right: 260, bottom: 60 };
  const photo = { left: 0, top: 0, right: 600, bottom: 240, width: 600, height: 240 };
  const light = parseColor('#fff'), dark = parseColor('#152033');
  assert.equal(overlayText(light, dark, title, photo), true);
  assert.equal(overlayText(dark, light, title, photo), true);
  assert.equal(overlayText(light, light, title, photo), false);
  assert.equal(overlayText(light, dark, title, { ...photo, left: 25 }), false);
  assert.equal(overlayText(light, dark, title, { ...photo, height: 80 }), false);
});

test('predict clipping on labels and links, skip unknown or already readable colors', () => {
  const { page } = colorMatrices(1, 0.9);
  const fix = (a,b,transparent = false) => textCorrection(parseColor(a), parseColor(b), page, transparent);
  assert.equal(fix('#111', '#ffd814'), 'label');
  assert.equal(fix('#fff', '#533afd'), 'label');
  assert.equal(fix('#36c', '#fff', true), 'ink');
  assert.equal(fix('#36c', '#000', true), null);
  assert.equal(fix('#111', '#fff'), null);
  assert.equal(fix('#fff', '#ffb900'), null);
  assert.equal(fix('#111', '#ffb90080'), null);
  assert.equal(fix('#36c', '#fff8', true), null);
});

test('sparse dark colored ink, but not colorful artwork or solid photos', () => {
  const clear = [0, 0, 0, 0];
  const blue = [0, 48, 90, 255];
  const sample = (...pixels) => isTransparentLineArt(pixels.flat());
  assert.ok(sample(clear, clear, clear, blue, blue));
  assert.equal(sample(clear, clear, clear, blue, [100, 24, 0, 255]), false);
  assert.equal(sample(clear, clear, blue, blue, blue), false);
  assert.equal(sample(clear, clear, clear, [20, 40, 220, 255]), false);
});
