import assert from "node:assert/strict";

export async function checkAppearanceTab(page) {
  const prompt = page.locator(".composer .prompt");
  const original = await prompt.inputValue();
  const draft = "Unsent Appearance focus regression — 😀";
  const picker = page.locator(".vn-popover:not([data-leaving])");
  const focused = () => picker.evaluate(panel => panel.contains(document.activeElement));
  try {
    await prompt.fill(draft);
    await page.locator(".vn-theme-btn").click();
    await picker.waitFor();
    const first = picker.locator('[data-scheme][aria-checked="true"]');
    const last = picker.locator("[data-toolbar]");
    assert.equal(await first.evaluate(e => e === document.activeElement), true);
    // Four roving/native stops, traversed repeatedly in both directions.
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press(key);
        assert.equal(await focused(), true, `${key} must not focus the obscured page`);
      }
    }
    await first.focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await last.evaluate(e => e === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await first.evaluate(e => e === document.activeElement), true);
    // A palette command can change the checked choice while restoring focus to
    // the original, now unchecked, radio. Reverse Tab must still stay inside.
    const origin = await first.elementHandle();
    const previousScheme = await first.getAttribute("data-scheme");
    const nextScheme = previousScheme === "dark" ? "light" : "dark";
    await page.keyboard.press("Control+k");
    const input = page.locator(".vn-pal-input");
    await input.fill(`Appearance: ${nextScheme === "dark" ? "Dark" : "Light"}`);
    await page.keyboard.press("Enter");
    await page.locator(".vn-pal-overlay").waitFor({ state: "detached" });
    await page.waitForFunction(value => document.documentElement.dataset.vnScheme === value, nextScheme);
    assert.equal(await origin.evaluate(e => e === document.activeElement), true);
    assert.equal(await origin.getAttribute("tabindex"), "-1");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await last.evaluate(e => e === document.activeElement), true);
    await picker.locator(`[data-scheme="${previousScheme}"]`).click();
    await origin.dispose();
    await page.keyboard.press("Escape");
    await page.locator(".vn-popover").waitFor({ state: "detached" });
    assert.equal(await page.locator(".vn-theme-btn").evaluate(e => e === document.activeElement), true);
    assert.equal(await prompt.inputValue(), draft);
    return { forward: 12, backward: 12, boundaryWrap: true, draftPreserved: true, escapeRestored: true };
  } finally {
    if (await picker.count()) await page.keyboard.press("Escape");
    await page.locator(".vn-popover").waitFor({ state: "detached" });
    await prompt.fill(original);
  }
}

export default { key: "appearanceTab", run: checkAppearanceTab };
