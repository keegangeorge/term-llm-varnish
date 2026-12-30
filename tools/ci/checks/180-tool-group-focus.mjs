import assert from 'node:assert/strict';

// Connected CSS fixture with native card classes and a synthetic disclosure
// handler. Real transcript/keyboard behavior is covered by the paired VM probe.
export async function checkToolGroupFocus(page) {
  await page.evaluate(() => {
    const root = document.createElement('div');
    root.id = 'tool-group-focus-fixture';
    root.style.cssText = 'position:fixed;left:10px;top:100px;width:300px;z-index:10000;background:var(--bg)';
    root.innerHTML = '<button type="button" data-before>Before group</button><article class="tool-group-card"><button type="button" class="tool-group-toggle" aria-expanded="false">2 tool calls</button><div class="tool-group-details" hidden>Arguments</div></article><button type="button" data-after>After group</button>';
    const toggle = root.querySelector('.tool-group-toggle');
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      root.querySelector('.tool-group-details').hidden = !expanded;
    });
    document.body.append(root);
  });
  const root = page.locator('#tool-group-focus-fixture');
  const toggle = root.locator('.tool-group-toggle');
  const snapshot = () => toggle.evaluate(e => {
    const s = getComputedStyle(e), parent = getComputedStyle(e.parentElement);
    return {
      focused: document.activeElement === e,
      focusVisible: e.matches(':focus-visible'),
      expanded: e.getAttribute('aria-expanded'),
      outlineStyle: s.outlineStyle,
      outlineWidth: Number.parseFloat(s.outlineWidth),
      outlineOffset: Number.parseFloat(s.outlineOffset),
      clipped: parent.overflow === 'hidden',
    };
  });
  const states = [];
  try {
    await root.locator('[data-before]').click();
    await page.keyboard.press('Tab');
    for (const key of ['Enter', 'Space']) {
      const before = await snapshot();
      assert(before.focused && before.focusVisible && before.clipped);
      assert.equal(before.outlineStyle, 'solid');
      assert(before.outlineWidth >= 2);
      assert(before.outlineOffset <= -before.outlineWidth, 'Outline paint stays inside the clipped card');
      assert.equal(before.expanded, 'false');
      await page.keyboard.press(key);
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      await page.keyboard.press(key);
      const collapsed = await snapshot();
      assert.deepEqual(collapsed, before, 'Collapse retains the same visible keyboard focus');
      states.push({ key, collapsed });
    }
    await page.keyboard.press('Tab');
    assert(await root.locator('[data-after]').evaluate(e => document.activeElement === e));
    return states;
  } finally {
    await root.evaluate(e => e.remove());
  }
}

export default { key: 'toolGroupFocus', run: checkToolGroupFocus };
