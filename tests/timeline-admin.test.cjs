const test=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../admin.html'),'utf8');
const source=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
for(const authenticated of [false,true])test(`admin sign-in verifies the existing session without a timeline-specific redirect: ${authenticated}`,async()=>{
  const elements=new Map();const redirects=[];
  const document={getElementById(id){if(!elements.has(id))elements.set(id,{value:'',style:{},classList:{add(){},remove(){}},focus(){},addEventListener(){}});return elements.get(id);}};
  const context=vm.createContext({document,URLSearchParams,location:{search:'?reauth=timeline&next=https://evil.example',replace:url=>redirects.push(url)},
    navigator:{platform:'Test',userAgent:'Test'},setTimeout:fn=>fn(),
    fetch:async url=>({ok:true,status:200,json:async()=>url.endsWith('/me')?{authenticated}:{ok:true}}),
  });
  vm.runInContext(source,context);
  document.getElementById('username').value='synthetic-user';document.getElementById('password').value='synthetic-password';
  await context.signIn();assert.deepEqual(redirects,[]);assert.equal(await context.checkSession(),authenticated);
});
