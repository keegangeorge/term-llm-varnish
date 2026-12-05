import assert from 'node:assert/strict';

// Exercise the real host's showModal dialog: role=dialog alone does not create
// native top-layer ownership or inertness of the palette's body sibling.
export async function checkPaletteNativeModal(page) {
  const chip = page.locator('.vn-chip-runtime');
  const dialog = page.locator('dialog.chip-popover-runtime');
  const overlay = page.locator('.vn-pal-overlay:not([data-leaving])');
  const prompt = page.locator('.composer .prompt');
  const draft = await prompt.inputValue();
  await chip.click();
  await dialog.waitFor({ state: 'visible' });
  assert(await dialog.evaluate(e => e.matches(':modal')), 'Runtime is a native modal');
  const focus = await dialog.evaluate(e => e.contains(document.activeElement));
  assert(focus, 'Native modal owns initial focus');
  await page.keyboard.press('Control+k');
  assert.equal(await overlay.count(), 0, 'Shortcut cannot open an inert palette behind a native modal');
  assert(await dialog.evaluate(e => e.open && e.contains(document.activeElement)), 'Runtime retains focus');
  assert.equal(await page.locator('.modal:visible').count(), 0, 'Shortcut does not fall through to host Widgets');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await overlay.count(), 0, 'No latent palette appears after modal dismissal');
  await prompt.focus();
  await page.keyboard.press('Control+k');
  const input = overlay.locator('.vn-pal-input');
  await input.waitFor({ state: 'visible' });
  assert(await input.evaluate(e => e === document.activeElement), 'Palette opens normally once modal closes');
  await page.keyboard.press('Escape');
  // The next registered check may open another palette immediately. Wait for
  // the departing pointer shield too, not only the active-overlay selector.
  await page.waitForFunction(() => document.querySelectorAll('.vn-pal-overlay').length === 0);
  assert(await prompt.evaluate(e => e === document.activeElement));
  assert.equal(await prompt.inputValue(), draft, 'Composer draft is untouched');
  return { nativeModal: true, shortcutSuppressed: true, focusPreserved: true, noLatentPalette: true, normalReopen: true };
}

export default { key: 'paletteNativeModal', run: checkPaletteNativeModal };
