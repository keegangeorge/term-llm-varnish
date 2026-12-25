import assert from 'node:assert/strict';

// Native dialog ownership and geometry: no synthetic modal or provider writes.
export default {
  key: 'runtimeResize',
  async run(page) {
    const viewport = page.viewportSize();
    const prompt = page.locator('.composer .prompt');
    const original = await prompt.inputValue();
    const chip = page.locator('.vn-chip-runtime');
    const dialog = page.locator('.chip-popover-runtime[open]');
    const states = [];
    const route = page.url();
    try {
      await page.setViewportSize({ width: 1920, height: 900 });
      await prompt.fill('Unsent runtime resize draft');
      await prompt.evaluate(e => e.setSelectionRange(3, 10, 'backward'));
      await chip.focus();
      await page.keyboard.press('Enter');
      await dialog.waitFor();
      const focused = await page.evaluateHandle(() => document.activeElement);
      const values = await dialog.locator('select').evaluateAll(es => es.map(e => e.value));
      try {
        for (const width of [800, 1024, 390, 800, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForFunction(() => {
            const d = document.querySelector('.chip-popover-runtime[open]');
            if (!d) return false;
            const b = d.getBoundingClientRect();
            return b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1;
          });
          assert.equal(await chip.getAttribute('aria-expanded'), 'true');
          assert.equal(await page.evaluate(e => document.activeElement === e, focused), true);
          assert.deepEqual(await dialog.locator('select').evaluateAll(es => es.map(e => e.value)), values);
          assert.equal(await prompt.inputValue(), 'Unsent runtime resize draft');
          assert.deepEqual(await prompt.evaluate(e => [e.selectionStart, e.selectionEnd, e.selectionDirection]), [3, 10, 'backward']);
          assert.equal(page.url(), route);
          const geometry = await dialog.evaluate(e => {
            const b = e.getBoundingClientRect();
            return { left: b.left, right: b.right, width: innerWidth };
          });
          states.push(geometry);
        }
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await chip.getAttribute('aria-expanded'), 'false');
        assert.equal(await chip.evaluate(e => document.activeElement === e), true);
        const anchor = await page.locator('html').evaluate(e => e.style.getPropertyValue('--vn-pop-left'));
        await page.setViewportSize({ width: 800, height: 900 });
        await page.waitForTimeout(100);
        assert.equal(await page.locator('html').evaluate(e => e.style.getPropertyValue('--vn-pop-left')), anchor, 'closed resize does not own the anchor');
        await chip.focus();
        await page.keyboard.press('Enter');
        await dialog.waitFor();
        await dialog.getByRole('button', { name: 'Close runtime settings' }).click();
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await chip.evaluate(e => document.activeElement === e), true);
      } finally {
        await focused.dispose();
      }
    } finally {
      if (await dialog.count()) await page.keyboard.press('Escape');
      await page.setViewportSize(viewport);
      await prompt.fill(original);
    }
    return states;
  },
};
