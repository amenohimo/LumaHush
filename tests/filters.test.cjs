const { test } = require('node:test');
const assert = require('node:assert/strict');
const { colorMatrices } = require('../extension/src/filters.js');

function transform(matrix, pixel) {
  return [0, 1, 2, 3].map(row => {
    const offset = row * 5;
    return pixel.reduce((sum, channel, index) => sum + channel * matrix[offset + index],
      matrix[offset + 4]);
  });
}

test('page matrix turns white into charcoal and black into soft white', () => {
  const { page } = colorMatrices(1, 0.9);
  const render = pixel => transform(page, pixel).slice(0, 3).map(value => Math.round(value * 255));
  assert.deepEqual(render([1, 1, 1, 1]), [26, 26, 26]);
  assert.deepEqual(render([0, 0, 0, 1]), [213, 213, 213]);
});

test('inverse composes back to the requested media brightness before channel clipping', () => {
  const color = [0.71, 0.47, 0.36, 0.5];
  for (const darkness of [0, 1, 2]) {
    for (const brightness of [0.7, 0.9, 1]) {
      const { page, media, frame } = colorMatrices(darkness, brightness);
      const transformed = transform(page, transform(media, color));
      const restored = transform(page, transform(frame, color));
      const expected = color.map((channel, index) => index < 3 ? brightness * channel : channel);
      assert.ok(transformed.every((channel, index) => Math.abs(channel - expected[index]) < 1e-12));
      assert.ok(restored.every((channel, index) => Math.abs(channel - color[index]) < 1e-12));
    }
  }
});
