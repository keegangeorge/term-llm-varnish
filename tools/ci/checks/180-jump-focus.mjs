import assert from 'node:assert/strict';

// Connected synthetic scroller, real production thread helper/CSS and native
// keyboard/pointer focus. Actual-host transcript coverage lives in the VM probe.
export async function checkJumpFocus(page) {
  await page.evaluate(async () => {
    const style = document.querySelector('link[data-extension="varnish"]');
    const { createThread } = await import(new URL('thread.js', style.href).href);
    const root = document.createElement('div');
    root.id = 'jump-focus-fixture';
    root.style.cssText = 'position:fixed;inset:80px auto auto 10px;width:300px;height:400px;z-index:10000;background:var(--bg);--vn-composer-h:20px';
    root.innerHTML = '<main class="main" style="position:relative;height:400px;display:block"><div class="chat-scroll" style="height:280px;overflow:auto"><div style="height:2000px">Synthetic transcript</div></div><div class="composer"><textarea class="prompt" aria-label="Jump focus fixture draft">Unsent draft</textarea></div></main>';
    document.body.append(root);
    const thread = createThread(root);
    thread.sync();
    window.__jumpFocusFixture = { thread, root };
  });
  const root = page.locator('#jump-focus-fixture');
  const prompt = root.locator('.prompt');
  const jump = root.locator('.vn-jump');
  const scroll = root.locator('.chat-scroll');
  const snapshot = () => jump.evaluate((e) => ({
    focused: document.activeElement === e,
    focusVisible: e.matches(':focus-visible'),
    opacity: getComputedStyle(e).opacity,
    shown: e.hasAttribute('data-show'),
    tabIndex: e.tabIndex,
  }));
  const states = [];
  try {
    for (const key of ['Enter', 'Space']) {
      await prompt.click();
      await prompt.evaluate((e) => e.setSelectionRange(2, 7));
      await scroll.evaluate((e) => { e.scrollTop = 0; e.dispatchEvent(new Event('scroll')); });
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => {
        const e = document.querySelector('#jump-focus-fixture .vn-jump');
        return document.activeElement === e && getComputedStyle(e).opacity === '1';
      });
      assert.deepEqual(await snapshot(), { focused: true, focusVisible: true, opacity: '1', shown: true, tabIndex: 0 });
      await page.keyboard.press(key);
      await page.waitForFunction(() => {
        const s = document.querySelector('#jump-focus-fixture .chat-scroll');
        return s.scrollHeight - s.scrollTop - s.clientHeight < 2;
      });
      await page.waitForTimeout(450);
      const after = await snapshot();
      assert.deepEqual(after, { focused: true, focusVisible: true, opacity: '1', shown: false, tabIndex: -1 });
      assert.equal(await prompt.inputValue(), 'Unsent draft');
      assert.deepEqual(await prompt.evaluate((e) => [e.selectionStart, e.selectionEnd]), [2, 7]);
      await page.keyboard.press('Tab');
      await page.waitForTimeout(450);
      const blurred = await snapshot();
      assert.equal(blurred.focused, false);
      assert.equal(blurred.opacity, '0', 'Jump hides again after native Tab leaves it');
      states.push({ key, after, blurred });
    }
    // Clicking an already-focused textarea resets the input modality before
    // native pointer activation. Pointer behavior must not gain a focus ring.
    await prompt.click();
    await scroll.evaluate((e) => { e.scrollTop = 0; e.dispatchEvent(new Event('scroll')); });
    await page.waitForTimeout(450);
    await jump.click();
    await page.waitForFunction(() => {
      const s = document.querySelector('#jump-focus-fixture .chat-scroll');
      return s.scrollHeight - s.scrollTop - s.clientHeight < 2;
    });
    await page.waitForTimeout(450);
    const pointer = await snapshot();
    assert.equal(pointer.focusVisible, false);
    assert.equal(pointer.opacity, '0', 'Pointer Jump retains its existing disappearance');
    states.push({ pointer });
    return states;
  } finally {
    await page.evaluate(() => {
      const fixture = window.__jumpFocusFixture;
      fixture.thread.dispose();
      fixture.root.remove();
      delete window.__jumpFocusFixture;
    });
  }
}

export default { key: 'jumpFocus', run: checkJumpFocus };
