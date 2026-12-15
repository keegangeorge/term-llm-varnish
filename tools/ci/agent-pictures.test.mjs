import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Run the actual nested tile decorator and its initials/monogram helpers.
// Paired browser coverage separately exercises loadLocalConfig and native Hub tiles.
const source = fs.readFileSync(new URL('../../main.js', import.meta.url), 'utf8');
const start = source.indexOf('  function initials(name) {', source.indexOf('function createAgentSection(root) {'));
const end = source.indexOf('\n  function ensureToggle(section) {', start);
assert(start > 0 && end > start);
function fixture(name = 'Fixture agent', id = 'fixture-agent') {
  const NODE_IMAGES = {}, NODE_ICONS = {}, properties = new Map();
  let writes = 0;
  const icon = { dataset: {}, style: {
    getPropertyValue: key => properties.get(key) ?? '',
    setProperty(key, value) { properties.set(key, value); writes++; },
    removeProperty(key) { properties.delete(key); writes++; },
  } };
  const nameEl = { textContent: name }, row = { dataset: { reorderId: id } };
  const link = { title: '', querySelector: selector => selector === '.hub-agent-name' ? nameEl : icon, closest: () => row };
  const context = vm.createContext({ NODE_IMAGES, NODE_ICONS, KINDS: [[/agent/i, 'sparkle']] });
  vm.runInContext(source.slice(start, end), context);
  return { NODE_IMAGES, NODE_ICONS, icon, nameEl, row, link, decorate: () => context.decorate(link), glyph: () => properties.get('--vn-glyph'), writes: () => writes };
}

test('refreshes a changed picture without renaming or replacing the tile', () => {
  const f = fixture();
  f.NODE_IMAGES['fixture-agent'] = 'url("red")'; f.decorate();
  f.NODE_IMAGES['fixture-agent'] = 'url("blue")'; f.decorate();
  assert.equal(f.glyph(), 'url("blue")');
  assert.equal(f.icon.dataset.vnName, 'Fixture agent');
  assert.equal(f.icon.dataset.vnKind, 'image');
});

test('adds and removes pictures while preserving the configured glyph fallback', () => {
  const f = fixture();
  f.NODE_ICONS['fixture-agent'] = 'cloud'; f.decorate();
  f.NODE_IMAGES['fixture-agent'] = 'url("red")'; f.decorate();
  assert.equal(f.icon.dataset.vnKind, 'image');
  delete f.NODE_IMAGES['fixture-agent']; f.decorate();
  assert.equal(f.icon.dataset.vnKind, 'cloud'); assert.equal(f.glyph(), undefined);
});

test('refreshes configured glyphs and falls back to the name heuristic', () => {
  const f = fixture();
  f.NODE_ICONS['fixture-agent'] = 'cloud'; f.decorate();
  f.NODE_ICONS['fixture-agent'] = 'box'; f.decorate();
  assert.equal(f.icon.dataset.vnKind, 'box');
  delete f.NODE_ICONS['fixture-agent']; f.decorate();
  assert.equal(f.icon.dataset.vnKind, 'sparkle');
});

test('removing a picture restores a monogram when no heuristic applies', () => {
  const f = fixture('Quiet place');
  f.NODE_IMAGES['fixture-agent'] = 'url("red")'; f.decorate();
  delete f.NODE_IMAGES['fixture-agent']; f.decorate();
  assert.equal(f.icon.dataset.vnKind, 'monogram');
  assert.equal(f.icon.dataset.vnInitials, 'QP');
  assert(f.glyph().startsWith('url("data:image/svg+xml,'));
});

test('keeps ID precedence and supports display-name pictures', () => {
  const f = fixture();
  f.NODE_IMAGES['Fixture agent'] = 'url("name")';
  f.NODE_IMAGES['fixture-agent'] = 'url("id")'; f.decorate();
  assert.equal(f.glyph(), 'url("id")');
  delete f.NODE_IMAGES['fixture-agent']; f.decorate();
  assert.equal(f.glyph(), 'url("name")');
});

test('unchanged configurations do not repeat tile writes', () => {
  for (const kind of ['image', 'glyph', 'monogram']) {
    const f = fixture('Quiet place');
    if (kind === 'image') f.NODE_IMAGES['fixture-agent'] = 'url("red")';
    if (kind === 'glyph') f.NODE_ICONS['fixture-agent'] = 'cloud';
    f.decorate(); const writes = f.writes();
    f.decorate(); f.decorate(); assert.equal(f.writes(), writes);
  }
});

test('name changes still update initials and guessed kinds', () => {
  const f = fixture('Quiet place'); f.decorate();
  f.nameEl.textContent = 'New agent'; f.decorate();
  assert.equal(f.icon.dataset.vnName, 'New agent');
  assert.equal(f.icon.dataset.vnInitials, 'NA');
  assert.equal(f.icon.dataset.vnKind, 'sparkle');
});
