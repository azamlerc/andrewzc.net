const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../page.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('function escapeHtml('), source.indexOf('function escapeAttr(')), context);
vm.runInContext(source.slice(source.indexOf('function countryCodeFromFlagEmoji('), source.indexOf('function entityCoords(')), context);
const plain = value => JSON.parse(JSON.stringify(value));

test('metro detail pages display country flags without inherited logos', () => {
  const metro = { key: 'boston', country: 'US', icons: ['🇺🇸', '🚇'], flags: ['boston'], prefix: 3.05 };
  assert.deepEqual(plain(context.metroDetailEntity(metro)), { ...metro, icons: ['🇺🇸'], flags: [] });
  assert.deepEqual(metro.flags, ['boston']);
  assert.deepEqual(plain(context.metroDetailEntity({ country: 'FR', flags: ['paris'] })).icons, ['🇫🇷']);
});

test('widths expand into rows with division labels and two decimals, retaining one map pin', () => {
  const rennes = { key: 'rennes', name: 'Rennes', list: 'metros', been: true,
    prefix: [{ name: 'Line A', value: 2.08 }, { name: 'Line B', value: 2.65 }],
    location: { type: 'Point', coordinates: [-1.68, 48.11] } };
  const input = [rennes, { key: 'bilbao', prefix: 2.8 }, { key: 'bengaluru', prefix: '3' }];
  const original = structuredClone(input);
  const { rows, places } = plain(context.metroWidthRows(input));
  assert.deepEqual(rows.map(row => [row.key, row.rowId, row.prefix, row.info]), [
    ['rennes', 'rennes', '2.08', 'Line A'],
    ['rennes', 'rennes-width-2', '2.65', 'Line B'],
    ['bilbao', 'bilbao', '2.80', undefined],
    ['bengaluru', 'bengaluru', '3.00', undefined],
  ]);
  assert.equal(places.length, 3);
  assert.equal(places[0].prefix, '2.08 (Line A), 2.65 (Line B)');
  assert.deepEqual(places[0].location, rennes.location);
  assert.deepEqual(input, original);
});

test('unknown or malformed widths do not render as objects or zeroes', () => {
  const { rows, places } = plain(context.metroWidthRows([
    { key: 'unknown' }, { key: 'bad', prefix: [{ name: 'Line A', value: {} }, { value: '' }] },
  ]));
  assert.deepEqual(rows.map(row => row.prefix), [null, null]);
  assert.deepEqual(places.map(place => place.prefix), [null, null]);
});
