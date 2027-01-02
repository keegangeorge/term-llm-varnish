import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// Load the real util.js with the few browser globals it touches at import time.
const BASE = 'https://hub.test/node/alakazam/extensions/gen/varnish/util.js';
const storage = new Map();
globalThis.localStorage = {
  get length() { return storage.size; },
  key: (index) => [...storage.keys()][index] ?? null,
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};
globalThis.location = { pathname: '/node/alakazam/' };
globalThis.document = { documentElement: {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
let served = null;
globalThis.fetch = async () =>
  served === null
    ? { ok: false, status: 404, text: async () => '' }
    : { ok: true, status: 200, text: async () => served };

const source = fs
  .readFileSync(new URL('../../util.js', import.meta.url), 'utf8')
  .replaceAll('import.meta.url', JSON.stringify(BASE));
const util = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const KEY = 'term-llm:varnish:local-config';

test('applies the last local.json before the request answers', async () => {
  storage.set(KEY, JSON.stringify({ nodeAccents: { alakazam: 'purple' } }));
  served = storage.get(KEY);
  const fresh = util.loadLocalConfig();
  assert.equal(util.nodeAccent('alakazam'), 'purple');
  assert.equal(await fresh, false);
});

test('applies and remembers an edited local.json', async () => {
  storage.set(KEY, JSON.stringify({ nodeAccents: { alakazam: 'purple' } }));
  served = JSON.stringify({ nodeAccents: { alakazam: 'green' }, nodeImages: { alakazam: 'local/a.png' } });
  const fresh = util.loadLocalConfig();
  assert.equal(util.nodeAccent('alakazam'), 'purple');
  assert.equal(await fresh, true);
  assert.equal(util.nodeAccent('alakazam'), 'green');
  assert.equal(util.NODE_IMAGES.alakazam, 'url("https://hub.test/node/alakazam/extensions/gen/varnish/local/a.png")');
  assert.equal(storage.get(KEY), served);
});

test('a removed local.json clears the remembered settings', async () => {
  storage.set(KEY, JSON.stringify({ nodeAccents: { alakazam: 'green' } }));
  served = null;
  assert.equal(await util.loadLocalConfig(), true);
  assert.equal(util.nodeAccent('alakazam'), 'indigo');
  assert.equal(storage.has(KEY), false);
});

test('keeps the remembered settings when the request fails', async () => {
  storage.set(KEY, JSON.stringify({ nodeAccents: { alakazam: 'orange' } }));
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    assert.equal(await util.loadLocalConfig(), false);
    assert.equal(util.nodeAccent('alakazam'), 'orange');
    assert.equal(storage.has(KEY), true);
  } finally {
    globalThis.fetch = original;
  }
});

for (const field of ['nodeIcons', 'nodeImages']) {
  test(`ignores a cached null ${field} and fetches corrected settings`, async () => {
    storage.set(KEY, JSON.stringify({ nodeAccents: { alakazam: 'purple' }, [field]: null }));
    served = JSON.stringify({
      nodeAccents: { alakazam: 'green' },
      nodeIcons: { alakazam: 'cloud' },
      nodeImages: { alakazam: 'local/a.png' },
    });
    const fresh = util.loadLocalConfig();
    assert.equal(util.nodeAccent('alakazam'), 'purple');
    assert.deepEqual(field === 'nodeIcons' ? util.NODE_ICONS : util.NODE_IMAGES, {});
    assert.equal(await fresh, true);
    assert.equal(util.nodeAccent('alakazam'), 'green');
    assert.equal(util.NODE_ICONS.alakazam, 'cloud');
    assert.equal(util.NODE_IMAGES.alakazam, 'url("https://hub.test/node/alakazam/extensions/gen/varnish/local/a.png")');
    assert.equal(storage.get(KEY), served);
  });

  test(`a fresh null ${field} cannot poison the next startup`, async () => {
    storage.set(KEY, '{}');
    served = JSON.stringify({ nodeAccents: { alakazam: 'orange' }, [field]: null });
    assert.equal(await util.loadLocalConfig(), true);
    assert.equal(util.nodeAccent('alakazam'), 'orange');
    assert.deepEqual(field === 'nodeIcons' ? util.NODE_ICONS : util.NODE_IMAGES, {});
    assert.equal(storage.get(KEY), served);
    assert.equal(await util.loadLocalConfig(), false);
    served = '{}';
    assert.equal(await util.loadLocalConfig(), true);
    assert.equal(util.nodeAccent('alakazam'), 'indigo');
    assert.deepEqual(util.NODE_ICONS, {});
    assert.deepEqual(util.NODE_IMAGES, {});
  });
}

test('an unavailable snapshot drops stale portraits only on this page', async () => {
  const cached = JSON.stringify({
    nodeImages: { node: 'local/old.png' }, nodeIcons: { node: 'home' }, nodeAccents: { node: 'blue' },
  });
  storage.set(KEY, cached);
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 410 });
  try {
    const refresh = util.loadLocalConfig();
    assert.ok(util.NODE_IMAGES.node);
    assert.equal(await refresh, true);
    assert.equal(util.NODE_IMAGES.node, undefined);
    assert.equal(util.NODE_ICONS.node, 'home');
    assert.equal(util.nodeAccent('node'), 'blue');
    assert.equal(storage.get(KEY), cached);
  } finally {
    globalThis.fetch = original;
  }
});
