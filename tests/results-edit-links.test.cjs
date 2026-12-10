const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  const nodes = [];
  function node(tag) {
    const attrs = {};
    const listeners = new Map();
    const result = {
      tagName: tag.toUpperCase(), dataset: {}, style: {}, children: [],
      classList: { toggle() {}, contains() { return false; } },
      appendChild(child) { this.children.push(child); return child; },
      hasChildNodes() { return this.children.length > 0; },
      addEventListener(type, handler) { listeners.set(type, handler); },
      click() { listeners.get('click')?.(); },
      setAttribute(key, value) {
        attrs[key] = value;
        if (key.startsWith('data-')) {
          this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
        }
      },
      getAttribute: key => attrs[key] ?? null,
    };
    nodes.push(result);
    return result;
  }
  const storage = new Map();
  const context = vm.createContext({
    URL, console,
    location: { href: 'https://example.com/city.html?city=durres' },
    sessionStorage: { getItem: key => storage.get(key) ?? null },
    document: {
      getElementById: () => null,
      createElement: node,
      createDocumentFragment: () => node('fragment'),
      createTextNode: text => ({ textContent: text }),
      head: node('head'), body: node('body'),
      querySelectorAll: selector => selector === '[data-entity-key][data-entity-list]'
        ? nodes.filter(n => n.dataset.entityKey && n.dataset.entityList) : [],
    },
  });
  context.window = context;
  for (const file of ['ui.js', 'results.js']) {
    vm.runInContext(fs.readFileSync(require.resolve(`../${file}`), 'utf8'), context);
  }
  return { context, nodes, storage };
}

for (const link of [undefined, null, '', 'https://example.com/place']) {
  test(`results label supports edit-mode round trip with link ${String(link)}`, () => {
    const { context, nodes, storage } = setup();
    const entity = { name: 'Example', key: 'some key', list: 'some-list', been: false, link };
    context.UI.renderEntityRow(entity);
    const label = nodes.find(n => n.className === 'resultsEntityLabel');
    assert.equal(label.tagName, 'A');
    assert.equal(label.getAttribute('href'), link || '#');
    assert.equal(label.dataset.entityKey, entity.key);
    assert.equal(label.dataset.entityList, entity.list);
    storage.set('editMode:city', '1');
    context.applyEditModeToDom('city');
    assert.equal(label.getAttribute('href'), 'edit.html?list=some-list&key=some%20key');
    storage.set('editMode:city', '0');
    context.applyEditModeToDom('city');
    assert.equal(label.getAttribute('href'), link || '#');
    assert.equal(entity.link, link);
  });
}

test('property sections share source entities and keep the public parent sections', () => {
  const { context, nodes, storage } = setup();
  const pages = [
    { key: 'stations', name: 'Metro Stations' },
    { key: 'curved', name: 'Curved Platforms', propertyOf: 'stations' },
    { key: 'cross-platform', name: 'Cross-Platform', propertyOf: 'stations' },
    { key: 'cities', name: 'Cities' },
    { key: 'culture', name: 'Culture Capitals', propertyOf: 'cities' },
    { key: 'countries', name: 'Countries' },
    { key: 'eurozone', name: 'Eurozone', propertyOf: 'countries' },
    { key: 'metros', name: 'Metros' },
    { key: 'metro-prices', name: 'Metro Prices', propertyOf: 'metros' },
  ];
  const station = {
    list: 'stations', key: 'paris-one', name: 'One', link: 'https://example.com/à',
    props: { curved: false, 'cross-platform': null, culture: true, 'unknown-page': true },
  };
  const legacyDuplicate = { ...station, list: 'curved', key: 'one', link: 'https://example.com/%C3%A0' };
  const legacyOrphan = { list: 'curved', key: 'legacy', name: 'Legacy' };
  const unclassifiedStation = { list: 'stations', key: 'uncategorized', name: 'Uncategorized' };
  const city = { list: 'cities', key: 'paris', props: { culture: [1989] } };
  const country = { list: 'countries', key: 'france', props: { eurozone: true } };
  const metro = { list: 'metros', key: 'paris', props: { 'metro-prices': { price: 2 } } };
  const entities = [legacyDuplicate, legacyOrphan, station, unclassifiedStation, city, country, metro];

  const groups = context.Results.bucketByList(entities, pages);
  assert.deepEqual([...groups.get('curved')], [legacyOrphan, station]);
  assert.deepEqual([...groups.get('cross-platform')], [station]);
  for (const [parent, detail, entity] of [
    ['cities', 'culture', city], ['countries', 'eurozone', country], ['metros', 'metro-prices', metro],
  ]) {
    assert.deepEqual([...groups.get(parent)], [entity]);
    assert.deepEqual([...groups.get(detail)], [entity]);
  }
  assert.equal(groups.has('stations'), false);
  assert.equal(groups.has('unknown-page'), false);
  assert.deepEqual([...context.Results.bucketByList(entities).get('stations')], [station, unclassifiedStation]);

  const caption = context.document.createElement('div');
  context.Results.renderSections(caption, pages, groups);
  assert.deepEqual(caption.children.filter(n => n.className === 'link').map(n => n.getAttribute('id')),
    ['curved', 'cross-platform', 'cities', 'culture', 'countries', 'eurozone', 'metros', 'metro-prices']);
  const stationLinks = nodes.filter(n => n.tagName === 'A' && n.dataset.entityKey === station.key);
  assert.deepEqual(stationLinks.map(n => n.getAttribute('id')), ['curved:paris-one', 'cross-platform:paris-one']);
  storage.set('editMode:city', '1');
  context.applyEditModeToDom('city');
  assert.deepEqual(stationLinks.map(n => n.getAttribute('href')), [
    'edit.html?list=stations&key=paris-one', 'edit.html?list=stations&key=paris-one',
  ]);
});

test('a truncated section expands its remaining rows in place and can collapse again', () => {
  const { context, nodes, storage } = setup();
  const caption = context.document.createElement('div');
  const page = { key: 'grand-unions', name: 'Grand Unions' };
  const hits = Array.from({ length: 20 }, (_, i) => ({
    list: page.key, key: `union-${i + 1}`, been: i !== 0,
  }));
  context.Results.renderSection(caption, page, hits);
  context.Results.renderSection(caption, { key: 'loops' }, [{ list: 'loops', key: 'loop' }]);

  const toggles = nodes.filter(n => n.className === 'resultsCountToggle');
  assert.equal(toggles.length, 1);
  const [toggle] = toggles;
  const extraRows = caption.children.find(n => n.getAttribute?.('id') === toggle.getAttribute('aria-controls'));
  const sectionLink = caption.children.find(n => n.getAttribute?.('id') === page.key);
  const loopLink = caption.children.find(n => n.getAttribute?.('id') === 'loops');
  const labels = () => nodes.filter(n => n.className === 'resultsEntityLabel' && n.dataset.entityList === page.key);

  assert.equal(sectionLink.getAttribute('href'), '/grand-unions');
  assert.equal(toggle.children[0].textContent, '(20)');
  assert.equal(extraRows.hidden, true);
  assert.ok(caption.children.indexOf(extraRows) < caption.children.indexOf(loopLink));
  assert.equal(labels().length, 10);
  assert.equal(labels()[0].dataset.entityKey, 'union-2');

  context.__ANDREWZC_MAP_EDIT_CONTEXT__ = { storageKey: 'city' };
  storage.set('editMode:city', '1');
  toggle.click();
  assert.equal(extraRows.hidden, false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(labels().length, 20);
  assert.equal(labels().at(-1).getAttribute('href'), 'edit.html?list=grand-unions&key=union-1');

  toggle.click();
  assert.equal(extraRows.hidden, true);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  toggle.click();
  assert.equal(extraRows.hidden, false);
  assert.equal(labels().length, 20);
});
