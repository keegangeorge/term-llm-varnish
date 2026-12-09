import assert from "node:assert/strict";

// Programmatic .value writes do not create native editing transactions. Exercise
// the browser's Undo/Redo stack with real typing, not locator.fill() for the draft.
export async function checkPaletteCommandUndo(page) {
  const prompt = page.locator(".composer .prompt");
  const original = await prompt.inputValue();
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  const draft = "Explain this synthetic function";
  const url = page.url();
  const states = [];
  try {
    for (const activation of ["keyboard", "pointer"]) {
      await prompt.fill("");
      await prompt.pressSequentially(draft, { delay: 5 });
      await page.keyboard.press(`${modifier}+z`);
      assert.notEqual(await prompt.inputValue(), draft, "native typing creates an undo record");
      await page.keyboard.press(`${modifier}+Shift+z`);
      assert.equal(await prompt.inputValue(), draft);
      await page.keyboard.press(`${modifier}+k`);
      const overlay = page.locator(".vn-pal-overlay:not([data-leaving])");
      const input = overlay.locator(".vn-pal-input");
      await input.fill("/rename");
      if (activation === "keyboard") await input.press("Enter");
      else await overlay.locator(".vn-pal-item").filter({ has: page.locator(".vn-pal-title", { hasText: /^\/rename$/ }) }).click();
      const inserted = `/rename ${draft}`;
      await page.waitForFunction(text => document.querySelector(".composer .prompt")?.value === text, inserted);
      await page.locator(".vn-pal-overlay").waitFor({ state: "detached" });
      assert.equal(await prompt.evaluate(el => el === document.activeElement), true);
      await page.keyboard.press(`${modifier}+z`);
      assert.equal(await prompt.inputValue(), draft, `${activation}: Undo restores the draft exactly`);
      await page.keyboard.press(`${modifier}+Shift+z`);
      assert.equal(await prompt.inputValue(), inserted, `${activation}: Redo restores only one command insertion`);
      await page.keyboard.press(`${modifier}+z`);
      assert.equal(await prompt.inputValue(), draft, "Undo remains repeatable");
      assert.equal(page.url(), url);
      states.push({ activation, undoRestoresDraft: true, redoRestoresInsertion: true });
    }
    return states;
  } finally {
    if (await page.locator(".vn-pal-overlay:not([data-leaving])").count()) await page.keyboard.press("Escape");
    await page.locator(".vn-pal-overlay").waitFor({ state: "detached" });
    await prompt.fill(original);
  }
}

export default { key: "paletteCommandUndo", run: checkPaletteCommandUndo };
