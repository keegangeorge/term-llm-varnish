import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the production capture handler. Real browser coverage separately
// verifies composition, focus and draft/query preservation in both inputs.
const source = fs.readFileSync(new URL('../../palette.js', import.meta.url), 'utf8');
const start = source.indexOf('  const onGlobalKey = (event) => {');
const end = source.indexOf('  window.addEventListener("keydown", onGlobalKey, true);', start);
assert(start >= 0 && end > start, 'palette capture handler must be present');
function fixture(platform) {
  let opened = 0;
  const context = vm.createContext({ navigator: { platform }, open() { opened++; } });
  vm.runInContext(`${source.slice(start, end)}; globalThis.handle = onGlobalKey;`, context);
  return {
    get opened() { return opened; },
    key(options = {}) {
      const event = {
        key: 'k', ctrlKey: platform === 'Win32', metaKey: platform === 'MacIntel',
        altKey: false, shiftKey: false, repeat: false, isComposing: false,
        preventDefault() { this.prevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...options,
      };
      context.handle(event);
      return event;
    },
  };
}
for (const platform of ['Win32', 'MacIntel']) {
  for (const repeat of [false, true]) {
    test(`${platform} leaves composing shortcuts to the input method (repeat=${repeat})`, () => {
      const f = fixture(platform);
      const event = f.key({ isComposing: true, repeat });
      assert.equal(f.opened, 0);
      assert.equal(event.prevented, undefined);
      assert.equal(event.stopped, undefined);
    });
  }
  test(`${platform} toggles for an ordinary shortcut and consumes its repeat`, () => {
    const f = fixture(platform);
    assert.equal(f.key().prevented, true);
    assert.equal(f.opened, 1);
    assert.equal(f.key({ repeat: true }).stopped, true);
    assert.equal(f.opened, 1);
  });
}
