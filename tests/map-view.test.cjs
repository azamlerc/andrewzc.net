const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup(href, storage = new Map(), attributes = {}) {
  const maps = [];
  const markers = [];
  const positionRequests = [];
  const timers = new Map();
  const documentEvents = new Map();
  const context = vm.createContext({
    URL, URLSearchParams,
    console: { log() {} },
    CustomEvent: class {},
    setInterval(callback, delay) {
      const timer = Symbol();
      timers.set(timer, { callback, delay });
      return timer;
    },
    clearInterval: timer => timers.delete(timer),
    navigator: {
      geolocation: {
        getCurrentPosition(resolve, reject) { positionRequests.push({ resolve, reject }); },
      },
    },
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    window: {
      location: { href },
      matchMedia: () => ({ matches: false, addEventListener() {} }),
    },
    document: {
      createElement: () => ({}),
      hidden: false,
      head: { appendChild() {} },
      getElementById: () => ({ getAttribute: key => attributes[key] ?? null }),
      dispatchEvent() {},
      addEventListener: (name, handler) => documentEvents.set(name, handler),
      removeEventListener: name => documentEvents.delete(name),
    },
    L: {
      tileLayer: () => ({}),
      markerClusterGroup: () => ({}),
      latlngGraticule: () => ({}),
      control: { layers: () => ({ addTo() {} }) },
      icon: options => options,
      marker: (point, options) => ({
        point, options,
        addTo(map) { this.map = map; markers.push(this); return this; },
        setLatLng(nextPoint) { this.point = nextPoint; },
      }),
      map: (id, options) => {
        const events = {};
        const currentMap = {
          options, events, fits: 0,
          center: { lat: Number(options.center[0]), lng: Number(options.center[1]) },
          zoom: Number(options.zoom),
          on: (name, handler) => { events[name] = handler; },
          once: (name, handler) => { events[name] = handler; },
          fitBounds() { this.fits++; this.center = { lat: 50, lng: 10 }; this.zoom = 6; },
          setView(point, zoom) { this.center = { lat: point[0], lng: point[1] }; this.zoom = zoom; },
          getCenter() { return this.center; },
          getZoom() { return this.zoom; },
        };
        maps.push(currentMap);
        return currentMap;
      },
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve('../map.js'), 'utf8'), context);
  // Marker rendering is unrelated to view persistence; retain real bounds logic.
  context.addMarkers = () => {};
  const places = { a: { location: { type: 'Point', coordinates: [5, 45] } }, b: { location: { type: 'Point', coordinates: [15, 55] } } };
  return {
    context, maps, markers, storage, timers, positionRequests,
    show: (filename = 'example') => context.showPlaces(places, filename),
    setHidden(hidden) {
      context.document.hidden = hidden;
      documentEvents.get('visibilitychange')?.();
    },
  };
}

test('page and query identities are isolated, while query order and anchors are ignored', () => {
  const { context } = setup('https://example.com/maps.html');
  const key = path => context.mapViewStorageKey(new URL(path, 'https://example.com'));
  for (const [page, param] of [
    ['page', 'id'], ['trip', 'id'], ['city', 'city'], ['country', 'code'],
    ['search', 'q'], ['recent', 'days'], ['nearby', 'lat'],
  ]) {
    assert.notEqual(key(`/${page}.html?${param}=one`), key(`/${page}.html?${param}=two`));
  }
  assert.notEqual(key('/trip.html?id=one'), key('/page.html?id=one'));
  assert.notEqual(key('/parks.html'), key('/ferries.html'));
  assert.equal(key('/parks.html'), key('/parks.html?location=true'));
  assert.equal(key('/nearby.html?lat=1&lon=2#map'), key('/nearby.html?lon=2&lat=1'));
});

test('pan and zoom survive reload without result fitting overwriting the saved view', () => {
  const href = 'https://example.com/country.html?code=BE';
  const first = setup(href, new Map(), { fit: 'results' });
  first.show();
  assert.equal(first.maps[0].fits, 1);
  first.maps[0].center = { lat: 51.2, lng: 4.4 };
  first.maps[0].zoom = 12;
  first.maps[0].events.moveend();
  const reload = setup(href, first.storage, { fit: 'results' });
  reload.show();
  assert.equal(reload.maps[0].fits, 0);
  assert.equal(reload.maps[0].center.lat, 51.2);
  assert.equal(reload.maps[0].center.lng, 4.4);
  assert.equal(reload.maps[0].zoom, 12);
  const freshTab = setup(href, new Map(), { fit: 'results' });
  freshTab.show();
  assert.equal(freshTab.maps[0].fits, 1);
});

test('normal pages retain their configured defaults until a view is saved', () => {
  const app = setup('https://example.com/parks.html', new Map(), { lat: '25', lon: '15', zoom: '2' });
  app.show();
  assert.equal(app.maps[0].center.lat, 25);
  assert.equal(app.maps[0].center.lng, 15);
  assert.equal(app.maps[0].zoom, 2);
  assert.equal(app.maps[0].fits, 0);
});

test('invalid or blocked storage falls back safely and saving failures do not interrupt interaction', () => {
  const app = setup('https://example.com/recent.html?days=30', new Map(), { fit: 'auto' });
  const key = app.context.mapViewStorageKey();
  for (const value of ['invalid JSON', '{}', '{"lat":100,"lon":0,"zoom":3}', '{"lat":0,"lon":0,"zoom":99}', '{"lat":"1","lon":0,"zoom":3}']) {
    app.storage.set(key, value);
    assert.equal(app.context.readMapView(key), null);
  }
  app.context.sessionStorage.getItem = () => { throw new Error('blocked'); };
  app.context.sessionStorage.setItem = () => { throw new Error('blocked'); };
  app.show();
  assert.equal(app.maps[0].fits, 1);
  assert.doesNotThrow(() => app.maps[0].events.moveend());
});

test('an old map continues saving to its own query after the page URL changes', () => {
  const app = setup('https://example.com/search.html?q=first');
  const firstKey = app.context.mapViewStorageKey();
  app.show();
  app.context.window.location.href = 'https://example.com/search.html?q=second';
  const secondKey = app.context.mapViewStorageKey();
  app.show();
  app.maps[0].zoom = 9;
  app.maps[0].events.moveend();
  assert.equal(JSON.parse(app.storage.get(firstKey)).zoom, 9);
  assert.equal(app.storage.has(secondKey), false);
});


test('ready map initializes routes from top-level page context', () => {
  const app = setup('https://example.com/page.html?id=any-new-page');
  const page = { key: 'any-new-page', routes: { mode: 'car' } };
  app.context.window.pageInfo = page;
  let config;
  app.context.showPageRoutes = () => { config = app.context.window.pageInfo.routes; };
  app.show();
  assert.deepEqual(config, page.routes);
});

test('location is opt-in and marks the position without changing the map view', () => {
  for (const query of ['', '?location=false', '?location=invalid']) {
    const app = setup(`https://example.com/parks.html${query}`);
    app.show();
    assert.equal(app.positionRequests.length, 0);
    assert.equal(app.timers.size, 0);
    assert.equal(app.markers.length, 0);
  }

  const app = setup('https://example.com/parks.html?location=true');
  app.show();
  const currentMap = app.maps[0];
  app.positionRequests[0].resolve({ coords: { latitude: 50.85, longitude: 4.35 } });
  assert.equal(app.markers.length, 1);
  assert.deepEqual(Array.from(app.markers[0].point), [50.85, 4.35]);
  assert.equal(app.markers[0].map, currentMap);
  assert.equal(app.markers[0].options.icon.iconUrl, 'images/pins/marker-icon-blue.png');

  const center = { lat: 42, lng: 8 };
  currentMap.center = center;
  currentMap.zoom = 10;
  const [timer] = app.timers.values();
  assert.equal(timer.delay, 15000);
  timer.callback();
  timer.callback();
  assert.equal(app.positionRequests.length, 2);
  app.positionRequests[1].resolve({ coords: { latitude: 51, longitude: 5 } });
  assert.equal(app.markers.length, 1);
  assert.deepEqual(Array.from(app.markers[0].point), [51, 5]);
  assert.equal(currentMap.center, center);
  assert.equal(currentMap.zoom, 10);
});

test('Nearby with explicit search coordinates keeps its pin fixed', () => {
  const app = setup('https://example.com/nearby.html?lat=0&lon=0&location=true');
  const mapOrigin = [0, 0];
  app.context.window.pageInfo = { mapOrigin, trackMapLocation: false };
  app.show('nearby');
  assert.equal(app.positionRequests.length, 0);
  assert.equal(app.timers.size, 0);
  assert.equal(app.markers.length, 1);
  assert.equal(app.markers[0].point, mapOrigin);
  assert.equal(app.markers[0].options.title, 'Nearby search location');
});

test('Nearby refreshes its current location only while visible', () => {
  const app = setup('https://example.com/nearby.html');
  const mapOrigin = [49, 3];
  app.context.window.pageInfo = { mapOrigin, trackMapLocation: true };
  app.show('nearby');
  const marker = app.markers[0];
  assert.equal(marker.point, mapOrigin);
  assert.equal(app.positionRequests.length, 0);

  const [timer] = app.timers.values();
  assert.equal(timer.delay, 15000);
  timer.callback();
  app.setHidden(true);
  assert.equal(app.timers.size, 0);
  app.positionRequests[0].resolve({ coords: { latitude: 50, longitude: 4 } });
  assert.equal(marker.point, mapOrigin);

  app.setHidden(false);
  assert.equal(app.timers.size, 1);
  assert.equal(app.positionRequests.length, 2);
  app.positionRequests[1].resolve({ coords: { latitude: 51, longitude: 5 } });
  assert.deepEqual(Array.from(marker.point), [51, 5]);
  assert.equal(app.markers.length, 1);
  app.maps[0].events.unload();
  app.setHidden(true);
  app.setHidden(false);
  assert.equal(app.timers.size, 0);
  assert.equal(app.positionRequests.length, 2);
});

test('a transient location error retries and a permission denial stops polling', () => {
  const app = setup('https://example.com/parks.html?location=true');
  app.show();
  app.positionRequests[0].reject({ code: 3, PERMISSION_DENIED: 1 });
  const [timer] = app.timers.values();
  timer.callback();
  assert.equal(app.positionRequests.length, 2);
  app.positionRequests[1].reject({ code: 1, PERMISSION_DENIED: 1 });
  assert.equal(app.timers.size, 0);
  app.setHidden(true);
  app.setHidden(false);
  assert.equal(app.positionRequests.length, 2);
});
