const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../timeline.js'),'utf8');

class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.listeners={};this.hidden=false;this.className='';this._value=undefined;this._text='';this.disabled=false;}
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
  const ids=Object.fromEntries(['timeline-panel','timeline-controls','signed-out','status','spans','year','load-more','collapse','check-again','options','timeline-options','options-clear','options-ok','show-home','show-trips','show-business','show-flights'].map(id=>[id,new Element()]));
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


test('four exclusive categories follow primary purpose rather than side-trip transport modes',async()=>{
  const f=await fixture();const category=f.context.categoryOf;
  assert.equal(category({activity:'home',purpose:'mixed'}),'home');
  assert.equal(category({kind:'trip',purpose:'mixed',modes:['flight']}),'business');
  assert.equal(category({kind:'trip',purpose:'unknown',modes:['flight']}),'trips');
  assert.equal(category({kind:'transit',modes:['flight']}),'flights');
  assert.equal(category({kind:'stay',activity:'visit'}),'trips');
});
test('Options writes compact hide parameters, preserves other URL state and only filters roots',async()=>{
  const f=await fixture({origin:'https://andrewzc.net',href:'https://andrewzc.net/timeline.html?x=1#test',search:'?x=1'});
  const rows=['home','trips','business','flights'].map((category,i)=>({key:category,name:category,category,parentKey:null,childCount:0,firstLocalDate:`2026-01-0${i+1}`,lastLocalDate:`2026-01-0${i+1}`}));
  f.context.fetch=async()=>({status:200,ok:true,json:async()=>({spans:rows,nextCursor:null})});await f.context.loadSpans(true);
  f.context.setHidden(['business','flights']);assert.equal(f.ids.spans.children.length,2);
  assert.match(f.context.location.href,/hide=business,flights/);assert.match(f.context.location.href,/x=1/);assert.match(f.context.location.href,/#test$/);
  const nested=new Element();f.context.renderSpans(nested,[{...rows[2],parentKey:'trip:parent'}]);assert.equal(nested.children.length,1);
  f.context.setHidden(Object.keys({home:1,trips:1,business:1,flights:1}));assert.equal(f.ids.spans.children.length,0);
  f.context.setHidden([]);assert.equal(f.ids.spans.children.length,4);assert.ok(!f.context.location.href.includes('hide='));
  f.context.clearPrivateView();f.context.setHidden([]);assert.equal(f.ids.spans.children.length,0);
});
test('Options initializes from URL and applies checkboxes with OK or resets with Clear',async()=>{
  const f=await fixture({origin:'https://andrewzc.net',href:'https://andrewzc.net/timeline.html?hide=business,unknown',search:'?hide=business,unknown'});
  f.ids.options.listeners.click();assert.equal(f.ids['timeline-options'].open,true);assert.equal(f.ids['show-business'].checked,false);assert.equal(f.ids['show-home'].checked,true);
  f.ids['show-flights'].checked=false;f.ids['options-ok'].listeners.click();assert.match(f.context.location.href,/hide=business,flights/);assert.equal(f.ids['timeline-options'].open,false);
  f.ids['options-clear'].listeners.click();assert.ok(!f.context.location.href.includes('hide='));
});

test('review metadata never creates a Needs review badge',async()=>{
  const f=await fixture();assert.ok(!f.context.tags({parentKey:null,activity:'home',needsReview:true}).some(([text])=>text==='Needs review'));
});
