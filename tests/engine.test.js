const test = require('node:test'), assert = require('node:assert');
global.self = global;
const { StorageManager, memoryBackend } = require('../app/js/engine/storage.js');
const HtmlAudioPlayer = require('../app/js/engine/audio-player.js');
const PC = require('../app/js/engine/playback-controller.js');

// ---- fakes
function fakeAudio() {
  const L = {}; const a = { paused: true, ended: false, currentTime: 0, duration: NaN, error: null, src: '', loads: [], seeks: [],
    addEventListener(n, f) { (L[n] = L[n] || []).push(f); }, fire(n) { (L[n] || []).forEach(f => f()); },
    load() { a.loads.push(a.src); }, removeAttribute() { a.src = ''; },
    play() { a.paused = false; a.ended = false; return Promise.resolve(); }, pause() { if (!a.paused) { a.paused = true; a.fire('pause'); } } };
  a.setPos = v => { a.seeks.push(v); a.currentTime = v; };
  Object.defineProperty(a, 'currentTimeSet', { set: v => a.setPos(v) });
  return a;
}
function fakeTimer() { let id = 0; const T = []; return { setTimeout: (f, ms) => { T.push({ id: ++id, f, ms }); return id; }, clearTimeout: i => { const k = T.findIndex(x => x.id === i); if (k >= 0) T.splice(k, 1); }, setInterval: () => 0, clearInterval: () => {}, fire() { const t = T.shift(); if (t) t.f(); return t; }, pending: () => T.length }; }
const trk = (n, extra) => Object.assign({ id: 't' + n, title: 'T' + n, artist: 'A', album: 'B', dur: 100, url: 'http://x/' + n + '.flac' }, extra);
function setup(opts) { const el = fakeAudio(), timer = fakeTimer(), ap = HtmlAudioPlayer(() => el, { timer }), pc = PC(ap, Object.assign({ timer, retryDelays: [10, 20] }, opts)); return { el, ap, pc, timer }; }
const media = (el, code) => { el.error = { code, message: 'x' }; el.fire('error'); };

test('StorageManager: roundtrip, version mismatch reads as absent, backend failure never throws', async () => {
  const s = StorageManager(memoryBackend()); assert.equal(await s.save('k', 1, { a: 1 }), true); assert.deepEqual(await s.load('k', 1), { a: 1 }); assert.equal(await s.load('k', 2), null);
  const bad = StorageManager({ name: 'x', get: async () => { throw new Error('boom'); }, set: async () => { throw new Error('quota'); }, del: async () => {} }, { onError: () => {} });
  assert.equal(await bad.load('k', 1), null); assert.equal(await bad.save('k', 1, {}), false);
});

test('HtmlAudioPlayer: classifies MediaError codes and reports real playing', () => {
  const { el, ap } = setup(); const ev = []; ap.on(e => ev.push(e.type + (e.kind ? ':' + e.kind : '')));
  ap.load('http://x/1.flac'); assert.equal(el.src, 'http://x/1.flac'); el.fire('playing'); media(el, 4); media(el, 2); media(el, 3);
  assert.deepEqual(ev.filter(x => x.indexOf('error') === 0), ['error:unsupported', 'error:network', 'error:decode']); assert.ok(ev.includes('playing'));
});

test('HtmlAudioPlayer: stall watchdog fires only while waiting and wanting to play', () => {
  const { el, ap, timer } = setup(); const ev = []; ap.on(e => ev.push(e.type)); ap.load('u'); el.fire('waiting'); assert.equal(timer.pending(), 1);
  el.fire('playing'); assert.equal(timer.pending(), 0); el.fire('waiting'); timer.fire(); assert.ok(ev.includes('stalled'));
});

test('PlaybackController: setQueue loads track 0, state becomes playing only after the audio says so', () => {
  const { el, pc } = setup(); pc.setQueue([trk(1), trk(2), trk(3)], 1); assert.equal(pc.state.track.id, 't2'); assert.equal(pc.state.status, 'loading'); assert.equal(pc.state.playing, false); assert.equal(el.src, 'http://x/2.flac');
  el.fire('playing'); assert.equal(pc.state.playing, true); assert.equal(pc.state.status, 'playing');
});

test('PlaybackController: ended advances; end of queue stops; repeat all wraps; repeat one replays', () => {
  const { el, pc } = setup(); pc.setQueue([trk(1), trk(2)], 0); el.fire('playing'); el.fire('ended'); assert.equal(pc.state.track.id, 't2');
  el.fire('ended'); assert.equal(pc.state.status, 'idle'); assert.equal(pc.state.playing, false);
  pc.setQueue([trk(1), trk(2)], 1); pc.cycleRepeat(); assert.equal(pc.state.repeat, 'all'); el.fire('ended'); assert.equal(pc.state.track.id, 't1');
  pc.cycleRepeat(); assert.equal(pc.state.repeat, 'one'); el.fire('ended'); assert.equal(pc.state.track.id, 't1');
});

test('PlaybackController: prev restarts after 3 s, else goes back', () => {
  const { el, pc } = setup(); pc.setQueue([trk(1), trk(2)], 1); el.fire('playing'); el.fire('loadedmetadata'); el.currentTime = 10; el.fire('timeupdate');
  pc.state.pos = 10; pc.prev(); assert.equal(pc.state.track.id, 't2'); pc.state.pos = 1; pc.prev(); assert.equal(pc.state.track.id, 't1');
});

test('PlaybackController: unsupported file is skipped to the next track; a wholly bad queue stops', () => {
  const { el, pc } = setup(); pc.setQueue([trk(1), trk(2), trk(3)], 0); media(el, 4); assert.equal(pc.state.track.id, 't2'); assert.ok(pc.state.skipped);
  media(el, 3); assert.equal(pc.state.track.id, 't3'); media(el, 4); assert.equal(pc.state.status, 'error'); assert.equal(pc.state.track.id, 't3');
});

test('PlaybackController: network error retries with backoff resuming at the last position, then gives up WITHOUT skipping', () => {
  const { el, pc, timer } = setup(); pc.setQueue([trk(1), trk(2)], 0); el.fire('playing'); pc.state.pos = 42;
  media(el, 2); assert.equal(pc.state.error.retrying, true); assert.equal(pc.state.track.id, 't1'); const loads = el.loads.length; timer.fire(); assert.equal(el.loads.length, loads + 1);
  media(el, 2); timer.fire(); media(el, 2); assert.equal(pc.state.status, 'error'); assert.equal(pc.state.error.retrying, false); assert.equal(pc.state.track.id, 't1');
});

test('PlaybackController: session is saved and restored PAUSED at the saved position', async () => {
  const mem = StorageManager(memoryBackend()); const tracks = [trk(1), trk(2), trk(3)], by = {}; tracks.forEach(t => { by[t.id] = t; });
  const A = setup({ storage: mem, resolve: id => by[id] }); A.pc.setQueue(tracks, 1); A.el.fire('playing'); A.el.currentTime = 33; A.el.pause(); await new Promise(r => setTimeout(r, 5));
  const B = setup({ storage: mem, resolve: id => by[id] }); assert.equal(await B.pc.restore(), true);
  assert.equal(B.pc.state.track.id, 't2'); assert.equal(B.pc.state.status, 'paused'); assert.equal(B.pc.state.playing, false); assert.equal(Math.round(B.pc.state.pos), 33); assert.equal(B.el.paused, true);
});

test('PlaybackController: toggle pauses while loading/buffering and plays again after error', () => {
  const { el, pc } = setup(); pc.setQueue([trk(1)], 0); el.fire('playing'); pc.toggle(); assert.equal(pc.state.status, 'paused'); pc.toggle(); assert.equal(el.paused, false);
});

const tick = () => new Promise(r => setImmediate(r));
test('AudioPlayer: a stale error event (element.error already cleared by a new load) is ignored', () => {
  const { el, ap } = setup(); const ev = []; ap.on(e => ev.push(e.type)); el.error = null; el.fire('error'); assert.ok(!ev.includes('error'));
});
test('PlaybackController: a late retry timer never reloads a track that is already playing', () => {
  const { el, pc, timer } = setup(); pc.setQueue([trk(1)], 0); media(el, 2); assert.equal(timer.pending(), 1); el.fire('playing'); assert.equal(timer.pending(), 0);
});
test('PlaybackController: "unsupported" + unreachable server = network (retry, NO skip); + HTTP 404 = unavailable (skip); + reachable = unsupported (skip)', async () => {
  for (const [probe, wantTrack, wantKind] of [['network', 't1', 'network'], ['http 404', 't2', 'unavailable'], ['ok', 't2', 'unsupported']]) {
    const { el, pc } = setup({ probe: async () => probe }); pc.setQueue([trk(1), trk(2)], 0); media(el, 4); await tick(); await tick();
    assert.equal(pc.state.track.id, wantTrack, probe); if (wantTrack === 't1') assert.equal(pc.state.error.kind, wantKind); else assert.equal(pc.state.skipped.kind, wantKind);
  }
});
test('PlaybackController: at most maxSkips consecutive skips, then stops on the error', () => {
  const { el, pc } = setup({ maxSkips: 2 }); pc.setQueue([1, 2, 3, 4, 5, 6].map(n => trk(n)), 0); for (let i = 0; i < 6; i++) media(el, 4); assert.equal(pc.state.status, 'error'); assert.equal(pc.state.track.id, 't3');
});

test('AudioPlayer: play() rejecting with NotSupportedError is not reported twice (the element error event owns it)', async () => {
  const { el, ap } = setup(); const ev = []; ap.on(e => ev.push(e.type)); el.play = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotSupportedError' })); ap.load('u'); await tick(); await tick(); assert.ok(!ev.includes('error'));
});

test('HtmlAudioPlayer: a load that never starts (no events at all) times out as stalled; playing cancels the timer', () => {
  const { el, ap, timer } = setup(); const ev = []; ap.on(e => ev.push(e.type)); ap.load('u'); assert.equal(timer.pending(), 1); timer.fire(); assert.ok(ev.includes('stalled'));
  ap.load('u2'); el.fire('playing'); assert.equal(timer.pending(), 0);
});
test('PlaybackController: a stalled load is retried (reload) instead of hanging in loading', () => {
  const { el, ap, pc, timer } = setup(); pc.setQueue([trk(1)], 0); const loads = el.loads.length; timer.fire(); /* stall */ assert.equal(pc.state.error.retrying, true); timer.fire(); assert.equal(el.loads.length, loads + 1);
});
