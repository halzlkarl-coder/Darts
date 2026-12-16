// Ersetzt durch den gemeinsamen Service Worker (../sw.js). Dieser hier entfernt sich selbst.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('dero')).map(x=>caches.delete(x))))
  .then(()=>self.registration.unregister()).then(()=>self.clients.matchAll()).then(cs=>cs.forEach(c=>c.navigate(c.url))))});
