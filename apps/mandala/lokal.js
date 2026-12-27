/* Gerätespeicher und Dateien für die Apps ohne Konto. Alles bleibt auf diesem Gerät. */
(()=>{
const APP=document.currentScript.dataset.app,NAME=document.currentScript.dataset.name,A=window.AppStore;
const rq=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
let D=null;
const base=()=>D||(D=new Promise((ok,no)=>{const r=indexedDB.open('hk-'+APP,1);r.onupgradeneeded=()=>{r.result.createObjectStore('docs');r.result.createObjectStore('bilder')};r.onsuccess=()=>ok(r.result);r.onerror=()=>{D=null;no(r.error)}}));
const tx=async(s,m,f)=>{const t=(await base()).transaction(s,m),end=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error)}),v=await f(t.objectStore(s));await end;return v};
const get=k=>tx('docs','readonly',s=>rq(s.get(k))),put=(k,v)=>tx('docs','readwrite',s=>rq(s.put(JSON.parse(JSON.stringify(v)),k))),del=k=>tx('docs','readwrite',s=>rq(s.delete(k)));
const all=s=>tx(s,'readonly',async o=>{const k=rq(o.getAllKeys()),v=rq(o.getAll()),[K,V]=await Promise.all([k,v]);return K.map((x,i)=>[x,V[i]])});
const subs=[];
const emit=async c=>{const L=(await all('docs')).filter(([k])=>k.startsWith(c+'/')&&!k.slice(c.length+1).includes('/'));return{docs:L.map(([k,v])=>({id:k.split('/').pop(),exists:true,data:()=>v})),metadata:{fromCache:false}}};
const fire=async k=>{const c=k.split('/').slice(0,-1).join('/');for(const s of subs)if(s.c===c)s.f(await emit(c))};
const db={doc:k=>({get:async()=>{const v=await get(k);return{id:k.split('/').pop(),exists:v!==undefined,data:()=>v}},
    set:async v=>{await put(k,v);await fire(k)},update:async v=>{const o=await get(k);if(!o)throw Error('fehlt');await put(k,{...o,...v});await fire(k)},delete:async()=>{await del(k);await fire(k)}}),
  collection:c=>({onSnapshot:(f,no)=>{subs.push({c,f});emit(c).then(f).catch(e=>no&&no(e))}})};
/* kleine Fenster */
const st=document.createElement('style');st.textContent='.lk{border:0;border-radius:18px;padding:22px 20px;width:min(440px,calc(100% - 24px));background:#fff;color:#17131c;font-size:17px;line-height:1.4}.lk::backdrop{background:#000b}.lk h2{margin:0 0 8px;font-size:23px;line-height:1.15;overflow-wrap:anywhere}.lk p{margin:0 0 14px}.lk .z{display:grid;gap:9px}.lk button{min-height:48px;border:0;border-radius:11px;font:inherit;font-weight:700;background:#ececf0;color:#17131c;padding:8px 14px;box-shadow:none}.lk .h{background:#17131c;color:#fff}.lk.b{padding:10px}.lk.b img{width:100%;max-height:74vh;object-fit:contain;display:block;margin-bottom:10px}#lkh{position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));z-index:50;background:#17131c;color:#fff;border-radius:16px;padding:14px 16px;font-size:16px;line-height:1.4;box-shadow:0 6px 30px #0007;max-width:520px;margin:auto}#lkh b{display:block;font-size:18px}#lkh div{display:flex;gap:8px;margin-top:10px}#lkh button{min-height:44px;border:0;border-radius:10px;padding:6px 16px;font:inherit;font-weight:700;background:#ffffff2b;color:#fff}#lkh .h{background:#fff;color:#17131c}';
document.head.append(st);
const E=(t,x,c)=>{const e=document.createElement(t);if(x!=null)e.textContent=x;if(c)e.className=c;return e};
function fenster(titel,text,knoepfe){return new Promise(ok=>{const d=E('dialog',null,'lk'),z=E('div',null,'z');d.append(E('h2',titel),E('p',text),z);let r=null;
  for(const[t,f,h]of knoepfe){const b=E('button',t,h?'h':'');b.onclick=async()=>{try{const v=await f();if(v===false)return;r=v;d.close()}catch(e){if(e?.name!=='AbortError'){r=null;d.close()}}};z.append(b)}
  d.addEventListener('close',()=>{d.remove();ok(r)});document.body.append(d);d.showModal()})}
const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=no;r.readAsDataURL(b)});
async function datei(name,blob){
  if(!(blob instanceof Blob))blob=new Blob([blob]);
  if(A&&A.bereit){if(!A.bereit(name,(await b64(blob)).split(',')[1]))throw Error('Datei');
    if(!await fenster(name,'Die Datei ist fertig.',[['Speichern unter',()=>{A.speichern();return 1},1],['Teilen, z. B. per E-Mail',()=>{A.teilen();return 1}],['Abbrechen',()=>0]]))throw Error('abgebrochen');return}
  const f=new File([blob],name,{type:blob.type||'application/octet-stream'}),K=[];
  if(navigator.canShare&&navigator.canShare({files:[f]}))K.push(['Sichern oder teilen',async()=>{await navigator.share({files:[f]});return 1},1]);
  K.push(['Herunterladen',()=>{const a=E('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),6e4);return 1},!K.length],['Abbrechen',()=>0]);
  if(!await fenster(name,'Die Datei ist fertig.',K))throw Error('abgebrochen')}
const url={};
const bild=async id=>url[id]||(url[id]=await tx('bilder','readonly',s=>rq(s.get(id))).then(v=>v?URL.createObjectURL(new Blob([v.d],{type:v.t})):''));
const assets={upload:async b=>{const id=Date.now().toString(36)+Math.random().toString(36).slice(2,8),d=await b.arrayBuffer();await tx('bilder','readwrite',s=>rq(s.put({t:b.type,d},id)));return{id}},delete:id=>tx('bilder','readwrite',s=>rq(s.delete(id)))};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-bild]');if(!b)return;e.preventDefault();const u=await bild(b.dataset.bild);if(!u)return;const d=E('dialog',null,'lk b'),i=E('img'),k=E('button','Schließen','h');i.src=u;i.alt='Rechnung';k.style.width='100%';k.onclick=()=>d.close();d.append(i,k);d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal()});
/* Sicherung */
async function sichern(){const docs=Object.fromEntries(await all('docs')),bilder={};for(const[k,v]of await all('bilder'))bilder[k]=await b64(new Blob([v.d],{type:v.t}));
  const d=new Date(),p=n=>String(n).padStart(2,'0');await datei(`${NAME}-Sicherung-${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}.json`,new Blob([JSON.stringify({app:APP,v:1,am:d.toISOString(),docs,bilder})],{type:'application/json'}));try{localStorage.setItem(APP+'-sicherung',String(Date.now()))}catch(e){}}
async function einspielen(f){let j;try{j=JSON.parse(await f.text())}catch(e){throw Error('Das ist keine Sicherungsdatei.')}
  if(j?.app!==APP||!j.docs||typeof j.docs!=='object')throw Error('Diese Datei gehört nicht zu dieser App.');
  const n=Object.keys(j.docs).length;if(!n)throw Error('Die Sicherung ist leer.');
  const B=[];for(const[k,v]of Object.entries(j.bilder||{})){const m=/^data:(image\/[\w+.-]+);base64,(.*)$/.exec(v);if(!m||!/^[\w-]+$/.test(k))continue;const s=atob(m[2]),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);B.push([k,{t:m[1],d:u.buffer}])}
  if(!await fenster('Sicherung einspielen?','Alles, was jetzt in dieser App steht, wird durch die Sicherung ersetzt.',[['Einspielen',()=>1,1],['Abbrechen',()=>0]]))return false;
  const t=(await base()).transaction(['docs','bilder'],'readwrite'),o=t.objectStore('docs'),b=t.objectStore('bilder');o.clear();b.clear();for(const k in j.docs)o.put(j.docs[k],k);for(const[k,v]of B)b.put(v,k);
  await new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(Error('Speichern hat nicht geklappt.'))});for(const s of subs)s.f(await emit(s.c));return true}
window.Lokal={sichern,einspielen,letzte:()=>{try{return+localStorage.getItem(APP+'-sicherung')||0}catch(e){return 0}},
  bilder:el=>el.querySelectorAll('img[data-id]').forEach(async i=>{i.src=await bild(i.dataset.id)}),zurueck:()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return true}return false}};
window.claude={use:async n=>({db,downloads:{save:o=>datei(o.filename,o.data)},assets})[n]||null};
if(A)return;
/* Web-App: offline und auf den Home-Bildschirm */
if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
navigator.storage?.persist?.().catch(()=>{});
const da=matchMedia('(display-mode: standalone)').matches||navigator.standalone,ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const weg=()=>{try{return localStorage.getItem(APP+'-hinweis')}catch(e){}};
function hinweis(text,ja){if($h||weg())return;$h=E('div');$h.id='lkh';const z=E('div'),n=E('button','Nicht jetzt');n.onclick=()=>{$h.remove();try{localStorage.setItem(APP+'-hinweis','1')}catch(e){}};if(ja){const b=E('button','Installieren','h');b.onclick=()=>{ja();$h.remove()};z.append(b)}z.append(n);$h.append(E('b','Als App ablegen'),document.createTextNode(text),z);document.body.append($h)}
let $h=null;
if(!da&&ios)addEventListener('load',()=>hinweis('In Safari unten auf „Teilen“ tippen, dann „Zum Home-Bildschirm“. Am besten gleich machen, bevor du etwas einträgst: Die App am Home-Bildschirm hat ihren eigenen Speicher.'));
addEventListener('beforeinstallprompt',e=>{e.preventDefault();const go=()=>hinweis('Läuft dann wie eine normale App, auch ohne Internet.',()=>e.prompt());document.body?go():addEventListener('load',go)});
})();
