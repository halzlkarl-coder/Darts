/* Darts Spiele – natürliche Stimmen (Piper / VITS im Browser)
   Modelle: Piper-Stimmen (huggingface), Laufzeit: onnxruntime-web, Phonemizer: piper-wasm (espeak-ng).
   Alles wird einmalig geladen und in IndexedDB gespeichert – danach offline. */
window.NV = (function () {
  const B = window.NV_BASE || {};
  const HF = B.hf || 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main';
  const HF2 = B.hf2 || 'https://huggingface.co/rhasspy/piper-voices/resolve/main';
  const HF3 = B.hf3 || 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0';
  const ORT = B.ort || 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist';
  const PH = B.ph || 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build';
  const HERE = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^/]*$/, '') : '';

  const VOICES = {
    thorsten: { label: 'Thorsten (männlich)', path: 'de/de_DE/thorsten/medium/de_DE-thorsten-medium', mb: 63 },
    thorstenhq: { label: 'Thorsten – beste Qualität', path: 'de/de_DE/thorsten/high/de_DE-thorsten-high', mb: 114 },
    emo: { label: 'Thorsten mit Gefühl', path: 'de/de_DE/thorsten_emotional/medium/de_DE-thorsten_emotional-medium', mb: 77 },
    kerstin: { label: 'Kerstin (weiblich)', path: 'de/de_DE/kerstin/low/de_DE-kerstin-low', mb: 63 },
    ramona: { label: 'Ramona (weiblich)', path: 'de/de_DE/ramona/low/de_DE-ramona-low', mb: 63 },
    eva: { label: 'Eva (weiblich, klein)', path: 'de/de_DE/eva_k/x_low/de_DE-eva_k-x_low', mb: 21 }
  };
  const EMO_DE = { neutral: 'Neutral', amused: 'Amüsiert', angry: 'Wütend', disgusted: 'Angewidert', drunk: 'Betrunken', sleepy: 'Müde', surprised: 'Überrascht', whisper: 'Flüsternd' };
  const RT_MB = 29;

  /* ---------- IndexedDB ---------- */
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('darts-nv', 2);
        r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('f')) d.createObjectStore('f'); if (!d.objectStoreNames.contains('a')) d.createObjectStore('a') };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch (e) { rej(e) }
    });
    return dbP;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => { const tx = d.transaction('f', mode); const st = tx.objectStore('f'); const r = fn(st); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error) });
  }
  const get = k => idb('readonly', s => s.get(k));
  const put = (k, v) => idb('readwrite', s => s.put(v, k));
  const del = k => idb('readwrite', s => s.delete(k));
  const keys = () => idb('readonly', s => s.getAllKeys());

  let lastUrl = '';
  const ab = async x => x instanceof Blob ? await x.arrayBuffer() : x;
  async function fetchBuf(urls, onp) {
    let lastErr = null;
    for (const url of [].concat(urls)) {
      try {
        const r = await fetch(url, { mode: 'cors' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const total = +(r.headers.get('Content-Length') || 0);
        if (!r.body || !r.body.getReader) { const b = await r.blob(); onp && onp(b.size, total || b.size); return b }
        const rd = r.body.getReader(); const parts = []; let got = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp && onp(got, total) }
        if (total && got < total * 0.98) throw new Error('Download unvollständig');
        return new Blob(parts);
      } catch (e) { lastErr = e; lastUrl = url }
    }
    throw lastErr || new Error('Download fehlgeschlagen');
  }

  const RT = () => [
    { k: 'rt:ort-wasm-simd.wasm', u: ORT + '/ort-wasm-simd.wasm', mb: 10.6 },
    { k: 'rt:piper_phonemize.wasm', u: PH + '/piper_phonemize.wasm', mb: 0.6 },
    { k: 'rt:piper_phonemize.data', u: PH + '/piper_phonemize.data', mb: 18 }
  ];
  const modelFiles = id => { const v = VOICES[id], u = ext => [HF, HF2, HF3].map(b => b + '/' + v.path + ext); return [{ k: 'm:' + id + '.json', u: u('.onnx.json'), mb: 0.01 }, { k: 'm:' + id + '.onnx', u: u('.onnx'), mb: v.mb }] };

  async function installed() {
    try { const k = await keys(); const rt = RT().every(f => k.includes(f.k)); return Object.keys(VOICES).filter(id => rt && k.includes('m:' + id + '.onnx')) } catch (e) { return [] }
  }
  function supported() {
    if (!window.indexedDB || !window.WebAssembly || !window.fetch) return 'Dieser Browser unterstützt keine natürlichen Stimmen.';
    if (/claudeusercontent|claude\.ai/.test(location.host)) return 'Im Claude-Artifact können keine Stimmen geladen werden. Bitte die App über die GitHub-Seite oder als Android-App öffnen.';
    return '';
  }
  async function download(id, onp) {
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist() } catch (e) {}
    /* Speicher sparen: geladene Stimme freigeben; andere Stimmen werden erst nach erfolgreichem Download ersetzt */
    try { if (eng.sess && eng.sess.release) await eng.sess.release() } catch (e) {}
    eng.sess = null; eng.id = null; mem.clear();
    const k = await keys().catch(() => []);
    const todo = RT().concat(modelFiles(id)).filter(f => !k.includes(f.k));
    const totalMb = todo.reduce((a, f) => a + f.mb, 0) || 1; let doneMb = 0;
    for (const f of todo) {
      let buf;
      try { buf = await fetchBuf(f.u, (got, tot) => { onp && onp(Math.min(.999, (doneMb + (tot ? got / tot : got / (f.mb * 1048576)) * f.mb) / totalMb)) }) }
      catch (e) { throw new Error('Download von ' + (f.k.replace(/^m:|^rt:/, '')) + ' fehlgeschlagen: ' + (e && e.message || e)) }
      if (f.k === 'm:' + id + '.onnx') for (const o of Object.keys(VOICES)) if (o !== id) { await del('m:' + o + '.onnx'); await del('m:' + o + '.json'); await clearAudio(o) }
      try { await put(f.k, buf) }
      catch (e) { throw new Error((e && /quota/i.test(e.name + e.message)) ? 'Zu wenig Speicherplatz am Gerät' : 'Speichern fehlgeschlagen: ' + (e && (e.message || e.name) || e)) }
      buf = null; doneMb += f.mb;
    }
    onp && onp(1);
  }
  async function remove(id) {
    await del('m:' + id + '.onnx'); await del('m:' + id + '.json'); await clearAudio(id);
    if (eng.id === id) { eng.sess = null; eng.id = null }
    if (!(await installed()).length) for (const f of RT()) await del(f.k);
  }
  async function speakers(id) {
    try { const j = JSON.parse(new TextDecoder().decode(await ab(await get('m:' + id + '.json')))); return Object.keys(j.speaker_id_map || {}).map(k => ({ id: k, label: EMO_DE[k] || k })) } catch (e) { return [] }
  }

  /* ---------- Laufzeit laden ---------- */
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Skript ' + src)); document.head.appendChild(s) }) }
  const eng = { id: null, sess: null, cfg: null, ph: null, phUrls: null, ready: null };
  async function initRuntime() {
    if (!window.ort) await loadScript(HERE + 'vendor/ort.wasm.min.js');
    if (!window.createPiperPhonemize) await loadScript(HERE + 'vendor/piper_phonemize.js');
    const simd = await ab(await get('rt:ort-wasm-simd.wasm'));
    const url = URL.createObjectURL(new Blob([simd], { type: 'application/wasm' }));
    ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': url, 'ort-wasm.wasm': url };
    if (!eng.phUrls) {
      eng.phUrls = {
        wasm: URL.createObjectURL(new Blob([await ab(await get('rt:piper_phonemize.wasm'))], { type: 'application/wasm' })),
        data: URL.createObjectURL(new Blob([await ab(await get('rt:piper_phonemize.data'))]))
      };
    }
  }
  async function load(id) {
    if (eng.id === id && eng.sess) return;
    eng.ready = (async () => {
      await initRuntime();
      try { if (eng.sess && eng.sess.release) await eng.sess.release() } catch (e) {}
      eng.sess = null;
      eng.cfg = JSON.parse(new TextDecoder().decode(await ab(await get('m:' + id + '.json'))));
      const raw = await get('m:' + id + '.onnx');
      if (!raw) throw new Error('Stimme nicht installiert');
      eng.sess = await ort.InferenceSession.create(new Uint8Array(await ab(raw)), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      eng.id = id;
    })();
    try { await eng.ready } finally { eng.ready = null }
  }
  /* Phonemizer: Modul einmal anlegen und wiederverwenden (bei Fehler neu) */
  let phOut = null;
  async function phonemize(text) {
    const lang = (eng.cfg.espeak && eng.cfg.espeak.voice) || 'de';
    const run = async () => {
      if (!eng.ph) eng.ph = await createPiperPhonemize({
        print: l => { try { phOut && phOut(JSON.parse(l)) } catch (e) {} },
        printErr: () => {},
        locateFile: f => f.endsWith('.wasm') ? eng.phUrls.wasm : f.endsWith('.data') ? eng.phUrls.data : f
      });
      return new Promise((res, rej) => {
        phOut = res; setTimeout(() => rej(new Error('Phonemizer antwortet nicht')), 4000);
        eng.ph.callMain(['-l', lang, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
      });
    };
    try { return await run() } catch (e) { eng.ph = null; return await run() }
  }

  /* Laute -> Nummern mit der Lauttabelle der jeweiligen Stimme (wie Piper):
     ^ _ (Laut _)* $   – unbekannte Laute werden übersprungen */
  function toIds(ph) {
    const map = eng.cfg && eng.cfg.phoneme_id_map;
    if (!map || !ph.phonemes) return ph.phoneme_ids;
    const g = k => map[k], pad = g('_') || [0], ids = [].concat(g('^') || [1], pad);
    let last = null;
    for (const p of ph.phonemes) {
      if (g(p)) { ids.push(...g(p), ...pad); last = p; continue }
      if (last) { const c = (last + p).normalize('NFC'); if (c !== last + p && g(c)) { ids.splice(ids.length - g(last).length - pad.length, g(last).length + pad.length, ...g(c), ...pad); last = c; continue } }
      const n = p.normalize('NFC'); if (g(n)) { ids.push(...g(n), ...pad); last = n }
    }
    ids.push(...(g('$') || [2]));
    return ids;
  }

  /* ---------- Audio ---------- */
  let ac = null;
  function actx() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch (e) {} }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (e) {}
  ['pointerdown', 'keydown', 'touchend'].forEach(t => document.addEventListener(t, () => actx(), { passive: true }));

  /* Englische Darts-Begriffe so schreiben, wie eine deutsche Stimme sie richtig ausspricht */
  const SAY = [[/\bGame shot\b/gi, 'Gäim schott'], [/\bGame on\b/gi, 'Gäim onn'], [/\bNo score\b/gi, 'No skor'], [/\bOne hundred and eighty\b/gi, 'Wann hanndred änd äiti'], [/\bLeg\b/g, 'Legg'], [/\bBullseye\b/gi, 'Bulls-ai'], [/\bCheckout\b/gi, 'Tschäck-aut'], [/\bGame\b/gi, 'Gäim']];
  function prep(t) { SAY.forEach(([r, w]) => { t = t.replace(r, w) }); return t.replace(/\s+/g, ' ').trim() }
  function sentences(t) { return prep(t).split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(x => x && /[\p{L}\p{N}]/u.test(x)).map(x => /[.!?]$/.test(x) ? x : x + '.') }

  /* ---------- Satzspeicher: im Arbeitsspeicher + dauerhaft in IndexedDB ---------- */
  const mem = new Map(); const known = new Set(); const pendingK = new Map();
  const ck = (sen, o) => [o.id, o.speaker || '', (+(o.rate || 1)).toFixed(2), sen].join('|');
  const MAXA = 600;
  async function loadKnown() { try { (await idbA('readonly', st => st.getAllKeys())).forEach(k => known.add(k)) } catch (e) {} }
  function idbA(mode, fn) { return db().then(d => new Promise((res, rej) => { const tx = d.transaction('a', mode); const r = fn(tx.objectStore('a')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error) })) }
  function toI16(f) { const o = new Int16Array(f.length); for (let i = 0; i < f.length; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i] = v * 32767 } return o }
  function toF32(i) { const o = new Float32Array(i.length); for (let k = 0; k < i.length; k++) o[k] = i[k] / 32767; return o }
  let lock = Promise.resolve();
  const locked = fn => { const r = lock.then(fn, fn); lock = r.catch(() => {}); return r };
  let synthBusy = false;
  async function getSent(sen, o) {
    const k = ck(sen, o);
    if (mem.has(k)) return mem.get(k);
    if (pendingK.has(k)) return pendingK.get(k);
    const p = (async () => {
      if (known.has(k)) { try { const v = await idbA('readonly', st => st.get(k)); if (v) { const f = toF32(v.d); mem.set(k, { pcm: f, sr: v.sr }); return mem.get(k) } } catch (e) {} }
      await load(o.id);
      const r = await locked(async () => { synthBusy = true; try { return await synthOne(sen, o) } finally { synthBusy = false } });
      const item = { pcm: r, sr: (eng.cfg.audio && eng.cfg.audio.sample_rate) || 22050 };
      mem.set(k, item); if (mem.size > 150) mem.delete(mem.keys().next().value);
      try { if (known.size < MAXA) { await idbA('readwrite', st => st.put({ d: toI16(r), sr: item.sr }, k)); known.add(k) } } catch (e) {}
      return item;
    })();
    pendingK.set(k, p);
    try { return await p } finally { pendingK.delete(k) }
  }
  function has(text, o) { const ss = sentences(text); return ss.length > 0 && ss.every(x => { const k = ck(x, o); return mem.has(k) || known.has(k) || pendingK.has(k) }) }

  async function synthOne(text, o) {
    if (window.NV_DELAY) await new Promise(r => setTimeout(r, window.NV_DELAY)); /* nur für Tests */
    const ph = await phonemize(text);
    const ids = toIds(ph);
    const inf = eng.cfg.inference || {};
    const len = (inf.length_scale || 1) / (o.rate || 1);
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, len, inf.noise_w ?? 0.8]), [3])
    };
    const map = eng.cfg.speaker_id_map || {};
    if (Object.keys(map).length) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(map[o.speaker] ?? map.neutral ?? 0)]), [1]);
    const out = await eng.sess.run(feeds);
    const pcm = Float32Array.from((out.output || out[Object.keys(out)[0]]).data);
    let mx = 0; for (let i = 0; i < pcm.length; i++) { const v = Math.abs(pcm[i]); if (v > mx) mx = v }
    if (mx > 0) { const g = Math.min(4, .92 / mx); for (let i = 0; i < pcm.length; i++) pcm[i] *= g }
    return pcm;
  }

  /* ---------- Abspielen: Satz für Satz, sobald er fertig ist ---------- */
  let queue = [], playing = null, gen = 0, lastEnd = 0, lastError = '';
  function stop() { gen++; queue = []; try { playing && playing.stop && playing.stop() } catch (e) {} playing = null }
  function makeBuf(item, first, pause) {
    const sr = item.sr, pcm = item.pcm, lead = first ? Math.round(sr * .1) : 0, tail = Math.round(sr * pause), fade = Math.round(sr * .01);
    const a = actx(); const b = a.createBuffer(1, lead + pcm.length + tail, sr); const ch = b.getChannelData(0);
    ch.set(pcm, lead); for (let i = 0; i < fade && i < pcm.length; i++) { ch[lead + i] *= i / fade; ch[lead + pcm.length - 1 - i] *= i / fade }
    return b;
  }
  async function pump(g) {
    if (playing || !queue.length) return;
    const job = queue.shift();
    playing = 'wait';
    try {
      const item = await job.p;
      if (g !== gen) { if (playing === 'wait') playing = null; return }
      const first = performance.now() - lastEnd > 400;
      const a = actx(); const s = a.createBufferSource(); s.buffer = makeBuf(item, first, job.pause); s.connect(a.destination);
      playing = s; lastError = '';
      s.onended = () => { if (playing === s) playing = null; lastEnd = performance.now(); pump(g) };
      s.start();
    } catch (e) { playing = null; lastError = e && e.message; pump(g) }
  }
  function speak(text, o) {
    o = o || {};
    if (o.flush !== false) stop();
    const g = gen, ss = sentences(text);
    const jobs = ss.map((sen, i) => ({ p: getSent(sen, o), pause: i < ss.length - 1 ? (/[!?]$/.test(sen) ? .16 : .22) : 0 }));
    jobs.forEach(j => { j.p.catch(e => { lastError = e && e.message }); queue.push(j) });
    pump(g);
    return Promise.all(jobs.map(j => j.p));
  }

  /* ---------- Vorausberechnen im Hintergrund (nur wenn gerade nichts passiert) ---------- */
  let bg = [], lastAct = 0, bgOn = true;
  ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { lastAct = performance.now() }, { passive: true }));
  function prefetch(texts, o, front) {
    if (!o || !o.id) return;
    const items = [];
    [].concat(texts).forEach(t => sentences(t).forEach(sen => { const k = ck(sen, o); if (!mem.has(k) && !known.has(k) && !bg.some(b => b.k === k)) items.push({ k, sen, o }) }));
    bg = front ? items.concat(bg) : bg.concat(items);
    if (bg.length > 400) bg.length = 400;
  }
  async function bgTick() {
    try {
      if (bgOn && bg.length && !synthBusy && !playing && !queue.length && document.visibilityState === 'visible' && performance.now() - lastAct > 1800 && eng.sess) {
        const it = bg.shift();
        if (it.o.id === eng.id && !known.has(it.k) && !mem.has(it.k)) await getSent(it.sen, it.o);
      }
    } catch (e) {}
    setTimeout(bgTick, 250);
  }
  setTimeout(bgTick, 1500);

  async function warm(id) { try { await loadKnown(); await load(id) } catch (e) { lastError = e && e.message } }
  async function clearAudio(id) { try { const ks = await idbA('readonly', st => st.getAllKeys()); for (const k of ks) if (!id || String(k).startsWith(id + '|')) { await idbA('readwrite', st => st.delete(k)); known.delete(k) } } catch (e) {} }

  return { VOICES, EMO_DE, RT_MB, supported, installed, download, remove, speakers, speak, stop, warm, prefetch, has, clearAudio, bgPending: () => bg.length, cachedCount: () => known.size, error: () => lastError };
})();
