// Shared database-backed route layer for airport, trip, and transit maps.
(function () {
  if (window.MapRoutes) return;
  let selection = null;
  let styleDefaults = {};
  let geodesicPromise;
  const rendered = new WeakMap();

  function style(route, defaults = {}) {
    const appearance = { ...defaults, ...(route.style || {}) };
    const defaultDash = route.path && Object.hasOwn(route.path, "dashArray")
      ? route.path.dashArray : null;
    return {
      color: appearance.color || route.color || (route.been === true ? "#228b22" : "#dc2626"),
      weight: Number.isFinite(appearance.weight) && appearance.weight > 0 ? appearance.weight : 2.5,
      opacity: 0.8,
      dashArray: appearance.lineType === "solid" ? null
        : appearance.lineType === "dashed" ? "14,10"
        : appearance.lineType === "dotted" ? "1,8" : defaultDash,
      lineCap: "round",
    };
  }

  function geometryPoints({ type, coordinates }) {
    if (!Array.isArray(coordinates) || !["LineString", "MultiLineString"].includes(type)) return null;
    const lines = type === "LineString" ? [coordinates] : coordinates;
    if (!lines.length || lines.some(line => !Array.isArray(line) || line.length < 2)) return null;
    const points = lines.map(line => line.map(position => getLatLong({
      location: { type: "Point", coordinates: position },
    })));
    if (points.some(line => line.some(point => !point))) return null;
    return type === "LineString" ? points[0] : points;
  }

  async function draw(map, { routes = [], entities = [] }, defaults = {}) {
    const byRef = new Map(entities.map(entity => [JSON.stringify([entity.list, entity.key]), entity]));
    const layer = L.layerGroup().addTo(map);
    let geodesicAvailable = true;
    if (routes.some(route => !route.geometry && route.path?.kind === "great-circle")) {
      try {
        geodesicPromise ||= loadScript("https://unpkg.com/leaflet.geodesic@2.7.2/dist/leaflet.geodesic.umd.min.js");
        await geodesicPromise;
      } catch (err) {
        geodesicAvailable = false;
        console.error("Could not load great-circle renderer", err);
      }
    }
    for (const route of routes) {
      const hasGeometry = route.geometry != null;
      const stops = Array.isArray(route.stops) ? route.stops : [];
      const points = hasGeometry ? geometryPoints(route.geometry) :
        stops.map(stop => getLatLong(byRef.get(JSON.stringify([stop?.list, stop?.key])) || stop));
      if (hasGeometry ? !points : points.length < 2 || points.some(point => !point)) {
        console.warn("Route has invalid or missing coordinates:", route.key);
        continue;
      }
      const greatCircle = !hasGeometry && route.path?.kind === "great-circle";
      if (greatCircle && !geodesicAvailable) continue;
      if (!hasGeometry && route.path?.kind && !["straight", "great-circle"].includes(route.path.kind)) {
        console.warn("Unsupported route path:", route.key, route.path.kind);
        continue;
      }
      const line = greatCircle
        ? L.geodesic([points], { ...style(route, defaults), wrap: true, steps: 4 })
        : L.polyline(points, style(route, defaults));
      const label = document.createElement("span");
      const status = route.mode === "river" ? (route.been ? "Visited" : "Unvisited")
        : (route.been ? "Travelled" : "Planned");
      label.textContent = `${route.name || route.key}${typeof route.been === "boolean" ? ` · ${status}` : ""}`;
      line.bindTooltip(label).addTo(layer);
    }
    return layer;
  }

  async function show(context) {
    if (!selection || !context?.map) return;
    const query = new URLSearchParams(selection).toString();
    if (rendered.get(context.map) === query) return;
    rendered.set(context.map, query);
    try {
      const base = (new URL(location.href).searchParams.get("api") || "https://api.andrewzc.net").replace(/\/+$/, "");
      const response = await fetch(`${base}/routes?${query}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Routes request failed (${response.status})`);
      await draw(context.map, await response.json(), styleDefaults);
    } catch (err) {
      rendered.delete(context.map);
      console.error("Could not display map routes", err);
      const notice = document.createElement("div");
      notice.className = "small";
      notice.textContent = "Routes could not be loaded. Refresh to try again.";
      context.map.getContainer().after(notice);
    }
  }

  window.MapRoutes = {
    style, draw,
    showWhenReady(filter, defaults = {}) {
      selection = filter;
      styleDefaults = defaults;
      void show(window.__ANDREWZC_MAP_CONTEXT__);
    },
  };
  document.addEventListener("mapReady", event => { void show(event.detail); });
})();
