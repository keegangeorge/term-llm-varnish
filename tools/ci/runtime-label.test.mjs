import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// Load the actual production utility with its import-time browser globals.
globalThis.localStorage = { getItem: () => null };
globalThis.location = { pathname: '/ui/' };
globalThis.document = { documentElement: {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const source = fs.readFileSync(new URL('../../util.js', import.meta.url), 'utf8')
  .replaceAll('import.meta.url', JSON.stringify('https://example.test/ui/extensions/g/varnish/util.js'));
const { runtimeModelLabel } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

function trigger(model, speed) {
  return { querySelector(selector) {
    const text = selector === '.chip-label' ? model : speed;
    return text === null ? null : { textContent: text };
  } };
}
for (const [name, model, speed, expected] of [
  ['legacy model without a badge', 'sol-fast', null, { model: 'sol-fast', label: 'sol-fast' }],
  ['separate Fast badge', 'Sol', 'fast', { model: 'Sol', label: 'Sol · fast' }],
  ['arbitrary host speed name', 'Sol', 'ultrafast', { model: 'Sol', label: 'Sol · ultrafast' }],
  ['whitespace trimming', ' Sol ', ' fast ', { model: 'Sol', label: 'Sol · fast' }],
  ['empty badge', 'Sol', ' ', { model: 'Sol', label: 'Sol' }],
  ['missing model', null, null, { model: 'Auto', label: 'Auto' }],
  ['plain text remains plain', '<model>', '<speed>', { model: '<model>', label: '<model> · <speed>' }],
]) {
  test(name, () => assert.deepEqual(runtimeModelLabel(trigger(model, speed)), expected));
}
test('reads current host state on every sync without retaining a removed badge', () => {
  let speed = 'fast';
  const native = { querySelector: selector => selector === '.chip-label'
    ? { textContent: 'Sol' } : speed === null ? null : { textContent: speed } };
  assert.equal(runtimeModelLabel(native).label, 'Sol · fast');
  speed = null;
  assert.equal(runtimeModelLabel(native).label, 'Sol');
  speed = 'ultrafast';
  assert.equal(runtimeModelLabel(native).label, 'Sol · ultrafast');
});
