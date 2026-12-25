import assert from 'node:assert/strict';

// Actual native composer and Varnish ResizeObserver, with a disposable spacer
// to make the empty-session scroller overflow. Paired runtime coverage uses a
// real host-rendered synthetic transcript instead of this geometry fixture.
export default {
  key: 'composerGrowth',
  async run(page) {
    const prompt = page.locator('.composer .prompt');
    const scroller = page.locator('main.main > .chat-scroll');
    const original = await prompt.inputValue();
    const route = page.url();
    const spacer = await scroller.evaluateHandle(e => {
      const spacer = document.createElement('div');
      spacer.style.height = '3000px';
      spacer.setAttribute('aria-hidden', 'true');
      e.append(spacer);
      return spacer;
    });
    const geometry = () => scroller.evaluate(e => ({
      top: e.scrollTop,
      distance: e.scrollHeight - e.scrollTop - e.clientHeight,
      composerHeight: document.querySelector('.composer').offsetHeight,
      appliedHeight: e.parentElement.style.getPropertyValue('--vn-composer-h'),
      paddingBottom: getComputedStyle(e).paddingBottom,
    }));
    // Native height can change before ResizeObserver applies the scroll padding.
    // Wait for that bound update, then sample on a subsequent settled frame.
    const settle = async () => {
      await page.waitForFunction(() => {
        const main = document.querySelector('main.main');
        const composer = main.querySelector(':scope > .composer');
        return main.style.getPropertyValue('--vn-composer-h') === `${Math.ceil(composer.offsetHeight)}px`;
      });
      await scroller.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      });
    };
    const long = Array.from({ length: 12 }, (_, i) => `Unsent line ${i}`).join('\n');
    const states = [];
    try {
      await prompt.fill('Short unsent draft');
      await settle();
      for (let cycle = 0; cycle < 2; cycle++) {
        await scroller.evaluate(e => { e.scrollTop = e.scrollHeight; });
        const before = await geometry();
        await prompt.fill(long);
        await page.waitForFunction(height => document.querySelector('.composer').offsetHeight > height + 40, before.composerHeight);
        await settle();
        const grown = await geometry();
        assert(grown.composerHeight > before.composerHeight + 40);
        assert(grown.distance < 8, 'latest remains anchored after growth');
        assert(grown.top > before.top + 40, 'scroll position advances with applied padding');
        assert.equal(await prompt.inputValue(), long);
        assert.equal(await prompt.evaluate(e => document.activeElement === e), true);
        await prompt.fill('Short unsent draft');
        await settle();
        assert((await geometry()).distance < 8, 'shrink preserves bottom anchoring');
        await scroller.evaluate(e => { e.scrollTop = e.scrollHeight - e.clientHeight - 1000; });
        const away = await geometry();
        assert(away.distance > 900);
        await prompt.fill(long);
        await settle();
        const awayGrown = await geometry();
        assert(Math.abs(awayGrown.top - away.top) < 2, 'away reader is not moved');
        await prompt.fill('Short unsent draft');
        await settle();
        assert(Math.abs((await geometry()).top - away.top) < 2, 'away reader is not moved on shrink');
        assert.equal(page.url(), route);
        states.push({ before, grown, away, awayGrown });
      }
    } finally {
      await page.evaluate(e => e.remove(), spacer);
      await spacer.dispose();
      await prompt.fill(original);
    }
    return states;
  },
};
