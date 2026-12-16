import { formatLocation, parseLocationInput, normalizeLocationInput } from "./location-input.js";
import {
  getEntity,
  createEntity,
  updateEntity,
  deleteEntityApi,
  lookupWiki,
  lookupLocation,
  lookupNearestCity,
  getPageEntities,
  getPagesByDataset,
} from "./api.js";
import {
  readPhotoMetadata,
  renderImages,
  clearPendingThumbUrls,
  uploadImagesFlow,
} from "./images.js";

const qs = new URLSearchParams(location.search);
const LIST = qs.get("list") || "";
let KEY = qs.get("key") || "";

const elHeadline = document.getElementById("headline");
const elStatus = document.getElementById("status");
const elCard = document.getElementById("card");

const elIcons = document.getElementById("icons");
const elBadges = document.getElementById("badges");
const elDateVisited = document.getElementById("dateVisited");
const elName = document.getElementById("name");
const elPrefix = document.getElementById("prefix");
const elInfo = document.getElementById("info");
const elCaption = document.getElementById("caption");
const elTrips = document.getElementById("trips");
const elTripSuggestions = document.getElementById("tripSuggestions");
const elReference = document.getElementById("reference");
const elReferenceSuggestions = document.getElementById("referenceSuggestions");
const elLink = document.getElementById("link");
const elLocation = document.getElementById("location");
const elCity = document.getElementById("city");
const elBeen = document.getElementById("been");
const elStrike = document.getElementById("strike");

const elSaveBtn = document.getElementById("saveBtn");
const elDoneBtn = document.getElementById("doneBtn");
const elDuplicateBtn = document.getElementById("duplicateBtn");
const elDeleteBtn = document.getElementById("deleteBtn");
const elNamePasteBtn = document.getElementById("namePasteBtn");
const elLinkAutoBtn = document.getElementById("linkAutoBtn");
const elLinkPasteBtn = document.getElementById("linkPasteBtn");
const elLocationAutoBtn = document.getElementById("locationAutoBtn");
const elLocationPasteBtn = document.getElementById("locationPasteBtn");
const elCityAutoBtn = document.getElementById("cityAutoBtn");
const elReferenceAutoBtn = document.getElementById("referenceAutoBtn");
const elOpenBtn = document.getElementById("openBtn");
const elHereBtn = document.getElementById("hereBtn");
const elDateNowBtn = document.getElementById("dateNowBtn");
const elDateYesterdayBtn = document.getElementById("dateYesterdayBtn");
const elMapBtn = document.getElementById("mapBtn");
const elCityOpenBtn = document.getElementById("cityOpenBtn");
const elUploadImagesBtn = document.getElementById("uploadImagesBtn");
const elImageInput = document.getElementById("imageInput");
const elImageGrid = document.getElementById("imageGrid");
const elImagesHelp = document.getElementById("imagesHelp");

let original = null;
let isCreateMode = false;
let referenceAutocompleteNames = [];
let tripAutocompleteKeys = [];
let tagTripOnSave = false;
let dragDepth = 0;
let linkEnrichment = null;

function blankEntity() {
  return {
    list: LIST,
    key: null,
    icons: [],
    badges: [],
    dateVisited: "",
    name: "",
    prefix: "",
    info: "",
    caption: "",
    trips: [],
    reference: "",
    link: "",
    location: null,
    city: "",
    images: [],
    been: false,
    strike: false
  };
}

function setStatus(text, kind) {
  elStatus.textContent = text;
  elStatus.classList.remove("error", "ok");
  if (kind === "error") elStatus.classList.add("error");
  if (kind === "ok") elStatus.classList.add("ok");
}

function openExternalUrl(url) {
  const href = String(url || "").trim();
  if (!href) return;

  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function readClipboardText() {
  if (navigator.clipboard?.readText) {
    try {
      const text = await navigator.clipboard.readText();
      if (text) return String(text);
    } catch (_) {
      // Fall through to the legacy paste path below.
    }
  }

  return new Promise((resolve, reject) => {
    const helper = document.createElement("textarea");
    helper.setAttribute("aria-hidden", "true");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    helper.style.pointerEvents = "none";
    helper.style.left = "-9999px";
    helper.style.top = "0";

    let settled = false;

    function cleanup() {
      clearTimeout(timeout);
      helper.remove();
    }

    function finish(fn) {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    }

    helper.addEventListener("paste", (event) => {
      const text = event.clipboardData?.getData("text/plain") || "";
      finish(() => {
        if (text) resolve(text);
        else reject(new Error("Clipboard was empty."));
      });
    }, { once: true });

    document.body.appendChild(helper);
    helper.focus();

    const timeout = setTimeout(() => {
      finish(() => reject(new Error("Clipboard paste is not available here. Try tapping into the field and using Paste.")));
    }, 250);

    try {
      const ok = document.execCommand("paste");
      if (!ok) {
        finish(() => reject(new Error("Clipboard paste is not available here. Try tapping into the field and using Paste.")));
      }
    } catch (_) {
      finish(() => reject(new Error("Clipboard paste is not available here. Try tapping into the field and using Paste.")));
    }
  });
}

function doneHref() {
  const base = `./${encodeURIComponent(LIST)}`;
  return KEY ? `${base}#${encodeURIComponent(KEY)}` : base;
}

function syncDoneButton() {
  if (!elDoneBtn) return;
  elDoneBtn.setAttribute("href", doneHref());
}

function syncModeButtons() {
  elSaveBtn.textContent = isCreateMode ? "Create" : "Save";
  elDuplicateBtn.style.display = isCreateMode ? "none" : "";
  elDeleteBtn.style.display = isCreateMode ? "none" : "";
  syncDoneButton();
}

function normalizeAutocompleteText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizeApostrophes(value) {
  return String(value || "").replace(/'/g, "’");
}

function normalizeApostrophesInInput(input) {
  if (!input) return;
  input.value = normalizeApostrophes(input.value);
}

function nameFromWikipediaUrl(url) {
  const href = String(url || "").trim();
  if (!href) return "";

  try {
    const parsed = new URL(href);
    if (!/\.wikipedia\.org$/i.test(parsed.hostname)) return "";
    if (!parsed.pathname.startsWith("/wiki/")) return "";

    const rawTitle = parsed.pathname.slice("/wiki/".length);
    if (!rawTitle) return "";

    const decoded = decodeURIComponent(rawTitle)
      .replace(/_/g, " ")
      .trim();

    return decoded;
  } catch (_) {
    return "";
  }
}

function maybePopulateNameFromLink() {
  if (elName.value.trim()) return;
  const derivedName = nameFromWikipediaUrl(elLink.value);
  if (!derivedName) return;
  elName.value = derivedName;
}

async function populateCityFromLocation() {
  if (elCity.value.trim()) return false;

  const locationInput = elLocation.value;
  const point = parseLocationInput(locationInput);
  if (!point) return false;

  const result = await lookupNearestCity(point.lat, point.lon);
  const city = result?.results?.[0];
  if (!city?.name || elCity.value.trim() || elLocation.value !== locationInput) return false;

  elCity.value = city.name;
  return true;
}

async function enrichFromLink({
  lookUpLink = false,
  saveAfter = false,
  wikipediaOnly = false,
  includeLocation = true,
  includeCity = true,
} = {}) {
  if (linkEnrichment) return linkEnrichment;

  linkEnrichment = (async () => {
    let url = elLink.value.trim();
    let changed = false;

    if (!url && lookUpLink) {
      const name = elName.value.trim();
      if (!name) throw new Error("Enter a name before looking up Wikipedia.");

      setStatus("Looking up Wikipedia…");
      const result = await lookupWiki(name);
      if (!result?.link) throw new Error("No Wikipedia result.");

      elLink.value = result.link;
      url = result.link;
      changed = true;
    }

    if (!url && includeLocation) throw new Error("No link to enrich from.");
    if (wikipediaOnly && (!url || !nameFromWikipediaUrl(url))) return false;

    if (url) {
      const nameBefore = elName.value.trim();
      maybePopulateNameFromLink();
      changed ||= elName.value.trim() !== nameBefore;
    }

    if (includeLocation && !elLocation.value.trim()) {
      setStatus("Looking up location…");
      const result = await lookupLocation(url, LIST);
      if (result?.location) {
        elLocation.value = formatLocation(result.location);
        changed = true;
      } else {
        setStatus("No location found for this URL.", "error");
      }
    }

    if (includeCity && !elCity.value.trim() && elLocation.value.trim()) {
      setStatus("Looking up nearest city…");
      const cityAdded = await populateCityFromLocation();
      changed ||= cityAdded;
    }

    if (saveAfter && changed) await save();
    else if (changed) setStatus("Link details updated.", "ok");

    return changed;
  })();

  try {
    return await linkEnrichment;
  } finally {
    linkEnrichment = null;
  }
}

function updateReferenceSuggestions() {
  if (!elReferenceSuggestions) return;

  const prefix = normalizeAutocompleteText(elReference.value);
  const matches = prefix.length >= 2
    ? referenceAutocompleteNames.filter(name => normalizeAutocompleteText(name).startsWith(prefix)).slice(0, 20)
    : [];

  elReferenceSuggestions.innerHTML = "";
  for (const name of matches) {
    const option = document.createElement("option");
    option.value = name;
    elReferenceSuggestions.appendChild(option);
  }
}

async function loadReferenceAutocomplete() {
  try {
    const [cities, artists] = await Promise.all([
      getPageEntities("cities"),
      getPageEntities("artists"),
    ]);

    const names = [...(cities?.entities || []), ...(artists?.entities || [])]
      .map(entity => String(entity?.name || "").trim())
      .filter(Boolean);

    referenceAutocompleteNames = [...new Set(names)]
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

    updateReferenceSuggestions();
  } catch (err) {
    console.warn("Could not load reference autocomplete data.", err);
  }
}

function updateTripSuggestions() {
  if (!elTripSuggestions) return;

  const raw = String(elTrips.value || "");
  const tokens = raw.split(/\s+/);
  const currentToken = tokens[tokens.length - 1] || "";
  const prefix = normalizeAutocompleteText(currentToken);
  const baseTokens = currentToken ? tokens.slice(0, -1) : tokens.filter(Boolean);

  const matches = prefix.length >= 2
    ? tripAutocompleteKeys.filter(key => normalizeAutocompleteText(key).startsWith(prefix)).slice(0, 20)
    : [];

  elTripSuggestions.innerHTML = "";
  for (const key of matches) {
    const option = document.createElement("option");
    option.value = [...baseTokens, key].join(" ");
    elTripSuggestions.appendChild(option);
  }
}

async function loadTripAutocomplete() {
  try {
    const data = await getPagesByDataset("roadtrip");
    const pages = Array.isArray(data) ? data : (Array.isArray(data?.pages) ? data.pages : []);

    tripAutocompleteKeys = [...new Set(
      pages
        .map(page => String(page?.key || "").trim())
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

    updateTripSuggestions();
  } catch (err) {
    console.warn("Could not load trip autocomplete data.", err);
  }
}

function iconsArrayToString(arr) {
  if (!Array.isArray(arr)) return "";
  return arr.join(" ");
}

function iconsStringToArray(str) {
  return String(str || "").trim().split(/\s+/).filter(Boolean);
}

function wordsToArray(value) {
  return String(value || "").trim().split(/\s+/).filter(Boolean);
}

function arrayToWords(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean).join(" ");
  if (typeof value === "string") return value.trim();
  return "";
}

function tripsValue(entity) {
  if (Array.isArray(entity?.trips)) return entity.trips;
  if (typeof entity?.trips === "string") return wordsToArray(entity.trips);
  if (Array.isArray(entity?.trip)) return entity.trip;
  if (typeof entity?.trip === "string") return wordsToArray(entity.trip);
  return [];
}

function normalizeEntity(entity) {
  return {
    ...entity,
    trips: tripsValue(entity),
  };
}

function simplify(value) {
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

function getFlagEmoji(countryCode) {
  const codePoints = String(countryCode || "")
    .toUpperCase()
    .split("")
    .map(char => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

const FLAG_COUNTRY_CODE_ALIASES = {
  // Unicode reserves IC for the Canary Islands; this site uses the ISO 3166-2 code.
  IC: "ES-CN",
};

function deriveCountriesFromIcons(iconsArr) {
  const iso = [];
  for (const icon of iconsArr) {
    const cps = Array.from(icon);
    if (cps.length !== 2) continue;

    const a = cps[0].codePointAt(0);
    const b = cps[1].codePointAt(0);

    const A = 0x1F1E6;
    const Z = 0x1F1FF;
    if (a < A || a > Z || b < A || b > Z) continue;

    const c1 = String.fromCharCode("A".charCodeAt(0) + (a - A));
    const c2 = String.fromCharCode("A".charCodeAt(0) + (b - A));
    const code = c1 + c2;
    iso.push(FLAG_COUNTRY_CODE_ALIASES[code] || code);
  }

  const uniq = [];
  for (const c of iso) if (!uniq.includes(c)) uniq.push(c);

  if (uniq.length === 0) return {};
  if (uniq.length === 1) return { country: uniq[0], countries: null };
  return { country: null, countries: uniq };
}

function setHeaderFromEntity(e) {
  const icons = iconsArrayToString(e.icons || []);
  const title = `${icons ? icons + " " : ""}${e.name || "Edit"}`;
  elHeadline.textContent = title;
  document.title = title;
}

function setPill(el, on) {
  if (!el) return;
  el.classList.toggle("on", !!on);
  el.setAttribute("aria-pressed", on ? "true" : "false");
}

function isPillOn(el) {
  return !!el && el.classList.contains("on");
}

function togglePill(el) {
  setPill(el, !isPillOn(el));
}

function updateImageSection(entity, pendingFiles = []) {
  renderImages({
    list: LIST,
    entity,
    pendingFiles,
    imageGrid: elImageGrid,
    uploadButton: elUploadImagesBtn,
    imagesHelp: elImagesHelp,
    canUpload: !!KEY && !isCreateMode,
    onRemoveImage: !isCreateMode ? removeImage : null,
  });
}

async function uploadImages(files) {
  if (!KEY || isCreateMode) {
    setStatus("Save this entity before uploading images.", "error");
    return;
  }

  const picked = Array.from(files || []).filter(file => file && String(file.type || "").startsWith("image/"));
  if (picked.length === 0) return;

  try {
    elUploadImagesBtn.disabled = true;
    const photo = await readPhotoMetadata(picked[0], {
      includeLocation: !elLocation.value.trim(),
      includeDate: !elDateVisited.value.trim(),
    });
    const savedDate = original.dateVisited || "";
    const deferTripTagging = !savedDate || elDateVisited.value.trim() !== savedDate;
    await uploadImagesFlow({
      list: LIST,
      key: KEY,
      files: picked,
      deferTripTagging,
      setStatus,
      onRenderPending(pendingFiles) {
        updateImageSection(original, pendingFiles);
      },
      onComplete(entity) {
        const draft = currentFormEntity();
        const previousTrips = tripsValue(original);
        original = normalizeEntity(entity);
        const addedTrips = original.trips.filter(trip => !previousTrips.includes(trip));
        draft.trips = [...new Set([...draft.trips, ...addedTrips])];
        tagTripOnSave ||= deferTripTagging;
        populateFields(draft);
        setHeaderFromEntity(draft);
        updateImageSection(original);
      }
    });
    await applyPhotoMetadata(photo);
  } catch (err) {
    updateImageSection(original);
    if (err.status === 401) {
      setStatus("Not authenticated. Go to admin.html and sign in.", "error");
    } else {
      setStatus("Image upload failed. " + err.message, "error");
    }
  } finally {
    elUploadImagesBtn.disabled = false;
    elImageInput.value = "";
  }
}

async function applyPhotoMetadata({ location, dateVisited }) {
  const added = [];
  const locationAdded = location && !elLocation.value.trim();
  if (locationAdded) {
    elLocation.value = location;
    added.push("location");
  }
  if (dateVisited && !elDateVisited.value.trim()) {
    elDateVisited.value = dateVisited;
    added.push("date visited");
  }
  if (locationAdded && !elCity.value.trim()) {
    setStatus("Looking up nearest city…");
    try {
      if (await populateCityFromLocation()) added.push("city");
    } catch (err) {
      setStatus(`Images uploaded. City lookup failed. ${err.message} Save to keep the photo details.`, "error");
      return;
    }
  }
  if (added.length) {
    setStatus(`Images uploaded. From photo: ${added.join(", ")}. Save to keep these details.`, "ok");
  }
}

async function removeImage(filename) {
  if (!KEY || isCreateMode || !original) return;

  const nextImages = (Array.isArray(original.images) ? original.images : []).filter(name => name !== filename);
  if (nextImages.length === (Array.isArray(original.images) ? original.images.length : 0)) return;

  setStatus("Removing image…");
  try {
    const updated = await updateEntity(LIST, KEY, { images: nextImages });
    original = normalizeEntity(updated);
    setHeaderFromEntity(original);
    populateForm(original);
    setStatus("Image removed.", "ok");
  } catch (err) {
    if (err.status === 401) {
      setStatus("Not authenticated. Go to admin.html and sign in.", "error");
    } else {
      setStatus("Remove image failed. " + err.message, "error");
    }
  }
}

function setDragActive(active) {
  document.body.classList.toggle("drag-active", !!active);
}

function hasDraggedFiles(event) {
  const types = Array.from(event?.dataTransfer?.types || []);
  return types.includes("Files");
}

function getDroppedImageFiles(event) {
  const files = Array.from(event?.dataTransfer?.files || []);
  return files.filter(file => String(file.type || "").startsWith("image/"));
}

function populateFields(e) {
  elIcons.value = iconsArrayToString(e.icons || []);
  elBadges.value = iconsArrayToString(e.badges || []);
  elDateVisited.value = e.dateVisited || "";
  elName.value = e.name || "";
  elPrefix.value = e.prefix || "";
  elInfo.value = e.info || "";
  elCaption.value = e.caption || "";
  elTrips.value = arrayToWords(tripsValue(e));
  elReference.value = e.reference || "";
  elLink.value = e.link || "";
  elLocation.value = formatLocation(e.location);
  elCity.value = e.city || "";
  setPill(elBeen, !!e.been);
  setPill(elStrike, !!e.strike);
}

function populateForm(e) {
  populateFields(e);
  updateImageSection(e);
}

function currentFormEntity() {
  const iconsArr = iconsStringToArray(elIcons.value);
  const badgesArr = iconsStringToArray(elBadges.value);
  const input = elLocation.value.trim();
  const point = input ? parseLocationInput(input) : null;
  if (input && !point) throw new Error('Invalid location. Enter latitude, longitude or DMS coordinates.');
  const location = point ? { type: "Point", coordinates: [point.lon, point.lat] } : null;

  return {
    icons: iconsArr,
    badges: badgesArr,
    dateVisited: elDateVisited.value.trim(),
    name: normalizeApostrophes(elName.value).trim(),
    prefix: elPrefix.value.trim(),
    info: normalizeApostrophes(elInfo.value).trim(),
    caption: normalizeApostrophes(elCaption.value).trim(),
    trips: wordsToArray(elTrips.value),
    reference: normalizeApostrophes(elReference.value).trim(),
    link: elLink.value.trim(),
    location,
    city: elCity.value.trim(),
    been: isPillOn(elBeen),
    strike: isPillOn(elStrike)
  };
}

function pruneCreatePayload(entity) {
  const payload = { ...entity, ...deriveCountriesFromIcons(entity.icons || []) };

  for (const [key, value] of Object.entries(payload)) {
    if (value === "") {
      delete payload[key];
      continue;
    }
    if (Array.isArray(value) && value.length === 0) {
      delete payload[key];
    }
  }

  return payload;
}

function diffPatch(orig, cur) {
  const patch = {};

  const fields = ["name", "prefix", "info", "caption", "reference", "link", "city", "dateVisited", "been", "strike"];
  for (const f of fields) {
    const o = orig[f] ?? (typeof cur[f] === "boolean" ? false : "");
    const c = cur[f];
    if (o !== c) patch[f] = c;
  }

  const previousLocation = orig.location ?? null;
  const nextLocation = cur.location ?? null;
  const sameLocation = previousLocation === nextLocation
    || (previousLocation?.type === "Point" && nextLocation?.type === "Point"
      && JSON.stringify(previousLocation.coordinates) === JSON.stringify(nextLocation.coordinates));
  if (!sameLocation) {
    patch.location = cur.location;
  }

  const oIcons = Array.isArray(orig.icons) ? orig.icons : [];
  const cIcons = Array.isArray(cur.icons) ? cur.icons : [];
  if (JSON.stringify(oIcons) !== JSON.stringify(cIcons)) {
    patch.icons = cIcons;

    const derived = deriveCountriesFromIcons(cIcons);
    if ("country" in derived) patch.country = derived.country;
    if ("countries" in derived) {
      if (derived.countries) patch.countries = derived.countries;
      else patch.countries = null;
    }
  }

  const oBadges = Array.isArray(orig.badges) ? orig.badges : [];
  const cBadges = Array.isArray(cur.badges) ? cur.badges : [];
  if (JSON.stringify(oBadges) !== JSON.stringify(cBadges)) {
    patch.badges = cBadges;
  }

  const oTrips = Array.isArray(orig.trips) ? orig.trips : [];
  const cTrips = Array.isArray(cur.trips) ? cur.trips : [];
  if (JSON.stringify(oTrips) !== JSON.stringify(cTrips)) {
    patch.trips = cTrips;
  }

  delete patch._id;
  delete patch.list;
  delete patch.key;

  return patch;
}

async function load() {
  if (!LIST) {
    setStatus("Missing ?list=...", "error");
    return;
  }

  if (!KEY) {
    isCreateMode = true;
    original = blankEntity();
    elHeadline.textContent = "✏️ New";
    document.title = "✏️ New";
    populateForm(original);
    elCard.style.display = "inline-block";
    syncModeButtons();
    setStatus("New entity.", "ok");
    return;
  }

  try {
    isCreateMode = false;
    syncModeButtons();
    setStatus("Loading…");
        const entity = await getEntity(LIST, KEY);

    original = normalizeEntity(entity);
    setHeaderFromEntity(original);
    populateForm(original);

    elCard.style.display = "inline-block";
    syncModeButtons();
    setStatus("Loaded.", "ok");
  } catch (err) {
    setStatus("Load failed. " + err.message, "error");
  }
}

async function save() {
  if (!original) return false;

  let cur;
  try { cur = currentFormEntity(); }
  catch (err) { setStatus(err.message, "error"); return false; }
  const patch = diffPatch(original, cur);
  const tagTripFromVisitDate = !isCreateMode && tagTripOnSave && Boolean(cur.dateVisited);
  if (tagTripFromVisitDate) patch.dateVisited = cur.dateVisited;

  const keys = Object.keys(patch);
  if (keys.length === 0 && !isCreateMode) {
    setStatus("No changes to save.", "ok");
    return true;
  }

  elSaveBtn.disabled = true;
  setStatus("Saving…");

  try {
    let updated;

    if (isCreateMode) {
          updated = await createEntity(LIST, pruneCreatePayload(cur));

      if (updated && updated.key) {
        KEY = String(updated.key);
        isCreateMode = false;
        syncModeButtons();

        const nextUrl = new URL(location.href);
        nextUrl.searchParams.set("list", LIST);
        nextUrl.searchParams.set("key", KEY);
        history.replaceState(null, "", nextUrl.toString());
      }
    } else {
      updated = await updateEntity(LIST, KEY, patch, { tagTripFromVisitDate });
      tagTripOnSave = false;
    }

    original = normalizeEntity(updated);
    setHeaderFromEntity(original);
    populateForm(original);

    setStatus("Saved.", "ok");
    return true;
  } catch (err) {
    if (err.status === 401) {
      setStatus("Not authenticated. Go to admin.html and sign in.", "error");
    } else {
      setStatus("Save failed. " + err.message, "error");
    }
    return false;
  } finally {
    elSaveBtn.disabled = false;
  }
}

function duplicateEntity() {
  if (!original || isCreateMode) return;

  let draft;
  try { draft = currentFormEntity(); }
  catch (err) { setStatus(err.message, "error"); return; }
  original = normalizeEntity({
    ...blankEntity(),
    ...draft,
    images: [],
  });
  KEY = "";
  isCreateMode = true;
  tagTripOnSave = false;

  populateForm(original);
  elHeadline.textContent = "✏️ New";
  document.title = "✏️ New";
  syncModeButtons();

  const nextUrl = new URL(location.href);
  nextUrl.searchParams.set("list", LIST);
  nextUrl.searchParams.delete("key");
  history.replaceState(null, "", nextUrl.toString());

  setStatus("Duplicated.", "ok");
}

async function deleteEntity() {
  if (!KEY || isCreateMode) return;
  if (!confirm(`Delete "${original.name}"? This cannot be undone.`)) return;

  elDeleteBtn.disabled = true;
  setStatus("Deleting…");

  try {
        await deleteEntityApi(LIST, KEY);
    setStatus("Deleted.", "ok");
    setTimeout(() => {
      location.href = `./${encodeURIComponent(LIST)}`;
    }, 800);
  } catch (err) {
    if (err.status === 401) {
      setStatus("Not authenticated. Go to admin.html and sign in.", "error");
    } else {
      setStatus("Delete failed. " + err.message, "error");
    }
    elDeleteBtn.disabled = false;
  }
}

elSaveBtn.addEventListener("click", save);
elDoneBtn.addEventListener("click", async (event) => {
  event.preventDefault();
  const saved = await save();
  if (saved) location.href = doneHref();
});
elDuplicateBtn.addEventListener("click", duplicateEntity);
elDeleteBtn.addEventListener("click", deleteEntity);

elBeen.addEventListener("click", () => togglePill(elBeen));
elStrike.addEventListener("click", () => togglePill(elStrike));

elLinkAutoBtn.addEventListener("click", async () => {
  try {
    await enrichFromLink({ lookUpLink: true, saveAfter: true });
  } catch (err) {
    setStatus("Link enrichment failed. " + err.message, "error");
  }
});

elNamePasteBtn.addEventListener("click", async () => {
  try {
    const text = await readClipboardText();
    elName.value = text;
    setStatus("Pasted.", "ok");
  } catch (err) {
    setStatus(err.message || "Could not read from clipboard.", "error");
  }
});

elOpenBtn.addEventListener("click", () => {
  const url = (elLink.value || "").trim();
  if (!url) return;
  openExternalUrl(url);
});

elLinkPasteBtn.addEventListener("click", async () => {
  let text;
  try {
    text = await readClipboardText();
  } catch (err) {
    setStatus(err.message || "Could not read from clipboard.", "error");
    return;
  }

  elLink.value = text;
  setStatus("Pasted.", "ok");

  try {
    // Pasting must succeed even if the optional Wikipedia lookup cannot.
    await enrichFromLink({ wikipediaOnly: true });
  } catch (err) {
    setStatus(`Link pasted, but automatic lookup failed. ${err.message}`, "error");
  }
});

elCityOpenBtn.addEventListener("click", () => {
  const city = (elCity.value || "").trim();
  if (!city) return;
  const key = simplify(city);
  if (!key) return;
  openExternalUrl(`city.html?key=${encodeURIComponent(key)}`);
});

elUploadImagesBtn.addEventListener("click", () => {
  if (!KEY || isCreateMode) {
    setStatus("Save this entity before uploading images.", "error");
    return;
  }
  elImageInput.click();
});

elImageInput.addEventListener("change", (e) => {
  uploadImages(e.target.files);
});

document.addEventListener("dragenter", (event) => {
  if (!hasDraggedFiles(event)) return;
  dragDepth += 1;
  event.preventDefault();
  setDragActive(true);
});

document.addEventListener("dragover", (event) => {
  if (!hasDraggedFiles(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  setDragActive(true);
});

document.addEventListener("dragleave", (event) => {
  if (!hasDraggedFiles(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) setDragActive(false);
});

document.addEventListener("drop", (event) => {
  const files = getDroppedImageFiles(event);
  if (files.length === 0) return;
  event.preventDefault();
  dragDepth = 0;
  setDragActive(false);
  uploadImages(files);
});

elLocationAutoBtn.addEventListener("click", async () => {
  try {
    await enrichFromLink({ saveAfter: true, includeCity: false });
  } catch (err) {
    setStatus("Location enrichment failed. " + err.message, "error");
  }
});

elLocationPasteBtn.addEventListener("click", async () => {
  try {
    const text = await readClipboardText();
    elLocation.value = text;
    const result = normalizeLocationInput(elLocation.value);
    if (result) {
      elLocation.value = result.text;
    }

    let cityAdded = false;
    if (!elCity.value.trim()) {
      setStatus("Looking up nearest city…");
      cityAdded = await populateCityFromLocation();
    }
    setStatus(cityAdded ? "Location and city pasted." : "Pasted.", "ok");
  } catch (err) {
    setStatus(err.message || "Could not read from clipboard.", "error");
  }
});

elReferenceAutoBtn.addEventListener("click", async () => {
  const city = elCity.value.trim();
  if (!city) { setStatus("No city to copy to reference.", "error"); return; }
  elReference.value = city;
  await save();
});

elReference.addEventListener("focus", updateReferenceSuggestions);
elReference.addEventListener("input", updateReferenceSuggestions);
elTrips.addEventListener("focus", updateTripSuggestions);
elTrips.addEventListener("input", updateTripSuggestions);
elLink.addEventListener("change", () => {
  enrichFromLink({ wikipediaOnly: true }).catch((err) => {
    setStatus("Link enrichment failed. " + err.message, "error");
  });
});
elLink.addEventListener("paste", () => {
  setTimeout(() => {
    enrichFromLink({ wikipediaOnly: true }).catch((err) => {
      setStatus("Link enrichment failed. " + err.message, "error");
    });
  }, 0);
});

elCityAutoBtn.addEventListener("click", async () => {
  if (!elLocation.value.trim()) {
    setStatus("No location to look up city from.", "error");
    return;
  }

  try {
    await enrichFromLink({ saveAfter: true, includeLocation: false });
  } catch (err) {
    setStatus("City enrichment failed. " + err.message, "error");
  }
});

elMapBtn.addEventListener("click", () => {
  const raw = (elLocation.value || "").trim();
  if (!raw) return;
  const point = parseLocationInput(raw);
  if (!point) { setStatus("Invalid location (expected: latitude, longitude).", "error"); return; }
  const { lat, lon } = point;
  openExternalUrl(`https://maps.apple.com/?ll=${lat},${lon}&t=m`);
});

elLocation.addEventListener("blur", () => {
  const raw = elLocation.value.trim();
  if (!raw) return;
  const result = normalizeLocationInput(raw);
  if (result) {
    elLocation.value = result.text;
  } else {
    setStatus("Could not parse location — expected \"lat, lon\" or DMS format.", "error");
  }
});

elHereBtn.addEventListener("click", async () => {
  if (!navigator.geolocation) {
    setStatus("Location is not supported in this browser.", "error");
    return;
  }

  setStatus("Getting current location…");

  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      });
    });

    const lat = position?.coords?.latitude;
    const lon = position?.coords?.longitude;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setStatus("Could not get your current location.", "error");
      return;
    }

    const fmt = n => parseFloat(n.toFixed(8)).toString();
    elLocation.value = `${fmt(lat)}, ${fmt(lon)}`;
    setStatus("Current location added.", "ok");
  } catch (err) {
    if (err?.code === err.PERMISSION_DENIED) {
      setStatus("Location permission was denied.", "error");
    } else if (err?.code === err.TIMEOUT) {
      setStatus("Location lookup timed out.", "error");
    } else {
      setStatus("Could not get your current location.", "error");
    }
  }
});

function setDateVisitedRelativeToToday(days) {
  const now = new Date();
  now.setDate(now.getDate() + days);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  elDateVisited.value = `${year}-${month}-${day}`;
  setStatus("Date visited updated.", "ok");
}

elDateNowBtn.addEventListener("click", () => {
  setDateVisitedRelativeToToday(0);
});

elDateYesterdayBtn.addEventListener("click", () => {
  setDateVisitedRelativeToToday(-1);
});

function normalizeEmojiField(input) {
  const tokens = String(input.value || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const transformed = tokens.map(t => {
    if (/^[a-z]{2}$/i.test(t)) {
      try {
        return getFlagEmoji(t);
      } catch (_) {
        return t;
      }
    }
    return t;
  });

  input.value = transformed.join(" ");
}

elIcons.addEventListener("blur", () => normalizeEmojiField(elIcons));
elBadges.addEventListener("blur", () => normalizeEmojiField(elBadges));
elName.addEventListener("blur", () => normalizeApostrophesInInput(elName));
elInfo.addEventListener("blur", () => normalizeApostrophesInInput(elInfo));
elReference.addEventListener("blur", () => normalizeApostrophesInInput(elReference));
elCaption.addEventListener("blur", () => normalizeApostrophesInInput(elCaption));

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    save();
  }
});

window.addEventListener("beforeunload", () => {
  clearPendingThumbUrls();
  setDragActive(false);
});

loadReferenceAutocomplete();
loadTripAutocomplete();
load();
