/* Darts Spiele – Rechenkern der natürlichen Stimme (läuft im Hintergrundprozess, notfalls im Hauptprozess).
   Lädt Laufzeit und Stimmmodell aus IndexedDB (darts-nv), wandelt Text in Laute und berechnet das Audio. */
(function (G) {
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
  const get = k => db().then(d => new Promise((res, rej) => { const tx = d.transaction('f', 'readonly'); const q = tx.objectStore('f').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error) }));
  const ab = async x => (typeof Blob !== 'undefined' && x instanceof Blob) ? await x.arrayBuffer() : x;

  let loadScript = null;
  const eng = { id: null, sess: null, cfg: null, ph: null, phUrls: null };
  async function initRuntime() {
    if (!G.ort) await loadScript('vendor/ort.wasm.min.js');
    if (!G.createPiperPhonemize) await loadScript('vendor/piper_phonemize.js');
    if (!eng.ortUrl) {
      const simd = await ab(await get('rt:ort-wasm-simd.wasm'));
      if (!simd) throw new Error('Laufzeit nicht installiert');
      eng.ortUrl = URL.createObjectURL(new Blob([simd], { type: 'application/wasm' }));
    }
    G.ort.env.wasm.numThreads = 1; G.ort.env.wasm.proxy = false;
    G.ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': eng.ortUrl, 'ort-wasm.wasm': eng.ortUrl };
    if (!eng.phUrls) {
      eng.phUrls = {
        wasm: URL.createObjectURL(new Blob([await ab(await get('rt:piper_phonemize.wasm'))], { type: 'application/wasm' })),
        data: URL.createObjectURL(new Blob([await ab(await get('rt:piper_phonemize.data'))]))
      };
    }
  }
  async function release() {
    try { if (eng.sess && eng.sess.release) await eng.sess.release() } catch (e) {}
    eng.sess = null; eng.id = null;
  }
  async function load(id) {
    if (eng.id === id && eng.sess) return;
    await initRuntime();
    await release();
    eng.cfg = JSON.parse(new TextDecoder().decode(await ab(await get('m:' + id + '.json'))));
    const raw = await get('m:' + id + '.onnx');
    if (!raw) throw new Error('Stimme nicht installiert');
    eng.sess = await G.ort.InferenceSession.create(new Uint8Array(await ab(raw)), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    eng.id = id;
  }

  /* Phonemizer: Modul einmal anlegen und wiederverwenden (bei Fehler neu) */
  let phOut = null;
  async function phonemize(text) {
    const lang = (eng.cfg.espeak && eng.cfg.espeak.voice) || 'de';
    const run = async () => {
      if (!eng.ph) eng.ph = await G.createPiperPhonemize({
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

  /* Laute -> Nummern mit der Lauttabelle der jeweiligen Stimme (wie Piper): ^ _ (Laut _)* $ */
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

  /* Ein Satz -> Audio (Float32, Lautstärke angeglichen) */
  let chain = Promise.resolve();
  function synth(text, o) {
    const job = chain.then(async () => {
      o = o || {};
      if (o.delay) await new Promise(r => setTimeout(r, o.delay)); /* nur für Tests */
      await load(o.id);
      const ids = toIds(await phonemize(text));
      const inf = eng.cfg.inference || {};
      const len = (inf.length_scale || 1) / (o.rate || 1);
      const T = G.ort.Tensor;
      const feeds = {
        input: new T('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
        input_lengths: new T('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
        scales: new T('float32', Float32Array.from([inf.noise_scale ?? 0.667, len, inf.noise_w ?? 0.8]), [3])
      };
      const map = eng.cfg.speaker_id_map || {};
      if (Object.keys(map).length) feeds.sid = new T('int64', BigInt64Array.from([BigInt(map[o.speaker] ?? map.neutral ?? 0)]), [1]);
      const out = await eng.sess.run(feeds);
      const pcm = Float32Array.from((out.output || out[Object.keys(out)[0]]).data);
      let mx = 0; for (let i = 0; i < pcm.length; i++) { const v = Math.abs(pcm[i]); if (v > mx) mx = v }
      if (mx > 0) { const g = Math.min(4, .92 / mx); for (let i = 0; i < pcm.length; i++) pcm[i] *= g }
      return { pcm, sr: (eng.cfg.audio && eng.cfg.audio.sample_rate) || 22050 };
    });
    chain = job.catch(() => {});
    return job;
  }

  G.TTSCore = { setLoader: f => { loadScript = f }, load, release, synth, current: () => eng.id };
})(typeof self !== 'undefined' ? self : window);
