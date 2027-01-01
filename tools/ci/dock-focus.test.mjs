import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Run the real agent controller with small DOM doubles. Geometry and native
// mixed pointer/keyboard delivery belong to the separate browser scenario.
const source = fs.readFileSync(new URL('../../main.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
function fixture() {
  const handlers = new Map();
  const listen = (key) => ({
    addEventListener: (name, fn) => handlers.set(`${key}:${name}`, fn),
    removeEventListener: (name) => handlers.delete(`${key}:${name}`),
  });
  function element() {
    const attrs = new Map();
    return {
      style: { setProperty() {} }, dataset: {}, offsetWidth: 100, offsetHeight: 40,
      setAttribute: (key, value) => attrs.set(key, value),
      getAttribute: key => attrs.get(key) ?? null,
      removeAttribute: key => attrs.delete(key), hasAttribute: key => attrs.has(key),
      append() {}, remove() {},
    };
  }
  let tip;
  const document = { ...listen('document'), activeElement: null,
    body: { append(value) { tip = value; } }, createElement: element };
  const root = { ...listen('root'), contains: e => e === link || e === child,
    querySelectorAll: () => [] };
  const link = { ...element(), title: '',
    closest: () => link, contains: e => e === link || e === child,
    querySelector: () => ({ textContent: 'Fixture agent' }),
    getBoundingClientRect: () => ({ top: 150, bottom: 190, left: 20, width: 40 }),
  };
  const child = { closest: () => link };
  const context = vm.createContext({ document, window: { ...listen('window'), innerWidth: 1440 },
    KEYS: { agentLayout: 'layout' }, read: () => 'dock', performance,
    clearTimeout, setTimeout, requestAnimationFrame: fn => fn() });
  vm.runInContext(source, context);
  const controller = context.createAgentSection(root);
  const fire = (name, target = link, extra = {}) => handlers.get(name)({ target, ...extra });
  const focus = () => { document.activeElement = link; fire('root:focusin'); };
  return { document, link, child, controller, fire, focus, tip: () => tip };
}
test('pointer leaving a keyboard-focused tile preserves its tooltip and description', () => {
  const f = fixture(); f.focus();
  f.fire('root:pointerout', f.link, { relatedTarget: null });
  assert(f.tip().hasAttribute('data-open'));
  assert.equal(f.link.getAttribute('aria-describedby'), 'vn-agent-tooltip');
});
test('focus within a tile also owns its tooltip', () => {
  const f = fixture(); f.focus(); f.document.activeElement = f.child;
  f.fire('root:pointerout', f.child, { relatedTarget: null });
  assert(f.tip().hasAttribute('data-open'));
});
test('hover-only exit and blur still dismiss', () => {
  const f = fixture(); f.focus(); f.document.activeElement = null;
  f.fire('root:pointerout', f.link, { relatedTarget: null });
  assert(!f.tip().hasAttribute('data-open'));
  assert.equal(f.link.getAttribute('aria-describedby'), null);
  f.focus(); f.document.activeElement = null; f.fire('root:focusout');
  assert(!f.tip().hasAttribute('data-open'));
});
test('Escape stays dismissed when the pointer subsequently leaves a focused tile', () => {
  const f = fixture(); f.focus(); f.fire('document:keydown', f.link, { key: 'Escape' });
  f.fire('root:pointerout', f.link, { relatedTarget: null });
  assert(!f.tip().hasAttribute('data-open'));
  assert.equal(f.link.getAttribute('aria-describedby'), null);
});
test('internal pointer movement does not dismiss and disposal removes listeners', () => {
  const f = fixture(); f.focus(); f.document.activeElement = null;
  f.fire('root:pointerout', f.link, { relatedTarget: f.child });
  assert(f.tip().hasAttribute('data-open'));
  f.controller.dispose(); assert(!f.tip().hasAttribute('data-open'));
});

test('refreshes unchanged agent names when the configured portrait changes or disappears', () => {
  const images = { demo: 'url("old.png")' };
  const context = vm.createContext({ NODE_IMAGES: images, NODE_ICONS: {}, KINDS: [] });
  const start = source.indexOf('  function initials(name)');
  const end = source.indexOf('  function ensureToggle(section)');
  vm.runInContext(source.slice(start, end), context);
  let glyph;
  const icon = { dataset: {}, style: {
    getPropertyValue: () => glyph,
    setProperty: (_, value) => { glyph = value; },
    removeProperty: () => { glyph = undefined; },
  } };
  const link = {
    closest: () => ({ dataset: { reorderId: 'demo' } }),
    querySelector: selector => selector === '.hub-agent-name' ? { textContent: 'Demo' } : icon,
  };
  context.decorate(link);
  assert.equal(glyph, images.demo);
  images.demo = 'url("new.png")';
  context.decorate(link);
  assert.equal(glyph, images.demo);
  delete images.demo;
  context.NODE_ICONS.demo = 'box';
  context.decorate(link);
  assert.equal(icon.dataset.vnKind, 'box');
  assert.equal(glyph, undefined);
});
