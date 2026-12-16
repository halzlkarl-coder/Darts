/* Darts Spiele – gemeinsame Funktionen: Spielerprofile und Sprachansage */
window.DC = (function () {
  const P = 'darts_';
  const ld = (k, d) => { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)) } catch (e) {} };
  const rawLd = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch (e) { return d } };
  const rawSv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };

  /* ---------- Sprachansage ---------- */
  let voice = Object.assign({ on: false, name: '', style: 'normal', pitch: 1, rate: 1.05 }, ld('voice', {}));
  let deVoice = null;
  function pickVoice() {
    try {
      const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
      deVoice = (voice.name && vs.find(v => v.voiceURI === voice.name || v.name === voice.name)) || vs.find(v => /^de[-_]AT/i.test(v.lang)) || vs.find(v => /^de/i.test(v.lang)) || null;
    } catch (e) {}
  }
  try { if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice } } catch (e) {}

  /* ---------- Ansage-Stile ---------- */
  const STYLES = {
    normal: { label: 'Normal' },
    profi: { label: 'Turnier-Ansager',
      turn: ['{n}, bitte!', '{n}, Ihr Wurf!', 'Weiter geht es mit {n}!'],
      start: ['{n}, Game on!', 'Das Spiel beginnt. {n}, Game on!'],
      t180: ['Einhundert-achtzig!', 'One hundred and eighty! Einhundertachtzig!'],
      bust: ['No score! Überworfen.', 'Überworfen. No score.'],
      zero: ['No score.'],
      need: ['{n}, Sie benötigen {x}.', '{n}, Sie brauchen {x}.'],
      win: ['Game shot, und der Sieg geht an {n}!', 'Game shot! {n} gewinnt!'] },
    kumpel: { label: 'Kumpel',
      turn: ['Auf geht\'s, {n}!', '{n}, ran an die Scheibe!', '{n}, zeig was du kannst!'],
      start: ['{n} legt los, viel Glück!'],
      t180: ['Wahnsinn! Hundertachtzig!', 'Alter! Hundertachtzig!', 'Was für ein Wurf! Hundertachtzig!'],
      bust: ['Na geh, überworfen!', 'Uff, zu viel. Überworfen!', 'Ups, überworfen!'],
      zero: ['Nix getroffen, macht nix.', 'Das war wohl nix.'],
      need: ['{n}, noch {x}, mach es fertig!', '{n}, du brauchst {x}, das packst du!'],
      win: ['{n} gewinnt! Eine Runde für alle!', '{n} gewinnt! Glückwunsch!'] },
    wiener: { label: 'Wienerisch',
      turn: ['Servus {n}, du bist dran!', '{n}, gemma, du bist dran!', 'Geh weida, {n}!'],
      start: ['Servus {n}, fang ma an!'],
      t180: ['Oida! Hundertachtzig!', 'Na servas, hundertachtzig!', 'Leiwand! Hundertachtzig!'],
      bust: ['Jessas, überworfen!', 'Ui, des woar z\'vü. Überworfen!'],
      zero: ['Nix gwesen.', 'Des woar nix.'],
      need: ['{n}, no {x}, mach den Sack zua!', '{n}, du brauchst no {x}.'],
      win: ['{n} gwinnt! Leiwand!', '{n} hat gwonnen! Baba und foi ned!'] },
    motivator: { label: 'Motivator',
      turn: ['{n}, du schaffst das!', 'Volle Konzentration, {n}!', '{n}, jetzt zeigst du es allen!'],
      start: ['{n}, starke Leistung wartet!'],
      t180: ['Perfekt! Hundertachtzig! Weltklasse!', 'Hundertachtzig! Unglaublich!'],
      bust: ['Überworfen. Macht nix, nächstes Mal!', 'Kopf hoch, überworfen, weiter geht es!'],
      zero: ['Kopf hoch, weiter geht es!'],
      need: ['{n}, nur noch {x}, du packst das!', '{n}, {x} – das ist deins!'],
      win: ['{n} gewinnt! Großartige Leistung!', 'Sieg für {n}! Einfach stark!'] }
  };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function styled(t) {
    const st = STYLES[voice.style]; if (!st || !st.turn) return t;
    const f = (k, o) => pick(st[k]).replace(/\{n\}/g, o.n || '').replace(/\{x\}/g, o.x || '');
    return t.split(/(?<=[.!])\s+/).map(x => {
      let m;
      x = x.trim();
      if (/^Einhundertachtzig!?$/.test(x)) return f('t180', {});
      if (/^Überworfen\.?$/.test(x)) return f('bust', {});
      if (/^Keine Punkte\.?$/.test(x)) return f('zero', {});
      if ((m = x.match(/^(.+), du brauchst (\d+)\.?$/))) return f('need', { n: m[1], x: m[2] });
      if ((m = x.match(/^(.+), Game on!$/))) return f('start', { n: m[1] });
      if ((m = x.match(/^(.+) beginnt\.?$/))) return f('start', { n: m[1] });
      if ((m = x.match(/^(.+) ist dran\.?$/))) return f('turn', { n: m[1] });
      if ((m = x.match(/^(.+) (gewinnt|erobert die Welt)/))) return f('win', { n: m[1] });
      return x;
    }).join(' ');
  }

  let curU = null;
  function say(text, flush) {
    if (!voice.on || !text) return;
    const t = styled(String(text)).replace(/–/g, ',').replace(/·/g, ',');
    flush = flush !== false;
    try {
      if (window.AndroidApp && AndroidApp.speak) {
        try { if (AndroidApp.setVoiceParams) AndroidApp.setVoiceParams(voice.name || '', voice.pitch, voice.rate) } catch (e) {}
        AndroidApp.speak(t, flush); return }
      const s = window.speechSynthesis; if (!s) return;
      if (!deVoice) pickVoice();
      const go = () => {
        const u = new SpeechSynthesisUtterance(t);
        u.lang = 'de-DE'; if (deVoice) u.voice = deVoice; u.rate = voice.rate; u.pitch = voice.pitch; u.volume = 1;
        curU = u; /* Referenz halten, sonst bricht manche Browser die Ausgabe ab */
        s.speak(u);
        if (s.paused) s.resume();
      };
      /* iOS: cancel() direkt vor speak() verschluckt die neue Ansage – kurz warten */
      if (flush && (s.speaking || s.pending)) { s.cancel(); setTimeout(go, 120) } else go();
    } catch (e) {}
  }
  function voiceInfo() {
    try {
      if (window.AndroidApp && AndroidApp.speak) {
        const st = AndroidApp.ttsState ? AndroidApp.ttsState() : 'unbekannt';
        return st === 'ok' ? 'Android-Sprachausgabe bereit (deutsche Stimme gefunden).'
          : st === 'init' ? 'Android-Sprachausgabe startet noch – bitte gleich nochmal testen.'
          : st === 'nolang' ? 'Am Gerät fehlt die deutsche Stimme: Android-Einstellungen → „Sprachausgabe“ / „Text-in-Sprache“ → Deutsch herunterladen.'
          : 'Android-Sprachausgabe nicht verfügbar: Android-Einstellungen → „Sprachausgabe“ prüfen (z. B. „Sprachdienste von Google“ installieren).';
      }
      if (!window.speechSynthesis) return 'Dieser Browser bzw. diese App-Ansicht kann nicht sprechen. In Safari oder Chrome öffnen.';
      const vs = speechSynthesis.getVoices(), de = vs.filter(v => /^de/i.test(v.lang)).length;
      return `Browser-Sprachausgabe: ${vs.length ? de + ' deutsche Stimme(n) gefunden' : 'Stimmen werden noch geladen'}. Kein Ton? iPhone nicht lautlos schalten (Schalter seitlich / Kontrollzentrum) und Lautstärke hochdrehen.`;
    } catch (e) { return 'Sprachausgabe nicht verfügbar.' }
  }
  function bindTest(btn, info) {
    if (!btn) return;
    btn.addEventListener('click', () => {
      const was = voice.on; voice.on = true;
      say('Test. Einhundertachtzig! Karl, du brauchst vierzig.', true);
      voice.on = was;
      if (info) { info.textContent = voiceInfo(); setTimeout(() => { info.textContent = voiceInfo() }, 1200) }
    });
  }
  function voiceSupported() { return !!((window.AndroidApp && AndroidApp.speak) || window.speechSynthesis) }
  function setVoice(on) { voice.on = !!on; sv('voice', voice); if (on) say('Sprachansage ist an') }
  function bindVoice(btn) {
    if (!btn) return;
    const upd = () => { btn.setAttribute('aria-pressed', voice.on); btn.textContent = voice.on ? 'An' : 'Aus' };
    btn.addEventListener('click', () => { setVoice(!voice.on); upd() });
    upd();
    if (!voiceSupported()) { btn.disabled = true; btn.textContent = 'n. v.'; btn.title = 'Dieser Browser kann nicht sprechen' }
  }


  function voiceList() {
    try {
      if (window.AndroidApp && AndroidApp.voices) return JSON.parse(AndroidApp.voices() || '[]').map((n, i) => ({ id: n, label: 'Stimme ' + (i + 1) + ' (' + n.replace(/^de-de-x-/, '').replace(/-(local|network)$/, ' $1') + ')' }));
      if (!window.speechSynthesis) return [];
      return speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang)).map(v => ({ id: v.voiceURI, label: v.name + (/AT/i.test(v.lang) ? ' (AT)' : /CH/i.test(v.lang) ? ' (CH)' : '') }));
    } catch (e) { return [] }
  }
  function bindSettings(el) {
    if (!el) return;
    const vs = el.querySelector('[data-v=voice]'), sy = el.querySelector('[data-v=style]'), pi = el.querySelector('[data-v=pitch]'), ra = el.querySelector('[data-v=rate]');
    const fill = () => {
      const l = voiceList();
      vs.innerHTML = '<option value="">Standard</option>' + l.map(v => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
      vs.value = l.some(v => v.id === voice.name) ? voice.name : '';
    };
    fill(); setTimeout(fill, 800); setTimeout(fill, 2500);
    try { if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', fill) } catch (e) {}
    sy.innerHTML = Object.entries(STYLES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
    sy.value = voice.style; pi.value = voice.pitch; ra.value = voice.rate;
    const out = (i) => { const o = el.querySelector(`[data-o=${i.dataset.v}]`); if (o) o.textContent = (+i.value).toFixed(2).replace(/0$/, '').replace('.', ',') };
    out(pi); out(ra);
    const save = () => { voice.name = vs.value; voice.style = sy.value; voice.pitch = +pi.value; voice.rate = +ra.value; sv('voice', voice); pickVoice() };
    [vs, sy].forEach(x => x.addEventListener('change', () => { save(); const was = voice.on; voice.on = true; say(sy.value === 'normal' ? 'Karl, du brauchst 40.' : 'Einhundertachtzig! Karl, du brauchst 40.', true); voice.on = was }));
    [pi, ra].forEach(x => { x.addEventListener('input', () => { out(x); save() }); x.addEventListener('change', () => { const was = voice.on; voice.on = true; say('Karl ist dran', true); voice.on = was }) });
  }

  /* ---------- Spielerprofile ---------- */
  const isDefault = n => /^Spieler \d( \(\d\))?$/.test(n);
  function profiles() { return ld('profiles', []) }
  function saveProfiles(l) { sv('profiles', l) }
  function addProfiles(names) {
    const l = profiles();
    names.forEach(n => { n = String(n || '').trim(); if (!n || isDefault(n)) return; if (!l.some(x => x.toLowerCase() === n.toLowerCase())) l.push(n) });
    saveProfiles(l);
  }
  function removeProfile(n) { saveProfiles(profiles().filter(x => x !== n)) }
  const STATS = ['dttt_stats', 'dero_stats', 'dkl_stats'];
  function renameProfile(oldN, newN) {
    newN = String(newN || '').trim(); if (!newN) return false;
    const l = profiles();
    if (l.some(x => x.toLowerCase() === newN.toLowerCase() && x !== oldN)) return false;
    saveProfiles(l.map(x => x === oldN ? newN : x));
    STATS.forEach(k => {
      const st = rawLd(k, null); if (!st) return;
      const o = oldN.toLowerCase(), n = newN.toLowerCase();
      if (st[o]) { if (!st[n]) { st[n] = st[o]; st[n].name = newN } delete st[o]; rawSv(k, st) }
    });
    return true;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) }

  /* Schnellauswahl: Profil-Knöpfe unter den Namensfeldern */
  function chips(box, root) {
    if (!box) return;
    let last = null;
    root.addEventListener('focusin', e => { if (e.target.tagName === 'INPUT') last = e.target });
    function draw() {
      const l = profiles();
      box.innerHTML = l.length
        ? '<span class="chl">Schnellauswahl:</span>' + l.map(n => `<button type="button" class="chip" data-n="${esc(n)}">${esc(n)}</button>`).join('')
        : '<span class="chl">Gespeicherte Spieler erscheinen hier zur Schnellauswahl.</span>';
    }
    box.addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const ins = [...root.querySelectorAll('input')].filter(i => i.offsetParent !== null);
      const n = b.dataset.n;
      if (ins.some(i => i.value.trim().toLowerCase() === n.toLowerCase())) return;
      let t = last && ins.includes(last) && !last.value.trim() ? last : ins.find(i => !i.value.trim());
      if (!t) t = last && ins.includes(last) ? last : ins[ins.length - 1];
      if (!t) return;
      t.value = n; t.dispatchEvent(new Event('input', { bubbles: true }));
      const nx = ins[ins.indexOf(t) + 1]; last = nx || null;
    });
    draw();
    return draw;
  }

  return { say, setVoice, bindVoice, bindTest, voiceInfo, bindSettings, styled, STYLES, voiceOn: () => voice.on, voiceSupported, profiles, addProfiles, removeProfile, renameProfile, chips, isDefault };
})();
