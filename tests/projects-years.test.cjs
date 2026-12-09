const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../page.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('function projectYearSections('),
  source.indexOf('// --- DOM-based admin controls')), context);
const plain = value => JSON.parse(JSON.stringify(value));

test('past exact dates get descending year sections; elapsed estimates stay explicit', () => {
  const entries = [
    { key: 'newest', prefix: '2026-11-21' },
    { key: 'estimate', prefix: '2026-10' },
    { key: 'same-year', prefix: '2026-01-07' },
    { key: 'older', prefix: '2025-12-29' },
    { key: 'year-only', prefix: '2024' },
  ];
  const original = structuredClone(entries);
  assert.deepEqual(plain(context.projectYearSections(entries)), [
    { year: null, entities: [entries[1], entries[4]] },
    { year: '2026', entities: [entries[0], entries[2]] },
    { year: '2025', entities: [entries[3]] },
  ]);
  assert.deepEqual(entries, original, 'display grouping must preserve stored prefixes');
});

test('invalid and unknown dates do not acquire a misleading year heading', () => {
  const entries = [
    { prefix: '2026-02-30' }, { prefix: '2026-13-01' },
    { prefix: '20??' }, {}, { prefix: '2024-02-29' },
  ];
  const sections = plain(context.projectYearSections(entries));
  assert.deepEqual(sections[0], { year: null, entities: entries.slice(0, 4) });
  assert.deepEqual(sections[1], { year: '2024', entities: [entries[4]] });
  assert.deepEqual(plain(context.projectYearSections([])), []);
});

test('the row renderer shortens dates only inside an explicit project year section', () => {
  // Exercise the actual prefix-rendering block with a minimal DOM adapter.
  const start = source.indexOf('  // prefix logic', source.indexOf('function renderRow('));
  const end = source.indexOf('  // icons', start);
  vm.runInContext(`function prefixFor(entity, listCtx) {
    const frag = { append(node) { this.value = node; } };
    const text = value => value;
    const el = (tag, attrs, value) => value;
    ${source.slice(start, end)}
    return frag.value;
  }`, context);
  const ctx = { tags: [], prefixClass: 'fixed' };
  assert.equal(context.prefixFor({ prefix: '2026-11-21' }, { ...ctx, projectYear: '2026' }), '11-21');
  assert.equal(context.prefixFor({ prefix: '2026-12-26' }, ctx), '2026-12-26');
  assert.equal(context.prefixFor({ prefix: '2026-10' }, ctx), '2026-10');
  assert.equal(context.prefixFor({ prefix: '2026' }, ctx), '2026');
});
