import assert from 'node:assert/strict';

// Connected CSS fixture only. The paired VM scenario separately covers the
// native transcript, mouse-wheel scrolling, Copy handler and clipboard bytes.
export async function checkCodeScrollControls(page) {
  await page.evaluate(() => {
    const fixture = document.createElement('div');
    fixture.id = 'code-scroll-controls-fixture';
    fixture.className = 'markdown-body';
    fixture.style.width = '280px';
    fixture.innerHTML = '<pre data-vn-code><div class="vn-code-head"><span class="vn-code-lang">javascript</span><button type="button" class="vn-code-btn vn-code-wrap" aria-label="Fixture wrap">W</button></div><code></code><button type="button" class="code-copy-btn" aria-label="Fixture copy">C</button></pre>';
    fixture.querySelector('code').textContent = 'long_code_'.repeat(100);
    document.body.append(fixture);
  });
  const fixture = page.locator('#code-scroll-controls-fixture');
  const snapshot = () => fixture.evaluate(e => {
    const pre = e.querySelector('pre'), code = e.querySelector('code');
    const box = node => { const b = node.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; };
    return { preOverflow: getComputedStyle(pre).overflowX, codeOverflow: getComputedStyle(code).overflowX, preScroll: pre.scrollLeft, codeScroll: code.scrollLeft, codeWidth: code.clientWidth, codeScrollWidth: code.scrollWidth, copy: box(e.querySelector('.code-copy-btn')), wrap: box(e.querySelector('.vn-code-wrap')), text: code.textContent };
  });
  try {
    const before = await snapshot();
    assert.equal(before.preOverflow, 'hidden');
    assert.equal(before.codeOverflow, 'auto');
    assert(before.codeScrollWidth > before.codeWidth);
    await fixture.locator('code').evaluate(e => { e.scrollLeft = e.scrollWidth; });
    const after = await snapshot();
    assert(after.codeScroll > 0);
    assert.equal(after.preScroll, 0);
    assert.deepEqual(after.copy, before.copy);
    assert.deepEqual(after.wrap, before.wrap);
    assert.equal(after.text, before.text);
    await fixture.locator('pre').evaluate(e => e.setAttribute('data-vn-wrap', ''));
    const wrapped = await snapshot();
    assert(wrapped.codeScrollWidth <= wrapped.codeWidth + 1);
    return { before, after, wrapped };
  } finally {
    await fixture.evaluate(e => e.remove());
  }
}

export default { key: 'codeScrollControls', run: checkCodeScrollControls };
