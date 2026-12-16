const C='darts-spiele-v7';
const CORE=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png',
  './tictactoe/index.html','./tictactoe/icon-192.png','./eroberung/index.html','./eroberung/icon-192.png',
  './klassiker/index.html','./klassiker/icon-192.png','./shared/common.js','./shared/voice-neural.js','./shared/vendor/ort.wasm.min.js','./shared/vendor/piper_phonemize.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  if(/huggingface|jsdelivr/.test(e.request.url))return;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{
    if(res.ok||res.type==='opaque'){const cp=res.clone();caches.open(C).then(c=>c.put(e.request,cp))}
    return res;
  }).catch(()=>caches.match('./index.html'))));
});
