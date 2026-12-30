import assert from 'node:assert/strict';

// Connected CSS fixture only. Native Settings ownership, notification creation,
// focus trapping and dismissal are exercised by the separate paired VM probe.
export async function checkInertToast(page) {
  await page.evaluate(() => {
    const region = document.createElement('div');
    region.id = 'inert-toast-fixture';
    region.className = 'toast-region';
    region.innerHTML = '<div class="toast toast-success" role="status"><span class="toast-icon">✓</span><span class="toast-message">Local cache cleared</span><button type="button" class="toast-close" aria-label="Dismiss fixture notification">×</button></div>';
    // Freeze this synthetic fixture's entry animation before comparing geometry.
    // The paired actual-host probe separately covers native motion.
    region.querySelector('.toast').style.animation = 'none';
    region.querySelector('button').addEventListener('click', () => { region.dataset.dismissed = 'true'; });
    document.body.append(region);
  });
  const region = page.locator('#inert-toast-fixture');
  const snapshot = () => region.evaluate(e => {
    const close = e.querySelector('.toast-close'), box = close.getBoundingClientRect();
    return {
      inert: e.inert,
      z: Number(getComputedStyle(e).zIndex),
      closeVisibility: getComputedStyle(close).visibility,
      closeWidth: box.width,
      closeHeight: box.height,
      sheetZ: Number(getComputedStyle(e).getPropertyValue('--z-sheet')),
      active: document.activeElement?.className,
    };
  });
  try {
    const normal = await snapshot();
    assert.equal(normal.inert, false);
    assert.equal(normal.closeVisibility, 'visible');
    await region.evaluate(e => { e.inert = true; });
    const inert = await snapshot();
    assert.equal(inert.inert, true);
    assert(inert.z > inert.sheetZ, 'Inert feedback paints above the native sheet');
    assert.equal(inert.closeVisibility, 'hidden');
    assert.equal(inert.closeWidth, normal.closeWidth, 'Hidden control reserves its width');
    assert.equal(inert.closeHeight, normal.closeHeight, 'Hidden control reserves its height');
    assert.equal(inert.active, normal.active, 'CSS does not move focus');
    await region.evaluate(e => { e.inert = false; });
    const restored = await snapshot();
    assert.deepEqual(restored, normal, 'Native stacking and dismissal presentation recover');
    await region.locator('button').click();
    assert.equal(await region.getAttribute('data-dismissed'), 'true');
    return { normal, inert, restored };
  } finally {
    await region.evaluate(e => e.remove());
  }
}

export default { key: 'inertToast', run: checkInertToast };
