import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Execute the real notifier body. Fake DOM/timers prove state transitions only;
// the separate browser scenario establishes native hidden-tab behavior.
const source = fs.readFileSync(new URL('../../notify.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
function fixture() {
  const listeners = new Map(), windowListeners = new Map();
  const icon = { href: '/base.svg', dataset: {} };
  const document = {
    hidden: false, title: 'Chat A',
    querySelector: () => icon,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name),
    createElement: () => ({
      getContext: () => ({ drawImage() {}, beginPath() {}, arc() {}, fill() {} }),
      toDataURL: () => 'data:image/png;fixture-badge',
    }),
  };
  const window = {
    location: { pathname: '/ui/chat/a', hash: '' },
    addEventListener: (name, fn) => windowListeners.set(name, fn),
    removeEventListener: name => windowListeners.delete(name),
  };
  const f = { running: true, input: false, document, window, icon, listeners, windowListeners };
  const root = { querySelector: selector => selector === '.composer .stop-btn.visible' ? f.running : f.input };
  let interval, cleared = false;
  const context = vm.createContext({
    document, window, isRunning: root => Boolean(root.querySelector('.composer .stop-btn.visible')),
    Image: class { naturalWidth = 64; decode() { return Promise.resolve(); } },
    setInterval(fn, delay) { assert.equal(delay, 700); interval = fn; return 1; },
    clearInterval(id) { assert.equal(id, 1); cleared = true; },
  });
  vm.runInContext(source, context);
  f.notifier = context.createTabNotifier(root);
  f.tick = async () => { interval(); await new Promise(setImmediate); };
  f.dispose = () => { f.notifier.dispose(); assert(cleared); };
  return f;
}
test('same-chat hidden completion badges title and favicon, then visibility clears both', async () => {
  const f = fixture();
  f.document.hidden = true; f.running = false; await f.tick();
  assert.equal(f.document.title, '● Chat A'); assert.equal(f.icon.dataset.vnBadged, '1');
  f.document.hidden = false; f.listeners.get('visibilitychange')();
  assert.equal(f.document.title, 'Chat A'); assert.equal(f.icon.href, '/base.svg');
  assert.equal(f.icon.dataset.vnBadged, undefined); f.dispose();
});
test('switching from running A to hidden idle B is not completion', async () => {
  const f = fixture();
  f.window.location.pathname = '/ui/chat/b'; f.document.title = 'Chat B';
  f.document.hidden = true; f.running = false; await f.tick(); await f.tick();
  assert.equal(f.document.title, 'Chat B'); assert.equal(f.icon.dataset.vnBadged, undefined); f.dispose();
});
test('the newly selected running chat establishes its own completion baseline', async () => {
  const f = fixture(); f.document.hidden = true;
  f.window.location.pathname = '/ui/chat/b'; f.document.title = 'Chat B'; await f.tick();
  assert.equal(f.document.title, 'Chat B'); f.running = false; await f.tick();
  assert.equal(f.document.title, '● Chat B'); f.dispose();
});
test('switching chats clears an old done badge while hidden', async () => {
  const f = fixture(); f.document.hidden = true; f.running = false; await f.tick();
  f.window.location.pathname = '/ui/chat/b'; await f.tick();
  assert.equal(f.document.title, 'Chat A'); assert.equal(f.icon.href, '/base.svg');
  assert.equal(f.icon.dataset.vnBadged, undefined); f.dispose();
});
test('current-chat input attention still wins after switching', async () => {
  const f = fixture(); f.document.hidden = true; f.running = false; f.input = true;
  f.window.location.pathname = '/ui/chat/b'; f.document.title = 'Chat B'; await f.tick();
  assert.equal(f.document.title, '◐ Chat B'); assert.equal(f.icon.dataset.vnBadged, '1'); f.dispose();
});
test('same-chat hash navigation does not suppress real completion', async () => {
  const f = fixture(); f.document.hidden = true; f.running = false;
  f.window.location.hash = '#message-2'; await f.tick();
  assert.equal(f.document.title, '● Chat A'); f.dispose();
});
test('visible completion stays quiet and dispose removes listeners and timer', async () => {
  const f = fixture(); f.running = false; await f.tick();
  assert.equal(f.document.title, 'Chat A'); assert.equal(f.icon.dataset.vnBadged, undefined);
  f.dispose(); assert.equal(f.listeners.size, 0); assert.equal(f.windowListeners.size, 0);
});
