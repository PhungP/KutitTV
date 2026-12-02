// UpnpRendererPlayer (model B): same audio interface as HtmlAudioPlayer, but the sound is made by a network renderer (UPnP AVTransport) that PULLS the bytes from the server.
// KutitTV only controls it; it does no decoding here. Whether the renderer is bit-perfect is unknown and not claimed.
// Events: loading, playing, paused, time, waiting, ended, error{kind: network|unsupported}.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../vendor/avtransport.js'));
  else { root.KT = root.KT || {}; root.KT.UpnpRendererPlayer = factory(root.G2P.avtransport); }
})(this, function (av) {
  function UpnpRendererPlayer(client, o) {
    o = Object.assign({ pollMs: 1000, seekCheckMs: 3000, failLimit: 3, timer: { setInterval: (f, ms) => setInterval(f, ms), clearInterval: id => clearInterval(id) } }, o);
    let chain = Promise.resolve(); const serial = fn => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };   // renderers get ONE command at a time, in order (overlapping SetAVTransportURI calls raced on the real WXC-50)
    let seekTo = null, seekAt = 0; const subs = []; let iv = null, wantPlay = false, state = '', pos = 0, dur = 0, url = '', fails = 0, sawPlaying = false, busy = false, gen = 0;
    const emit = e => subs.slice().forEach(f => { try { f(e); } catch (x) { /* ignore */ } });
    const fail = (kind, message) => { emit({ type: 'error', kind, code: 0, message: message || '' }); };
    function metaFor(track) { try { return track ? av.didl({ id: String(track.id || '1'), title: track.title || '', artist: track.artist || '', album: track.album || '', mime: track.mime || av.mimeFor(track.url), url: track.url, duration: track.dur || undefined }) : ''; } catch (e) { return ''; } }
    async function poll() {
      if (busy || !url) return; busy = true; const g = gen;
      try {
        const ti = await client.transportInfo(), pi = await client.positionInfo(); if (g !== gen) return;
        if (!ti.ok || !pi.ok) { if (++fails >= o.failLimit) { stopPoll(); fail('network', 'renderer not answering'); } return; } fails = 0;
        if (pi.duration) dur = pi.duration; if (pi.position !== null && pi.position !== undefined) pos = pi.position; const s = ti.state;
        if (s === 'PLAYING') { if (state !== 'PLAYING') emit({ type: 'playing', pos, dur }); sawPlaying = true; emit({ type: 'time', pos, dur });
          // some renderers (Yamaha WXC-50, measured) accept Seek with ok=true and ignore it: say so instead of pretending
          if (seekTo !== null && Date.now() - seekAt > o.seekCheckMs) { const ign = Math.abs(pos - seekTo) > 6; seekTo = null; if (ign) emit({ type: 'seekignored' }); } }
        else if (s === 'PAUSED_PLAYBACK' || s === 'PAUSED_RECORDING') { if (state !== s) emit({ type: 'paused', pos }); }
        else if (s === 'TRANSITIONING') { if (state !== s) emit({ type: 'waiting', pos }); }
        else if ((s === 'STOPPED' || s === 'NO_MEDIA_PRESENT') && wantPlay && sawPlaying) { wantPlay = false; sawPlaying = false; stopPoll(); emit({ type: 'ended', dur }); }
        state = s;
      } catch (e) { if (++fails >= o.failLimit) { stopPoll(); fail('network', String(e && e.message || e)); } } finally { busy = false; }
    }
    function startPoll() { if (iv === null) iv = o.timer.setInterval(poll, o.pollMs); }
    function stopPoll() { if (iv !== null) { o.timer.clearInterval(iv); iv = null; } }
    const cmd = async (p, what) => { try { const r = await p; if (r && r.ok === false) { fail(r.kind === 'fault' || r.kind === 'bad-response' ? 'unsupported' : 'network', what + ' ' + (r.kind || '') + (r.fault ? ' ' + r.fault.code : '')); return false; } return true; } catch (e) { fail('network', String(e && e.message || e)); return false; } };
    return {
      on(f) { subs.push(f); }, off(f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); },
      get pos() { return pos; }, get dur() { return dur; }, get url() { return url; }, get playing() { return state === 'PLAYING'; },
      load(u, lo) { lo = Object.assign({ startAt: 0, autoplay: true }, lo); const g = ++gen; url = u; wantPlay = !!lo.autoplay; state = ''; pos = lo.startAt || 0; dur = (lo.track && lo.track.dur) || 0; sawPlaying = false; fails = 0; seekTo = null; emit({ type: 'loading', url: u });
        return serial(async () => { if (g !== gen) return; if (!(await cmd(client.setUri(u, metaFor(lo.track || { url: u })), 'SetAVTransportURI')) || g !== gen) return;
          if (lo.autoplay) { if (!(await cmd(client.play(), 'Play')) || g !== gen) return; if (lo.startAt > 1) { await cmd(client.seek(lo.startAt), 'Seek'); seekTo = lo.startAt; seekAt = Date.now(); } }
          startPoll(); }); },
      play() { wantPlay = true; return serial(async () => { if (await cmd(client.play(), 'Play')) startPoll(); }); },
      pause() { wantPlay = false; return serial(async () => { await cmd(client.pause(), 'Pause'); }); },
      seek(sec) { pos = Math.max(0, sec); const t = pos; return serial(async () => { if (await cmd(client.seek(t), 'Seek')) { seekTo = t; seekAt = Date.now(); } }); },
      stop() { wantPlay = false; sawPlaying = false; gen++; stopPoll(); url = ''; state = ''; return serial(async () => { await cmd(client.stop(), 'Stop'); }); },
      dispose() { stopPoll(); subs.length = 0; gen++; },
    };
  }
  return UpnpRendererPlayer;
});
