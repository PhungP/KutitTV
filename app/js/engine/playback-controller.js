// PlaybackController: same surface as StubPlayer (state/on/off/setQueue/play/pause/toggle/next/prev/seek/jump/toggleShuffle/cycleRepeat/dispose) on top of
// Queue + HtmlAudioPlayer, plus status/error/dur, retry-with-resume, skip-unplayable and session persistence.
// "playing" is true only after the audio element really reports `playing` (never set from a command).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../vendor/queue.js'));
  else { root.KT = root.KT || {}; root.KT.PlaybackController = factory(root.G2P.queue); }
})(this, function (QueueMod) {
  const SESSION_KEY = 'session', SESSION_V = 1, KIND_TEXT = { network: 'Mất kết nối tới nguồn nhạc', decode: 'Không giải mã được tệp', unsupported: 'Định dạng không được TV hỗ trợ', unavailable: 'Tệp không có trên máy chủ', blocked: 'Bị chặn phát', unknown: 'Lỗi phát' };
  function PlaybackController(audio, o) {
    o = Object.assign({ storage: null, resolve: id => null, retryDelays: [1000, 2000, 4000], saveEveryMs: 5000, now: Date.now, timer: { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) }, rng: Math.random, urlOf: t => t.url, probe: null, maxSkips: 5 }, o);
    const Q = new QueueMod.Queue(o.rng), subs = [];
    const S = { track: null, queue: [], index: -1, playing: false, pos: 0, dur: 0, shuffle: false, repeat: 'off', status: 'idle', error: null };
    let retries = 0, retryT = null, resumeAt = 0, lastSave = 0, failStreak = 0, pendingStart = 0;
    const emit = () => subs.slice().forEach(f => { try { f(S); } catch (e) { /* listener error must not stop playback */ } });
    const trackDur = () => (S.dur || (S.track && S.track.dur) || 0);
    function sync() { S.track = Q.current(); S.queue = Q.order.map(i => Q.items[i]); S.index = Q.pos; S.shuffle = Q.shuffle; S.repeat = Q.repeat; }
    function persist(force) {
      if (!o.storage) return; const t = o.now(); if (!force && t - lastSave < o.saveEveryMs) return; lastSave = t;
      o.storage.save(SESSION_KEY, SESSION_V, { q: Q.snapshot(), pos: S.pos }).catch(() => {});
    }
    function clearRetry() { if (retryT !== null) { o.timer.clearTimeout(retryT); retryT = null; } }
    // load the current track; startAt resumes; autoplay=false keeps it paused (restore)
    function loadCurrent(startAt, autoplay) {
      clearRetry(); sync(); const tk = S.track; S.error = null; S.notice = null; S.pos = startAt || 0; S.dur = 0;
      if (!tk) { S.status = 'idle'; S.playing = false; emit(); return; }
      const url = o.urlOf(tk); if (!url) { onFail({ kind: 'unsupported', message: 'no url' }); return; }
      S.status = autoplay === false ? 'paused' : 'loading'; S.playing = false; resumeAt = startAt || 0; emit();
      audio.load(url, { startAt: startAt || 0, autoplay: autoplay !== false, track: tk });
    }
    function advance(auto) { const n = Q.next(auto); if (!n) { S.playing = false; S.status = 'idle'; S.pos = 0; sync(); persist(true); emit(); audio.stop(); return false; } failStreak = auto ? failStreak : 0; loadCurrent(0, true); persist(true); return true; }
    // webOS reports a dead server / refused connection as MEDIA_ERR_SRC_NOT_SUPPORTED (measured), indistinguishable from a bad format. So before skipping a track
    // we probe the URL: unreachable -> treat as network (retry, never skip); HTTP error -> the file is unavailable (skip); reachable -> really unplayable (skip).
    function onFail(e) {
      if ((e.kind === 'unsupported' || e.kind === 'decode') && o.probe && S.track) {
        const tk = S.track, gen = ++probeGen; o.probe(o.urlOf(tk)).then(r => { if (gen !== probeGen || S.track !== tk) return; settle(r === 'network' ? { kind: 'network', message: 'unreachable' } : r && r.indexOf('http') === 0 ? { kind: 'unavailable', message: r } : e); }, () => { if (gen === probeGen && S.track === tk) settle(e); }); return;
      }
      settle(e);
    }
    let probeGen = 0;
    function settle(e) {
      const retryable = e.kind === 'network' || e.kind === 'stalled' || e.kind === 'unknown';
      if (retryable && retries < o.retryDelays.length) {
        const d = o.retryDelays[retries++], at = S.pos || resumeAt, info = { kind: e.kind, text: KIND_TEXT[e.kind] || 'Đang thử lại', retrying: true, attempt: retries }; S.status = 'loading'; S.playing = false; S.error = info; emit();
        clearRetry(); retryT = o.timer.setTimeout(() => { retryT = null; loadCurrent(at, true); S.error = info; emit(); }, d); return;
      }
      S.playing = false; S.status = 'error'; S.error = { kind: e.kind, text: KIND_TEXT[e.kind] || KIND_TEXT.unknown, detail: e.message || '', retrying: false }; emit();
      // a bad FILE is skipped (at most maxSkips in a row, so a wholly-bad queue stops); a dead NETWORK is never skipped (every next track would fail too)
      if ((e.kind === 'decode' || e.kind === 'unsupported' || e.kind === 'unavailable') && failStreak < Math.min(o.maxSkips, Math.max(1, Q.length - 1))) { failStreak++; retries = 0; const bad = S.error; if (Q.next(false)) { loadCurrent(0, true); S.skipped = bad; emit(); } }
    }
    audio.on(e => {
      if (e.type === 'playing') { clearRetry(); retries = 0; failStreak = 0; S.playing = true; S.status = 'playing'; S.error = null; if (e.dur) S.dur = e.dur; emit(); }
      else if (e.type === 'paused') { if (S.status === 'playing' || S.status === 'buffering') { S.playing = false; S.status = 'paused'; S.pos = e.pos; persist(true); emit(); } }
      else if (e.type === 'time') { S.pos = e.pos; if (e.dur) S.dur = e.dur; persist(false); emit(); }
      else if (e.type === 'waiting') { S.status = 'buffering'; emit(); }
      else if (e.type === 'ended') { S.pos = trackDur(); advance(true); }
      else if (e.type === 'seekignored') { S.notice = 'Thiết bị phát không thực hiện tua'; emit(); }
      else if (e.type === 'stalled') { onFail({ kind: 'stalled', message: 'stalled' }); }
      else if (e.type === 'error') { onFail(e); }
    });
    const api = {
      state: S, on(f) { subs.push(f); }, off(f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); },
      setQueue(list, start) { Q.set(list, list[start || 0] && list[start || 0].id); failStreak = 0; retries = 0; loadCurrent(0, true); persist(true); },
      play() { if (!S.track) return; if (S.status === 'error' || S.status === 'idle') { retries = 0; failStreak = 0; loadCurrent(S.status === 'idle' ? 0 : S.pos, true); return; } if (pendingStart > 0) { audio.seek(pendingStart); pendingStart = 0; } audio.play(); },
      flush() { persist(true); },
      // re-load the current track (e.g. after the output device changed) at the current position, keeping the play/pause intent
      reload(at, play) { if (!S.track) return; retries = 0; loadCurrent(at === undefined ? S.pos : at, play !== false); },
      pause() { clearRetry(); audio.pause(); }, toggle() { if (S.playing || S.status === 'loading' || S.status === 'buffering') api.pause(); else api.play(); },
      next() { if (!S.queue.length) return; retries = 0; const n = Q.next(false); if (!n) { return; } loadCurrent(0, true); persist(true); },
      prev() { if (!S.queue.length) return; const r = Q.prev(S.pos); if (r.restart) { S.pos = 0; audio.seek(0); emit(); } else { loadCurrent(0, true); persist(true); } },
      seek(sec) { if (!S.track) return; const d = trackDur(), p = Math.max(0, d ? Math.min(sec, d) : sec); S.pos = p; audio.seek(p); emit(); },
      jump(i) { const tk = S.queue[i]; if (!tk) return; Q.jumpTo(tk.id); retries = 0; failStreak = 0; loadCurrent(0, true); persist(true); },
      toggleShuffle() { Q.setShuffle(!Q.shuffle); sync(); persist(true); emit(); }, cycleRepeat() { Q.cycleRepeat(); sync(); persist(true); emit(); },
      // restore the last session PAUSED (never auto-plays); resolves with true if something was restored
      async restore() {
        if (!o.storage) return false; const d = await o.storage.load(SESSION_KEY, SESSION_V); if (!d || !d.q) return false;
        if (!Q.restore(d.q, o.resolve)) return false; sync(); S.pos = d.pos || 0; S.status = 'paused'; pendingStart = S.pos; const url = S.track && o.urlOf(S.track);
        if (url) audio.load(url, { startAt: S.pos, autoplay: false }); emit(); return true;
      },
      // inspection/queue editing used by the Queue screen later
      queue: Q, dispose() { clearRetry(); audio.dispose && audio.dispose(); subs.length = 0; },
    };
    return api;
  }
  return PlaybackController;
});
