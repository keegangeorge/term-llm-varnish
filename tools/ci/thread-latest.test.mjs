import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Execute the real thread module. Browser coverage separately exercises the
// public host API, historical views, native keyboard input and older hosts.
const source = fs.readFileSync(new URL('../../thread.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
function fixture(transcript, reduced = true) {
  const events = new Map();
  const attributes = new Map();
  const label = { textContent: '' };
  let jump;
  let disconnected = false;
  const scrolls = [];
  const scroller = {
    scrollHeight: 2000, scrollTop: 0, clientHeight: 600,
    addEventListener: (name, fn) => events.set(name, fn),
    removeEventListener: name => events.delete(name),
    scrollTo: options => scrolls.push(options),
  };
  const main = {
    querySelector: () => scroller,
    append: node => { node.parentElement = main; },
  };
  const root = {
    querySelector: selector => selector === 'main.main' ? main : null,
    querySelectorAll: () => [],
  };
  const context = vm.createContext({
    root, transcript, reducedMotion: { matches: reduced },
    KEYS: { codeWrap: 'wrap' }, read: (_, fallback) => fallback,
    location: { pathname: '/ui/chat/1' },
    createArrivalTracker: () => ({ reset() {}, observe: () => false }),
    transcriptRecords: () => [],
    MutationObserver: class {
      observe() {}
      disconnect() { disconnected = true; }
    },
    el: (_, attrs) => {
      if (attrs.class !== 'vn-jump') return {};
      jump = {
        events: new Map(),
        querySelector: () => label,
        addEventListener: (name, fn) => jump.events.set(name, fn),
        hasAttribute: name => attributes.has(name),
        removeAttribute: name => attributes.delete(name),
        toggleAttribute: (name, enabled) => enabled ? attributes.set(name, '') : attributes.delete(name),
        remove: () => { jump.removed = true; },
      };
      return jump;
    },
  });
  vm.runInContext(source, context);
  const thread = vm.runInContext('createThread(root, { transcript })', context);
  thread.sync();
  return { thread, jump, events, scrolls, label, attributes, get disconnected() { return disconnected; } };
}

test('Latest delegates to the public transcript API with its receiver', () => {
  const transcript = { calls: 0, returnToLatest() { this.calls++; } };
  const f = fixture(transcript);
  f.attributes.set('data-new', '');
  f.jump.events.get('click')();
  assert.equal(transcript.calls, 1);
  assert.equal(f.scrolls.length, 0);
  assert.equal(f.attributes.has('data-new'), false);
  assert.equal(f.label.textContent, 'Latest');
});
for (const [name, transcript] of [['missing API', undefined], ['null API', null], ['old API', {}], ['non-function member', { returnToLatest: true }]]) {
  for (const reduced of [true, false]) {
    test(`Latest retains legacy scrolling with ${name}, reduced motion ${reduced}`, () => {
      const f = fixture(transcript, reduced);
      f.jump.events.get('click')();
      assert.equal(f.scrolls.length, 1);
      assert.equal(f.scrolls[0].top, 2000);
      assert.equal(f.scrolls[0].behavior, reduced ? 'auto' : 'smooth');
    });
  }
}
test('disposing the thread disconnects scroll tracking and removes Latest', () => {
  const f = fixture();
  assert.equal(f.events.has('scroll'), true);
  f.thread.dispose();
  assert.equal(f.events.size, 0);
  assert.equal(f.jump.removed, true);
  assert.equal(f.disconnected, true);
});
