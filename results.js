// results.js — shared rendering logic for pages that display grouped entity results.
// Used by search, location, and other grouped result pages.

const API_BASE = (
  new URL(window.location.href).searchParams.get("api") ||
  "https://api.andrewzc.net"
).replace(/\/+$/, "");
let adminSessionPromise = null;
let editClickHandlerInstalled = false;
const hiddenResultSections = new Set(["stations"]);

(function ensureResultsAdminStyle() {
  if (document.getElementById("results-admin-style")) return;
  const style = document.createElement("style");
  style.id = "results-admin-style";
  style.textContent = `
    .headlineWrap { position: relative; }
    .headlineWrap.hasActions .headline { padding-right: 220px; }

    .headerActions {
      position: absolute;
      top: 50%;
      right: 10px;
      transform: translateY(-50%);
      display: flex;
      gap: 10px;
      align-items: center;
      z-index: 20;
    }

    .pillToggle {
      font: 16pt Avenir;
      padding: 8px 24px;
      border-radius: 999px;
      border: 1px solid rgba(0,0,0,0.18);
      background: transparent;
      cursor: pointer;
    }

    .pillToggle.on {
      background: rgba(47,116,208,0.92);
      color: white;
      border-color: transparent;
    }

    .headerActions a.pillToggle {
      text-decoration: none;
      color: inherit;
    }

    .pillToggle:active { transform: translateY(1px); }
  `;
  document.head.appendChild(style);
})();

function ensureHeadlineWrap(headlineEl) {
  if (!headlineEl) return null;
  const parent = headlineEl.parentElement;
  if (parent?.classList?.contains("headlineWrap")) return parent;

  const wrap = document.createElement("div");
  wrap.className = "headlineWrap";
  parent?.insertBefore(wrap, headlineEl);
  wrap.appendChild(headlineEl);
  return wrap;
}

async function isAdminSession() {
  if (!adminSessionPromise) {
    adminSessionPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/admin/me`, {
          method: "GET",
          credentials: "include",
          headers: { "Accept": "application/json" },
        });
        if (!res.ok) return false;

        const data = await res.json().catch(() => null);
        return !!data && data.authenticated === true;
      } catch (_) {
        return false;
      }
    })();
  }

  return adminSessionPromise;
}

function applyEditModeToDom(storageKey) {
  const editMode = sessionStorage.getItem(`editMode:${storageKey}`) === "1";
  document.body.classList.toggle("edit-mode", editMode);

  const entityNodes = document.querySelectorAll("[data-entity-key][data-entity-list]");
  entityNodes.forEach((node) => {
    if (node.tagName !== "A") return;
    if (!node.dataset.viewHref) node.dataset.viewHref = node.getAttribute("href") || "#";

    if (editMode) {
      const key  = node.dataset.entityKey || "";
      const list = node.dataset.entityList || "";
      node.setAttribute("href", `edit.html?list=${encodeURIComponent(list)}&key=${encodeURIComponent(key)}`);
    } else {
      node.setAttribute("href", node.dataset.viewHref || "#");
    }
  });

  document.querySelectorAll(".headerActions .editToggle").forEach((btn) => {
    btn.classList.toggle("on", editMode);
  });
}

function todayDate() {
  const now = new Date();
  const pad = value => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

async function setEntityBeen(list, key, been, existingDateVisited = "") {
  const patch = { been: !!been };
  if (been && !String(existingDateVisited || "").trim()) {
    patch.dateVisited = todayDate();
  }

  const res = await fetch(`${API_BASE}/entities/${encodeURIComponent(list)}/${encodeURIComponent(key)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(patch),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const err = new Error(data?.message || data?.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  return res.json().catch(() => null);
}

function ensureEditClickHandler() {
  if (editClickHandlerInstalled) return;
  editClickHandlerInstalled = true;

  document.addEventListener("click", (event) => {
    if (event.target?.closest?.("input.resultsBeenToggle")) return;
    const entityNode = event.target?.closest?.("a[data-entity-key][data-entity-list]");
    if (!entityNode) return;
    if (!document.body.classList.contains("edit-mode")) return;

    const key = entityNode.dataset.entityKey || "";
    const list = entityNode.dataset.entityList || "";
    if (!key || !list) return;

    event.preventDefault();
    window.location.href = `edit.html?list=${encodeURIComponent(list)}&key=${encodeURIComponent(key)}`;
  });
}

function ensureAdminControls({ headlineEl, storageKey, infoPageId = null } = {}) {
  const headlineWrap = ensureHeadlineWrap(headlineEl);
  if (!headlineWrap) return;

  let actions = document.getElementById("headerActions") || headlineWrap.querySelector(".headerActions");
  if (!actions) {
    actions = UI.el("div", { className: "headerActions", id: "headerActions" });
    headlineWrap.appendChild(actions);
  }
  headlineWrap.classList.add("hasActions");

  if (infoPageId && !actions.querySelector(".pageInfoBtn")) {
    actions.appendChild(UI.el("a", {
      className: "pillToggle pageInfoBtn",
      href: `info.html?id=${encodeURIComponent(infoPageId)}`,
    }, "Info"));
  }

  if (!actions.querySelector(".editToggle")) {
    const editBtn = UI.el("button", {
      type: "button",
      className: "pillToggle editToggle",
      onclick: () => {
        const key = `editMode:${storageKey}`;
        const next = !(sessionStorage.getItem(key) === "1");
        sessionStorage.setItem(key, next ? "1" : "0");
        applyEditModeToDom(storageKey);
      },
    }, "Edit");
    actions.appendChild(editBtn);
  }

  applyEditModeToDom(storageKey);
}

async function enableAdminControls(options = {}) {
  const { storageKey } = options;
  if (!storageKey) return false;

  // Result pages combine entities from multiple lists, so map markers must edit
  // the source entity rather than the page used to display the results.
  window.__ANDREWZC_MAP_EDIT_CONTEXT__ = {
    storageKey,
    useEntityList: true,
  };

  ensureEditClickHandler();

  const admin = await isAdminSession();
  if (!admin) {
    sessionStorage.setItem(`editMode:${storageKey}`, "0");
    applyEditModeToDom(storageKey);
    return false;
  }

  ensureAdminControls(options);
  return true;
}

// Fetch /pages and a data endpoint in parallel.
// Returns { pages, data } or throws.
async function fetchPagesAndJson(dataUrl, fetchOptions = {}) {
  const headers = {
    Accept: "application/json",
    ...(fetchOptions.headers || {}),
  };
  if (fetchOptions.body != null && headers["Content-Type"] == null) {
    headers["Content-Type"] = "application/json";
  }

  const [pagesRes, dataRes] = await Promise.all([
    fetch(`${API_BASE}/pages`, { headers: { Accept: "application/json" } }),
    fetch(dataUrl, { ...fetchOptions, headers }),
  ]);
  if (!pagesRes.ok) throw new Error(`Failed /pages: ${pagesRes.status}`);
  if (!dataRes.ok)  throw new Error(`Failed ${dataUrl}: ${dataRes.status}`);
  const pagesPayload = await pagesRes.json();
  const data         = await dataRes.json();
  return { pages: pagesPayload.pages || [], data };
}

async function fetchPagesAndData(dataUrl) {
  return fetchPagesAndJson(dataUrl);
}

function detailResultIdentity(entity) {
  if (!entity.name || !entity.link) return null;
  let link = entity.link;
  try { link = decodeURIComponent(link); } catch { /* Use the original link. */ }
  return JSON.stringify([entity.name, link]);
}

// Group results by display page while retaining the source list on each entity.
// Bingo supplies its own page-specific results and groups directly by list.
function bucketByList(entities, pages) {
  const map = new Map();
  const pagesByKey = new Map((pages || []).map(page => [page.key, page]));

  function addHit(key, entity) {
    if (pages && hiddenResultSections.has(key)) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entity);
  }

  for (const entity of entities || []) {
    const list = entity?.list;
    if (!list) continue;
    if (!pages || pagesByKey.has(list)) addHit(list, entity);
    for (const key of Object.keys(entity.props || {})) {
      if (pagesByKey.get(key)?.propertyOf === list) addHit(key, entity);
    }
  }

  for (const [key, hits] of map) {
    const parent = pagesByKey.get(key)?.propertyOf;
    if (!parent || !hits.some(entity => entity.list === key)) continue;

    // Older detail lists can still contain their own copies. Prefer a unique
    // matching parent record and retain legacy hits with no confirmed match.
    const parentMatches = new Map();
    for (const entity of hits) {
      if (entity.list !== parent) continue;
      const identity = detailResultIdentity(entity);
      if (identity) parentMatches.set(identity, (parentMatches.get(identity) || 0) + 1);
    }
    map.set(key, hits.filter(entity =>
      entity.list !== key || parentMatches.get(detailResultIdentity(entity)) !== 1));
  }
  return map;
}

function withPageIcons(entities, pages) {
  const pageMeta = new Map(
    (pages || [])
      .filter(p => p?.key)
      .map(p => [
        p.key,
        {
          icon: p.icon || p.emoji || "",
          hide: Array.isArray(p.tags) && p.tags.includes("regions"),
        },
      ])
  );

  return (entities || []).map((entity) => ({
    ...entity,
    pageIcon: entity?.pageIcon || pageMeta.get(entity?.list)?.icon || "",
    hide: entity?.hide === true || pageMeta.get(entity?.list)?.hide === true,
  }));
}

function scrollToHashAnchor() {
  const rawHash = window.location.hash || "";
  const id = decodeURIComponent(rawHash.replace(/^#/, ""));
  if (!id) return;

  const target = document.getElementById(id);
  if (target) target.scrollIntoView({ block: "start" });
}

// Render the page title, document.title, and visited line into headlineEl / captionEl.
function renderHeader(headlineEl, captionEl, { name, icons, been }) {
  const iconStr = Array.isArray(icons) ? icons.join(" ") : (icons || "");
  const title   = `${iconStr ? iconStr + " " : ""}${name}`;

  document.title         = title;
  headlineEl.textContent = title;

  if (typeof been === "boolean") {
    captionEl.appendChild(document.createTextNode(been ? "✅ Visited" : "📝 Not visited"));
    captionEl.appendChild(UI.br());
  }
}

function visitedFirstRows(rows) {
  const visited = [];
  const todo = [];

  for (const row of rows || []) {
    if (row?.been === false) todo.push(row);
    else visited.push(row);
  }

  return [...visited, ...todo];
}

function pagePathForKey(listKey) {
  return ["mosques", "synagogues"].includes(listKey) ? "page-rtl.html" : listKey;
}

function buildPageHref(listKey, extraParams = {}) {
  const pagePath = pagePathForKey(listKey);
  const href = new URL(pagePath, window.location.href);
  if (pagePath !== listKey) href.searchParams.set("id", listKey);

  for (const [key, value] of Object.entries(extraParams || {})) {
    if (value == null || value === "") continue;
    href.searchParams.set(key, String(value));
  }

  return `${href.pathname}${href.search}`;
}

// Render a single section: anchor + icon + page link (+ count) + entity rows.
function renderSection(captionEl, page, hits, { pageName = null, maxItems = 10, dedupe = false, pageQuery = {} } = {}) {
  const listKey  = page.key;
  const pageIcon = page.icon || page.emoji || "";
  const name     = page.name || listKey;
  const rows     = visitedFirstRows(dedupe ? UI.dedupeEntities(hits) : hits);
  const suppressTodoIcons = Array.isArray(page?.tags) && page.tags.includes("people");

  captionEl.appendChild(document.createTextNode(pageIcon ? `${pageIcon} ` : ""));

  const a = UI.el("a", { href: buildPageHref(listKey, pageQuery), className: "link", id: listKey });
  a.textContent = name;
  captionEl.appendChild(a);

  const extraRowsId = `results-more-${listKey}`;
  const count = rows.length > maxItems ? UI.el("button", {
    type: "button",
    className: "resultsCountToggle",
    "aria-expanded": "false",
    "aria-controls": extraRowsId,
    "aria-label": `Show all ${rows.length} ${name} results`,
  }, `(${rows.length})`) : null;

  if (count) {
    captionEl.appendChild(document.createTextNode(" "));
    captionEl.appendChild(count);
  }

  captionEl.appendChild(UI.br());

  const appendRows = (container, entities) => {
    const rowOptions = {
      ...(pageName ? { pageName } : {}),
      sectionKey: listKey,
      suppressTodoIcons,
    };
    for (const entity of entities) container.appendChild(UI.renderEntityRow(entity, rowOptions));
  };

  appendRows(captionEl, rows.slice(0, maxItems));
  if (!count) return;

  const extraRows = UI.el("div", { id: extraRowsId });
  extraRows.hidden = true;
  captionEl.appendChild(extraRows);

  count.addEventListener("click", () => {
    const expanded = extraRows.hidden;
    if (expanded && !extraRows.hasChildNodes()) {
      appendRows(extraRows, rows.slice(maxItems));
      const storageKey = window.__ANDREWZC_MAP_EDIT_CONTEXT__?.storageKey;
      if (storageKey) applyEditModeToDom(storageKey);
    }
    extraRows.hidden = !expanded;
    count.setAttribute("aria-expanded", String(expanded));
    count.setAttribute("aria-label", expanded ? `Show fewer ${name} results` : `Show all ${rows.length} ${name} results`);
  });
}

// Iterate pages, rendering a section for each that has hits.
// sort: null (pages array order) | "alphabetical" | "encounter" | "count" | "count-asc"
// Returns true if at least one section was rendered.
function renderSections(captionEl, pages, byList, options = {}) {
  const { pageName = null, maxItems = 10, dedupeLists = new Set(), sort = null, pageQuery = {} } = options;
  let any = false;

  let orderedPages = pages;
  if (sort === "alphabetical") {
    orderedPages = pages
      .filter(p => byList.has(p?.key))
      .sort((a, b) => (a.name || a.key || "").localeCompare(b.name || b.key || "", undefined, { sensitivity: "base" }));
  } else if (sort === "encounter") {
    const pagesByKey = new Map(pages.filter(p => p?.key).map(p => [p.key, p]));
    orderedPages = [...byList.keys()].map(k => pagesByKey.get(k)).filter(Boolean);
  } else if (sort === "count") {
    orderedPages = pages
      .filter(p => byList.has(p?.key))
      .sort((a, b) => (byList.get(b.key)?.length || 0) - (byList.get(a.key)?.length || 0));
  } else if (sort === "count-asc") {
    orderedPages = pages
      .filter(p => byList.has(p?.key))
      .sort((a, b) => (byList.get(a.key)?.length || 0) - (byList.get(b.key)?.length || 0));
  }

  for (const page of orderedPages) {
    const hits = byList.get(page?.key);
    if (!hits?.length) continue;
    if (any) captionEl.appendChild(UI.smallSpace());
    renderSection(captionEl, page, hits, {
      pageName,
      maxItems,
      dedupe: dedupeLists.has(page.key),
      pageQuery,
    });
    any = true;
  }

  if (any) scrollToHashAnchor();
  return any;
}

// Render a "nothing found" message.
function renderEmpty(captionEl) {
  captionEl.appendChild(UI.smallSpace());
  captionEl.appendChild(document.createTextNode("No matching entities found."));
  captionEl.appendChild(UI.br());
}

// Render an error into the standard headline/caption slots.
function renderError(headlineEl, captionEl, err) {
  console.error(err);
  headlineEl.textContent = "Error";
  captionEl.textContent  = String(err?.message || err);
}

window.Results = {
  API_BASE,
  fetchPagesAndJson,
  fetchPagesAndData,
  bucketByList,
  withPageIcons,
  scrollToHashAnchor,
  renderHeader,
  renderSection,
  renderSections,
  renderEmpty,
  renderError,
  setEntityBeen,
  enableAdminControls,
};
