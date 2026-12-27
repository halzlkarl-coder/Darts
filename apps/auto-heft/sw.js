/* Offline-Speicher: Netz zuerst (immer aktuell), ohne oder bei langsamem Netz aus dem Speicher */
const P='hk-auto-heft-',C=P+'1ddc50c39e',F=["./", "./barlow-500.woff2", "./barlow-600.woff2", "./barlow-700.woff2", "./barlow-condensed-600.woff2", "./barlow-condensed-700.woff2", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./index.html", "./lokal.js", "./manifest.json"];
const laden=async()=>{const c=await caches.open(C);await Promise.all(F.map(async u=>{if(!await c.match(u)){const r=await fetch(new Request(u,{cache:'reload'}));if(!r.ok)throw Error(u);await c.put(u,r)}}))};
self.addEventListener('install',e=>e.waitUntil(laden().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith(P)&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET'||new URL(q.url).origin!==location.origin)return;
  const netz=fetch(new Request(q.url,{cache:'no-cache'})).then(async r=>{if(r.ok)(await caches.open(C)).put(q.url.split('?')[0],r.clone());return r});
  const alt=async()=>{const c=await caches.open(C);return await c.match(q,{ignoreSearch:true})||(q.mode==='navigate'?c.match('./index.html'):undefined)};
  e.respondWith((async()=>{try{return await Promise.race([netz,new Promise((_,no)=>setTimeout(()=>no(Error('langsam')),3500))])}catch(x){return await alt()||netz}})());
  if(q.mode==='navigate')e.waitUntil(netz.then(laden).catch(()=>{}))});
