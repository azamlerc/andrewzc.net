const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../timeline.js'),'utf8');

class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.hidden=false;this.className='';this._value=undefined;this._text='';this.disabled=false;this.style={};}
  set textContent(value){this._text=value;this.children=[];}get textContent(){return this._text;}
  set innerHTML(_value){throw new Error('Unsafe HTML rendering');}
  set value(value){this._value=value;}get value(){return this._value??this.children[0]?.value??'';}
  get options(){return this.children;}
  get classList(){return{add:value=>{this.className+=' '+value;},toggle:(value,on)=>{this.className=this.className.split(' ').filter(v=>v!==value).concat(on?[value]:[]).join(' ');}};}
  appendChild(child){this.children.push(child);child.parent=this;return child;}
  append(...children){children.forEach(c=>this.appendChild(c));}
  replaceChildren(...children){this.children=[];this.append(...children);}
  addEventListener(name,fn){this.listeners[name]=fn;}
  setAttribute(name,value){(this.attributes||={})[name]=String(value);}
  contains(node){for(;node;node=node.parent)if(node===this)return true;return false;}
  focus(){}select(){}showModal(){this.open=true;}close(){this.open=false;}
  querySelector(selector){const tag=selector.replace(/[^a-z].*$/,'');const find=n=>n.children.find(c=>c.tagName===tag)||n.children.map(find).find(Boolean);return find(this)||null;}querySelectorAll(){return[];}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
}
async function fixture(location={hostname:'andrewzc.net',origin:'https://andrewzc.net'}){
  const ids=Object.fromEntries(['timeline-panel','year-overview','timeline-controls','signed-out','status','spans','year','previous-year','next-year','load-more','collapse','check-again','options','timeline-options','options-clear','options-ok','show-home','show-trips','show-work'].map(id=>[id,new Element()]));
  const calls=[];let unauthorized=false;
  const context=vm.createContext({
    document:{getElementById:id=>ids[id],createElement:tag=>new Element(tag),addEventListener(){}},
    window:{addEventListener(){}},location,
    URL,URLSearchParams,AbortController,Intl,Date,console,history:{pushState(_a,_b,url){const u=new URL(url);location.href=u.href;location.search=u.search;}},
    fetch:async(url,options)=>{
      calls.push({url,options});if(unauthorized)return{status:401,ok:false};
      return{status:200,ok:true,json:async()=>url.includes('/years')?{years:[2026]}:
        {spans:[{key:'trip:test',name:'<img src=x onerror=alert(1)>',kind:'trip',firstLocalDate:'2026-10-01',lastLocalDate:'2026-10-02',childCount:0,reviewStatus:'draft'}],nextCursor:null}};
    },
  });
  await vm.runInContext(source,context);
  return{ids,calls,context,expire:()=>{unauthorized=true;}};
}
test('timeline renders names as text, uses private fetch options and does not embed private records',async()=>{
  const f=await fixture();assert.equal(f.ids.spans.children.length,1);
  assert.equal(f.ids.spans.children[0].tagName,'article');
  const name=f.ids.spans.children[0].children[0].children[1].children[0];
  assert.equal(name.textContent,'<img src=x onerror=alert(1)>');
  for(const call of f.calls){assert.equal(call.options.cache,'no-store');assert.equal(call.options.credentials,'include');assert.equal(call.options.referrerPolicy,'no-referrer');}
  assert.equal(f.ids['timeline-panel'].hidden,false);
});
test('only linked timeline entries render an encoded trip page link',async()=>{
  const f=await fixture();
  const span={key:'trip:linked',name:'Mid Atlantic',kind:'trip',firstLocalDate:'2022-12-21',lastLocalDate:'2022-12-30'};
  assert.equal(f.context.renderSpan(span).querySelector('a'),null);

  const linked=f.context.renderSpan({...span,tripPageKey:'america-2022&other=value',childCount:2});
  const link=linked.querySelector('a');
  assert.equal(link.href,'trip.html?id=america-2022%26other%3Dvalue');
  assert.equal(link.textContent,'Open trip page');
  assert.equal(link.attributes['aria-label'],'Open trip page for Mid Atlantic');
});
test('authorization failure clears all previously rendered private spans',async()=>{
  const f=await fixture();f.expire();await assert.rejects(f.context.request('/timeline'),/sign-in/);
  assert.equal(f.ids.spans.children.length,0);assert.equal(f.ids['timeline-panel'].hidden,true);assert.equal(f.ids['signed-out'].hidden,false);
});
test('leaving the page clears the private view rather than preserving a browser history snapshot',async()=>{
  const f=await fixture();f.context.clearPrivateView();assert.equal(f.ids.spans.children.length,0);assert.equal(f.ids['timeline-panel'].hidden,true);
});
test('an embedded timeline makes no API requests',()=>{
  let calls=0;const body=new Element();
  assert.throws(()=>vm.runInNewContext(source,{window:{top:{},self:{}},document:{body},fetch:()=>{calls++;}}),/Embedded timelines/);
  assert.equal(calls,0);
});
test('local and deployed frontends always request the same remote API',async()=>{
  for(const origin of ['http://localhost:3000','http://127.0.0.1:5500','https://andrewzc.net']){
    const f=await fixture({origin,hostname:new URL(origin).hostname});
    assert.ok(f.calls.length>=2);
    for(const call of f.calls)assert.ok(call.url.startsWith('https://api.andrewzc.net/timeline'));
  }
});

test('compact titles use a Home badge,, country and transport emoji without routine Draft badges',async()=>{
  const f=await fixture();
  assert.equal(f.context.spanTitle({name:'At home: Brussels',activity:'home',countries:['BE']}),'🇧🇪 Brussels');
  assert.equal(f.context.spanTitle({name:'Madrid & Canary Islands',coreCountries:['ES','ES-CN']}),'🇪🇸 🇮🇨 Madrid & Canary Islands');
  assert.equal(f.context.spanTitle({name:'Transition: Brussels → Guise',kind:'transit',modes:['car']}),'🚗 Brussels → Guise');
  assert.equal(f.context.spanTitle({name:'Northern France',kind:'trip',parentKey:null,modes:['car'],countries:['FR']}),'🇫🇷 Northern France');
  assert.equal(f.context.spanTitle({name:'Stockholm & Oslo',kind:'trip',level:'top',modes:['flight'],countries:['SE','NO']}),'🇸🇪 🇳🇴 Stockholm & Oslo');
  assert.equal(f.context.spanTitle({name:'Travel: Paris → New York',kind:'transit',parentKey:'stay:ny',modes:['flight']}),'✈️ Paris → New York');
  assert.equal(f.context.tags({reviewStatus:'draft',tripType:'longer-trip',activity:'home'}).map(t=>t[0]).join(),'Home');
});
test('expanded children are oldest first across API pagination',async()=>{
  const f=await fixture();let page=0;
  f.context.fetch=async()=>({status:200,ok:true,json:async()=>++page===1?
    {spans:[{key:'old',name:'Older',firstLocalDate:'2026-01-01',lastLocalDate:'2026-01-01'}],nextCursor:'next'}:
    {spans:[{key:'new',name:'Newer',firstLocalDate:'2026-02-01',lastLocalDate:'2026-02-01'}],nextCursor:null}});
  const details=f.context.renderSpan({key:'parent',name:'Parent',childCount:2,firstLocalDate:'2026-01-01',lastLocalDate:'2026-02-01'});
  details.open=true;details.listeners.toggle();await new Promise(setImmediate);
  const names=details.children[1].children.map(child=>child.children[0].children[1].children[0].textContent);
  assert.deepEqual(names,['Older','Newer']);assert.equal(page,2);
});

test('same-day destination repeats collapse across pages without hiding other places or dates',async()=>{
  const f=await fixture();
  const place=(key,name,day='2026-10-28',countries=['US'],extra={})=>({
    key,name,kind:'destination',countries,firstLocalDate:day,lastLocalDate:day,...extra,
  });
  const geneva=place('a','Geneva, NY');
  const waterloo=place('b','Waterloo');
  let page=0;
  f.context.fetch=async()=>({status:200,ok:true,json:async()=>++page===1
    ? {spans:[geneva,waterloo],nextCursor:'next'}
    : {spans:[
      place('c','Geneva, NY','2026-10-28',['US'],{needsReview:true}),
      place('d','Waterloo'),
      place('e','Waterloo','2026-10-28',['BE']),
      place('f','Geneva, NY','2026-10-29'),
    ],nextCursor:null}});
  const details=f.context.renderSpan({key:'parent',name:'Parent',childCount:6,
    firstLocalDate:'2026-10-28',lastLocalDate:'2026-10-29'});
  details.open=true;details.listeners.toggle();await new Promise(setImmediate);
  const rows=details.children[1].children.map(child=>child.children[0].children[1]);
  assert.deepEqual(rows.map(row=>row.children[0].textContent),[
    '🇺🇸 Geneva, NY','🇺🇸 Waterloo','🇧🇪 Waterloo','🇺🇸 Geneva, NY',
  ]);
  assert.equal(rows[0].children[1].children.length,0);
  assert.equal(geneva.needsReview,undefined);
});

test('top-level pagination is collected before sorting oldest first',async()=>{
  const f=await fixture();let page=0;
  f.context.fetch=async()=>({status:200,ok:true,json:async()=>++page===1?
    {spans:[{key:'new',name:'Newer',firstLocalDate:'2026-02-01',lastLocalDate:'2026-02-01'}],nextCursor:'next'}:
    {spans:[{key:'old',name:'Older',firstLocalDate:'2026-01-01',lastLocalDate:'2026-01-01'}],nextCursor:null}});
  await f.context.loadSpans(true);
  assert.deepEqual(f.ids.spans.children.map(child=>child.children[0].children[1].children[0].textContent),['Older','Newer']);
  assert.equal(page,2);
});

const press=(input,key)=>input.listeners.keydown({key,preventDefault(){},stopPropagation(){}});
const click=button=>button.listeners.click({preventDefault(){},stopPropagation(){}});
test('row menu renames in place: Return saves via PATCH and restores the title',async()=>{
  const f=await fixture();const row=f.context.renderSpan({key:'trip:a',name:'Venice → Budapest',kind:'trip',countries:['IT'],firstLocalDate:'2026-01-01',lastLocalDate:'2026-01-02'});
  const summary=row.children[0],title=summary.children[1].children[0],menu=summary.children[3];
  const [button,list]=menu.children;assert.equal(list.children.map(b=>b.textContent).join(),'Rename,Delete');
  click(button);assert.equal(list.hidden,false);click(list.children[0]);
  const input=title.children[0];assert.equal(input.tagName,'input');assert.equal(input.value,'Venice & Budapest');
  f.context.fetch=async(url,options)=>{f.calls.push({url,options});return{status:200,ok:true,json:async()=>({key:'trip:a',name:'Balkans'})};};
  input.value='Balkans';await press(input,'Enter');
  const call=f.calls.at(-1);assert.equal(call.options.method,'PATCH');assert.equal(call.options.body,'{"name":"Balkans"}');
  assert.ok(call.url.endsWith('/timeline/spans/trip%3Aa'));assert.equal(call.options.credentials,'include');
  assert.equal(title.textContent,'🇮🇹 Balkans');assert.equal(title.children.length,0);
});
test('Escape cancels a rename without saving; home stays offer no Delete',async()=>{
  const f=await fixture();const row=f.context.renderSpan({key:'stay:a',name:'At home: Den Haag',kind:'stay',activity:'home',countries:['NL'],firstLocalDate:'2026-01-01',lastLocalDate:'2026-01-02'});
  const summary=row.children[0],title=summary.children[1].children[0],[button,list]=summary.children[3].children;
  assert.equal(list.children.map(b=>b.textContent).join(),'Rename');
  click(list.children[0]);const before=f.calls.length;press(title.children[0],'Escape');
  assert.equal(f.calls.length,before);assert.equal(title.textContent,'🇳🇱 Den Haag');
});


test('three exclusive categories follow primary purpose rather than side-trip transport modes',async()=>{
  const f=await fixture();const category=f.context.categoryOf;
  assert.equal(category({activity:'home',purpose:'mixed'}),'home');
  assert.equal(category({category:'business'}),'work');
  assert.equal(category({purpose:'business'}),'work');
  assert.deepEqual([...f.context.readHidden('?hide=business')],['work']);
  assert.equal(category({kind:'trip',purpose:'mixed',modes:['flight']}),'work');
  assert.equal(category({kind:'trip',purpose:'unknown',modes:['flight']}),'trips');
  assert.equal(category({kind:'transit',modes:['flight']}),'trips');
  assert.equal(category({kind:'stay',activity:'visit'}),'trips');
});
test('Options writes compact hide parameters, preserves other URL state and only filters roots',async()=>{
  const f=await fixture({origin:'https://andrewzc.net',href:'https://andrewzc.net/timeline.html?x=1#test',search:'?x=1'});
  const rows=['home','trips','work'].map((category,i)=>({key:category,name:category,category,parentKey:null,childCount:0,firstLocalDate:`2026-01-0${i+1}`,lastLocalDate:`2026-01-0${i+1}`}));
  f.context.fetch=async()=>({status:200,ok:true,json:async()=>({spans:rows,nextCursor:null})});await f.context.loadSpans(true);
  f.context.setHidden(['work','flights']);assert.equal(f.ids.spans.children.length,2);
  assert.match(f.context.location.href,/hide=work/);assert.match(f.context.location.href,/x=1/);assert.match(f.context.location.href,/#test$/);
  const nested=new Element();f.context.renderSpans(nested,[{...rows[2],parentKey:'trip:parent'}]);assert.equal(nested.children.length,1);
  f.context.setHidden(Object.keys({home:1,trips:1,work:1}));assert.equal(f.ids.spans.children.length,0);
  f.context.setHidden([]);assert.equal(f.ids.spans.children.length,3);assert.ok(!f.context.location.href.includes('hide='));
  f.context.clearPrivateView();f.context.setHidden([]);assert.equal(f.ids.spans.children.length,0);
});
test('Options initializes from URL and applies checkboxes with OK or resets with Clear',async()=>{
  const f=await fixture({origin:'https://andrewzc.net',href:'https://andrewzc.net/timeline.html?hide=work,flights,unknown',search:'?hide=work,flights,unknown'});
  f.ids.options.listeners.click();assert.equal(f.ids['timeline-options'].open,true);assert.equal(f.ids['show-work'].checked,false);assert.equal(f.ids['show-home'].checked,true);
  f.ids['options-ok'].listeners.click();assert.match(f.context.location.href,/hide=work/);assert.ok(!f.context.location.href.includes('flights'));assert.equal(f.ids['timeline-options'].open,false);
  f.ids['options-clear'].listeners.click();assert.ok(!f.context.location.href.includes('hide='));
});

test('review metadata never creates a Needs review badge',async()=>{
  const f=await fixture();assert.ok(!f.context.tags({parentKey:null,activity:'home',needsReview:true}).some(([text])=>text==='Needs review'));
});


test('year arrows navigate available years, respect endpoints and disable for All years',async()=>{
  const f=await fixture();
  f.ids.year.replaceChildren();
  for(const value of ['2023','2025','2026','all']){const option=new Element('option');option.value=value;f.ids.year.appendChild(option);}
  f.ids.year.value='2025';f.context.updateYearArrows();
  assert.equal(f.ids['previous-year'].disabled,false);assert.equal(f.ids['next-year'].disabled,false);
  await f.ids['previous-year'].listeners.click();assert.equal(f.ids.year.value,'2023');assert.equal(f.ids['previous-year'].disabled,true);
  assert.match(f.calls.at(-1).url,/from=2023-01-01/);
  await f.ids['previous-year'].listeners.click();assert.equal(f.ids.year.value,'2023');
  await f.ids['next-year'].listeners.click();assert.equal(f.ids.year.value,'2025');
  await f.ids['next-year'].listeners.click();assert.equal(f.ids.year.value,'2026');assert.equal(f.ids['next-year'].disabled,true);
  f.ids.year.value='all';await f.ids.year.listeners.change();
  assert.equal(f.ids['previous-year'].disabled,true);assert.equal(f.ids['next-year'].disabled,true);
  assert.ok(!f.calls.at(-1).url.includes('from='));
  await f.ids['previous-year'].listeners.click();assert.equal(f.ids.year.value,'all');
});

test('year overview clips cross-year spans, handles leap days and stacks genuine overlaps',async()=>{
  const f=await fixture();
  const rows=[
    {key:'us',name:'New York',category:'home',countries:['US'],firstLocalDate:'2023-12-10',lastLocalDate:'2024-01-31'},
    {key:'eu',category:'home',countries:['FR','BE'],firstLocalDate:'2024-02-01',lastLocalDate:'2025-01-10'},
    {key:'na',category:'trips',countries:['CA'],firstLocalDate:'2024-02-29',lastLocalDate:'2024-02-29'},
    {key:'e1',category:'trips',countries:['IT'],firstLocalDate:'2024-03-01',lastLocalDate:'2024-03-20'},
    {key:'e2',category:'trips',countries:['DE'],firstLocalDate:'2024-03-05',lastLocalDate:'2024-03-15'},
    {key:'work',category:'work',countries:['US'],firstLocalDate:'2024-06-01',lastLocalDate:'2024-06-30'},
    {key:'other',category:'trips',countries:['MX','CO'],firstLocalDate:'2024-06-01',lastLocalDate:'2024-06-30'},
    {key:'outside',category:'trips',countries:['JP'],firstLocalDate:'2023-01-01',lastLocalDate:'2023-02-01'},
  ];
  const model=f.context.overviewModel(rows,'2024');assert.equal(model.days,366);assert.equal(model.rows.length,6);
  const us=model.rows.find(r=>r.key==='us-home').items[0];assert.equal(us.left,0);assert.equal(us.days,31);assert.equal(us.continuesBefore,true);
  const leap=model.rows.find(r=>r.key==='north-america-trips').items[0];assert.equal(leap.days,1);assert.equal(leap.width,100/366);
  assert.equal(model.rows.find(r=>r.key==='europe-trips').lanes,2);
  assert.equal(model.rows.find(r=>r.key==='europe-home').items[0].continuesAfter,true);
  assert.equal(model.months.length,12);assert.ok(Math.abs(model.months.reduce((n,m)=>n+m.width,0)-100)<1e-8);
  assert.equal(f.context.overviewModel(rows,'all'),null);
});

test('overview geography uses curated countries with a valid fallback for custom emoji titles',async()=>{
  const f=await fixture();
  assert.equal(f.context.overviewRow({category:'home',countries:['US']}),'us-home');
  assert.equal(f.context.overviewRow({category:'home',countries:['BE','FR']}),'europe-home');
  assert.equal(f.context.overviewRow({category:'trips',countries:['MD']}),'europe-trips');
  assert.equal(f.context.overviewRow({category:'trips',countries:['US','CA']}),'north-america-trips');
  assert.equal(f.context.overviewRow({category:'trips',coreCountries:['ES','ES-CN']}),'europe-trips');
  assert.equal(f.context.overviewRow({category:'work',countries:['GB']}),'work');
  for(const [country,region] of [['MX','latin-america'],['CO','latin-america'],['SN','africa'],['KR','asia'],['AU','oceania']]){
    assert.equal(f.context.overviewRow({category:'trips',countries:[country]}),`${region}-trips`);
    assert.equal(f.context.overviewRow({category:'work',countries:[country]}),'work');
  }
  assert.equal(f.context.overviewRow({category:'trips',coreCountries:['🌭'],countries:['DE','BE']}),'europe-trips');
});

test('overview uses only relevant rows, keeps flag labels on narrow spans and clears on logout or All years',async()=>{
  const f=await fixture();f.ids.year.value='2026';
  const row={key:'tiny',name:'Azores',category:'trips',countries:['PT'],firstLocalDate:'2026-10-22',lastLocalDate:'2026-10-23'};
  f.context.renderYearOverview([row]);const chart=f.ids['year-overview'];assert.equal(chart.hidden,false);
  const grid=chart.children[0].children[0];assert.equal(grid.children.length,2);
  const track=grid.children[1].children[1],bar=track.children.find(x=>x.tagName==='button');
  assert.match(bar.className,/compact/);assert.equal(bar.children[0].textContent,'🇵🇹');assert.match(bar.attributes['aria-label'],/Azores/);
  assert.ok(!source.includes('overviewEyebrow'));
  assert.match(f.context.dateLabel({...row,boundaryStatus:'approximate'}),/^Approx\. /);
  assert.ok(!f.context.dateLabel({...row,boundaryStatus:'user-reported'}).startsWith('Approx.'));
  assert.equal(bar.title,undefined);assert.equal(chart.children.length,1);
  assert.equal(bar.children[2].className,'overviewTooltip');assert.match(bar.children[2].textContent,/Azores/);
  f.ids.year.value='all';f.context.renderYearOverview([row]);assert.equal(chart.hidden,true);assert.equal(chart.children.length,0);
  f.ids.year.value='2026';f.context.renderYearOverview([row]);f.context.clearPrivateView();assert.equal(chart.hidden,true);assert.equal(chart.children.length,0);
});

test('clicking an overview bar opens and scrolls to the corresponding timeline span',async()=>{
  const f=await fixture();f.ids.year.value='2026';let scrolled=false,focused=false;
  const target={tagName:'DETAILS',open:false,scrollIntoView:()=>{scrolled=true;},querySelector:()=>({focus:()=>{focused=true;}})};
  const original=f.context.document.getElementById;f.context.document.getElementById=id=>id==='timeline-span-trip:go'?target:original(id);
  f.context.renderYearOverview([{key:'trip:go',name:'Trip',category:'trips',countries:['FR'],firstLocalDate:'2026-03-01',lastLocalDate:'2026-03-20'}]);
  const grid=f.ids['year-overview'].children[0].children[0];const bar=grid.children[1].children[1].children.find(x=>x.tagName==='button');
  bar.listeners.click();assert.equal(target.open,true);assert.equal(scrolled,true);assert.equal(focused,true);
});
