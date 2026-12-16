/* Darts Spiele – gemeinsame Funktionen: Spielerprofile und Sprachansage */
window.DC = (function () {
  const P = 'darts_';
  const ld = (k, d) => { try { const v = localStorage.getItem(P + k); return v ? JSON.parse(v) : d } catch (e) { return d } };
  const sv = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)) } catch (e) {} };
  const rawLd = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch (e) { return d } };
  const rawSv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };

  /* ---------- Sprachansage ---------- */
  let voice = ld('voice', { on: false });
  let deVoice = null;
  function pickVoice() {
    try {
      const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
      deVoice = vs.find(v => /^de[-_]AT/i.test(v.lang)) || vs.find(v => /^de/i.test(v.lang)) || null;
    } catch (e) {}
  }
  try { if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice } } catch (e) {}
  let curU = null;
  function say(text, flush) {
    if (!voice.on || !text) return;
    const t = String(text).replace(/–/g, ',').replace(/·/g, ',');
    flush = flush !== false;
    try {
      if (window.AndroidApp && AndroidApp.speak) { AndroidApp.speak(t, flush); return }
      const s = window.speechSynthesis; if (!s) return;
      if (!deVoice) pickVoice();
      const go = () => {
        const u = new SpeechSynthesisUtterance(t);
        u.lang = 'de-DE'; if (deVoice) u.voice = deVoice; u.rate = 1.05; u.volume = 1;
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

  return { say, setVoice, bindVoice, bindTest, voiceInfo, voiceOn: () => voice.on, voiceSupported, profiles, addProfiles, removeProfile, renameProfile, chips, isDefault };
})();
