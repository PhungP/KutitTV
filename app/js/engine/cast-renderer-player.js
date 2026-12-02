// CastRendererPlayer: same audio interface as UpnpRendererPlayer / HtmlAudioPlayer, but the sound is made by a Google Cast speaker that PULLS the URL itself (Default Media Receiver).
// The CASTV2 session lives in the JS service; `io` = { open(onEvent)->Promise, cmd(action, params)->Promise<{returnValue,error}>, close() }.
// Events: loading, playing, paused, time, waiting, ended, error{kind: network|unsupported}. Whether the speaker is bit-perfect or what it decodes is not known and not claimed.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.CastRendererPlayer = factory(); } })(this, function () {
  const MIME = { flac: 'audio/flac', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav' };
  const mimeOf = (track, url) => { if (track && track.mime) return track.mime; const m = /\.([A-Za-z0-9]+)(?:\?|#|$)/.exec(String(url || '').split('?')[0] + '.'), e = (/\.([A-Za-z0-9]{2,5})$/.exec(String(url || '').split(/[?#]/)[0]) || [])[1]; return MIME[(e || '').toLowerCase()] || 'audio/mpeg'; };
  function CastRendererPlayer(io, o) {
    o = Object.assign({ onVolume: null }, o); let chain = Promise.resolve(); const serial = fn => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
    const subs = []; let opened = null, wantPlay = false, state = '', pos = 0, dur = 0, url = '', sawPlaying = false, gen = 0, level = null;
    const emit = e => subs.slice().forEach(f => { try { f(e); } catch (x) { /* ignore */ } });
    const fail = (kind, message) => emit({ type: 'error', kind, code: 0, message: message || '' });
    function onEvent(e) {
      if (e.event === 'volume') { level = e.level; if (o.onVolume) o.onVolume(Math.round(e.level * 100), !!e.muted); return; }
      if (e.event === 'closed') { opened = null; if (url) { url = ''; fail('network', 'cast session closed'); } return; }
      if (e.event !== 'media' || !url) return;
      if (e.dur) dur = e.dur; if (typeof e.pos === 'number') pos = e.pos; const s = e.state;
      if (s === 'PLAYING') { if (state !== 'PLAYING') emit({ type: 'playing', pos, dur }); sawPlaying = true; emit({ type: 'time', pos, dur }); }
      else if (s === 'PAUSED') { if (state !== 'PAUSED') emit({ type: 'paused', pos }); }
      else if (s === 'BUFFERING') { if (state !== 'BUFFERING') emit({ type: 'waiting', pos }); }
      else if (s === 'IDLE') { if (e.idle === 'FINISHED' && wantPlay && sawPlaying) { wantPlay = false; sawPlaying = false; state = s; emit({ type: 'ended', dur }); return; } if (e.idle === 'ERROR') { wantPlay = false; fail('unsupported', e.reason || 'speaker could not play this file'); } }
      state = s;
    }
    const ensure = () => opened || (opened = io.open(onEvent).catch(err => { opened = null; throw err; }));
    const cmd = async (action, params, what) => { try { await ensure(); const r = await io.cmd(action, params); if (r && r.returnValue === false) { fail(/LOAD_FAILED|INVALID|launch/.test(r.error || '') ? 'unsupported' : 'network', what + ': ' + (r.error || '')); return false; } return true; } catch (e) { fail('network', what + ': ' + String(e && e.message || e)); return false; } };
    return {
      on(f) { subs.push(f); }, off(f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); },
      get pos() { return pos; }, get dur() { return dur; }, get url() { return url; }, get playing() { return state === 'PLAYING'; }, get level() { return level; },
      load(u, lo) { lo = Object.assign({ startAt: 0, autoplay: true }, lo); const g = ++gen, tk = lo.track || {}; url = u; wantPlay = !!lo.autoplay; state = ''; pos = lo.startAt || 0; dur = tk.dur || 0; sawPlaying = false; emit({ type: 'loading', url: u });
        return serial(async () => { if (g !== gen) return; await cmd('load', { media: { url: u, mime: mimeOf(tk, u), title: tk.title || '', artist: tk.artist || '', album: tk.album || '', image: /^https?:/.test(tk.art || '') ? tk.art : '', dur: tk.dur || 0 }, startAt: lo.startAt || 0, autoplay: !!lo.autoplay }, 'load'); }); },
      play() { wantPlay = true; return serial(async () => { await cmd('play', {}, 'play'); }); },
      pause() { wantPlay = false; return serial(async () => { await cmd('pause', {}, 'pause'); }); },
      seek(sec) { pos = Math.max(0, sec); const t = pos; return serial(async () => { await cmd('seek', { sec: t }, 'seek'); }); },
      stop() { wantPlay = false; sawPlaying = false; gen++; url = ''; state = ''; return serial(async () => { if (opened) await cmd('stop', {}, 'stop'); }); },
      setVolume(l) { return serial(async () => cmd('volume', { level: Math.max(0, Math.min(1, l)) }, 'volume')); },
      dispose() { subs.length = 0; gen++; url = ''; try { io.close(); } catch (e) {} opened = null; },
    };
  }
  CastRendererPlayer.mimeOf = mimeOf; return CastRendererPlayer;
});
