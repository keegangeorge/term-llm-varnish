import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the real Compact handler with a minimal host. The separate browser
// scenario covers native textarea selection and the visible button wiring.
const source = fs.readFileSync(new URL('../../composer.js', import.meta.url), 'utf8');
const start = source.indexOf('  async function compactNow() {');
const end = source.indexOf('\n  // Compaction cannot start', start);
assert(start >= 0 && end > start, 'Compact handler must be present');
function fixture(value, selection, sendState = 'enabled', attachmentBlocked = false) {
  let text = value;
  const textarea = {
    selectionStart: selection[0], selectionEnd: selection[1], selectionDirection: selection[2],
    get value() { return text; },
    set value(next) {
      if (next !== text) {
        text = next;
        this.selectionStart = this.selectionEnd = next.length;
        this.selectionDirection = 'forward';
      }
    },
    setSelectionRange(start, end, direction) {
      this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction;
    },
  };
  const sent = [];
  const send = sendState === 'missing' ? null : {
    disabled: sendState === 'disabled',
    classList: { contains: name => name === 'live' && sendState === 'live' },
    click() { sent.push(textarea.value); textarea.value = ''; },
  };
  const compact = { disabled: false };
  const context = vm.createContext({
    root: { querySelector: selector => {
      if (selector === '#sendBtn') return send;
      if (selector === '.composer .prompt') return textarea;
      if (selector.includes('#attachmentsStrip')) return attachmentBlocked ? {} : null;
      return null;
    } },
    compact, compacting: false, canCompact: () => sendState !== 'running',
    setPrompt: (ta, text) => { ta.value = text; },
    nextFrame: () => Promise.resolve(), render() {},
  });
  vm.runInContext(source.slice(start, end), context);
  return { textarea, sent, compact, run: () => context.compactNow() };
}
for (const [name, value, selection] of [
  ['forward selection', 'alpha beta gamma', [6, 10, 'forward']],
  ['backward selection', 'alpha beta gamma', [6, 10, 'backward']],
  ['middle caret', 'alpha beta gamma', [6, 6, 'forward']],
  ['start caret', 'alpha beta gamma', [0, 0, 'forward']],
  ['end caret', 'alpha beta gamma', [16, 16, 'forward']],
  ['empty draft', '', [0, 0, 'forward']],
  ['command draft', '/compact', [0, 4, 'backward']],
]) {
  test(`Compact restores ${name} and draft`, async () => {
    const f = fixture(value, selection);
    await f.run();
    assert.equal(f.textarea.value, value);
    assert.deepEqual([f.textarea.selectionStart, f.textarea.selectionEnd, f.textarea.selectionDirection], selection);
    assert.deepEqual(f.sent, ['/compact']);
    assert.equal(f.compact.disabled, false);
  });
}
for (const state of ['missing', 'disabled', 'live', 'running']) {
  test(`Compact keeps draft and selection when send is ${state}`, async () => {
    const selection = [6, 10, 'backward'];
    const f = fixture('alpha beta gamma', selection, state);
    await f.run();
    assert.equal(f.textarea.value, 'alpha beta gamma');
    assert.deepEqual([f.textarea.selectionStart, f.textarea.selectionEnd, f.textarea.selectionDirection], selection);
    assert.deepEqual(f.sent, []);
    assert.equal(f.compact.disabled, false);
  });
}

test('A stale Compact activation leaves a blocked attachment draft untouched', async () => {
  const selection = [6, 10, 'backward'];
  const f = fixture('alpha beta gamma', selection, 'disabled', true);
  let writes = 0;
  const descriptor = Object.getOwnPropertyDescriptor(f.textarea, 'value');
  Object.defineProperty(f.textarea, 'value', {
    get: descriptor.get,
    set(value) { writes++; descriptor.set.call(this, value); },
  });
  await f.run();
  assert.equal(writes, 0, 'Do not transiently replace the draft before returning');
  assert.equal(f.textarea.value, 'alpha beta gamma');
  assert.deepEqual([f.textarea.selectionStart, f.textarea.selectionEnd, f.textarea.selectionDirection], selection);
  assert.deepEqual(f.sent, []);
  assert.equal(f.compact.disabled, false);
});
