const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../page.js'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.slice(source.indexOf('const FILTER_SORT_OPTIONS'), source.indexOf('function hasEntityFilters')),
  context);
vm.runInContext(source.slice(source.indexOf('function stripSortableArticle'), source.indexOf('function groupHeaderForIndex')),
  context);

test('the three date options default to newest first and sort legacy records', () => {
  const rows = [
    { key: 'unknown', name: 'Unknown' },
    { key: 'old', name: 'Old', dateAdded: '2021-08-03', updatedAt: '2026-03-03T08:00:00Z', dateVisited: '2022-10-17' },
    { key: 'middle', name: 'Middle', createdAt: '2024-06-02T08:00:00Z', dateModified: '2026-03-03T09:00:00+02:00' },
    { key: 'new', name: 'New', dateCreated: '2026-12-10T09:00:00Z', dateModified: '2026-12-12T09:00:00Z', dateVisited: '2022-10-16' },
  ];
  const sortedKeys = sort => [...rows].sort(context.buildComparator(sort, [])).map(row => row.key);
  for (const [field, label] of [['dateVisited', 'Date Visited'], ['dateCreated', 'Date Created'], ['dateModified', 'Date Modified']]) {
    const option = context.getFilterSortOption(field);
    assert.equal(option.label, label);
    assert.equal(option.descending, true);
  }
  assert.deepEqual(sortedKeys('-dateCreated'), ['new', 'middle', 'old', 'unknown']);
  assert.deepEqual(sortedKeys('dateCreated'), ['old', 'middle', 'new', 'unknown']);
  assert.deepEqual(sortedKeys('-dateModified'), ['new', 'old', 'middle', 'unknown']);
  assert.deepEqual(sortedKeys('dateModified'), ['middle', 'old', 'new', 'unknown']);
  assert.deepEqual(sortedKeys('-dateVisited').slice(0, 2), ['old', 'new']);
});

test('upcoming projects honor the selected entity date without changing the default opening order', () => {
  const rows = [
    { key: 'earlier-opening', prefixDate: '2099-01-01', dateModified: '2026-12-15T10:00:00Z' },
    { key: 'later-opening', prefixDate: '2099-02-01', dateModified: '2026-12-16T10:00:00Z' },
  ];
  const sortedKeys = sort => Array.from(context.sortedGroups({ group: 'date', sort }, rows, {})[1], row => row.key);
  assert.deepEqual(sortedKeys('-prefixDate'), ['earlier-opening', 'later-opening']);
  assert.deepEqual(sortedKeys('-dateModified'), ['later-opening', 'earlier-opening']);
});
