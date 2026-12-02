// HtmlAudioPlayer: ONE <audio> element, driven through an injectable factory (so tests use a fake). Knows nothing about queues or UI.
// Events (on(fn) receives {type,...}): loading, playing, paused, time{pos,dur}, waiting, ended, error{kind,code,message}, stalled.
// error.kind: 'network' (MEDIA_ERR_NETWORK / stall: retryable), 'decode' (MEDIA_ERR_DECODE), 'unsupported' (MEDIA_ERR_SRC_NOT_SUPPORTED, e.g. DSF seen on webOS 22), 'aborted'.
// Measured on webOS 22: track switch gap ~0.36 s (NOT gapless), seek ~0.19 s, a second <audio> pauses the first. This player never claims gapless or bit-perfect.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.HtmlAudioPlayer = factory(); } })(this, function () {
  const KIND = { 1: 'aborted', 2: 'network', 3: 'decode', 4: 'unsupported' };
  function HtmlAudioPlayer(createAudio, opts) {
    const o = Object.assign({ stallMs: 15000, tickMs: 500, timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id), setInterval: (f, ms) => setInterval(f, ms), clearInterval: id => clearInterval(id) } }, opts);
    const a = createAudio(), subs = []; let wantPlay = false, stallT = null, tick = null, startAt = 0, url = '';
    const emit = e => subs.slice().forEach(f => { try { f(e); } catch (x) { /* a listener must not break playback */ } });
    const pos = () => (isFinite(a.currentTime) ? a.currentTime : 0), dur = () => (isFinite(a.duration) ? a.duration : 0);
    function armStall() { clearStall(); stallT = o.timer.setTimeout(() => { stallT = null; emit({ type: 'stalled', pos: pos() }); }, o.stallMs); }
    function clearStall() { if (stallT !== null) { o.timer.clearTimeout(stallT); stallT = null; } }
    function startTick() { if (tick === null) tick = o.timer.setInterval(() => emit({ type: 'time', pos: pos(), dur: dur() }), o.tickMs); }
    function stopTick() { if (tick !== null) { o.timer.clearInterval(tick); tick = null; } }
    const on = (ev, fn) => a.addEventListener(ev, fn);
    on('playing', () => { clearStall(); startTick(); emit({ type: 'playing', pos: pos(), dur: dur() }); });
    on('pause', () => { clearStall(); stopTick(); if (!a.ended) emit({ type: 'paused', pos: pos() }); });
    on('waiting', () => { if (wantPlay) { armStall(); emit({ type: 'waiting', pos: pos() }); } });
    on('loadedmetadata', () => { if (startAt > 0) { try { a.currentTime = startAt; } catch (e) { /* not seekable yet */ } startAt = 0; } emit({ type: 'time', pos: pos(), dur: dur() }); });
    on('durationchange', () => emit({ type: 'time', pos: pos(), dur: dur() }));
    on('ended', () => { clearStall(); stopTick(); wantPlay = false; emit({ type: 'ended', dur: dur() }); });
    on('error', () => { if (!a.error) return; /* stale event of a previous load: ignore */ clearStall(); stopTick(); const er = a.error || {}; emit({ type: 'error', code: er.code || 0, kind: KIND[er.code] || 'unknown', message: er.message || '' }); });
    return {
      on(f) { subs.push(f); }, off(f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); },
      get pos() { return pos(); }, get dur() { return dur(); }, get url() { return url; }, get playing() { return !a.paused && !a.ended; },
      // load a URL; startAtSec resumes (applied once metadata is known); autoplay false leaves it paused (used when restoring a session)
      load(u, loadOpts) { const lo = Object.assign({ startAt: 0, autoplay: true }, loadOpts); url = u; startAt = lo.startAt || 0; wantPlay = !!lo.autoplay; emit({ type: 'loading', url: u }); if (wantPlay) armStall(); /* a load that never produces playing/error (seen: 87 s on the TV) must still time out */ a.src = u; if (typeof a.load === 'function') a.load(); if (wantPlay) return this.play(); return Promise.resolve(); },
      play() { wantPlay = true; try { const p = a.play(); if (p && p.catch) return p.catch(e => { if (e && (e.name === 'AbortError' || e.name === 'NotSupportedError')) return; /* load failures are reported once, by the element's own error event */ emit({ type: 'error', code: 0, kind: e && e.name === 'NotAllowedError' ? 'blocked' : 'unknown', message: String(e && e.message || e) }); }); } catch (e) { emit({ type: 'error', code: 0, kind: 'unknown', message: String(e && e.message || e) }); } return Promise.resolve(); },
      pause() { wantPlay = false; a.pause(); },
      seek(sec) { try { a.currentTime = Math.max(0, dur() ? Math.min(sec, dur()) : sec); } catch (e) { startAt = sec; } },
      stop() { wantPlay = false; clearStall(); stopTick(); a.pause(); a.removeAttribute && a.removeAttribute('src'); url = ''; if (typeof a.load === 'function') a.load(); },
      dispose() { this.stop(); subs.length = 0; },
    };
  }
  return HtmlAudioPlayer;
});
