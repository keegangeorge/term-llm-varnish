import assert from 'node:assert/strict';

// Connected synthetic wide bubble: geometry regression only. The paired
// runtime scenario separately exercises the host's actual transcript renderer.
export async function checkMessageActions(page) {
  const viewport = page.viewportSize();
  const prompt = page.locator('.composer .prompt');
  const draft = await prompt.inputValue();
  await page.evaluate(() => {
    const article = document.createElement('article');
    article.id = 'vn-action-geometry-fixture';
    article.className = 'message user';
    article.style.width = '88%';
    const text = document.createElement('div');
    text.className = 'message-text';
    text.textContent = 'Wide user message with enough ordinary words to wrap onto multiple lines. '.repeat(4);
    article.append(text);
    document.querySelector('.messages').append(article);
  });
  const article = page.locator('#vn-action-geometry-fixture');
  const copy = article.getByRole('button', { name: 'Copy message', exact: true });
  const edit = article.getByRole('button', { name: 'Edit message', exact: true });
  const states = [];
  try {
    await copy.waitFor({ state: 'attached' });
    for (const width of [320, 390, 767, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await copy.focus();
      await page.waitForTimeout(250);
      const state = await article.evaluate((element) => {
        const buttons = [...element.querySelectorAll('.vn-msg-btn')];
        const boxes = buttons.map((button) => {
          const b = button.getBoundingClientRect();
          const s = getComputedStyle(button);
          const ring = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
          return { left: b.left, right: b.right, width: b.width, ring };
        });
        const actions = element.querySelector('.vn-user-actions');
        return {
          width: innerWidth,
          fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
          position: getComputedStyle(actions).position,
          opacity: getComputedStyle(actions).opacity,
          boxes,
        };
      });
      assert.equal(state.boxes.length, 2);
      for (const box of state.boxes) {
        assert(box.left - Math.max(0, box.ring) >= 0, `left focus-ring containment at ${width}: ${JSON.stringify(state)}`);
        assert(box.right + Math.max(0, box.ring) <= width, `right focus-ring containment at ${width}`);
        assert.equal(box.width, state.fine ? 28 : 34, 'pointer-specific target size is unchanged');
      }
      assert.equal(state.opacity, '1', 'focus reveals actions');
      if (state.fine) assert.equal(state.position, width <= 767 ? 'static' : 'absolute');
      await page.keyboard.press('Tab');
      assert(await edit.evaluate((e) => e === document.activeElement), 'Tab reaches Edit');
      await page.keyboard.press('Shift+Tab');
      assert(await copy.evaluate((e) => e === document.activeElement), 'Shift+Tab returns to Copy');
      assert.equal(await prompt.inputValue(), draft);
      states.push(state);
    }
  } finally {
    await article.evaluate((e) => e.remove());
    await page.setViewportSize(viewport);
    await prompt.focus();
  }
  return states;
}

export default { key: 'messageActions', run: checkMessageActions };
