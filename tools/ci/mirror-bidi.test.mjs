import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the real private mirror layout, not a reimplementation. Browser
// checks separately verify bidi glyph order and native selection appearance.
const source = fs.readFileSync(new URL('../../composer.js', import.meta.url), 'utf8');
const ultraSource = source.match(/^const ULTRA = .*;$/m)?.[0];
assert(ultraSource, 'the real activation expression is available');
const mirrorSource = source.slice(source.indexOf('const MIRROR_PROPS ='), source.indexOf('export function createComposerExtras'));

test('the text-containing mirror block follows non-inherited textarea bidi changes', () => {
  const nodes = new Map();
  const box = { prepend(node) { node.parentElement = this; } };
  const textarea = {
    value: 'ultrathink', offsetWidth: 300, clientWidth: 300,
    offsetHeight: 80, offsetLeft: 0, offsetTop: 0, scrollTop: 0,
    closest() { return box; },
    toggleAttribute() {}, addEventListener() {}, removeEventListener() {},
  };
  box.toggleAttribute = () => {};
  let bidi = 'plaintext';
  const styles = () => ({ unicodeBidi: bidi, direction: 'ltr',
    borderLeftWidth: '0', borderRightWidth: '0', paddingRight: '0' });
  const context = vm.createContext({
    currentProviderSync: () => ({ type: 'claude-bin' }),
    loadProviders: () => ({ then() {} }),
    document: {}, getComputedStyle: styles,
    setInterval: () => 1, clearInterval() {}, ResizeObserver: undefined,
    el(_tag, attrs) {
      const node = { style: {}, append(child) { this.child = child; }, remove() {} };
      nodes.set(attrs.class, node);
      return node;
    },
  });
  vm.runInContext(ultraSource + '\n' + mirrorSource + '\nthis.create = createUltrathink;', context);
  const mirror = context.create({ querySelector: () => textarea });
  mirror.sync();
  assert.equal(nodes.get('vn-ultra-mirror').style.unicodeBidi, 'plaintext');
  assert.equal(nodes.get('vn-ultra-inner').style.unicodeBidi, 'plaintext');
  bidi = 'normal';
  mirror.sync();
  assert.equal(nodes.get('vn-ultra-inner').style.unicodeBidi, 'normal', 'layout refresh copies the current value even when draft text is unchanged');
  textarea.removeAttribute = () => {};
  box.removeAttribute = () => {};
  mirror.dispose();
});
