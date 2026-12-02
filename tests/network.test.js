const test = require('node:test'), assert = require('node:assert');
global.self = global;
const D = require('../app/js/engine/network-discovery.js');
const UR = require('../app/js/engine/upnp-renderer-player.js');
const OutputRouter = require('../app/js/engine/output-router.js');
const PC = require('../app/js/engine/playback-controller.js');

const dev = (uuid, name, svcType, svcId) => '<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device><friendlyName>' + name + '</friendlyName><UDN>uuid:' + uuid + '</UDN><serviceList><service><serviceType>' + svcType + '</serviceType><serviceId>' + svcId + '</serviceId><controlURL>/ctl</controlURL><eventSubURL>/ev</eventSubURL><SCPDURL>/s</SCPDURL></service></serviceList></device></root>';
const XML = {
  'http://10.0.0.5:9791/srv.xml': dev('s1', 'NAS', 'urn:schemas-upnp-org:service:ContentDirectory:1', 'urn:upnp-org:serviceId:ContentDirectory'),
  'http://10.0.0.7:49152/r.xml': dev('r1', 'Loa phòng khách', 'urn:schemas-upnp-org:service:AVTransport:1', 'urn:upnp-org:serviceId:AVTransport'),
  'http://10.0.0.9/tv.xml': dev('t1', 'Máy in', 'urn:schemas-upnp-org:service:PrintBasic:1', 'x'),
};
const http = async r => (XML[r.url] ? { status: 200, body: XML[r.url] } : { status: 404, body: '' });

test('discovery: classifies servers vs renderers, drops other devices and unreachable ones', async () => {
  const luna = async (m, p) => ({ returnValue: true, devices: [{ udn: 'uuid:s1', location: 'http://10.0.0.5:9791/srv.xml' }, { udn: 'uuid:r1', location: 'http://10.0.0.7:49152/r.xml' }, { udn: 'uuid:t1', location: 'http://10.0.0.9/tv.xml' }, { udn: 'uuid:x', location: 'http://10.0.0.99/none.xml' }] });
  const r = await D.find(luna, http); assert.equal(r.ok, true); assert.deepEqual(r.devices.map(d => d.kind + ':' + d.name), ['renderer:Loa phòng khách', 'server:NAS']); assert.equal(r.devices[1].ip, '10.0.0.5');
});
test('discovery: service failure is reported, never thrown', async () => {
  const r = await D.find(async () => ({ returnValue: false, error: 'Service does not exist' }), http); assert.equal(r.ok, false); assert.match(r.error, /does not exist/);
});
test('rangeHttp: asks the service for the right byte window and decodes base64', async () => {
  let seen; const luna = async (m, p) => { seen = [m, p]; return { returnValue: true, status: 206, total: 1000, b64: Buffer.from([1, 2, 3]).toString('base64') }; };
  const r = await D.rangeHttp(luna, s => Buffer.from(s, 'base64').toString('binary'))('http://10.0.0.5/a.flac', { Range: 'bytes=100-199' });
  assert.deepEqual(seen, ['range', { url: 'http://10.0.0.5/a.flac', start: 100, len: 100 }]); assert.deepEqual(Array.from(r.bytes), [1, 2, 3]); assert.equal(r.total, 1000);
});

function fakeClient() { const c = { calls: [], ti: { ok: true, state: 'STOPPED' }, pi: { ok: true, duration: 100, position: 0, uri: '' }, fail: null };
  const rec = n => async (...a) => { c.calls.push(n + (a.length && typeof a[0] === 'number' ? ':' + a[0] : '')); return c.fail === n ? { ok: false, kind: 'fault', fault: { code: 714 } } : { ok: true, values: {} }; };
  Object.assign(c, { setUri: rec('setUri'), play: rec('play'), pause: rec('pause'), stop: rec('stop'), seek: rec('seek'), transportInfo: async () => c.ti, positionInfo: async () => c.pi }); return c; }
function timer() { const t = { fn: null, setInterval: f => { t.fn = f; return 1; }, clearInterval: () => { t.fn = null; } }; return t; }
const trk = n => ({ id: 't' + n, title: 'T' + n, artist: 'A', album: 'B', dur: 100, url: 'http://10.0.0.5/' + n + '.flac' });
const tick = () => new Promise(r => setImmediate(r));

test('UpnpRendererPlayer: load sets URI+DIDL, plays, maps transport states to events, detects end', async () => {
  const c = fakeClient(), tm = timer(), p = UR(c, { timer: tm }), ev = []; p.on(e => ev.push(e.type));
  await p.load('http://10.0.0.5/1.flac', { track: trk(1) }); assert.deepEqual(c.calls, ['setUri', 'play']); assert.ok(tm.fn);
  c.ti = { ok: true, state: 'PLAYING' }; c.pi = { ok: true, duration: 100, position: 5 }; await tm.fn(); await tick(); assert.ok(ev.includes('playing')); assert.equal(p.pos, 5); assert.equal(p.dur, 100);
  c.ti = { ok: true, state: 'PAUSED_PLAYBACK' }; await tm.fn(); assert.ok(ev.includes('paused'));
  c.ti = { ok: true, state: 'PLAYING' }; await tm.fn(); c.ti = { ok: true, state: 'STOPPED' }; await tm.fn(); assert.equal(ev[ev.length - 1], 'ended'); assert.equal(tm.fn, null);
});
test('UpnpRendererPlayer: renderer refusing the media = unsupported; renderer silent = network after failLimit polls', async () => {
  let c = fakeClient(); c.fail = 'setUri'; const ev = []; let p = UR(c, { timer: timer() }); p.on(e => ev.push(e.type + ':' + e.kind)); await p.load('u', { track: trk(1) }); assert.deepEqual(ev, ['loading:undefined', 'error:unsupported']);
  c = fakeClient(); const tm = timer(); p = UR(c, { timer: tm, failLimit: 2 }); const ev2 = []; p.on(e => ev2.push(e.type + ':' + (e.kind || ''))); await p.load('u', { track: trk(1) }); c.ti = { ok: false }; await tm.fn(); await tm.fn(); assert.ok(ev2.includes('error:network'));
});
test('UpnpRendererPlayer: start position is applied after play; pause/seek/stop go to the renderer', async () => {
  const c = fakeClient(), p = UR(c, { timer: timer() }); await p.load('u', { track: trk(1), startAt: 42 }); assert.deepEqual(c.calls, ['setUri', 'play', 'seek:42']); await p.pause(); await p.seek(10); await p.stop(); assert.deepEqual(c.calls.slice(3), ['pause', 'seek:10', 'stop']);
});

function fakeLocal() { const subs = [], l = { subs, loads: [], stops: 0, pos: 12, dur: 100, url: '', playing: false, on: f => subs.push(f), off() {}, load(u, o) { l.loads.push([u, o]); return Promise.resolve(); }, play() {}, pause() {}, seek() {}, stop() { l.stops++; }, dispose() {} }; return l; }
test('OutputRouter: forwards only the active backend; switching stops the old output and the controller reloads at the same position', async () => {
  const local = fakeLocal(), remote = fakeLocal(), router = OutputRouter(local); router.register('r1', 'Loa', remote); const ev = []; router.on(e => ev.push(e.type));
  local.subs.forEach(f => f({ type: 'playing' })); remote.subs.forEach(f => f({ type: 'time' })); assert.deepEqual(ev, ['playing']);
  const timers = { setTimeout: () => 0, clearTimeout: () => {} }; const pc = PC(router, { timer: timers }); pc.setQueue([trk(1), trk(2)], 0); local.subs.forEach(f => f({ type: 'playing', dur: 100 }));
  local.subs.forEach(f => f({ type: 'time', pos: 33, dur: 100 })); const at = router.use('r1'); assert.equal(local.stops, 1); assert.equal(router.current, 'r1'); pc.reload(33, true); assert.equal(remote.loads.length, 1); assert.equal(remote.loads[0][1].startAt, 33); assert.equal(remote.loads[0][1].track.id, 't1');
  ev.length = 0; local.subs.forEach(f => f({ type: 'playing' })); assert.deepEqual(ev, []); remote.subs.forEach(f => f({ type: 'playing', dur: 100 })); assert.equal(pc.state.status, 'playing');
});
test('OutputRouter: unregistering the active renderer falls back to the TV', () => {
  const local = fakeLocal(), remote = fakeLocal(), r = OutputRouter(local); r.register('r1', 'Loa', remote); r.use('r1'); r.unregister('r1'); assert.equal(r.current, 'tv');
});

test('UpnpRendererPlayer: two overlapping loads end with ONLY the second track playing (no race)', async () => {
  const c = fakeClient(), uris = []; c.setUri = async u => { uris.push(u); await tick(); return { ok: true, values: {} }; }; const p = UR(c, { timer: timer() });
  const a = p.load('http://x/a.flac', { track: trk(1) }), b = p.load('http://x/b.flac', { track: trk(2) }); await a; await b; assert.deepEqual(uris.map(u => u.slice(-6)), ['b.flac']); /* the superseded load never reaches the renderer */ assert.equal(c.calls.filter(x => x === 'play').length, 1);
});
test('UpnpRendererPlayer: a renderer that acknowledges Seek but ignores it is reported (seekignored)', async () => {
  const c = fakeClient(), tm = timer(), p = UR(c, { timer: tm, seekCheckMs: 0 }), ev = []; p.on(e => ev.push(e.type)); await p.load('u', { track: trk(1) }); c.ti = { ok: true, state: 'PLAYING' }; c.pi = { ok: true, duration: 100, position: 5 }; await tm.fn();
  await p.seek(60); await new Promise(r => setTimeout(r, 5)); await tm.fn(); assert.ok(ev.includes('seekignored'));
  ev.length = 0; await p.seek(5); await new Promise(r => setTimeout(r, 5)); await tm.fn(); assert.ok(!ev.includes('seekignored'));
});
