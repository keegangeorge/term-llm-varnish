import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Execute the actual context-control module with a small event/DOM fixture.
// Browser tests separately prove CSS visibility, trusted input and host cards.
const source = fs.readFileSync(new URL('../../composer.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
function fixture() {
  const listeners = new Map();
  const document = {
    activeElement: null,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); },
  };
  const elements = [];
  function el(tag, attrs) {
    const attributes = new Map(Object.entries(attrs));
    const events = new Map();
    const e = {
      events, dataset: {}, hidden: false, isConnected: true, hovered: false, focusVisible: false,
      querySelector: () => ({ setAttribute() {}, textContent: '' }),
      addEventListener: (name, fn) => events.set(name, fn),
      getAttribute: name => attributes.get(name) ?? null,
      hasAttribute: name => attributes.has(name),
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name),
      matches: () => e.hovered || e.focusVisible || attributes.has('data-pinned'),
      before() {}, remove() { e.isConnected = false; },
    };
    elements.push(e); return e;
  }
  const bar = { append(e) { e.parentElement = this; } };
  let meter = null;
  const root = { querySelector: selector => selector.includes('vn-composer-bar') ? bar : selector.includes('context-meter') ? meter : null };
  const context = vm.createContext({ document, el, formatTokens: String });
  vm.runInContext(source, context);
  const control = context.createContextRing(root, { getContextUsage: () => ({ usedTokens: 10, inputLimit: 100 }) });
  control.sync();
  const ring = elements[0];
  return { ring, document, control, listeners, setMeter(value) { meter = value; }, escape(options = {}) {
    const event = { key: 'Escape', preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...options };
    listeners.get('keydown')?.(event); return event;
  } };
}
for (const mode of ['focusVisible', 'hovered', 'pinned']) {
  test(`Escape dismisses ${mode} details without moving focus`, () => {
    const f = fixture();
    if (mode === 'pinned') f.ring.setAttribute('data-pinned', ''); else f.ring[mode] = true;
    const active = f.document.activeElement = {};
    assert.equal(f.escape().defaultPrevented, true);
    assert.equal(f.ring.hasAttribute('data-tip-dismissed'), true);
    assert.equal(f.ring.hasAttribute('data-pinned'), false);
    assert.equal(f.document.activeElement, active);
    assert.equal(f.escape().defaultPrevented, undefined);
    f.ring.events.get(mode === 'hovered' ? 'pointerenter' : 'focus')();
    assert.equal(f.ring.hasAttribute('data-tip-dismissed'), false);
  });
}
for (const [name, setup, options] of [
  ['unshown tooltip', () => {}, {}],
  ['hidden ring', f => { f.ring.focusVisible = true; f.ring.hidden = true; }, {}],
  ['detached ring', f => { f.ring.focusVisible = true; f.ring.isConnected = false; }, {}],
  ['host card open', f => { f.ring.focusVisible = true; f.setMeter({ getAttribute: () => 'true' }); }, {}],
  ['composition', f => { f.ring.focusVisible = true; }, { isComposing: true }],
  ['handled Escape', f => { f.ring.focusVisible = true; }, { defaultPrevented: true }],
  ['other key', f => { f.ring.focusVisible = true; }, { key: 'Enter' }],
]) {
  test(`does not consume ${name}`, () => {
    const f = fixture(); setup(f); assert.equal(f.escape(options).stopped, undefined);
    assert.equal(f.ring.hasAttribute('data-tip-dismissed'), false);
  });
}
test('dispose removes the document listener', () => {
  const f = fixture(); f.control.dispose(); assert.equal(f.listeners.size, 0);
});
