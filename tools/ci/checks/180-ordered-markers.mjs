import assert from 'node:assert/strict';

// CSS regression fixture only. The dedicated native-transcript scenario separately
// verifies real Markdown parsing; this fixture does not claim backend coverage.
export async function checkOrderedMarkers(page) {
  const measured = await page.evaluate(() => {
    const fixture = document.createElement('div');
    fixture.className = 'markdown-body';
    fixture.style.backgroundColor = 'var(--bg)';
    fixture.innerHTML = '<ol start="7"><li>Step seven<ul><li>Unordered child</li></ul></li><li>Step eight<ol><li>Nested first</li></ol></li></ol>';
    document.body.append(fixture);
    try {
      const sample = (element) => ({
        marker: getComputedStyle(element, '::marker').color,
        text: getComputedStyle(element).color,
        type: getComputedStyle(element).listStyleType,
      });
      const probe = document.createElement('span');
      probe.style.color = 'var(--vn-text-subtle)';
      fixture.append(probe);
      return {
        ordered: [...fixture.querySelectorAll('ol > li')].map(sample),
        unordered: [...fixture.querySelectorAll('ul > li')].map(sample),
        subtle: getComputedStyle(probe).color,
        start: fixture.querySelector('ol').start,
      };
    } finally {
      fixture.remove();
    }
  });
  assert.equal(measured.ordered.length, 3);
  assert(measured.ordered.every((row) => row.marker === row.text), 'Meaningful ordered markers retain body-text color');
  assert(measured.ordered.every((row) => row.type === 'decimal'), 'Native ordered list styling is unchanged');
  assert.equal(measured.start, 7, 'Native ordered starting number is unchanged');
  assert.equal(measured.unordered.length, 1);
  assert.equal(measured.unordered[0].marker, measured.subtle, 'Nested unordered bullets retain their subtle styling');
  return measured;
}

export default { key: 'orderedMarkers', run: checkOrderedMarkers };
