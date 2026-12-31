import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the real context renderer with counted text setters. This models
// child-list writes, not browser layout or the main MutationObserver itself.
const source = fs.readFileSync(new URL('../../composer.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
function fixture(initial = { usedTokens: 12000, inputLimit: 100000 }) {
  let change;
  let unsubscribed = false;
  const documentListeners = new Map();
  const textNode = () => ({
    value: '', writes: 0,
    get textContent() { return this.value; },
    set textContent(value) { this.value = value; this.writes++; },
  });
  const label = textNode(), tip = textNode();
  const fill = { setAttribute() {} };
  const ring = {
    parentElement: null, dataset: {}, attributes: {}, hidden: false,
    addEventListener() {},
    querySelector(selector) {
      return { '.vn-context-label': label, '.vn-context-tip': tip, '.vn-context-fill': fill }[selector];
    },
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    removeAttribute(name) { delete this.attributes[name]; },
    before(node) { node.nextElementSibling = this; },
    remove() { this.parentElement = null; },
  };
  const compact = { addEventListener() {}, remove() {} };
  const bar = { append(node) { node.parentElement = this; } };
  const root = { querySelector: (selector) => selector === '.composer .vn-composer-bar' ? bar : null };
  const api = {
    getContextUsage: () => initial,
    onContextUsageChanged(callback) { change = callback; return () => { unsubscribed = true; }; },
  };
  const context = vm.createContext({
    document: { activeElement: null, body: {},
      addEventListener(name, listener) { documentListeners.set(name, listener); },
      removeEventListener(name, listener) {
        assert.equal(documentListeners.get(name), listener);
        documentListeners.delete(name);
      },
    },
    el: (_tag, attributes) => attributes.class === 'vn-context' ? ring : compact,
    formatTokens: String, isRunning: () => false,
  });
  vm.runInContext(source, context);
  const renderer = context.createContextRing(root, api);
  return { ring, label, tip, renderer, documentListeners, update: (usage) => change(usage), unsubscribed: () => unsubscribed };
}

test('unchanged context render does not replace either text node', () => {
  const f = fixture();
  f.renderer.sync();
  assert.equal(f.label.textContent, '12%');
  assert.equal(f.tip.textContent, '12000 of 100000 tokens (12%)');
  const writes = [f.label.writes, f.tip.writes];
  for (let i = 0; i < 100; i++) f.renderer.sync();
  f.update({ usedTokens: 12000, inputLimit: 100000 });
  assert.deepEqual([f.label.writes, f.tip.writes], writes);
});

test('tooltip still changes when usage changes without a rounded percentage change', () => {
  const f = fixture(); f.renderer.sync();
  f.update({ usedTokens: 12001, inputLimit: 100000, cachedInputTokens: 4000, estimated: true });
  assert.equal(f.label.writes, 1);
  assert.equal(f.tip.writes, 2);
  assert.equal(f.tip.textContent, '12001 of 100000 tokens (12%) · 4000 cached · Estimated');
  assert.equal(f.ring.attributes['aria-label'], 'Context usage: 12001 of 100000 tokens (12%), 4000 cached, Estimated');
});

test('critical, unknown, hidden and resumed usage keep their existing presentation', () => {
  const f = fixture(); f.renderer.sync();
  f.update({ usedTokens: 95000, inputLimit: 100000 });
  assert.equal(f.ring.dataset.level, 'critical');
  assert.equal(f.label.textContent, '95%');
  assert.equal(f.tip.textContent, '95000 of 100000 tokens (95%) · Near the limit');
  f.update({ usedTokens: 1600 });
  assert.equal(f.ring.dataset.level, 'unknown');
  assert.equal(f.label.textContent, '1600');
  assert.equal(f.tip.textContent, '1600 tokens in context');
  f.update(null); assert.equal(f.ring.hidden, true);
  f.update({ usedTokens: 0, inputLimit: 0 }); assert.equal(f.ring.hidden, true);
  f.update({ usedTokens: 0, inputLimit: 100000 });
  assert.equal(f.ring.hidden, false); assert.equal(f.label.textContent, '0%');
  assert.equal(f.tip.textContent, '0 of 100000 tokens (0%)');
  assert.equal(typeof f.documentListeners.get('keydown'), 'function');
  f.renderer.dispose(); assert.equal(f.unsubscribed(), true); assert.equal(f.ring.parentElement, null);
  assert.equal(f.documentListeners.size, 0);
});
