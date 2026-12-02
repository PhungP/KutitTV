// StubPlayer: the PlaybackController *contract* with a fake clock, so the Phase 1 UI can be designed and tested. It plays NO audio.
// Phase 2 replaces it with PlaybackController + HtmlAudioPlayer; the UI only depends on this surface:
//   state {track, queue[], index, playing, pos, shuffle, repeat}, setQueue(list,startIndex), toggle(), play(), pause(), next(), prev(), seek(sec), toggleShuffle(), cycleRepeat(), on(fn)
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.StubPlayer = factory(); } })(this, function () {
  return function StubPlayer(timer) {
    const t = timer || { setInterval: (f, ms) => setInterval(f, ms), clearInterval: id => clearInterval(id) };
    const S = { track: null, queue: [], index: -1, playing: false, pos: 0, shuffle: false, repeat: 'off' }, subs = []; let iv = null, order = [];
    const emit = () => subs.forEach(f => f(S));
    function reorder() { order = S.queue.map((_, i) => i); if (S.shuffle) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } }
    function load(i) { S.index = i; S.track = S.queue[i] || null; S.pos = 0; }
    function startClock() { if (iv) return; iv = t.setInterval(() => { if (!S.playing || !S.track) return; S.pos++; if (S.pos >= S.track.dur) { if (S.repeat === 'one') S.pos = 0; else advance(true); } emit(); }, 1000); }
    function advance(auto) { if (!S.queue.length) return; const p = order.indexOf(S.index); let n = p + 1; if (n >= order.length) { if (S.repeat === 'all') n = 0; else { S.playing = false; S.pos = 0; return; } } load(order[n]); }
    const api = {
      state: S, on(f) { subs.push(f); }, off(f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); },
      setQueue(list, start) { S.queue = list.slice(); reorder(); load(Math.min(Math.max(start || 0, 0), Math.max(0, S.queue.length - 1))); if (S.shuffle) { order.splice(order.indexOf(S.index), 1); order.unshift(S.index); } S.playing = S.queue.length > 0; startClock(); emit(); },
      play() { if (S.track) { S.playing = true; startClock(); emit(); } }, pause() { S.playing = false; emit(); }, toggle() { S.playing ? api.pause() : api.play(); },
      next() { advance(false); emit(); }, prev() { if (S.pos > 3 || !S.queue.length) { S.pos = 0; } else { const p = order.indexOf(S.index); load(order[p > 0 ? p - 1 : (S.repeat === 'all' ? order.length - 1 : 0)]); } emit(); },
      seek(sec) { if (S.track) { S.pos = Math.min(Math.max(0, sec), S.track.dur); emit(); } }, jump(i) { if (i >= 0 && i < S.queue.length) { load(i); S.playing = true; startClock(); emit(); } },
      toggleShuffle() { S.shuffle = !S.shuffle; const cur = S.index; reorder(); if (S.shuffle && cur >= 0) { order.splice(order.indexOf(cur), 1); order.unshift(cur); } emit(); },
      cycleRepeat() { S.repeat = S.repeat === 'off' ? 'all' : S.repeat === 'all' ? 'one' : 'off'; emit(); }, dispose() { if (iv) t.clearInterval(iv); iv = null; subs.length = 0; }
    };
    return api;
  };
});
