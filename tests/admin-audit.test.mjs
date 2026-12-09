import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../netlify/functions/admin-audit.mjs';
import { signToken } from '../netlify/lib/auth.mjs';

const old = globalThis.Netlify;
const users = { jb:'admin-pass', eve:'user-pass' };
globalThis.Netlify = { env:{ get:key => key==='USERS'?JSON.stringify(users):undefined } };
const data=new Map();
const store={
  setJSON:async(k,v)=>data.set(k,structuredClone(v)),
  get:async(k)=>data.get(k)||null,
  list:async({prefix})=>({blobs:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})
};
const handler=createHandler({getStore:()=>store});
const cookie=(u,p)=>'sb_gate='+encodeURIComponent(u+':'+p)+'; sb_gate_on=1';
const call=(method,body,who)=>handler(new Request('https://streambox.test/api/admin/audit',{method,headers:{...(who?{cookie:cookie(...who)}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}));
test('audit events require a signed server token and dashboard is admin-only',async()=>{
 const event={nonce:'n1',user:'eve',status:'success',ip:'203.0.113.1',city:'Melbourne',device:'iPhone',browser:'Safari'};
 const token=await signToken('audit-event',{n:'n1'},60);
 assert.equal((await handler(new Request('https://streambox.test/api/admin/audit',{method:'POST',headers:{'content-type':'application/json','x-streambox-audit':token},body:JSON.stringify(event)}))).status,200);
 assert.equal((await call('GET',null,['eve','user-pass'])).status,403);
 const res=await call('GET',null,['jb','admin-pass']);assert.equal(res.status,200);
 const result=await res.json();assert.equal(result.events.length,1);assert.equal(result.events[0].city,'Melbourne');
 assert.equal((await handler(new Request('https://streambox.test/api/admin/audit',{method:'POST',headers:{'content-type':'application/json','x-streambox-audit':'bad'},body:JSON.stringify({...event,nonce:'bad'})}))).status,403);
});
test('failed-login burst and multi-device activity are flagged',async()=>{
 for(let i=0;i<2;i++){const n='s'+i,t=await signToken('audit-event',{n},60);await handler(new Request('https://streambox.test/api/admin/audit',{method:'POST',headers:{'content-type':'application/json','x-streambox-audit':t},body:JSON.stringify({nonce:n,user:'eve',status:'success',ip:'198.51.100.'+(i+1),device:i?'Android':'iPhone'})}));}
 for(let i=0;i<5;i++){const n='f'+i,t=await signToken('audit-event',{n},60);await handler(new Request('https://streambox.test/api/admin/audit',{method:'POST',headers:{'content-type':'application/json','x-streambox-audit':t},body:JSON.stringify({nonce:n,user:'eve',status:'failure'})}));}
 const res=await (await call('GET',null,['jb','admin-pass'])).json();
 assert.ok(res.flags.some(f=>f.user==='eve'&&f.reason.includes('Multiple IP')));
 assert.ok(res.flags.some(f=>f.user==='eve'&&f.reason.includes('failed sign-in')));
});
test.after(()=>{if(old===undefined)delete globalThis.Netlify;else globalThis.Netlify=old;});
