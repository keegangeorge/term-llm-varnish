import assert from "node:assert/strict";

export async function checkAppearanceText(page) {
  const anchor = page.locator(".vn-theme-btn");
  const panel = page.locator(".vn-popover:not([data-leaving])");
  const prompt = page.locator(".composer .prompt");
  const draft = await prompt.inputValue();
  const originalType = await page.locator("html").getAttribute("data-vn-type");
  const rootSize = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const states = [];
  let override;
  try {
    for (const scale of [1, 2]) {
      if (scale === 2) override = await page.addStyleTag({ content: `html { font-size: ${rootSize * 2}px !important; }` });
      await anchor.click();
      await panel.waitFor();
      for (const type of ["compact", "comfortable"]) {
        await panel.locator(`[data-type="${type}"]`).click();
        // Let the selected-state pill finish its normal-motion transition.
        await page.waitForFunction(() => !document.querySelector(".vn-popover").getAnimations({ subtree: true }).some(a => a.playState === "running"));
        const geometry = await panel.evaluate(e => {
          const rect = x => { const r = x.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; };
          const groups = [...e.querySelectorAll(".vn-segment")].map(group => ({
            rect: rect(group),
            thumb: rect(group.querySelector(".vn-segment-thumb")),
            buttons: [...group.querySelectorAll("button")].map(button => ({
              rect: rect(button), selected: button.getAttribute("aria-checked") === "true",
              label: rect(button.lastElementChild),
              labelFits: button.lastElementChild.scrollWidth <= button.lastElementChild.clientWidth + 1,
            })),
          }));
          return { rootSize: parseFloat(getComputedStyle(document.documentElement).fontSize), clientWidth: e.clientWidth, scrollWidth: e.scrollWidth, groups };
        });
        assert.equal(geometry.rootSize, rootSize * scale);
        assert(geometry.scrollWidth <= geometry.clientWidth + 1, "Appearance must not require horizontal scrolling at enlarged text sizes");
        for (const group of geometry.groups) {
          for (const button of group.buttons) {
            assert(button.rect.left >= group.rect.left - 1 && button.rect.right <= group.rect.right + 1, "Every option stays inside its segment");
            assert(button.labelFits && button.label.left >= button.rect.left - 1 && button.label.right <= button.rect.right + 1, "Complete labels fit their buttons");
          }
          const selected = group.buttons.filter(button => button.selected);
          assert.equal(selected.length, 1, "Exactly one selected option has a matching pill");
          assert(Math.abs(selected[0].rect.left - group.thumb.left) <= 1 && Math.abs(selected[0].rect.width - group.thumb.width) <= 1, "Selected pill follows equal-width buttons");
        }
        states.push({ scale, type, ...geometry });
      }
      await page.keyboard.press("Escape");
      await page.locator(".vn-popover").waitFor({ state: "detached" });
      assert(await anchor.evaluate(e => e === document.activeElement));
      assert.equal(await prompt.inputValue(), draft);
    }
    return { states, draftPreserved: true, focusRestored: true };
  } finally {
    if (await anchor.getAttribute("aria-expanded") === "true") await page.keyboard.press("Escape");
    await page.locator(".vn-popover").waitFor({ state: "detached" });
    if (override) await override.evaluate(e => e.remove());
    await anchor.click();
    await panel.locator(`[data-type="${originalType}"]`).click();
    await page.keyboard.press("Escape");
    await page.locator(".vn-popover").waitFor({ state: "detached" });
  }
}

export default { key: "appearanceText", run: checkAppearanceText };
