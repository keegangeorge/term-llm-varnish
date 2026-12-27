import assert from 'node:assert/strict';

// Trusted Chromium events only: this does not assert OS/browser history actions.
export async function checkAppearanceModifiedArrows(page) {
  const trigger = page.locator('.vn-theme-btn');
  await trigger.click();
  const panel = page.locator('.vn-popover:not([data-leaving])');
  await panel.waitFor();
  await page.evaluate(() => {
    window.vnTestAppearanceKeys = [];
    window.vnTestAppearanceListener = event => {
      if (event.key.startsWith('Arrow')) {
        window.vnTestAppearanceKeys.push({ key: event.key, trusted: event.isTrusted, prevented: event.defaultPrevented });
      }
    };
    window.addEventListener('keydown', window.vnTestAppearanceListener);
  });
  const state = () => panel.evaluate(node => ({
    selected: [...node.querySelectorAll('[role="radio"][aria-checked="true"]')].map(radio => [radio.dataset.scheme, radio.dataset.type, radio.dataset.accent]),
    active: [document.activeElement?.dataset.scheme, document.activeElement?.dataset.type, document.activeElement?.dataset.accent],
    storage: Object.entries(localStorage).sort(),
  }));
  const cases = [];
  try {
    for (const group of ['vn-appearance-label', 'vn-type-label', 'vn-accent-label']) {
      const radios = panel.locator(`[role="radiogroup"][aria-labelledby="${group}"] [role="radio"]`);
      await panel.locator(`[role="radiogroup"][aria-labelledby="${group}"] [aria-checked="true"]`).focus();
      const before = await state();
      for (const modifier of ['Alt', 'Control', 'Meta']) {
        for (const arrow of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
          await page.keyboard.press(`${modifier}+${arrow}`);
          assert.deepEqual(await state(), before, `${group} ${modifier}+${arrow} preserves focus and preferences`);
          const event = await page.evaluate(() => window.vnTestAppearanceKeys.at(-1));
          assert.equal(event.key, arrow);
          assert.equal(event.trusted, true);
          assert.equal(event.prevented, false, 'Modified arrows remain unhandled');
          cases.push({ group, modifier, arrow, ...event });
        }
      }
      const start = await radios.evaluateAll(nodes => nodes.findIndex(node => node.getAttribute('aria-checked') === 'true'));
      const count = await radios.count();
      for (const [arrow, delta] of [['ArrowRight', 1], ['ArrowLeft', 0], ['ArrowUp', -1], ['ArrowDown', 0]]) {
        await page.keyboard.press(arrow);
        const index = (start + delta + count) % count;
        assert.equal(await radios.nth(index).getAttribute('aria-checked'), 'true', `${arrow} still selects`);
        assert(await radios.nth(index).evaluate(node => node === document.activeElement));
        assert.equal((await page.evaluate(() => window.vnTestAppearanceKeys.at(-1))).prevented, true);
      }
    }
    return { cases, ordinaryArrows: true };
  } finally {
    await page.evaluate(() => {
      window.removeEventListener('keydown', window.vnTestAppearanceListener);
      delete window.vnTestAppearanceListener;
      delete window.vnTestAppearanceKeys;
    });
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });
    assert(await trigger.evaluate(node => node === document.activeElement));
  }
}

export default { key: 'appearanceModifiedArrows', run: checkAppearanceModifiedArrows };
