import assert from 'node:assert/strict';

// Synthetic component-level check. The paired runtime scenario separately uses
// code rendered by the real transcript component.
export async function checkCodeWrapForcedColors(page) {
  const original = await page.evaluate(() => ({ forced: matchMedia('(forced-colors: active)').matches, dark: matchMedia('(prefers-color-scheme: dark)').matches }));
  const result = [];
  try {
    for (const forced of [true, false]) {
      for (const scheme of ['light', 'dark']) {
        await page.emulateMedia({ forcedColors: forced ? 'active' : 'none', colorScheme: scheme });
        await page.evaluate(async () => {
          const style = document.querySelector('link[href*="varnish"][href$="style.css"]');
          const { createThread } = await import(new URL('thread.js', style.href).href);
          const host = document.createElement('section');
          host.id = 'vn-code-wrap-test';
          host.innerHTML = '<div class="markdown-body"><pre><code class="language-javascript">const value = 42;</code></pre></div><textarea aria-label="Wrap test draft">Unsent wrap draft</textarea>';
          document.body.append(host);
          window.vnCodeWrapTest = { host, thread: createThread(host), saved: localStorage.getItem('term-llm:varnish:code-wrap') };
          localStorage.setItem('term-llm:varnish:code-wrap', '0');
          window.vnCodeWrapTest.thread.dispose();
          window.vnCodeWrapTest.thread = createThread(host);
          window.vnCodeWrapTest.thread.process(host);
        });
        const host = page.locator('#vn-code-wrap-test');
        const wrap = host.getByRole('button', { name: 'Wrap long lines', exact: true });
        const read = () => wrap.evaluate(e => {
          const s = getComputedStyle(e), r = e.getBoundingClientRect();
          return { pressed: e.getAttribute('aria-pressed'), border: s.borderTopStyle, borderWidth: s.borderTopWidth, borderColor: s.borderTopColor, outline: s.outlineStyle, outlineWidth: s.outlineWidth, width: r.width, height: r.height, wrapping: e.closest('pre').hasAttribute('data-vn-wrap'), whitespace: getComputedStyle(e.closest('pre').querySelector('code')).whiteSpace };
        });
        const off = await read();
        assert.equal(off.pressed, 'false'); assert.equal(off.wrapping, false); assert.equal(off.borderWidth, '0px');
        await wrap.focus(); await page.keyboard.press('Space');
        const on = await read();
        assert.equal(on.pressed, 'true'); assert.equal(on.wrapping, true); assert.equal(on.whitespace, 'pre-wrap');
        assert.equal(on.borderWidth, forced ? '2px' : '0px');
        if (forced) assert.equal(on.border, 'solid');
        assert.notEqual(on.outline, 'none', 'Keyboard focus remains independently outlined');
        assert.notEqual(on.outlineWidth, '0px');
        assert.deepEqual([on.width, on.height], [off.width, off.height], 'State border does not resize the button');
        await host.getByRole('textbox').focus();
        assert.equal((await read()).borderWidth, forced ? '2px' : '0px', 'Selected border survives blur');
        await wrap.click();
        assert.equal((await read()).borderWidth, '0px');
        assert.equal((await read()).pressed, 'false');
        assert.equal(await host.getByRole('textbox').inputValue(), 'Unsent wrap draft');
        result.push({ forced, scheme, off, on });
        await page.evaluate(() => {
          const x = window.vnCodeWrapTest; x.thread.dispose(); x.host.remove();
          if (x.saved === null) localStorage.removeItem('term-llm:varnish:code-wrap'); else localStorage.setItem('term-llm:varnish:code-wrap', x.saved);
          delete window.vnCodeWrapTest;
        });
      }
    }
    return result;
  } finally {
    await page.evaluate(() => {
      const x = window.vnCodeWrapTest;
      if (x) { x.thread.dispose(); x.host.remove(); if (x.saved === null) localStorage.removeItem('term-llm:varnish:code-wrap'); else localStorage.setItem('term-llm:varnish:code-wrap', x.saved); delete window.vnCodeWrapTest; }
    });
    await page.emulateMedia({ forcedColors: original.forced ? 'active' : 'none', colorScheme: original.dark ? 'dark' : 'light' });
  }
}

export default { key: 'codeWrapForcedColors', run: checkCodeWrapForcedColors };
