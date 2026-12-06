import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the actual theme closure without booting unrelated host modules.
const main = fs.readFileSync(new URL('../../main.js', import.meta.url), 'utf8');
const start = main.indexOf('function createTheme() {');
const end = main.indexOf('/* ------------------------------------------------------- theme popover */', start);
assert(start >= 0 && end > start);
const source = main.slice(start, end);
function fixture(node = '') {
  const keys = { scheme: 'scheme', accent: 'accent', toolbar: 'toolbar', type: 'type' };
  const values = new Map();
  const attrs = new Map();
  const handlers = new Map();
  const storage = {};
  let notifications = 0, writes = 0;
  const system = { matches: false, addEventListener() {}, removeEventListener() {} };
  const environment = {
    KEYS: keys, NODE_ID: node,
    SCHEMES: [{ id: 'system' }, { id: 'light' }, { id: 'dark' }],
    ACCENTS: [{ id: 'indigo', light: 'light-indigo', dark: 'dark-indigo' }, { id: 'green', light: 'light-green', dark: 'dark-green' }],
    read: (key, fallback) => values.has(key) ? values.get(key) : fallback,
    write: (key, value) => { writes++; values.set(key, value); },
    nodeAccent: id => values.get(id ? `accent:${id}` : 'accent') ?? values.get('accent') ?? 'indigo',
    html: { setAttribute: (key, value) => attrs.set(key, value), removeAttribute: key => attrs.delete(key) },
    reducedMotion: { matches: true }, matchMedia: () => system, localStorage: storage,
    document: { querySelectorAll: () => [], createElement: () => ({ name: '', content: '', hasAttribute() { return false; }, setAttribute() {}, getAttribute() { return ''; } }), head: { append() {} } },
    window: { addEventListener: (key, fn) => handlers.set(key, fn), removeEventListener: (key, fn) => { if (handlers.get(key) === fn) handlers.delete(key); } },
    clearTimeout() {}, setTimeout() {},
  };
  const theme = vm.runInNewContext(source + '\ncreateTheme()', environment);
  theme.subscribe(() => notifications++);
  return { theme, values, attrs, handlers, storage, get writes() { return writes; }, get notifications() { return notifications; }, event(key, area = storage) { handlers.get('storage')?.({ key, storageArea: area }); } };
}
test('remote values apply without writing or echoing, and subscribers are notified', () => {
  const f = fixture();
  for (const [k, v] of [['scheme', 'dark'], ['accent', 'green'], ['toolbar', 'accent'], ['type', 'compact']]) f.values.set(k, v);
  f.event('scheme');
  assert.equal(f.theme.scheme, 'dark'); assert.equal(f.theme.accent, 'green');
  assert.equal(f.theme.toolbar, 'accent'); assert.equal(f.theme.type, 'compact');
  assert.equal(f.attrs.get('data-vn-type'), 'compact'); assert.equal(f.notifications, 1); assert.equal(f.writes, 0);
});
test('unrelated keys and session storage are ignored', () => {
  const f = fixture(); f.values.set('scheme', 'dark');
  f.event('other'); f.event('scheme', {});
  assert.equal(f.theme.scheme, 'system'); assert.equal(f.notifications, 0);
});
test('other node accent events are ignored, current node and global fallback are relevant', () => {
  const f = fixture('A'); f.values.set('accent:A', 'green'); f.event('accent:B');
  assert.equal(f.theme.accent, 'indigo'); f.event('accent:A'); assert.equal(f.theme.accent, 'green');
  f.values.delete('accent:A'); f.values.set('accent', 'green'); f.event('accent'); assert.equal(f.theme.accent, 'green');
});
test('removal and null-key clear restore defaults', () => {
  const f = fixture(); f.values.set('type', 'compact'); f.event('type'); assert.equal(f.theme.type, 'compact');
  f.values.delete('type'); f.event('type'); assert.equal(f.theme.type, 'comfortable');
  f.values.set('scheme', 'dark'); f.event('scheme'); f.values.clear(); f.event(null);
  assert.equal(f.theme.scheme, 'system'); assert.equal(f.theme.accent, 'indigo'); assert.equal(f.theme.toolbar, 'neutral');
});
test('invalid scheme, type and toolbar are normalized like initial load', () => {
  const f = fixture(); for (const key of ['scheme', 'type', 'toolbar']) f.values.set(key, 'invalid'); f.event(null);
  assert.equal(f.theme.scheme, 'system'); assert.equal(f.theme.type, 'comfortable'); assert.equal(f.theme.toolbar, 'neutral');
});
test('queued event values cannot overwrite newer storage, and disposal removes listener', () => {
  const f = fixture(); f.values.set('scheme', 'dark');
  f.handlers.get('storage')({ key: 'scheme', storageArea: f.storage, newValue: 'light' });
  assert.equal(f.theme.scheme, 'dark'); f.theme.dispose(); assert.equal(f.handlers.has('storage'), false);
  f.values.set('scheme', 'light'); f.event('scheme'); assert.equal(f.theme.scheme, 'dark'); assert.equal(f.notifications, 1);
});
