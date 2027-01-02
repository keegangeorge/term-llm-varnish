import assert from 'node:assert/strict';

// CI's pinned host still puts its picker in the header. Exercise the newer
// markup with the real extension observer, then restore the original controls.
async function checkComposerRuntime(page) {
  const actions = page.locator('.composer-actions');
  const chip = actions.locator('.composer-runtime');
  const legacy = !(await chip.count());
  if (legacy) {
    await actions.evaluate((row) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'composer-runtime';
      button.setAttribute('aria-label', 'Runtime settings: GPT, high effort');
      button.innerHTML = '<span class="chip-label">GPT</span>' +
        '<span class="composer-runtime-effort">high</span><span class="speed-bolts"></span>';
      button.onclick = () => { button.dataset.opened = 'yes'; };
      row.prepend(button);
    });
  }
  try {
    await chip.locator('.vn-chip-mark').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.vn-chip-runtime').count(), 1);
    assert.equal(await actions.locator('.vn-composer-bar').count(), 1);
    assert.equal(await page.locator('html[data-vn-runtime-anchor]').count(), 0);
    if (legacy) {
      assert.equal(await chip.locator('.vn-meter i.on').count(), 3);
      assert.equal(await chip.locator('.speed-bolts').count(), 1);
      assert.equal(await chip.getAttribute('aria-label'), 'Runtime settings: GPT, high effort');
      await chip.locator('.chip-label').evaluate((label) => { label.firstChild.data = 'Claude'; });
      await chip.locator('.vn-chip-mark[data-logo="claude"]').waitFor();
      await page.keyboard.press('Control+k');
      await page.locator('.vn-pal-input').fill('Change model and effort');
      await page.keyboard.press('Enter');
      await actions.locator('.composer-runtime[data-opened="yes"]').waitFor();
      await page.locator('.vn-pal').waitFor({ state: 'detached' });
    }
    return { nativeButton: true, syntheticMarkup: legacy };
  } finally {
    if (legacy) {
      await chip.evaluate((button) => button.remove());
      await page.locator('.vn-composer-bar .vn-chip-runtime').waitFor();
    }
  }
}

export default { key: 'composerRuntime', run: checkComposerRuntime };
