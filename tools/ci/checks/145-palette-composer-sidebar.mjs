import assert from 'node:assert/strict';

// Real palette handoff through the native mobile sidebar controls, no provider.
export async function checkPaletteComposerSidebar(page) {
  const composer = page.locator('.composer .prompt');
  const input = page.locator('.vn-pal-overlay:not([data-leaving]) .vn-pal-input');
  const sidebar = page.locator('#sidebar');
  const menu = page.locator('#mobileMenuBtn');
  const mobile = await menu.isVisible();
  const draft = 'alpha beta gamma';
  await composer.fill(draft);
  await composer.evaluate((element) => { element.focus(); element.setSelectionRange(6, 10, 'backward'); });
  await page.keyboard.press('Control+k');
  await input.fill('Focus message box');
  assert.equal(await page.locator('.vn-pal-overlay:not([data-leaving]) .vn-pal-title').first().innerText(), 'Focus message box');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement === document.querySelector('.composer .prompt'));
  assert.deepEqual(await composer.evaluate((element) => [element.selectionStart, element.selectionEnd, element.selectionDirection]), [6, 10, 'backward']);
  if (mobile) await menu.click();
  else if ((await sidebar.getAttribute('class')).split(/\s+/).includes('collapsed')) await page.locator('#sidebarToggleBtn').click();
  const search = page.locator('.sidebar-search-input');
  await search.fill('Unsent local search');
  await search.focus();
  await page.keyboard.press('Control+k');
  await input.fill('Focus message box');
  assert.equal(await page.locator('.vn-pal-overlay:not([data-leaving]) .vn-pal-title').first().innerText(), 'Focus message box');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement === document.querySelector('.composer .prompt') && !document.querySelector('#sidebar')?.classList.contains('open'));
  assert.equal(await composer.inputValue(), draft);
  assert.deepEqual(await composer.evaluate((element) => [element.selectionStart, element.selectionEnd, element.selectionDirection]), [6, 10, 'backward']);
  await page.keyboard.type('x');
  assert.equal(await composer.inputValue(), 'alpha x gamma', 'The native handoff resumes typing at the saved range');
  assert.deepEqual(await composer.evaluate((element) => [element.selectionStart, element.selectionEnd]), [7, 7]);
  assert.equal(await search.inputValue(), 'Unsent local search', 'The action does not clear sidebar state');
  await search.fill('');
  await composer.fill('');
  return { nativeSidebarClosed: true, composerFocused: true, selectionPreserved: true, nativeTypingResumed: true };
}

export default { key: 'paletteComposerSidebar', run: checkPaletteComposerSidebar };
