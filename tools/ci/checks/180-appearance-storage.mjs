import assert from 'node:assert/strict';

// A second real tab supplies native storage events; no synthetic event dispatch.
export async function checkAppearanceStorage(page) {
  const other = await page.context().newPage();
  const errors = [];
  other.on('pageerror', error => errors.push(error.message));
  const picker = page.locator('.vn-popover:not([data-leaving])');
  const states = [];
  try {
    await other.goto(page.url(), { waitUntil: 'load' });
    await other.locator('.vn-theme-btn').waitFor();
    await page.locator('.vn-theme-btn').click();
    await picker.waitFor();
    const radio = await picker.locator('[data-type="comfortable"]').elementHandle();
    await radio.focus();
    await other.locator('.vn-theme-btn').click();
    const remote = other.locator('.vn-popover:not([data-leaving])');
    for (const [key, value] of [['scheme', 'light'], ['scheme', 'dark'], ['accent', 'green'], ['type', 'compact']]) {
      await remote.locator(`[data-${key}="${value}"]`).click();
      await page.waitForFunction(({ key, value }) => document.documentElement.getAttribute(`data-vn-${key}`) === value, { key, value });
      assert.equal(await picker.locator(`[data-${key}="${value}"]`).getAttribute('aria-checked'), 'true');
      assert.equal(await radio.evaluate(el => el.isConnected && document.activeElement === el), true, 'Remote changes retain the same focused radio');
      states.push({ key, value });
    }
    await remote.locator('[data-toolbar]').click();
    const toolbar = await remote.locator('[data-toolbar]').getAttribute('aria-checked');
    await page.waitForFunction(value => document.querySelector('.vn-popover [data-toolbar]')?.getAttribute('aria-checked') === value, toolbar);
    const colors = await Promise.all([page, other].map(tab => tab.locator('meta[name="theme-color"]').evaluateAll(metas => metas.map(meta => meta.content))));
    assert.deepEqual(colors[0], colors[1], 'Toolbar color follows the current remote choice');
    // Key removal and invalid stored values use the same defaults as a reload.
    await other.evaluate(() => localStorage.removeItem('term-llm:varnish:type-scale'));
    await page.waitForFunction(() => document.documentElement.dataset.vnType === 'comfortable');
    await other.evaluate(() => localStorage.setItem('term-llm:varnish:scheme', 'invalid'));
    await page.waitForFunction(() => document.querySelector('.vn-popover [data-scheme="system"]')?.getAttribute('aria-checked') === 'true');
    await other.evaluate(() => sessionStorage.setItem('term-llm:varnish:type-scale', 'compact'));
    await page.waitForTimeout(50);
    assert.equal(await page.locator('html').getAttribute('data-vn-type'), 'comfortable', 'Session storage does not change shared appearance');
    assert.deepEqual(errors, []);
    await radio.dispose();
  } finally {
    await other.close();
    if (await picker.count()) {
      await picker.locator('[data-scheme="system"]').click();
      await picker.locator('[data-type="comfortable"]').click();
      await page.keyboard.press('Escape');
      await page.locator('.vn-popover').waitFor({ state: 'detached' });
    }
  }
  return { nativeCrossTab: true, states, removal: true, invalidScheme: true, sessionStorageIgnored: true };
}

export default { key: 'appearanceStorage', run: checkAppearanceStorage };
