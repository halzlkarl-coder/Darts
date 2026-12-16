/* Darts Spiele – Service Worker: Netz zuerst (immer aktuell), bei fehlendem Netz aus dem Speicher (offline) */
const C='darts-spiele-v12';
const CORE=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png',
  './tictactoe/index.html','./tictactoe/icon-192.png','./eroberung/index.html','./eroberung/icon-192.png',
  './klassiker/index.html','./klassiker/icon-192.png','./shared/common.js','./shared/voice-neural.js','./shared/tts-core.js','./shared/tts-worker.js','./shared/vendor/ort.wasm.min.js','./shared/vendor/piper_phonemize.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>Promise.all(CORE.map(u=>fetch(new Request(u,{cache:'reload'})).then(r=>r.ok&&c.put(u,r)).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==location.origin){ /* fremde Dateien (Schriften): Speicher zuerst; Stimmen-Downloads nicht anfassen */
    if(/huggingface|jsdelivr|hf\.co/.test(url.host))return;
    e.respondWith(caches.match(req).then(r=>r||fetch(req).then(res=>{if(res.ok||res.type==='opaque'){const cp=res.clone();caches.open(C).then(c=>c.put(req,cp))}return res})));
    return;
  }
  e.respondWith(fetch(new Request(req,{cache:'no-cache'})).then(res=>{
    if(res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(req,cp))}
    return res;
  }).catch(()=>caches.match(req,{ignoreSearch:true}).then(r=>r||caches.match('./index.html'))));
});
