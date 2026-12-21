import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Execute the actual controller. Real selector/layout and native reorder behavior
// are exercised separately against the pinned frontend in the browser scenario.
const main = fs.readFileSync(new URL('../../main.js', import.meta.url), 'utf8');
const source = main.slice(main.indexOf('function createCollapsibleGroups('), main.indexOf('/* --------------------------------------------------- hub agents section */'));

function fixture({ wrapped = false, stored = '[]', native = false, empty = false } = {}) {
  const listeners = new Map();
  const writes = [];
  const attributes = new Map();
  let count = null;
  const rows = Array.from({ length: empty ? 0 : 2 }, () => {
    const attrs = new Map();
    return { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k), inert: () => attrs.has('inert') };
  });
  const heading = {
    parentElement: null,
    cloneNode: () => ({ textContent: wrapped ? 'Pinned' : 'Older', querySelectorAll: () => [] }),
    hasAttribute: k => attributes.has(k),
    getAttribute: k => attributes.get(k) ?? null,
    setAttribute: (k, v) => attributes.set(k, v),
    querySelector: () => count,
    append: value => { count = value; },
    closest: () => attributes.has('data-vn-toggle') ? heading : null,
  };
  let collapsed = false;
  const section = {
    querySelectorAll(selector) {
      assert(selector.startsWith(':scope > .session-row'));
      return wrapped && !selector.includes(':scope > .pinned-session-list > .session-row') ? [] : rows;
    },
    toggleAttribute: (key, value) => { assert.equal(key, 'data-vn-collapsed'); collapsed = value; },
  };
  heading.parentElement = section;
  const search = { value: '' };
  const root = {
    querySelector: () => search,
    querySelectorAll: selector => {
      assert.equal(selector, '.session-group > h3:not(.collapsible-session-group-heading)');
      return native ? [] : [heading];
    },
    contains: target => target === heading,
    addEventListener: (key, fn) => listeners.set(key, fn),
    removeEventListener: key => listeners.delete(key),
  };
  const context = vm.createContext({
    KEYS: { collapsed: 'collapsed' }, read: () => stored,
    write: (key, value) => writes.push({ key, value }),
    document: { createElement: () => ({ setAttribute() {} }) },
  });
  vm.runInContext(source, context);
  const control = context.createCollapsibleGroups(root);
  const event = (key = 'click') => ({ key, target: heading, preventDefault() { this.prevented = true; } });
  return { control, rows, heading, search, writes, listeners, attributes, count: () => count, collapsed: () => collapsed, trigger(name, e = event()) { listeners.get(name)?.(e); return e; }, event };
}

for (const wrapped of [false, true]) {
  test(`${wrapped ? 'wrapped pinned' : 'direct date'} rows collapse and reopen with click and keyboard`, () => {
    const f = fixture({ wrapped }); f.control.enhance();
    assert.equal(f.attributes.get('role'), 'button');
    assert.equal(f.attributes.get('tabindex'), '0');
    assert.equal(f.attributes.get('aria-expanded'), 'true');
    assert.equal(f.count().textContent, '2');
    f.trigger('click');
    assert.equal(f.collapsed(), true); assert(f.rows.every(row => row.inert()));
    assert.equal(f.attributes.get('aria-expanded'), 'false');
    assert.deepEqual(JSON.parse(f.writes.at(-1).value), [wrapped ? 'Pinned' : 'Older']);
    for (const key of ['Enter', ' ']) {
      assert.equal(f.trigger('keydown', f.event(key)).prevented, true);
    }
    assert.equal(f.collapsed(), true);
    f.trigger('keydown', f.event('Enter'));
    assert.equal(f.collapsed(), false); assert(f.rows.every(row => !row.inert()));
    assert.deepEqual(JSON.parse(f.writes.at(-1).value), []);
  });
}

test('stored Pinned collapse is suspended for search, then restored without rewriting preference', () => {
  const f = fixture({ wrapped: true, stored: '["Pinned"]' }); f.control.enhance();
  assert.equal(f.collapsed(), true);
  f.search.value = 'match';
  f.trigger('input', { target: { matches: () => true } });
  assert.equal(f.collapsed(), false); assert(f.rows.every(row => !row.inert()));
  f.search.value = '';
  f.trigger('input', { target: { matches: () => true } });
  assert.equal(f.collapsed(), true); assert(f.rows.every(row => row.inert()));
  assert.equal(f.writes.length, 0);
});

for (const options of [{ native: true }, { empty: true }]) {
  test(`does not decorate ${options.native ? 'native collapsible heading' : 'empty group'}`, () => {
    const f = fixture(options); f.control.enhance();
    assert.equal(f.attributes.has('data-vn-toggle'), false);
  });
}

test('malformed preference is ignored and dispose removes listeners', () => {
  const f = fixture({ wrapped: true, stored: 'not json' }); f.control.enhance();
  assert.equal(f.collapsed(), false);
  f.control.dispose(); assert.equal(f.listeners.size, 0);
});
