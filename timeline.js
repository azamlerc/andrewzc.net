// No personal data is embedded, cached in storage, or requested before auth.
// (Session storage holds only the selected year.)
if (window.top !== window.self) {
  document.body.textContent = 'Open the private timeline in its own tab.';
  throw new Error('Embedded timelines are disabled');
}
const API_BASE = 'https://api.andrewzc.net';
const panel = document.getElementById('timeline-panel');
const controls = document.getElementById('timeline-controls');
const signedOut = document.getElementById('signed-out');
const status = document.getElementById('status');
const list = document.getElementById('spans');
const year = document.getElementById('year');
const more = document.getElementById('load-more');
let nextCursor = null, version = 0, controller = new AbortController();
const CATEGORIES = {home:'Home',trips:'Trips',business:'Business',flights:'Flights'};
let topRows = [], hiddenCategories = readHidden(location.search || '');
const optionsButton = document.getElementById('options');
const optionsDialog = document.getElementById('timeline-options');
function readHidden(search) {
  return new Set((new URLSearchParams(search).get('hide') || '').split(',').filter(key=>Object.hasOwn(CATEGORIES,key)));
}
function categoryOf(span) {
  if (Object.hasOwn(CATEGORIES,span.category)) return span.category;
  // Compatible with the existing remote API until category is projected there.
  if (span.activity === 'home' || (!span.activity && span.kind === 'stay')) return 'home';
  if ((span.kind === 'transit' || span.activity === 'travel') && span.modes?.some(mode=>['flight','plane','air'].includes(mode))) return 'flights';
  return ['business','mixed'].includes(span.purpose) ? 'business' : 'trips';
}
function renderTopSpans() {
  closeMenu(); list.replaceChildren();
  renderSpans(list,topRows.filter(span=>!hiddenCategories.has(categoryOf(span))));
  optionsButton.classList.toggle('active',hiddenCategories.size>0);
  optionsButton.setAttribute('aria-label',hiddenCategories.size ? 'Options, filters active' : 'Options');
  status.textContent=topRows.length ? `${list.children.length} main spans shown${hiddenCategories.size ? ` of ${topRows.length}` : ''}.` : 'No observations in this period.';
}
function setHidden(categories) {
  hiddenCategories = new Set(categories.filter(key=>Object.hasOwn(CATEGORIES,key)));
  const url = new URL(location.href || `${location.origin}/timeline.html`);
  const ordered = Object.keys(CATEGORIES).filter(key=>hiddenCategories.has(key));
  if (ordered.length) url.searchParams.set('hide',ordered.join(',')); else url.searchParams.delete('hide');
  // Keep the compact comma-separated spelling, preserving other parameters/hash.
  history.pushState(null,'',url.toString().replace(/%2C/gi,','));
  renderTopSpans();
}
optionsButton.addEventListener('click',()=>{
  for(const key of Object.keys(CATEGORIES))document.getElementById(`show-${key}`).checked=!hiddenCategories.has(key);
  optionsDialog.showModal();
});
document.getElementById('options-ok').addEventListener('click',()=>{
  setHidden(Object.keys(CATEGORIES).filter(key=>!document.getElementById(`show-${key}`).checked));optionsDialog.close();
});
document.getElementById('options-clear').addEventListener('click',()=>{setHidden([]);optionsDialog.close();});
optionsDialog.addEventListener('click',event=>{if(event.target===optionsDialog){const r=optionsDialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)optionsDialog.close();}});
window.addEventListener('popstate',()=>{hiddenCategories=readHidden(location.search||'');renderTopSpans();});

const adminChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('andrewzc-admin') : null;
if (adminChannel) adminChannel.onmessage = event => { if (event.data?.type === 'signed-out') showSignedOut(); };

function clearPrivateView() {
  version++; controller.abort(); controller = new AbortController();
  topRows=[]; optionsDialog.close(); closeMenu();
  list.replaceChildren(); panel.hidden = true; controls.hidden = true; more.hidden = true; nextCursor = null;
}
function showSignedOut() {
  clearPrivateView(); signedOut.hidden = false; status.textContent = '';
}
async function request(path) {
  const response = await fetch(API_BASE + path, { credentials:'include',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal });
  if (response.status === 401 || response.status === 403) { showSignedOut(); throw new Error('sign-in'); }
  if (!response.ok) throw new Error('unavailable');
  return response.json();
}
async function edit(method, path, body) {
  const response = await fetch(API_BASE + path, { method, credentials:'include', cache:'no-store', referrerPolicy:'no-referrer',
    headers: body ? { 'Content-Type':'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (response.status === 401 || response.status === 403) { showSignedOut(); throw new Error('sign-in'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'unavailable');
  return data;
}
function el(tag, className, text) {
  const node = document.createElement(tag); if (className) node.className = className;
  if (text !== undefined) node.textContent = text; return node;
}
function dateLabel(span) {
  // Show the year only when it differs from the year being viewed.
  const format = value => new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',...(value.slice(0,4)===year.value?{}:{year:'numeric'}),timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
  const a = span.firstLocalDate || span.observedFirst?.slice(0,10), b = span.lastLocalDate || span.observedLast?.slice(0,10);
  return a === b ? format(a) : `${format(a)} – ${format(b)}`;
}
function countryEmoji(code) {
  const territory = {'ES-CN':'IC'};
  code = territory[code] || code;
  return /^[A-Z]{2}$/.test(code || '') ? [...code].map(c => String.fromCodePoint(127397 + c.charCodeAt(0))).join('') : '';
}
// The editable part of a title: the name as shown, without icons, flags or prefixes.
function plainName(span) {
  let name = span.name || '';
  if (span.activity === 'home') return name.replace(/^At home:\s*/, '');
  if (span.activity === 'transition' || span.activity === 'travel' || span.kind === 'transit') return name.replace(/^(Transition|Travel):\s*/, '');
  return name.replace(/ → /g, ' & ');
}
function spanTitle(span) {
  let name = span.name || 'Unclassified period';
  const home = span.activity === 'home';
  const travel = span.activity === 'transition' || span.activity === 'travel' || span.kind === 'transit';
  const mode = span.modes?.[0];
  const modeIcon = {car:'🚗',train:'🚊',flight:'✈️',plane:'✈️',air:'✈️',ferry:'⛴️',boat:'⛴️'}[mode];
  const icon = home ? '' : travel ? (modeIcon || '🧳') : span.kind === 'trip' ? modeIcon || '' : '';
  if (home) name = name.replace(/^At home:\s*/, '');
  if (travel) name = name.replace(/^(Transition|Travel):\s*/, '');
  if (!travel && !home) name = name.replace(/ → /g, ' & ');
  const flags = travel ? [] : [...new Set(span.coreCountries || span.countries || [])].map(countryEmoji).filter(Boolean);
  return [icon, ...flags, name].filter(Boolean).join(' ');
}
function oldestFirst(rows) {
  return [...rows].sort((a,b) => (a.observedFirst || a.firstLocalDate || '').localeCompare(b.observedFirst || b.firstLocalDate || '') || (a.key || '').localeCompare(b.key || ''));
}
function tags(span) {
  const result = [];
  const top = span.parentKey === null || span.level === 'top';
  const category = top ? categoryOf(span) : null;
  if (top) result.push([CATEGORIES[category], category==='business'?'business':'']);
  else if (span.activity === 'home') result.push(['Home','']);
  if (span.tripType === 'day-trip') result.push(['Day trip','']);
  if (span.tripType === 'overnight-trip') result.push(['Overnight trip','']);
  if (span.role === 'approach-or-return') result.push(['Along the way','']);
  else if (span.role === 'airport-connection') result.push(['Flight connection','']);
  else if (span.role === 'return-transit') result.push(['Return journey','']);
  else if (span.role === 'day-visit') result.push(['Day visit','']);
  if (span.purpose === 'business' && category !== 'business') result.push(['Business','business']);
  else if (span.purpose === 'mixed' && category !== 'business') result.push(['Includes business','business']);
  return result;
}
// Keep distinct visits in the data, but show one row for each same-day
// destination within its parent. Keep the first occurrence in travel order.
function timelineRows(rows) {
  const groups = new Map();
  for (const span of oldestFirst(rows)) {
    const day = span.firstLocalDate;
    const countries = [...new Set(span.coreCountries || span.countries || [])].sort();
    const name = span.name?.normalize('NFC').trim().toLowerCase();
    const sameDayPlace = span.kind === 'destination' && !span.childCount
      && day && day === span.lastLocalDate && name && countries.length;
    const key = sameDayPlace ? JSON.stringify([span.parentKey, day, countries, name]) : Symbol();
    if (!groups.has(key)) groups.set(key, { span, labels: new Map() });
    const { labels } = groups.get(key);
    for (const label of tags(span)) labels.set(label[0], label);
  }
  return groups.values();
}
function renderSpans(container, spans) {
  for (const { span, labels } of timelineRows(spans)) {
    container.appendChild(renderSpan(span, labels.values()));
  }
}
function renderSpan(span, rowTags = tags(span)) {
  const details = el(span.childCount ? 'details' : 'article',`span ${span.activity === 'home' ? 'home' : span.activity === 'transition' ? 'transition' : 'trip'}`);
  const summary = el(span.childCount ? 'summary' : 'div',span.childCount ? '' : 'span-summary'); summary.appendChild(el('span','arrow'));
  const main = el('div','span-main'); const title = el('div','name',spanTitle(span)); main.appendChild(title);
  const labels = el('div','tags'); for (const [text,style] of rowTags) labels.appendChild(el('span',`tag ${style}`,text));
  main.appendChild(labels);
  summary.append(main,el('span','date',dateLabel(span)),spanMenu(span,details,title)); details.appendChild(summary);
  if (!span.childCount) {
    details.classList.add('leaf');
    return details;
  }
  const children = el('div','children'); details.appendChild(children);
  let loaded = false, loading = false;
  async function loadChildren() {
    if (loading) return; loading = true; const stamp = version;
    const message = el('div','message','Loading places…'); children.appendChild(message);
    try {
      // Collect before sorting so chronology is consistent across API pages.
      // No records are persisted.
      const rows = [], seen = new Set(); let cursor = null;
      do {
        const query = new URLSearchParams({limit:'100'}); if (cursor) query.set('cursor',cursor);
        const data = await request(`/timeline/spans/${encodeURIComponent(span.key)}/children?${query}`);
        if (stamp !== version) return;
        rows.push(...data.spans); cursor = data.nextCursor;
        if (cursor && seen.has(cursor)) throw new Error('Repeated timeline cursor');
        if (cursor) seen.add(cursor);
      } while (cursor);
      renderSpans(children, rows);
      loaded = true;
      if (!rows.length) children.appendChild(el('div','message','No smaller spans yet.'));
    } catch (error) {
      if (error.message !== 'sign-in' && error.name !== 'AbortError' && stamp === version) {
        const retry=el('button','','Couldn’t load places — retry');retry.type='button';retry.addEventListener('click',()=>{retry.remove();loadChildren();});children.appendChild(retry);
      }
    } finally { message.remove(); loading = false; }
  }
  details.addEventListener('toggle',()=>{if(details.open&&!loaded)loadChildren();});
  return details;
}
// Three-dots menu: rename in place (Return saves, Escape cancels) or delete.
// Edits are saved as reviewed decisions, so the next cleanup run keeps them.
let openMenu = null;
function closeMenu() { if (!openMenu) return; openMenu.list.hidden = true; openMenu.button.setAttribute('aria-expanded','false'); openMenu = null; }
document.addEventListener('click', event => { if (openMenu && !openMenu.root.contains(event.target)) closeMenu(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && openMenu) { const { button } = openMenu; closeMenu(); button.focus(); } });
// Clicks inside a <summary> would otherwise open or close the row.
const keepRow = event => { event.preventDefault(); event.stopPropagation(); };
function spanMenu(span, row, title) {
  const root = el('div','menu');
  const button = el('button','menu-button','⋯'); button.type = 'button';
  button.setAttribute('aria-label',`Actions for ${plainName(span) || 'span'}`); button.setAttribute('aria-haspopup','true'); button.setAttribute('aria-expanded','false');
  const list = el('div','menu-list'); list.hidden = true; list.setAttribute('role','menu');
  const item = (text, action) => { const b = el('button','',text); b.type = 'button'; b.setAttribute('role','menuitem');
    b.addEventListener('click', event => { keepRow(event); closeMenu(); action(); }); list.appendChild(b); };
  item('Rename', () => startRename(span, title));
  const home = span.activity === 'home' || span.kind === 'stay';
  if (!home) item('Delete', () => deleteRow(span, row));
  button.addEventListener('click', event => {
    keepRow(event);
    const opening = list.hidden; closeMenu();
    if (opening) { list.hidden = false; button.setAttribute('aria-expanded','true'); openMenu = { root, list, button }; list.querySelector('button')?.focus(); }
  });
  root.addEventListener('keydown', event => { if (event.key === ' ' || event.key === 'Enter') event.stopPropagation(); });
  root.append(button, list);
  return root;
}
function startRename(span, title) {
  if (title.querySelector('input')) return;
  const before = plainName(span);
  const input = el('input','name-input'); input.type = 'text'; input.value = before; input.maxLength = 120;
  input.setAttribute('aria-label','Name');
  title.replaceChildren(input); input.focus(); input.select();
  let busy = false;
  const finish = () => { title.textContent = spanTitle(span); };
  input.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); });
  input.addEventListener('keyup', event => { if (event.key === ' ') event.preventDefault(); });
  input.addEventListener('keydown', async event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); finish(); return; }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const name = input.value.replace(/\s+/g,' ').trim();
    if (!name || name === before) { finish(); return; }
    busy = true; input.disabled = true;
    try { const result = await edit('PATCH', `/timeline/spans/${encodeURIComponent(span.key)}`, { name }); span.name = result.name; finish(); }
    catch (error) { input.disabled = false; busy = false; input.focus(); if (error.message !== 'sign-in') status.textContent = 'Couldn’t rename that span. Try again.'; }
  });
  input.addEventListener('blur', () => { if (!busy && title.contains(input)) finish(); });
}
async function deleteRow(span, row) {
  if (!confirm(`Delete “${plainName(span)}”? Its photos will be left out of the timeline.`)) return;
  try {
    await edit('DELETE', `/timeline/spans/${encodeURIComponent(span.key)}`);
    const container = row.parentElement; row.remove();
    if (container === list) {topRows=topRows.filter(item=>item.key!==span.key);renderTopSpans();}
    else if (container && !container.querySelector('.span')) container.appendChild(el('div','message','No smaller spans yet.'));
  } catch (error) {
    if (error.message !== 'sign-in') status.textContent = error.message === 'not_deletable' ? 'Home stays can’t be deleted.' : 'Couldn’t delete that span. Try again.';
  }
}
async function loadSpans(reset = false) {
  if (reset) { version++; controller.abort(); controller = new AbortController(); list.replaceChildren(); topRows=[]; nextCursor=null; }
  const stamp = version; more.disabled = true; status.textContent='Loading timeline…';
  const query = new URLSearchParams({limit:'100'});
  if (year.value !== 'all') { query.set('from',`${year.value}-01-01`);query.set('to',`${Number(year.value)+1}-01-01`); }
  if (nextCursor) query.set('cursor',nextCursor);
  try {
    const rows = [], seen = new Set(); let cursor = null;
    do {
      if (cursor) query.set('cursor',cursor);
      const data = await request(`/timeline?${query}`);
      if (stamp !== version) return;
      rows.push(...data.spans); cursor = data.nextCursor;
      if (cursor && seen.has(cursor)) throw new Error('Repeated timeline cursor');
      if (cursor) seen.add(cursor);
    } while (cursor);
    topRows=rows;renderTopSpans();
    nextCursor=null;more.hidden=true;
  } catch (error) {
    if (error.message !== 'sign-in' && error.name !== 'AbortError') status.textContent='Couldn’t load the timeline. Try again shortly.';
  } finally { more.disabled=false; }
}
async function initialize() {
  clearPrivateView(); signedOut.hidden=true;status.textContent='Checking access…';
  const stamp=version;
  try {
    const data=await request('/timeline/years'); if(stamp!==version)return;
    const previous=year.value||savedYear();year.replaceChildren();
    for(const value of [...data.years].sort((a,b)=>a-b)) {const option=el('option','',String(value));option.value=String(value);year.appendChild(option);}
    const all=el('option','','All years');all.value='all';year.appendChild(all);
    if([...year.options].some(option=>option.value===previous))year.value=previous;
    else if(data.years.length)year.value=String(Math.max(...data.years));
    panel.hidden=false;controls.hidden=false;await loadSpans(true);
  } catch(error) {
    if(error.message!=='sign-in'&&error.name!=='AbortError')status.textContent='The timeline is unavailable. Try again shortly.';
  }
}
// Only the chosen year (a number) is kept, per tab, so a reload stays on it;
// a new window starts on the latest year.
const YEAR_KEY='timeline-year';
function savedYear(){try{return sessionStorage.getItem(YEAR_KEY)||'';}catch{return '';}}
year.addEventListener('change',()=>{try{sessionStorage.setItem(YEAR_KEY,year.value);}catch{}loadSpans(true);});
more.addEventListener('click',()=>loadSpans());
document.getElementById('check-again').addEventListener('click',initialize);
window.addEventListener('pagehide',clearPrivateView);
window.addEventListener('pageshow',event=>{if(event.persisted)initialize();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearPrivateView();else initialize();});
initialize();
