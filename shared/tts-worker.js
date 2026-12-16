/* Darts Spiele – Hintergrundprozess für die natürliche Stimme: rechnet, ohne die Bedienung zu blockieren */
importScripts('tts-core.js');
TTSCore.setLoader(p => { importScripts(p); return Promise.resolve() });
onmessage = async e => {
  const m = e.data;
  try {
    let r = null;
    if (m.t === 'load') await TTSCore.load(m.id);
    else if (m.t === 'release') await TTSCore.release();
    else if (m.t === 'synth') r = await TTSCore.synth(m.sen, m.o);
    postMessage({ rid: m.rid, ok: 1, pcm: r && r.pcm, sr: r && r.sr }, r ? [r.pcm.buffer] : []);
  } catch (err) { postMessage({ rid: m.rid, err: String((err && err.message) || err) }) }
};
postMessage({ ready: 1 });
