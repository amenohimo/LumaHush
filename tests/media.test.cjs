const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isSvgSource, isTransparentLineArt } = require('../extension/src/media.js');

test('recognizes SVG filenames and data URLs', () => {
  for (const source of ['figure.svg', 'https://example.test/logo.SVG?v=2#shape',
    'data:image/svg+xml,%3Csvg%3E', 'data:image/svg+xml;base64,AAAA']) {
    assert.equal(isSvgSource(source), true, source);
  }
  for (const source of ['', 'image.svg.png', 'image.png?name=svg.svg',
    'data:image/png,figure.svg']) {
    assert.equal(isSvgSource(source), false, source);
  }
});

test('recognizes dark neutral marks on a transparent background', () => {
  const clear = [0, 0, 0, 0];
  const gray = [85, 91, 95, 240];
  assert.equal(isTransparentLineArt([...clear, ...clear, ...gray, 0, 0, 0, 128]), true);
  assert.equal(isTransparentLineArt([...clear, ...clear]), false);
  assert.equal(isTransparentLineArt([...gray, ...gray, ...gray, ...gray]), false);
  assert.equal(isTransparentLineArt([...clear, ...clear, 155, 45, 43, 255, ...gray]), false);
  assert.equal(isTransparentLineArt([...clear, ...clear, 238, 238, 238, 255, ...gray]), false);
});
