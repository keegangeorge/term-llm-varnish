import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the actual helper body; no app decorations or clipboard emulation
// are claimed by these unit tests. Real browser coverage is separate.
const source = fs.readFileSync(new URL('../../thread.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
const context = vm.createContext({});
vm.runInContext(source, context);
const copy = context.copyMessageText;
const text = 'Copy exactly: 👩🏽‍💻 café e\u0301 العربية\n\n  indentation\t<literal>  ';

function fallback({ result = true, error, selectionError } = {}) {
  const calls = [];
  const previous = { focus(options) { calls.push(['restore', options.preventScroll]); } };
  const textarea = {
    style: {}, value: '',
    setAttribute(name, value) { calls.push(['attribute', name, value]); },
    focus() { calls.push(['focus']); },
    select() { calls.push(['select']); },
    setSelectionRange(start, end) {
      calls.push(['selection', start, end]);
      if (selectionError) throw selectionError;
    },
    remove() { calls.push(['remove']); },
  };
  const doc = {
    activeElement: previous,
    createElement(tag) { assert.equal(tag, 'textarea'); return textarea; },
    body: { append(element) { assert.equal(element, textarea); calls.push(['append']); } },
    execCommand(command) {
      assert.equal(command, 'copy');
      assert.equal(textarea.value, text);
      assert.equal(textarea.readOnly, true);
      assert.match(textarea.style.cssText, /position:fixed/);
      calls.push(['copy']);
      if (error) throw error;
      return result;
    },
  };
  return { doc, textarea, calls };
}

function cleaned(f) {
  assert.equal(f.textarea.value, '');
  assert.deepEqual(f.calls.slice(-2), [['remove'], ['restore', true]]);
}

test('available Async Clipboard receives exact text without touching the document', async () => {
  let received;
  await copy(text, null, { clipboard: { async writeText(value) { received = value; } } });
  assert.equal(received, text);
});

test('denied Async Clipboard write propagates without a fallback', async () => {
  const denied = new Error('denied');
  await assert.rejects(copy(text, null, { clipboard: { async writeText() { throw denied; } } }), e => e === denied);
});

for (const nav of [{}, { clipboard: {} }]) {
  test(`missing ${nav.clipboard ? 'writeText' : 'clipboard'} copies with a temporary textarea and restores focus`, async () => {
    const f = fallback();
    await copy(text, f.doc, nav);
    assert.deepEqual(f.calls.slice(1, -2), [['append'], ['focus'], ['select'], ['selection', 0, text.length], ['copy']]);
    cleaned(f);
  });
}

for (const [name, options] of [
  ['false result', { result: false }],
  ['throwing copy', { error: new Error('copy failed') }],
  ['throwing selection', { selectionError: new Error('selection failed') }],
]) {
  test(`fallback ${name} rejects and still clears, removes and restores focus`, async () => {
    const f = fallback(options);
    await assert.rejects(copy(text, f.doc, {}));
    cleaned(f);
  });
}
