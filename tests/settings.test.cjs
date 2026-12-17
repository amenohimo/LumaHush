const test = require('node:test');
const assert = require('node:assert/strict');
const { statusKey, nextMode } = require('../extension/src/settings.js');

test('site toggle never forces inversion', () => {
  assert.equal(nextMode('auto'), 'off');
  assert.equal(nextMode('always'), 'off');
  assert.equal(nextMode('off'), 'auto');
});

test('page availability and global switch take precedence over site mode', () => {
  const off = { enabled: false, mode: 'off' };
  assert.equal(statusKey(null, off, false), 'statusUnavailable');
  assert.equal(statusKey(null, off, true), 'statusReload');
  assert.equal(statusKey({ state: 'disabled' }, off), 'statusGlobalOff');
  const auto = { enabled: true, mode: 'auto' };
  assert.equal(statusKey({ state: 'disabled' }, { ...auto, mode: 'off' }), 'statusSiteOff');
  assert.equal(statusKey({ state: 'active' }, auto), 'statusActive');
  assert.equal(statusKey({ state: 'active' }, { ...auto, mode: 'always' }), 'statusAlways');
  assert.equal(statusKey({ state: 'native' }, auto), 'statusNative');
});
