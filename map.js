let iconIndex = 0;

function isNear(place) {
  const hasAsteriskBadge = Array.isArray(place?.badges) && place.badges.includes("*");
  return hasAsteriskBadge || place.distance || (place.info && place.info.endsWith("%"));
}

addStylesheets([
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css",
  "https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css"
]);

(function ensureMapEditStyle() {
  if (document.getElementById("map-edit-style")) return;
  const style = document.createElement("style");
  style.id = "map-edit-style";
  style.textContent = `
    .mapBeenToggleWrap { display: none; align-items: center; margin-right: 6px; vertical-align: middle; }
    body.edit-mode .mapBeenToggleWrap { display: inline-flex; }
    .mapBeenToggle { width: 18px; height: 18px; accent-color: #228b22; cursor: pointer; }
  `;
  document.head.appendChild(style);
})();

// Convert an array of place entities into the object shape this file expects.
// Entity keys are unique within a list, not across the whole database, so use
// the canonical list/key pair when combining entities from multiple lists.
function placesArrayToObject(arr) {
  const out = {};
  (arr || []).forEach(p => {
    if (!p) return;
    const key = p.key || simplify(p.name || "");
    if (!key) return;
    const list = String(p.list || "").trim();
    const objectKey = list ? `${list}/${key}` : key;
    out[objectKey] = p;
  });
  return out;
}

// GeoJSON stores longitude first; Leaflet expects latitude first.
function getLatLong(place) {
  const location = place?.location;
  if (location?.type !== "Point" || !Array.isArray(location.coordinates)
      || location.coordinates.length !== 2) return null;
  const [lon, lat] = location.coordinates;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)
      || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [lat, lon];
}

function getPlacesBounds(places) {
  const bounds = [];
  for (const key in places) {
    const latLong = getLatLong(places[key]);
    if (latLong) bounds.push(latLong);
  }
  return bounds;
}

// Try to reuse places data already loaded by the page renderer.
// Supported globals:
// - window.__ANDREWZC_PLACES__  (object map or array)
// - window.__ANDREWZC_PAGE_DATA__ (API payload like {"--info--":..., entities:[...]})
// - window.places (legacy)
function getPlacesFromGlobals(filename) {
  const g = window.__ANDREWZC_PLACES__ ?? window.places;
  if (g) {
    if (Array.isArray(g)) return placesArrayToObject(g);
    if (typeof g === "object") return g;
  }

  const pageData = window.__ANDREWZC_PAGE_DATA__;
  if (pageData && Array.isArray(pageData.entities)) {
    return placesArrayToObject(pageData.entities);
  }

  // Some renderers might stash per-page data in a map.
  const pagesMap = window.__ANDREWZC_PAGES__;
  if (pagesMap && pagesMap[filename] && Array.isArray(pagesMap[filename].entities)) {
    return placesArrayToObject(pagesMap[filename].entities);
  }

  return null;
}

async function loadPlaces(filename) {
  const fromGlobals = getPlacesFromGlobals(filename);
  if (fromGlobals) return fromGlobals;

  // Standalone maps use the same canonical entity data as dynamic pages.
  const res = await fetch(`https://api.andrewzc.net/pages/${encodeURIComponent(filename)}/entities`);
  if (!res.ok) {
    throw new Error(`Failed to load map entities for ${filename} (${res.status})`);
  }

  const json = await res.json();
  window.pageInfo ||= json["--info--"];
  return placesArrayToObject(json.entities || []);
}

// Route context belongs to the page, independently of Leaflet view settings.
let pageRoutesPromise;
async function showPageRoutes(info = window.pageInfo) {
  const config = info?.routes;
  if (config == null || config === false) return;
  try {
    if (typeof config !== "object" || Array.isArray(config)) {
      throw new Error("Page routes must be an object or false");
    }
    const filter = {};
    for (const key of Object.keys(config)) {
      if (key === "style") continue;
      if (!["mode", "trip", "country"].includes(key)
          || typeof config[key] !== "string" || !config[key].trim()) {
        throw new Error("Invalid page route filter: " + key);
      }
      filter[key] = config[key].trim();
    }
    if (!window.MapRoutes) {
      pageRoutesPromise ||= loadScript("map-routes.js").catch(error => {
        pageRoutesPromise = null;
        throw error;
      });
      await pageRoutesPromise;
    }
    window.MapRoutes.showWhenReady(filter, config.style || {});
  } catch (error) {
    console.error("Could not initialize page routes", error);
  }
}

loadScripts([
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
  "https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js",
  "https://unpkg.com/leaflet-graticule@0.0.1/Leaflet.Graticule.js"
]).then(async () => {
  const filename = getFilename();

  try {
    const places = await loadPlaces(filename);
    showPlaces(places, filename);
  } catch (error) {
    console.error(`Error loading ${filename}:`, error);
  }
});

const markerLayers = [
    {
        key: "been",
        name: "Been",
        filter: p => p.been == true,
        tag: "markerBeen"
    },
    {
        key: "near",
        name: "Near",
        filter: p => p.been == false && isNear(p),
        tag: "markerNear"
    },
    {
        key: "todo",
        name: "Todo",
        filter: p => p.been == false && !isNear(p),
        tag: "markerTodo"
    }
];

let map;

function mapViewStorageKey(url = new URL(window.location.href)) {
  // Include query parameters: results pages share a pathname but show different
  // trips, cities, countries, searches, date ranges, or nearby coordinates.
  const params = new URLSearchParams(url.search);
  params.delete("location");
  params.sort();
  const query = params.toString();
  return `mapView:v1:${url.pathname}${query ? `?${query}` : ""}`;
}

function readMapView(storageKey) {
  try {
    const view = JSON.parse(sessionStorage.getItem(storageKey));
    if (!view || ![view.lat, view.lon, view.zoom].every(Number.isFinite)) return null;
    if (Math.abs(view.lat) > 90 || view.zoom < 0 || view.zoom > 19) return null;
    return view;
  } catch {
    // Storage can be blocked, or contain an invalid value. Keep the defaults.
    return null;
  }
}

function rememberMapView(currentMap, storageKey) {
  currentMap.on('moveend', () => {
    const center = currentMap.getCenter();
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({
        lat: center.lat,
        lon: center.lng,
        zoom: currentMap.getZoom(),
      }));
    } catch {
      // A storage failure must not interfere with map interaction.
    }
  });
}

function parseBooleanQueryValue(value) {
  if (value == null) return null;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return null;
}

function showPlaces(places, filename) {
    let element = document.getElementById('map');
    const url = new URL(window.location.href);
    const viewStorageKey = mapViewStorageKey(url);
    const savedView = readMapView(viewStorageKey);
    let lat = element.getAttribute('lat') || 37;
    let lon = element.getAttribute('lon') || -40;
    let zoom = element.getAttribute('zoom') || 3;
    let fitMode = element.getAttribute('fit') || "";
    iconIndex = Number(element.getAttribute('icon')) || 0;
  const clusterOverride = parseBooleanQueryValue(url.searchParams.get("cluster"));
  const linesOverride = parseBooleanQueryValue(url.searchParams.get("lines"));
  let cluster = clusterOverride ?? ((element.getAttribute('cluster') || "true") == "true");
  let lines = linesOverride ?? ((element.getAttribute('lines') || "false") == "true");
    let maxClusterRadius = 60;
  let disableClusteringAtZoom = element.getAttribute('clusterLevel') || 8;
  let overrideClick = false;

    markerLayers.forEach(markerLayer => {
        markerLayer.group = !cluster ? L.layerGroup() : L.markerClusterGroup({
        maxClusterRadius,
        disableClusteringAtZoom,
        iconCreateFunction: function (cluster) {
          return createClusterIcon(cluster, markerLayer.key);
        }
      });
    });
  
  const darkTiles = L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_3jh3_1_9faaa58de57c1b253ba542f0',
    {subdomains: 'abcd', maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors & CartoDB'}
  );
  const lightTiles = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
  );
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTiles = prefersDark ? darkTiles : lightTiles;

    map = L.map('map', {center: savedView ? [savedView.lat, savedView.lon] : [lat, lon], zoom: savedView ? savedView.zoom : zoom, scrollWheelZoom: false, zoomSnap: 1, wheelDebounceTime: 150, wheelPxPerZoomLevel: 2000, layers: [initialTiles, ...(markerLayers.map(l => l.group))]});
    const baseLayers = { 'OpenStreetMap': initialTiles };
  const graticule = L.latlngGraticule({
    showLabel: false,
    color: 'blue',
    weight: 0.5,
    opacity: 0.6,
    zoomInterval: [
      {start: 2, end: 3, interval: 30},
      {start: 4, end: 4, interval: 10},
      {start: 5, end: 10, interval: 1}
    ]
  });
  map.once('mousedown touchstart', () => map.scrollWheelZoom.enable());
  
  if (lines) graticule.addTo(map);
    let overlays = { };
    markerLayers.forEach(layer => {
        overlays[layer.name] = layer.group;
    });
    overlays["Gridlines"] = graticule;
    const layerControl = L.control.layers(null, overlays).addTo(map);
  
  markerLayers.forEach(layer => {
        addMarkers(map, layer.group, places, layer.filter, layer.tag, filename);
    });
  const origin = window.pageInfo?.mapOrigin;
  const trackLocation = window.pageInfo?.trackMapLocation ??
    (parseBooleanQueryValue(url.searchParams.get("location")) === true);
  const marker = origin
    ? addLocationMarker(map, origin, trackLocation ? "Current location" : "Nearby search location")
    : null;
  if (trackLocation) trackLocationMarker(map, marker);
  window.__ANDREWZC_MAP_MARKER_LAYERS__ = markerLayers;

  if (!savedView && (fitMode === "results" || fitMode === "auto")) {
    const points = getPlacesBounds(places);
    if (points.length > 1) {
      map.fitBounds(points, { padding: [30, 30] });
    } else if (points.length === 1) {
      map.setView(points[0], Math.max(Number(zoom) || 3, 10));
    }
  }
  rememberMapView(map, viewStorageKey);
  
  if (filename == "route-20") {
  
        markerLayers.forEach(layer => {
            map.removeLayer(layer.group);
            
        map.on('zoomend', () => {
          if (map.getZoom() >= 8) {
            map.addLayer(layer.group);
          } else {
            map.removeLayer(layer.group);
          }
        });
        });
  }
  
  if (overrideClick) {
    been.on('clusterclick', function (a) {
      const currentZoom = map.getZoom();
      map.setView(a.latlng, currentZoom + 1);
    });

    todo.on('clusterclick', function (a) {
      const currentZoom = map.getZoom();
      map.setView(a.latlng, currentZoom  + 1);
    });
  }
  
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
    const isDark = e.matches;
    if (isDark) {
      map.removeLayer(lightTiles);
      map.addLayer(darkTiles);
    } else {
      map.removeLayer(darkTiles);
      map.addLayer(lightTiles);
    }
  });
        
  // Let optional map features initialize even when their scripts arrive later.
  window.__ANDREWZC_MAP_CONTEXT__ = { map, places };
  var event = new CustomEvent('mapReady', { detail: window.__ANDREWZC_MAP_CONTEXT__ });
  document.dispatchEvent(event);
  void showPageRoutes();
  console.log('Map ready');
}

function addLocationMarker(currentMap, point, label = 'Current location') {
  return L.marker(point, {
    icon: L.icon({
      iconUrl: 'images/pins/marker-icon-blue.png',
      iconRetinaUrl: 'images/pins/marker-icon-2x-blue.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
    }),
    title: label,
    alt: label,
    zIndexOffset: 1000,
  }).addTo(currentMap);
}

function trackLocationMarker(currentMap, marker) {
  const geolocation = navigator.geolocation;
  if (!geolocation) return;

  let timer;
  let requestPending = false;

  function refreshLocation() {
    if (document.hidden || requestPending) return;
    requestPending = true;
    geolocation.getCurrentPosition(({ coords }) => {
      requestPending = false;
      if (document.hidden || timer === undefined) return;
      const point = [coords.latitude, coords.longitude];
      if (marker) marker.setLatLng(point);
      else marker = addLocationMarker(currentMap, point);
    }, error => {
      requestPending = false;
      if (error.code === error.PERMISSION_DENIED) stopTracking();
    }, { timeout: 10000 });
  }

  function startPolling(refreshNow) {
    if (document.hidden) return;
    timer = setInterval(refreshLocation, 15000);
    if (refreshNow) refreshLocation();
  }

  function stopPolling() {
    clearInterval(timer);
    timer = undefined;
  }

  function onVisibilityChange() {
    stopPolling();
    startPolling(true);
  }

  function stopTracking() {
    stopPolling();
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }

  document.addEventListener('visibilitychange', onVisibilityChange);
  currentMap.once('unload', stopTracking);
  startPolling(!marker);
}

function createClusterIcon(cluster, type) {
  const count = cluster.getChildCount();

  let className = 'marker-cluster';
  if (type === 'been') className += ' marker-cluster-been';
  if (type === 'near') className += ' marker-cluster-near';
  if (type === 'todo') className += ' marker-cluster-todo';

  return L.divIcon({
    html: `<div><span>${count}</span></div>`,
    className: className,
    iconSize: L.point(40, 40)
  });
}

function addMarkers(map, layer, places, test, tag, filename) {
    for (let key in places) {
      let place = places[key];
      const latLong = getLatLong(place);
      if (latLong) {
        if (!place.hide) {
          let marker = addEmojiMarker(map, place, test, tag, filename);
          if (marker) marker.addTo(layer);
        }
      } else {
        console.log(`No coordinates: ${place.name}`);
      }
  }
}

function mapPopupEditContext() {
  const configured = window.__ANDREWZC_MAP_EDIT_CONTEXT__;
  const storageKey = String(configured?.storageKey || window.pageInfo?.key || "").trim();
  if (!storageKey) return null;

  return {
    storageKey,
    editList: String(configured?.editList || window.pageInfo?.propertyOf || window.pageInfo?.key || "").trim(),
    // Maps without an explicit page.html context are result maps, whose
    // markers should always edit their source entity.
    useEntityList: configured?.useEntityList !== false,
  };
}

function mapPopupEditHref(list, key) {
  return `edit.html?list=${encodeURIComponent(list)}&key=${encodeURIComponent(key)}`;
}

function isMapPopupEditMode(context) {
  return !!context && sessionStorage.getItem(`editMode:${context.storageKey}`) === "1";
}

function mapPopupEditList(context, entityList) {
  return context?.useEntityList ? entityList : (context?.editList || entityList);
}

function findMapPlace(list, key) {
  const places = window.places;
  if (!Array.isArray(places)) return null;
  const context = mapPopupEditContext();
  return places.find((entry) => String(entry?.key || "") === String(key)
    && (String(entry?.list || "") === String(list)
      || mapPopupEditList(context, String(entry?.list || "")) === String(list))) || null;
}

function mapPopupEntityLink(place) {
  const context = mapPopupEditContext();
  const key = String(place?.key || simplifyForReference(place?.name)).trim();
  const entityList = String(place?.list || "").trim();
  const list = mapPopupEditList(context, entityList);
  const viewHref = String(place?.link || "#");
  const editMode = isMapPopupEditMode(context) && key && list;
  const href = editMode ? mapPopupEditHref(list, key) : viewHref;
  const target = editMode ? "" : ' target="_blank"';

  return `<a class="mapEntityLink" href="${escapeAttr(href)}"${target}`
    + ` data-entity-key="${escapeAttr(key)}"`
    + ` data-entity-list="${escapeAttr(entityList)}"`
    + ` data-view-href="${escapeAttr(viewHref)}">${escapeHtml(place?.name || "")}</a>`;
}

function mapPopupBeenToggle(place) {
  const context = mapPopupEditContext();
  const key = String(place?.key || simplifyForReference(place?.name)).trim();
  const entityList = String(place?.list || "").trim();
  const list = mapPopupEditList(context, entityList);
  if (!key || !list) return "";

  return `<span class="mapBeenToggleWrap">`
    + `<input class="mapBeenToggle" type="checkbox"`
    + ` data-entity-key="${escapeAttr(key)}" data-entity-list="${escapeAttr(list)}"`
    + ` aria-label="Mark ${escapeAttr(place?.name || key)} as been"`
    + `${place?.been === true ? " checked" : ""}></span>`;
}

function mapTodayDate() {
  const now = new Date();
  const pad = value => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

async function setMapEntityBeen(list, key, been, existingDateVisited = "") {
  if (window.Results?.setEntityBeen) {
    return window.Results.setEntityBeen(list, key, been, existingDateVisited);
  }

  const patch = { been: !!been };
  if (been && !String(existingDateVisited || "").trim()) patch.dateVisited = mapTodayDate();
  const base = (new URL(window.location.href).searchParams.get("api") || "https://api.andrewzc.net").replace(/\/+$/, "");
  const res = await fetch(`${base}/entities/${encodeURIComponent(list)}/${encodeURIComponent(key)}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Accept": "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json().catch(() => null);
}

function updateMapPopupEntityLinks(root = document) {
  const context = mapPopupEditContext();
  const editMode = isMapPopupEditMode(context);
  const links = root?.querySelectorAll?.("a.mapEntityLink[data-entity-key][data-entity-list]") || [];

  links.forEach((link) => {
    const key = link.dataset.entityKey || "";
    const list = mapPopupEditList(context, link.dataset.entityList || "");
    if (editMode && key && list) {
      link.href = mapPopupEditHref(list, key);
      link.removeAttribute("target");
    } else {
      link.href = link.dataset.viewHref || "#";
      link.target = "_blank";
    }
  });
}

// Popup contents are generated before the Edit toggle can be changed. Resolve the
// destination at click time too, so an already-open popup cannot use a stale link.
document.addEventListener("click", (event) => {
  const link = event.target?.closest?.("a.mapEntityLink[data-entity-key][data-entity-list]");
  if (!link) return;

  const context = mapPopupEditContext();
  if (!isMapPopupEditMode(context)) return;

  const key = link.dataset.entityKey || "";
  const list = mapPopupEditList(context, link.dataset.entityList || "");
  if (!key || !list) return;

  event.preventDefault();
  window.location.href = mapPopupEditHref(list, key);
});

document.addEventListener("change", async (event) => {
  const toggle = event.target?.closest?.("input.mapBeenToggle");
  if (!toggle) return;

  const list = toggle.dataset.entityList || "";
  const key = toggle.dataset.entityKey || "";
  if (!list || !key) return;

  const place = findMapPlace(list, key);
  const previousBeen = place?.been === true;
  const previousDateVisited = place?.dateVisited || "";
  const nextBeen = toggle.checked;

  if (place) place.been = nextBeen;
  document.dispatchEvent(new CustomEvent("entityBeenChanged", {
    detail: { list, key, been: nextBeen },
  }));

  try {
    const updated = await setMapEntityBeen(list, key, nextBeen, previousDateVisited);
    if (place && updated?.dateVisited) place.dateVisited = updated.dateVisited;
  } catch (err) {
    toggle.checked = previousBeen;
    if (place) {
      place.been = previousBeen;
      place.dateVisited = previousDateVisited;
    }
    document.dispatchEvent(new CustomEvent("entityBeenChanged", {
      detail: { list, key, been: previousBeen },
    }));
    console.error("Could not update map pin been state", err);
  }
});

function addMarker(map, place, test, tag) {
    if (test(place)) {
        let latLong = getLatLong(place);
        if (latLong && latLong.length == 2) {
            let text = mapPopupBeenToggle(place);
            if (place.icons) text += place.icons.join(' ') + ' ';
            text += mapPopupEntityLink(place);
            if (place.prefix) text = place.prefix + "<br>" + text;
            if (place.reference) text += "<br>" + place.reference;
            if (place.info) text += "<br>" + place.info;
            let marker = L.marker(latLong, {
                opacity: place.strike ? 0.5 : 1
            }).addTo(map).bindPopup(text);
            marker.on("popupopen", (event) => {
              updateMapPopupEntityLinks(event.popup?.getElement?.());
            });
            marker._icon.classList.add(tag);
            if (place.strike) marker._icon.classList.add("markerStrike");
            return marker;
        } else {
            console.log(`Invalid coordinates: ${place.name}, ${JSON.stringify(place.location)}`);
        }
    }
}

function addEmojiMarker(map, place, test, tag, filename) {
    if (test(place)) {
        let latLong = getLatLong(place);
        if (latLong && latLong.length === 2) {
            let text = mapPopupBeenToggle(place);
            if (place.icons) text += place.icons.join(' ') + ' ';
            text += mapPopupEntityLink(place);
            if (place.prefix) text = place.prefix + "<br>" + text;
            if (place.images) text = `<img src="https://images.andrewzc.net/${place.list}/tn/${place.images[0]}" width="120" style="float: left; margin: 0px 10px 10px 0px;">` + ' ' + text;
            if (place.reference) text += "<br>" + place.reference;
            if (place.info) text += "<br>" + place.info;
            if (place.caption) {
              const challenge = challengeGlyph(place.challenge);
              text += '<br><div class="mapcap">' + renderRichTextHtml(firstSentence(place.caption)) + (challenge ? ` ${challenge}` : "") + "</div>";
            }
      if (place.images) text = `<div class="imagepopup">${text}</div>`;
      
            const usePageIcons = window.pageInfo && window.pageInfo.usePageIconsOnMap === true;
            let emoji = usePageIcons
              ? (place.pageIcon || "")
              : ((place.icons && place.icons.length > iconIndex) ? place.icons[iconIndex] : "");

            let marker = L.marker(latLong, {
                opacity: place.strike ? 0.5 : 1,
                icon: L.divIcon({
                    className: `emoji-pin ${tag} ${place.strike ? 'markerStrike' : ''}`,
                    html: `<div class="pin-emoji ${tag}">${emoji}</div>`,
                    iconSize: [25, 41], // Size of default Leaflet pin
                    iconAnchor: [12, 41], // Bottom center point
                    popupAnchor: [0, -30]
                })
            })
      
      marker.bindPopup(text);
      marker.on("popupopen", (event) => {
        updateMapPopupEntityLinks(event.popup?.getElement?.());
        resolveInternalPageLinks(event.popup?.getElement?.()).catch(console.error);
      });
            return marker;
        } else {
            console.log(`Invalid coordinates: ${place.name}, ${JSON.stringify(place.location)}`);
        }
    }
}

// Results pages can change an entity's visited state without leaving the page.
// Move its marker between the visited/to-do layers so the pin color is current.
document.addEventListener("entityBeenChanged", (event) => {
  const change = event.detail || {};
  const places = window.places;
  if (!Array.isArray(places) || !change.list || !change.key) return;

  const place = findMapPlace(change.list, change.key);
  if (!place) return;

  place.been = !!change.been;
  if (!Array.isArray(window.__ANDREWZC_MAP_MARKER_LAYERS__)) return;

  for (const layer of window.__ANDREWZC_MAP_MARKER_LAYERS__) {
    layer.group.clearLayers();
    addMarkers(map, layer.group, places, layer.filter, layer.tag, "results");
  }
});

function firstSentence(text) {
  // Ignore non-text API values so a malformed caption cannot abort marker rendering.
  if (typeof text !== "string" || !text) return "";
  // split on ". " but keep the period on the first part
  const match = text.match(/(.*?[.!?])(\s|$)/);
  return match ? match[1] : text;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[ch]));
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function simplifyForReference(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/ /g, "-")
    .replace(/’/g, "")
    .replace(/\./g, "")
    .replace(/,/g, "")
    .replace(/\*/g, "")
    .replace(/"/g, "")
    .replace(/</g, "")
    .replace(/>/g, "")
    .replace(/\(/g, "")
    .replace(/\)/g, "")
    .replace(/\//g, "-")
    .replace(/&/g, "-")
    .replace(/–/g, "-")
    .replace(/—/g, "-")
    .replace(/---/g, "-")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/the-/, "");
}

function renderRichTextHtml(value) {
  return String(value ?? "")
    .replace(/\[\[([^[\]]+)\]\]/g, (_, rawKey) => {
      const key = String(rawKey || "").trim();
      if (!key) return _;
      return `<a href="./${escapeAttr(key)}" class="dark internalPageLink" data-page-key="${escapeAttr(key)}">${escapeHtml(key)}</a>`;
    })
    .replace(/(^|[^\[])\[([^\]]+)\]\(([^)\s]+)\)/g, (_, prefix, label, href) => {
      const display = String(label || "").trim();
      const url = String(href || "").trim();
      if (!display || !url) return _;
      return `${prefix}<a href="${escapeAttr(url)}" class="dark">${escapeHtml(display)}</a>`;
    });
}

async function fetchPageInfo(pageId) {
  const base = (new URL(window.location.href).searchParams.get("api") || "https://api.andrewzc.net").replace(/\/+$/, "");
  const url = `${base}/pages/${encodeURIComponent(pageId)}`;
  const res = await fetch(url, { headers: { "Accept": "application/json" } });
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
  return await res.json();
}

async function getPageDisplayName(pageKey) {
  const key = String(pageKey || "").trim();
  if (!key) return "";
  const pageNameCache = window.__pageNameCache || (window.__pageNameCache = new Map());
  if (!pageNameCache.has(key)) {
    pageNameCache.set(key, fetchPageInfo(key)
      .then(info => String(info?.name || key))
      .catch(() => key));
  }
  return await pageNameCache.get(key);
}

async function resolveInternalPageLinks(root) {
  const links = [...(root?.querySelectorAll?.("a.internalPageLink[data-page-key]") || [])];
  await Promise.all(links.map(async (link) => {
    const key = link.dataset.pageKey || "";
    if (!key) return;
    link.textContent = await getPageDisplayName(key);
  }));
}

function challengeGlyph(challenge) {
  if (challenge == null) return "";
  const CIRCLED = ["\u24EA", "\u2460", "\u2461", "\u2462", "\u2463", "\u2464", "\u2465"];
  return CIRCLED[Math.min(Math.max(Math.round(challenge), 0), 6)] ?? "";
}

function refreshMap(places) {
    markerLayers.forEach(layer => {
        layer.group.clearLayers();
        addMarkers(map, layer.group, places, layer.filter, layer.tag);
    });
}

function loadScripts(urls) {
  return urls.reduce(
    (p, url) => p.then(() => loadScript(url)),
    Promise.resolve()
  );
}

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = false;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Failed to load script: ${url}`));
    document.head.appendChild(script);
  });
}

function addStylesheets(urls) {
  urls.forEach(url => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    document.head.appendChild(link);
  });
}

function getFilename() {
  if (window.pageInfo && window.pageInfo.key) return window.pageInfo.key;
  return window.location.pathname.split('/').pop().split('.')[0];
}

function convertToDecimal(coord) {
  const regex = /(\d{1,3})°(\d{1,2})′(\d{1,2}(?:\.\d+)?)″([NSWE])|(\d{1,3})°(\d{1,2}(?:\.\d+)?)′([NSWE])|(\d{1,3})°([NSWE])|([+-]?\d*\.?\d+)(°?\s?)([NSWE]?)/;

  const match = coord.match(regex);

  if (!match) {
    throw new Error("Invalid coordinate format: " + coord);
  }

  let decimalDegrees = 0;
  let degrees = 0, minutes = 0, seconds = 0, direction;

  if (match[1] && match[2] && match[3]) {
    degrees = parseInt(match[1], 10);
    minutes = parseInt(match[2], 10);
    seconds = parseFloat(match[3]);
    direction = match[4];
  } else if (match[5] && match[6]) {
    degrees = parseInt(match[5], 10);
    minutes = parseFloat(match[6]);
    direction = match[7];
  } else if (match[8]) {
    degrees = parseInt(match[8], 10);
    direction = match[9];
  } else if (match[10]) {
    decimalDegrees = parseFloat(match[10]);

    if (match[12]) {
      direction = match[12];
      if (direction === 'W' || direction === 'S') {
        decimalDegrees = -decimalDegrees;
      }
    }

    return decimalDegrees;
  }

  decimalDegrees = degrees + (minutes / 60) + (seconds / 3600);

  if (direction === 'S' || direction === 'W') {
    decimalDegrees = -decimalDegrees;
  }

  return decimalDegrees;
}

function simplify(value) {
  return value
    .toLowerCase()
    .replace(/ /g, "-")
    .replace(/’/g, "")
    .replace(/\./g, "")
    .replace(/,/g, "")
    .replace(/\*/g, "")
    .replace(/"/g, "")
    .replace(/</g, "")
    .replace(/>/g, "")
    .replace(/\(/g, "")
    .replace(/\)/g, "")
    .replace(/\//g, "-")
    .replace(/&/g, "-")
    .replace(/–/g, "-")
    .replace(/—/g, "-")
    .replace(/---/g, "-")
    .normalize("NFD") // decompose accents/diacritics
    .replace(/[\u0300-\u036f]/g, "") // remove diacritical marks
    .replace(/the-/, "");
}
