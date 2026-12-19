import assert from 'node:assert/strict';

export async function checkAppearanceForcedColors(page) {
  const button = page.locator('.vn-theme-btn');
  const results = [];
  try {
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme });
      await button.click();
      const picker = page.locator('.vn-popover:not([data-leaving])');
      await picker.waitFor();
      const groups = picker.locator('[role="radiogroup"]');
      for (let g = 0; g < 3; g++) {
        const selected = groups.nth(g).locator('[aria-checked="true"]');
        await selected.focus();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowUp');
        assert(await selected.evaluate(e => e === document.activeElement));
        assert(await selected.evaluate(e => {
          const s = getComputedStyle(e);
          return s.outlineStyle === 'double' && parseFloat(s.outlineWidth) >= 3;
        }), 'Selected radio retains a distinct keyboard focus indicator');
      }
      const toggle = picker.locator('[data-toolbar]');
      await toggle.focus();
      const controls = await picker.evaluate(el => {
        const css = e => getComputedStyle(e);
        const radios = [...el.querySelectorAll('.vn-segment button')];
        const swatches = [...el.querySelectorAll('.vn-swatch')];
        const track = el.querySelector('.vn-switch'), knob = track.firstElementChild;
        return {
          forced: matchMedia('(forced-colors: active)').matches,
          boundaries: radios.every(e => parseFloat(css(e).borderTopWidth) >= 1),
          selected: [...el.querySelectorAll('[role="radio"][aria-checked="true"]')].every(e => css(e).outlineStyle === 'solid' && parseFloat(css(e).outlineWidth) >= 2),
          unselected: [...el.querySelectorAll('[role="radio"][aria-checked="false"]')].every(e => css(e).outlineStyle === 'none'),
          samples: new Set(swatches.map(e => css(e).backgroundColor)).size,
          sampleBorders: swatches.every(e => parseFloat(css(e).borderTopWidth) >= 1),
          trackBorder: parseFloat(css(track).borderTopWidth),
          knobContrast: css(track).backgroundColor !== css(knob).backgroundColor,
        };
      });
      assert(controls.forced && controls.boundaries && controls.selected && controls.unselected);
      assert(controls.samples >= 5 && controls.sampleBorders);
      assert(controls.trackBorder >= 1 && controls.knobContrast);
      const before = await toggle.getAttribute('aria-checked');
      await toggle.focus();
      await page.keyboard.press('Space');
      assert.notEqual(await toggle.getAttribute('aria-checked'), before);
      await page.keyboard.press('Space');
      assert.equal(await toggle.getAttribute('aria-checked'), before);
      await page.keyboard.press('Escape');
      await picker.waitFor({ state: 'detached' });
      assert(await button.evaluate(e => e === document.activeElement));
      results.push({ colorScheme, ...controls });
    }
  } finally {
    await page.emulateMedia({ forcedColors: 'none', colorScheme: null });
  }
  return results;
}

export default { key: 'appearanceForcedColors', run: checkAppearanceForcedColors };
