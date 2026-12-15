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
const overview = document.getElementById('year-overview');
const year = document.getElementById('year');
const previousYear = document.getElementById('previous-year');
const nextYear = document.getElementById('next-year');
const more = document.getElementById('load-more');
let nextCursor = null, version = 0, controller = new AbortController();
const CATEGORIES = {home:'Home',trips:'Trips',work:'Work'};
let topRows = [], hiddenCategories = readHidden(location.search || '');
const optionsButton = document.getElementById('options');
const optionsDialog = document.getElementById('timeline-options');
function readHidden(search) {
  return new Set((new URLSearchParams(search).get('hide') || '').split(',').map(key=>key==='business'?'work':key).filter(key=>Object.hasOwn(CATEGORIES,key)));
}
function categoryOf(span) {
  if(span.category==='business')return 'work';
  if (Object.hasOwn(CATEGORIES,span.category)) return span.category;
  // Compatible with the existing remote API until category is projected there.
  if (span.activity === 'home' || (!span.activity && span.kind === 'stay')) return 'home';
  return ['work','business','mixed'].includes(span.purpose) ? 'work' : 'trips';
}
function renderTopSpans() {
  closeMenu(); list.replaceChildren();
  const visible=topRows.filter(span=>!hiddenCategories.has(categoryOf(span)));
  renderSpans(list,visible);
  renderYearOverview(visible);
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
  list.replaceChildren(); overview.replaceChildren();overview.hidden=true; panel.hidden = true; controls.hidden = true; more.hidden = true; nextCursor = null;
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
  const label=a === b ? format(a) : `${format(a)} – ${format(b)}`;
  return span.boundaryStatus==='approximate'?`Approx. ${label}`:label;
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
  const top = span.parentKey === null || span.level === 'top';
  const icon = top || home ? '' : travel ? (modeIcon || '🧳') : span.kind === 'trip' ? modeIcon || '' : '';
  if (home) name = name.replace(/^At home:\s*/, '');
  if (travel) name = name.replace(/^(Transition|Travel):\s*/, '');
  if (!travel && !home) name = name.replace(/ → /g, ' & ');
  const flags = travel ? [] : [...new Set(span.coreCountries || span.countries || [])].map(countryEmoji).filter(Boolean);
  return [icon, ...flags, name].filter(Boolean).join(' ');
}
// A calendar overview of the same authenticated, filtered top-level records.
// Local dates define the display days; gaps remain gaps, never inferred stays.
const GANTT_ROWS = [
  {key:'us-home',name:'United States',kind:'Home',color:'jade'},
  {key:'north-america-trips',name:'North America',kind:'Trips',color:'terra'},
  {key:'europe-home',name:'Europe',kind:'Home',color:'blue'},
  {key:'europe-trips',name:'Europe',kind:'Trips',color:'violet'},
  {key:'latin-america-trips',name:'Latin America',kind:'Trips',color:'rose'},
  {key:'africa-trips',name:'Africa',kind:'Trips',color:'sand'},
  {key:'asia-trips',name:'Asia',kind:'Trips',color:'teal'},
  {key:'oceania-trips',name:'Oceania',kind:'Trips',color:'sky'},
  {key:'other-home',name:'Other homes',kind:'Home',color:'jade'},
  {key:'unlocated-trips',name:'Unlocated',kind:'Trips',color:'terra'},
  {key:'work',name:'Work',kind:'Trips',color:'gold'},
];
const CONTINENT_COUNTRIES = {
  'north-america': 'US CA GL BM PM',
  'latin-america': 'MX CR PA GT BZ HN SV NI CU DO HT JM BS BB TT AG DM GD KN LC VC AW CW SX BQ PR VI VG AI MS TC KY GP MQ BL MF AR BO BR CL CO EC FK GF GY PE PY SR UY VE',
  europe: 'AL AD AT BY BE BA BG HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MC MD ME NL MK NO PL PT RO RU SM RS SK SI ES ES-CN SE CH TR UA GB VA AX',
  africa: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
  asia: 'AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP KR OM PK PS PH QA SA SG LK SY TW TJ TH TL TM AE UZ VN YE',
  oceania: 'AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV VU WF',
};
const continentByCountry = new Map(Object.entries(CONTINENT_COUNTRIES).flatMap(([region,codes])=>codes.split(' ').map(code=>[code,region])));
function overviewCountries(span) {
  const valid=codes=>(codes||[]).filter(code=>/^[A-Z]{2}(?:-[A-Z0-9]+)?$/.test(code));
  const core=valid(span.coreCountries);
  return [...new Set(core.length?core:valid(span.countries))];
}
function overviewRow(span) {
  if(categoryOf(span)==='work')return 'work';
  const codes=overviewCountries(span), home=categoryOf(span)==='home';
  if(home)return codes.length&&codes.every(code=>code==='US')?'us-home'
    :codes.length&&codes.every(code=>continentByCountry.get(code)==='europe')?'europe-home':'other-home';
  // Curated destination countries exclude airport connections. For a journey
  // crossing regions, use the region represented by the most destinations;
  // ties follow the curated country order.
  const counts=new Map();
  for(const code of codes){const region=continentByCountry.get(code)||continentByCountry.get(code.split('-')[0]);if(region)counts.set(region,(counts.get(region)||0)+1);}
  const region=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  return region?`${region}-trips`:'unlocated-trips';
}
function overviewModel(spans, selectedYear) {
  const value=Number(selectedYear);
  if(!Number.isInteger(value)||value<1000||value>9998)return null;
  const start=Date.UTC(value,0,1),end=Date.UTC(value+1,0,1),day=86400000;
  const date=value=>{
    const local=typeof value==='string'?value.slice(0,10):'';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(local))return NaN;
    return Date.parse(`${local}T00:00:00Z`);
  };
  const rows=GANTT_ROWS.map(row=>({...row,items:[],lanes:0}));
  for(const span of spans){
    const first=date(span.firstLocalDate||span.observedFirst),last=date(span.lastLocalDate||span.observedLast);
    if(!Number.isFinite(first)||!Number.isFinite(last)||last<first||last<start||first>=end)continue;
    const from=Math.max(start,first),to=Math.min(end,last+day);
    const row=rows.find(row=>row.key===overviewRow(span));
    row.items.push({span,from,to,left:(from-start)/(end-start)*100,width:(to-from)/(end-start)*100,
      days:(to-from)/day,continuesBefore:first<start,continuesAfter:last+day>end});
  }
  for(const row of rows){
    const lanes=[];row.items.sort((a,b)=>a.from-b.from||a.to-b.to||String(a.span.key).localeCompare(String(b.span.key)));
    for(const item of row.items){let lane=lanes.findIndex(until=>until<=item.from);if(lane<0)lane=lanes.length;
      lanes[lane]=item.to;item.lane=lane;}
    row.lanes=lanes.length;
  }
  const months=Array.from({length:12},(_,i)=>({label:new Intl.DateTimeFormat(undefined,{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(value,i,1))),
    left:(Date.UTC(value,i,1)-start)/(end-start)*100,width:(Date.UTC(value,i+1,1)-Date.UTC(value,i,1))/(end-start)*100}));
  return {year:value,days:(end-start)/day,months,rows:rows.filter(row=>row.items.length)};
}
function renderYearOverview(spans) {
  overview.replaceChildren();overview.hidden=true;
  const model=overviewModel(spans,year.value);
  if(!model||!model.rows.length)return;
  const viewport=el('div','overviewViewport');viewport.tabIndex=0;viewport.setAttribute('aria-label','Scrollable year chart');
  const grid=el('div','overviewGrid');
  const axis=el('div','overviewAxis');axis.appendChild(el('div','overviewLabel overviewAxisLabel'));
  const months=el('div','overviewMonths');
  for(const month of model.months){const label=el('span','overviewMonth',month.label);label.style.left=`${month.left}%`;label.style.width=`${month.width}%`;months.appendChild(label);}
  axis.appendChild(months);grid.appendChild(axis);
  for(const row of model.rows){
    const line=el('div',`overviewRow ${row.color}`);const label=el('div','overviewLabel');label.append(el('span','overviewRegion',row.name),el('span','overviewKind',row.kind));line.appendChild(label);
    const track=el('div','overviewTrack');track.style.height=`${row.lanes*36+14}px`;
    for(const month of model.months){const mark=el('span','overviewGridline');mark.style.left=`${month.left}%`;mark.setAttribute('aria-hidden','true');track.appendChild(mark);}
    for(const item of row.items){
      const flags=overviewCountries(item.span).map(countryEmoji).filter(Boolean).join(' ');
      const name=plainName(item.span)||'Unclassified period';const purpose=categoryOf(item.span)==='work'?' · Work':'';
      const caption=`${flags} ${name} · ${dateLabel(item.span)}${purpose}`.trim();
      const bar=el('button',`overviewBar${item.width<3?' compact':''}${item.width<8?' short':''}${purpose?' businessBand':''}${item.continuesBefore?' continuesBefore':''}${item.continuesAfter?' continuesAfter':''}${item.left<2?' atStart':''}${item.left+item.width>98?' atEnd':''}`);
      bar.type='button';bar.setAttribute('aria-label',caption);
      bar.style.left=`min(${item.left}%, calc(100% - 6px))`;bar.style.width=`${item.width}%`;bar.style.top=`${item.lane*36+7}px`;
      const country=el('span','overviewFlags',flags);const title=el('span','overviewName',name);bar.append(country,title);
      const tooltip=el('span','overviewTooltip',caption);tooltip.setAttribute('aria-hidden','true');bar.appendChild(tooltip);
      const hide=()=>bar.classList.toggle('showTooltip',false);
      const show=()=>{
        const rect=bar.getBoundingClientRect(),box=tooltip.getBoundingClientRect();
        const width=document.documentElement.clientWidth;
        tooltip.style.left=`${Math.max(8,Math.min(rect.left+rect.width/2-box.width/2,width-box.width-8))}px`;
        tooltip.style.top=`${rect.top>=box.height+12?rect.top-box.height-8:rect.bottom+8}px`;
        bar.classList.add('showTooltip');
      };
      bar.addEventListener('mouseenter',show);bar.addEventListener('focus',show);
      bar.addEventListener('mouseleave',hide);bar.addEventListener('blur',hide);
      bar.addEventListener('keydown',event=>{if(event.key==='Escape')hide();});
      viewport.addEventListener('scroll',hide);
      bar.addEventListener('click',()=>{hide();const target=document.getElementById(`timeline-span-${item.span.key}`);if(!target)return;
        if(target.tagName.toLowerCase()==='details')target.open=true;
        target.scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});
        target.querySelector('summary')?.focus();
      });
      track.appendChild(bar);
    }
    line.appendChild(track);grid.appendChild(line);
  }
  viewport.appendChild(grid);overview.append(viewport);overview.hidden=false;
}

function oldestFirst(rows) {
  return [...rows].sort((a,b) => (a.observedFirst || a.firstLocalDate || '').localeCompare(b.observedFirst || b.firstLocalDate || '') || (a.key || '').localeCompare(b.key || ''));
}
function tags(span) {
  const result = [];
  const top = span.parentKey === null || span.level === 'top';
  const category = top ? categoryOf(span) : null;
  if (top) result.push([CATEGORIES[category], category==='work'?'business':'']);
  else if (span.activity === 'home') result.push(['Home','']);
  if (span.tripType === 'day-trip') result.push(['Day trip','']);
  if (span.tripType === 'overnight-trip') result.push(['Overnight trip','']);
  if (span.role === 'approach-or-return') result.push(['Along the way','']);
  else if (span.role === 'airport-connection') result.push(['Flight connection','']);
  else if (span.role === 'return-transit') result.push(['Return journey','']);
  else if (span.role === 'day-visit') result.push(['Day visit','']);
  if (['work','business'].includes(span.purpose) && category !== 'work') result.push(['Work','business']);
  else if (span.purpose === 'mixed' && category !== 'work') result.push(['Includes work','business']);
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
  details.id=`timeline-span-${span.key}`;
  const summary = el(span.childCount ? 'summary' : 'div',span.childCount ? '' : 'span-summary'); summary.appendChild(el('span','arrow'));
  const main = el('div','span-main'); const title = el('div','name',spanTitle(span)); main.appendChild(title);
  const labels = el('div','tags'); for (const [text,style] of rowTags) labels.appendChild(el('span',`tag ${style}`,text));
  main.appendChild(labels);
  if (span.tripPageKey) {
    const link = el('a','trip-page-link','Open trip page');
    link.href = `trip.html?id=${encodeURIComponent(span.tripPageKey)}`;
    link.setAttribute('aria-label',`Open trip page for ${plainName(span)}`);
    main.appendChild(link);
  }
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
  const finish = () => { title.textContent = spanTitle(span);renderYearOverview(topRows.filter(row=>!hiddenCategories.has(categoryOf(row)))); };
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
  if (reset) { version++; controller.abort(); controller = new AbortController(); list.replaceChildren(); overview.replaceChildren();overview.hidden=true;topRows=[]; nextCursor=null; }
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
    updateYearArrows();
    panel.hidden=false;controls.hidden=false;await loadSpans(true);
  } catch(error) {
    if(error.message!=='sign-in'&&error.name!=='AbortError')status.textContent='The timeline is unavailable. Try again shortly.';
  }
}
// Only the chosen year (a number) is kept, per tab, so a reload stays on it;
// a new window starts on the latest year.
const YEAR_KEY='timeline-year';
function savedYear(){try{return sessionStorage.getItem(YEAR_KEY)||'';}catch{return '';}}
function availableYears() {
  return [...year.options].map(option=>Number(option.value)).filter(Number.isFinite).sort((a,b)=>a-b);
}
function updateYearArrows() {
  const years=availableYears(), index=years.indexOf(Number(year.value));
  previousYear.disabled=index<=0;
  nextYear.disabled=index<0 || index>=years.length-1;
}
function selectYear() {
  updateYearArrows();
  try{sessionStorage.setItem(YEAR_KEY,year.value);}catch{}
  return loadSpans(true);
}
function stepYear(direction) {
  const years=availableYears(), index=years.indexOf(Number(year.value));
  if(index<0 || !years[index+direction])return;
  year.value=String(years[index+direction]);
  return selectYear();
}
year.addEventListener('change',selectYear);
previousYear.addEventListener('click',()=>stepYear(-1));
nextYear.addEventListener('click',()=>stepYear(1));
more.addEventListener('click',()=>loadSpans());
document.getElementById('check-again').addEventListener('click',initialize);
window.addEventListener('pagehide',clearPrivateView);
window.addEventListener('pageshow',event=>{if(event.persisted)initialize();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearPrivateView();else initialize();});
initialize();
