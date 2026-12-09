import { sessionUser, readToken } from '../lib/auth.mjs';

const json = (body, status=200) => new Response(JSON.stringify(body), { status, headers: { 'content-type':'application/json', 'cache-control':'no-store' } });
const adminUser = () => (globalThis.Netlify?.env?.get?.('STREAMBOX_ADMIN_USER') || globalThis.process?.env?.STREAMBOX_ADMIN_USER || 'jb').trim().toLowerCase();

export function createHandler({ getStore }) {
  return async request => {
    const store = getStore();
    if (request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > 8000) return json({error:'Too large'},413);
      let body; try { body = JSON.parse(raw); } catch { return json({error:'Invalid JSON'},400); }
      const token = request.headers.get('x-streambox-audit');
      const signed = await readToken('audit-event', token);
      if (!signed || signed.n !== body?.nonce || !['success','failure','logout'].includes(body?.status)) return json({error:'Forbidden'},403);
      const event = {
        id: crypto.randomUUID(), user: String(body.user || '').slice(0,32), status: body.status,
        at: Date.now(), ip: String(body.ip || '').slice(0,80), city: String(body.city || '').slice(0,80),
        region: String(body.region || '').slice(0,80), country: String(body.country || '').slice(0,80),
        device: String(body.device || '').slice(0,180), browser: String(body.browser || '').slice(0,180)
      };
      await store.setJSON('login-audit/'+event.id,event);
      return json({ok:true});
    }
    if (request.method !== 'GET') return json({error:'Method not allowed'},405);
    const user = await sessionUser(request);
    if (!user) return json({error:'Sign-in required'},401);
    if (user !== adminUser()) return json({error:'Administrator access only'},403);
    const listed = await store.list({prefix:'login-audit/', limit:500});
    const events = await Promise.all((listed.blobs || []).map(async item => store.get(item.key,{type:'json'}).catch(()=>null)));
    const rows = events.filter(Boolean).sort((a,b)=>b.at-a.at);
    const now=Date.now(), recent=rows.filter(e=>e.status==='success' && now-e.at<30*60*1000);
    const flags=[];
    const byUser=new Map();
    for (const e of recent) { if(!byUser.has(e.user)) byUser.set(e.user,[]); byUser.get(e.user).push(e); }
    for (const [name, items] of byUser) {
      const ips=new Set(items.map(e=>e.ip).filter(Boolean)), devices=new Set(items.map(e=>e.device).filter(Boolean));
      const places=new Set(items.map(e=>[e.city,e.region,e.country].filter(Boolean).join(', ')).filter(Boolean));
      if (ips.size>1 || devices.size>1 || places.size>1) flags.push({user:name,level:'review',reason:'Multiple IP addresses, devices or locations used within 30 minutes',count:items.length});
      if (items.length>=4) flags.push({user:name,level:'high',reason:'Four or more successful sign-ins within 30 minutes',count:items.length});
    }
    const failures=rows.filter(e=>e.status==='failure' && now-e.at<15*60*1000);
    const failedByUser=new Map();
    for(const e of failures) failedByUser.set(e.user,(failedByUser.get(e.user)||0)+1);
    for(const [name,count] of failedByUser) if(count>=5) flags.push({user:name,level:'high',reason:'Five or more failed sign-in attempts within 15 minutes',count});
    return json({events:rows,flags,admin:user});
  };
}

export default async function audit(request) {
  const {getStore}=await import('@netlify/blobs');
  return createHandler({getStore:()=>getStore({name:'streambox-login-audit',consistency:'strong'})})(request);
}
export const config={path:'/api/admin/audit'};
