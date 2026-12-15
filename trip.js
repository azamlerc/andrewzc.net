(function ensureTripHeaderStyle() {
  if (document.getElementById("trip-header-style")) return;
  const style = document.createElement("style");
  style.id = "trip-header-style";
  style.textContent = `
    .tripDates {
      margin: 0 0 14px;
    }

    .tripHeader {
      margin: 6px 0 14px;
      line-height: 1.1;
    }

    .tripHeader > :first-child {
      margin-top: 0;
    }

    .tripHeader > :last-child {
      margin-bottom: 0;
    }
  `;
  document.head.appendChild(style);
})();

function tripDateLabel(page) {
  function parseDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? date : null;
  }

  const start = parseDate(page?.startDate);
  const end = parseDate(page?.endDate);
  if ((!start && !end) || (start && end && start > end)) return "";

  const format = new Intl.DateTimeFormat(undefined, {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
  if (!start) return `Ends ${format.format(end)}`;
  if (!end) return `Starts ${format.format(start)}`;
  return format.formatRange(start, end);
}

(async function main() {
  const params   = new URLSearchParams(location.search);
  const tripKey  = (params.get("id") || params.get("trip") || params.get("key") || "").trim();

  const headlineEl = document.getElementById("headline");
  const captionEl  = document.getElementById("caption");

  if (!tripKey) {
    document.title         = "Missing trip";
    headlineEl.textContent = "Missing trip";
    captionEl.textContent  = "Use ?id=europe-2022";
    return;
  }

  try {
    // The trip endpoint resolves the page's include/exclude criteria, then merges
    // explicit trip tags. Use that same final set for both sections and the map.
    const { pages, data } = await Results.fetchPagesAndData(
      `${Results.API_BASE}/trips/${encodeURIComponent(tripKey)}`
    );

    const page     = data.page || null;
    const entities = Results.withPageIcons(data.entities || [], pages);

    const tripName = page?.name || UI.titleCase(tripKey.replace(/-/g, " "));
    const tripIcon = page?.icon || page?.emoji || "";
    const tripMap  = page?.map && typeof page.map === "object" ? page.map : null;

    document.title         = `${tripIcon ? `${tripIcon} ` : ""}${tripName}`;
    headlineEl.textContent = document.title;

    const dates = tripDateLabel(page);
    if (dates) captionEl.appendChild(UI.el("p", { className: "tripDates" }, dates));

    // Expose for map.js
    window.places   = entities;
    window.pageInfo = {
      ...page,
      routes: page?.routes === undefined ? { trip: tripKey } : page.routes,
      usePageIconsOnMap: true,
    };

    if (tripMap?.lat != null && tripMap?.lon != null && tripMap?.zoom != null) {
      const fields = ["lat", "lon", "zoom", "cluster", "clusterLevel", "icon", "lines"];
      const mapDiv = UI.el("div", { id: "map" });
      for (const field of fields) {
        if (tripMap[field] != null) {
          mapDiv.setAttribute(field, String(tripMap[field]));
        }
      }

      captionEl.appendChild(mapDiv);

      const script = document.createElement("script");
      script.src = "map.js";
      captionEl.appendChild(script);
      captionEl.appendChild(document.createTextNode("\n"));
    }

    if (page?.header) {
      const headerWrap = UI.el("div", { className: "tripHeader" });
      headerWrap.innerHTML = page.header;
      captionEl.appendChild(headerWrap);
    } else if (tripMap) {
      captionEl.appendChild(UI.smallSpace());
    }

    const byList = Results.bucketByList(entities, pages);
    const any    = Results.renderSections(captionEl, pages, byList, {
      pageName: tripName,
      sort: "alphabetical",
    });

    if (!any) Results.renderEmpty(captionEl);

    await Results.enableAdminControls({ headlineEl, storageKey: `trip:${tripKey}`, infoPageId: tripKey });

  } catch (err) {
    Results.renderError(headlineEl, captionEl, err);
  }
})();
