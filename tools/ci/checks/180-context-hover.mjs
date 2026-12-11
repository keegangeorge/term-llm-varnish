import assert from 'node:assert/strict';

// Stylesheet regression only: a disposable ring-shaped fixture uses the loaded
// theme's real selectors. The paired VM scenario separately exercises the real
// context control, mocked usage, native Escape and its pinning fallback.
export async function checkContextHover(page) {
  await page.mouse.move(1, 1);
  await page.evaluate(() => {
    const ring = document.createElement('button');
    ring.id = 'vn-ci-context-hover';
    ring.className = 'vn-context';
    ring.type = 'button';
    ring.style.cssText = 'position:fixed;right:40px;bottom:100px;z-index:10000';
    ring.append(document.createTextNode('50%'));
    const tip = document.createElement('span');
    tip.className = 'vn-context-tip';
    tip.textContent = '50k of 100k tokens (50%)';
    ring.append(tip);
    document.body.append(ring);
  });
  const ring = page.locator('#vn-ci-context-hover');
  const tip = ring.locator('.vn-context-tip');
  const read = () => tip.evaluate(e => ({
    opacity: getComputedStyle(e).opacity,
    events: getComputedStyle(e).pointerEvents,
    hovered: e.matches(':hover'),
  }));
  try {
    assert.equal((await read()).events, 'none', 'Hidden details do not intercept input');
    await ring.hover();
    await page.waitForTimeout(350);
    assert.equal((await read()).opacity, '1');
    const box = await tip.boundingBox();
    const trigger = await ring.boundingBox();
    // Pause inside the gap as well as over the text. Without the bridge the
    // pointer would stop hovering the ring before it could reach the details.
    // Include the border-adjacent pixel: percentage offsets use the tooltip's
    // padding box, not its outer border box.
    const edgePoint = [trigger.x + trigger.width / 2, Math.floor(trigger.y) - 1];
    await page.mouse.move(...edgePoint, { steps: 10 });
    await page.waitForTimeout(350);
    assert.equal((await read()).opacity, '1', 'The bridge reaches the trigger edge');
    assert.equal(await tip.evaluate((e, [x, y]) => document.elementFromPoint(x, y) === e, edgePoint), true, 'The outside-edge point hits the tooltip bridge, not the trigger');
    await page.mouse.move(trigger.x + trigger.width / 2, box.y + box.height + 5, { steps: 10 });
    await page.waitForTimeout(350);
    const gapState = await read();
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 300), [trigger.x + trigger.width / 2, box.y + box.height + 5]);
    assert.equal(gapState.opacity, '1', `The hover gap is bridged: ${JSON.stringify({ gapState, box, trigger, hit })}`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
    await page.waitForTimeout(350);
    assert.deepEqual(await read(), { opacity: '1', events: 'auto', hovered: true });
    await ring.evaluate(e => e.setAttribute('data-tip-dismissed', ''));
    await page.waitForTimeout(350);
    assert.equal((await read()).opacity, '0');
    assert.equal((await read()).events, 'none', 'Dismissed details stop intercepting input');
    await ring.evaluate(e => { e.removeAttribute('data-tip-dismissed'); e.setAttribute('aria-expanded', 'true'); });
    await ring.hover();
    assert.equal((await read()).events, 'none', 'The host card suppresses tooltip hit testing');
    return { gap: true, text: true, dismissed: true, expanded: true };
  } finally {
    await ring.evaluate(e => e.remove());
    await page.mouse.move(1, 1);
  }
}

export default { key: 'contextHover', run: checkContextHover };
