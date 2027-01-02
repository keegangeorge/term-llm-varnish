import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the real reconciliation function with a minimal DOM. Real host
// refresh, browser focus and layout are covered by the paired browser fixture.
const source = fs.readFileSync(new URL('../../thread.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
function fixture() {
  let writes = 0;
  const el = (tag, attrs, children = []) => {
    let text = '';
    return {
      tag, attrs, children, listeners: {},
      get textContent() { return text; },
      set textContent(value) { writes++; text = value; },
      addEventListener(type, handler) { this.listeners[type] = handler; },
    };
  };
  const context = vm.createContext({ el });
  vm.runInContext(source, context);
  const list = { children: [], replacements: 0, replaceChildren(...children) {
    this.replacements++; this.children = children;
  } };
  const row = (title, meta) => ({ title, meta, clicks: 0,
    querySelector(selector) { return { textContent: selector === '.session-title' ? this.title : this.meta }; },
    click() { this.clicks++; },
  });
  return { list, row, sync: (rows) => context.syncRecentCards(list, rows), writes: () => writes };
}

test('metadata and display titles refresh without replacing connected cards', () => {
  const f = fixture(), row = f.row('Original', '2 messages');
  f.sync([row]); const card = f.list.children[0];
  row.meta = '4 messages'; row.title = 'Renamed'; f.sync([row]);
  assert.equal(f.list.children[0], card);
  assert.equal(f.list.replacements, 1);
  assert.equal(card.children[0].textContent, 'Renamed');
  assert.equal(card.children[1].textContent, '4 messages');
  card.listeners.click(); assert.equal(row.clicks, 1);
});

test('unchanged data produces no observer-triggering writes', () => {
  const f = fixture(), row = f.row('Chat', '2 messages'); f.sync([row]);
  const writes = f.writes(); f.sync([row]); f.sync([row]);
  assert.equal(f.writes(), writes); assert.equal(f.list.replacements, 1);
});

test('identical display labels keep distinct native actions and ordering', () => {
  const f = fixture(), a = f.row('Same | title', '2 messages'), b = f.row('Same | title', '2 messages');
  f.sync([a, b]); const [first, second] = f.list.children;
  first.listeners.click(); second.listeners.click();
  assert.equal(a.clicks, 1); assert.equal(b.clicks, 1);
  f.sync([b, a]); assert.equal(f.list.children[0], second); assert.equal(f.list.children[1], first);
});

test('replaced native rows dispatch only to the new source and empty lists clear', () => {
  const f = fixture(), a = f.row('Same', '2 messages'), b = f.row('Same', '2 messages');
  f.sync([a]); const original = f.list.children[0]; f.sync([b]);
  assert.notEqual(f.list.children[0], original);
  f.list.children[0].listeners.click(); assert.equal(a.clicks, 0); assert.equal(b.clicks, 1);
  f.sync([]); assert.equal(f.list.children.length, 0);
  const replacements = f.list.replacements; f.sync([]); assert.equal(f.list.replacements, replacements);
});
