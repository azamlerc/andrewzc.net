const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../page.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('function countryCodeFromFlagEmoji('), source.indexOf('function metroWidthRows(')), context);

const start = source.indexOf('    if (info.propertyOf === "metros") {');
const end = source.indexOf('    if (pageId === "metro-widths") {', start);
vm.runInContext(`function prepare(pageId, info, entities) {
  ${source.slice(start, end)}
  return entities;
}`, context);

test('percentage is included in the primary transit pages only', () => {
  const entity = { name: 'Lille', icons: ['🇫🇷'], props: { percentDone: 25 } };
  for (const page of ['metros', 'trams', 'light-rail']) {
    assert.equal(context.prepare(page, {}, [entity])[0].info, '(25%)');
  }
  for (const page of ['metro-widths', 'metro-prices', 'metro-population']) {
    assert.equal(context.prepare(page, { propertyOf: 'metros' }, [entity])[0].info, undefined);
  }
  assert.equal(context.prepare('other', {}, [entity])[0].info, undefined);
  assert.equal(entity.info, undefined);
});

test('progress preserves other info and requires a valid numeric percentage', () => {
  assert.equal(context.transitProgressEntity({ info: 'Original note', props: { percentDone: 66 } }).info, 'Original note (66%)');
  assert.equal(context.transitProgressEntity({ props: { percentDone: 0 } }).info, '(0%)');
  for (const percentDone of [undefined, null, '', '25', -1, 101, NaN]) {
    assert.equal(context.transitProgressEntity({ info: 'Original note', props: { percentDone } }).info, 'Original note');
  }
});
