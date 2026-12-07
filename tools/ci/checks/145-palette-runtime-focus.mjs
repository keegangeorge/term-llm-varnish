import assert from 'node:assert/strict';

// Native runtime picker focus handoff from the actual palette, without a provider.
export async function checkPaletteRuntimeFocus(page) {
  const composer = page.locator('.composer .prompt');
  const chip = page.locator('.vn-chip-runtime');
  const dialog = page.locator('.chip-popover-runtime[open]');
  const draft = 'Keep this draft';
  await composer.fill(draft);
  await composer.focus();
  await composer.evaluate((element) => element.setSelectionRange(5, 9, 'backward'));
  await page.keyboard.press('Control+k');
  await page.locator('.vn-pal-input').fill('Change model and effort');
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert(await composer.evaluate((element) => element === document.activeElement), 'Runtime picker returns to the palette origin');
  assert.equal(await composer.inputValue(), draft);
  assert.deepEqual(await composer.evaluate((element) => [element.selectionStart, element.selectionEnd, element.selectionDirection]), [5, 9, 'backward']);
  await page.keyboard.type('safe');
  assert.equal(await composer.inputValue(), 'Keep safe draft', 'Native typing resumes at the saved selection');
  await chip.focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert(await chip.evaluate((element) => element === document.activeElement), 'Direct native chip keeps its own return target');
  await composer.fill('');
  return { paletteOriginRestored: true, draftSelectionPreserved: true, nativeTypingResumed: true, directChipPreserved: true };
}

export default { key: 'paletteRuntimeFocus', run: checkPaletteRuntimeFocus };
