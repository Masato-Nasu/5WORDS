const CACHE='five-words-v0.1.4-byok';
const OLD_CACHES=['five-words-v0.1.3-byok'];
// Pages redirects index.html to the directory; only precache the canonical URL.
const ASSETS=['./','./styles.css','./app-core.js?v=0.1.4','./app-lesson.js','./app-calendar.js?v=0.1.4','./app-learned.js','./manifest.webmanifest','./icons/icon.svg'];
const scope=()=>new URL(self.registration.scope);
const eligible=r=>r.ok&&!r.redirected&&!/\b(?:private|no-store)\b/i.test(r.headers.get('Cache-Control')||'')&&!r.headers.has('Authorization')&&!r.headers.has('Set-Cookie');
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 for(const asset of ASSETS){
  const url=new URL(asset,scope()).href;
  const r=await fetch(url,{credentials:'omit',cache:'reload',redirect:'error',referrerPolicy:'no-referrer'});
  if(!eligible(r))throw Error('Public asset unavailable');
  await c.put(url,r);
 }
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 // Generated lesson images live in a separate cache. Never delete them.
 await Promise.all((await caches.keys()).filter(k=>OLD_CACHES.includes(k)).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url),root=scope();
 if(r.method!=='GET'||r.headers.has('Authorization')||u.origin!==root.origin)return;
 const shell=r.mode==='navigate'&&(u.pathname===root.pathname||u.pathname===new URL('index.html',root).pathname);
 const target=shell?root.href:u.href;
 if(!ASSETS.some(a=>new URL(a,root).href===target))return;
 e.respondWith((async()=>{
  const c=await caches.open(CACHE);
  try{const fresh=await fetch(target,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});if(eligible(fresh))await c.put(target,fresh.clone()).catch(()=>{});if(fresh.ok)return fresh;}catch{}
  return await c.match(target)||Response.error();
 })());
});
