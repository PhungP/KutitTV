const test = require('node:test'), assert = require('assert'), { PassThrough } = require('stream');
const M = require('../services/vn.kutit.tv.svc/mdns.js'), C = require('../services/vn.kutit.tv.svc/castv2.js');
// ---- mDNS
const nm = s => M.encName(s), u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; }, u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const rr = (name, type, rdata) => Buffer.concat([nm(name), u16(type), u16(1), u32(120), u16(rdata.length), rdata]);
function response() { const inst = 'Kitchen-abc._googlecast._tcp.local', host = 'abc.local';
  const txt = Buffer.concat(['id=abc123', 'fn=Loa Bep', 'md=Google Nest Mini'].map(s => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)])));
  const srv = Buffer.concat([u16(0), u16(0), u16(8009), nm(host)]);
  const h = Buffer.alloc(12); h.writeUInt16BE(0x8400, 2); h.writeUInt16BE(1, 6); h.writeUInt16BE(3, 10);
  return Buffer.concat([h, rr('_googlecast._tcp.local', 12, nm(inst)), rr(inst, 33, srv), rr(inst, 16, txt), rr(host, 1, Buffer.from([192, 168, 1, 50]))]); }
test('mdns: query is a valid PTR question', () => { const q = M.buildQuery(); assert.strictEqual(q.readUInt16BE(4), 1); assert.ok(q.indexOf(Buffer.from('_googlecast')) > 0); });
test('mdns: response -> device', () => { const r = M.collect([M.parse(response())]); assert.deepStrictEqual(r.devices, [{ id: 'abc123', name: 'Loa Bep', ip: '192.168.1.50', port: 8009, model: 'Google Nest Mini' }]); assert.strictEqual(r.missing.length, 0); });
test('mdns: SRV without address reports the host to query; garbage does not throw', () => { const full = response(); const noA = full.slice(0, full.length - (M.encName('abc.local').length + 10 + 4)); const h = Buffer.from(noA); h.writeUInt16BE(2, 10); const r = M.collect([M.parse(h)]); assert.strictEqual(r.devices.length, 0); assert.deepStrictEqual(r.missing, ['abc.local']); assert.deepStrictEqual(M.parse(Buffer.from([1, 2, 3])), []); M.parse(Buffer.alloc(40, 255)); });
// ---- protobuf framing
test('cast: encode/decode roundtrip incl. non-ASCII and long payload', () => { const m = { src: 'sender-0', dst: 'receiver-0', ns: C.NS.media, payload: JSON.stringify({ t: 'Đèn Khuya', pad: 'x'.repeat(400) }) }; const buf = C.encode(m); assert.strictEqual(buf.readUInt32BE(0), buf.length - 4); const d = C.decode(buf.slice(4)); assert.deepStrictEqual([d.src, d.dst, d.ns, d.payload], [m.src, m.dst, m.ns, m.payload]); });
test('cast: framer handles split and coalesced chunks', () => { const got = [], f = C.Framer(m => got.push(m.payload)); const a = C.encode({ src: 'a', dst: 'b', ns: 'n', payload: '1' }), b = C.encode({ src: 'a', dst: 'b', ns: 'n', payload: '22' }), all = Buffer.concat([a, b]); f.push(all.slice(0, 7)); f.push(all.slice(7, a.length + 3)); f.push(all.slice(a.length + 3)); assert.deepStrictEqual(got, ['1', '22']); });
// ---- client against a fake receiver
function fakeReceiver(opt) { opt = opt || {}; const toClient = new PassThrough(), toRecv = new PassThrough(), log = [], sock = { write: d => toRecv.write(d), on: (e, f) => toClient.on(e, f), end() {}, destroy() {} };
  const reply = (ns, dst, obj) => toClient.write(C.encode({ src: opt.src || 'receiver-0', dst, ns, payload: JSON.stringify(obj) })); let ms = 0;
  const fr = C.Framer(m => { const j = JSON.parse(m.payload); log.push([m.ns.split('.').pop(), m.dst, j.type]);
    if (m.ns === C.NS.recv && j.type === 'LAUNCH') reply(m.ns, 'sender-0', { type: 'RECEIVER_STATUS', requestId: j.requestId, status: { volume: { level: 0.3, muted: false }, applications: [{ appId: C.DMR, transportId: 'web-9' }] } });
    if (m.ns === C.NS.media && j.type === 'LOAD') { if (opt.failLoad) return reply(m.ns, 'sender-0', { type: 'LOAD_FAILED', requestId: j.requestId }); ms = 7; reply(m.ns, 'sender-0', { type: 'MEDIA_STATUS', requestId: j.requestId, status: [{ mediaSessionId: 7, playerState: 'PLAYING', currentTime: j.currentTime, media: { duration: 200 } }] }); }
    if (m.ns === C.NS.media && j.type === 'GET_STATUS') reply(m.ns, 'sender-0', { type: 'MEDIA_STATUS', requestId: j.requestId, status: [{ mediaSessionId: 7, playerState: 'PLAYING', currentTime: 42, media: { duration: 200 } }] });
    if (m.ns === C.NS.media && (j.type === 'PAUSE' || j.type === 'PLAY' || j.type === 'SEEK')) { assert.strictEqual(j.mediaSessionId, 7); reply(m.ns, 'sender-0', { type: 'MEDIA_STATUS', requestId: j.requestId, status: [{ mediaSessionId: 7, playerState: j.type === 'PAUSE' ? 'PAUSED' : 'PLAYING', currentTime: j.currentTime || 5, media: { duration: 200 } }] }); }
    if (m.ns === C.NS.hb && j.type === 'PING') reply(m.ns, 'sender-0', { type: 'PONG' }); });
  toRecv.on('data', d => fr.push(d)); return { sock, log, reply }; }
const mkClient = r => C.CastClient({ connect: cb => { setImmediate(cb); return r.sock; }, hbMs: 1e9, pollMs: 1e9 });
const tick = () => new Promise(r => setTimeout(r, 15));
test('client: connect, launch DMR, load, pause/seek, volume status, stop', async () => { const r = fakeReceiver(), c = mkClient(r), ev = []; c.on(e => ev.push(e)); await c.connect();
  await c.load({ url: 'http://192.168.1.17/a.flac', mime: 'audio/flac', title: 'T', artist: 'A', album: 'B' }, 12, true); await tick();
  assert.deepStrictEqual(r.log.slice(0, 4).map(x => x.join(':')), ['connection:receiver-0:CONNECT', 'receiver:receiver-0:LAUNCH', 'connection:web-9:CONNECT', 'media:web-9:LOAD']);
  const m = ev.filter(e => e.event === 'media')[0]; assert.strictEqual(m.state, 'PLAYING'); assert.strictEqual(m.pos, 12); assert.strictEqual(m.dur, 200); assert.strictEqual(c.getVolume().level, 0.3);
  await c.pause(); await tick(); assert.strictEqual(ev.filter(e => e.state === 'PAUSED').length, 1); await c.seek(90); await c.status(); await tick(); assert.strictEqual(ev[ev.length - 1].pos, 42); c.close(); });
test('client: LOAD_FAILED rejects with a clear error; controls without media reject', async () => { const r = fakeReceiver({ failLoad: true }), c = mkClient(r); await c.connect(); await assert.rejects(c.load({ url: 'http://x/a.mp3' }, 0, true), /LOAD_FAILED/); await assert.rejects(mkClient(fakeReceiver()).pause(), /not connected|no media/); c.close(); });
test('client: answers receiver PING with PONG', async () => { const r = fakeReceiver(), c = mkClient(r); await c.connect(); r.reply(C.NS.hb, 'sender-0', { type: 'PING' }); await tick(); assert.ok(r.log.some(x => x[0] === 'heartbeat' && x[2] === 'PONG')); c.close(); });
// ---- app-side CastRendererPlayer with a fake io
const P = require('../app/js/engine/cast-renderer-player.js');
function fakeIo(over) { const calls = []; let push = null; return { calls, push: e => push(e), io: Object.assign({ open: async f => { push = f; calls.push(['open']); }, cmd: async (a, p) => { calls.push([a, p]); return { returnValue: true }; }, close: () => calls.push(['close']) }, over || {}) }; }
const collect = pl => { const ev = []; pl.on(e => ev.push(e.type)); return ev; };
test('CastRendererPlayer: load sends media with mime/metadata, events map to player events, ended only after playing', async () => { const f = fakeIo(), pl = P(f.io), ev = collect(pl);
  await pl.load('http://192.168.1.17/x/a.flac?id=1', { track: { title: 'T', artist: 'A', album: 'B', dur: 200 }, autoplay: true, startAt: 5 });
  assert.deepStrictEqual(f.calls[0], ['open']); assert.strictEqual(f.calls[1][0], 'load'); assert.strictEqual(f.calls[1][1].media.mime, 'audio/flac'); assert.strictEqual(f.calls[1][1].startAt, 5);
  f.push({ event: 'media', state: 'IDLE', idle: 'FINISHED' }); assert.ok(!ev.includes('ended'));
  f.push({ event: 'media', state: 'PLAYING', pos: 6, dur: 200 }); f.push({ event: 'media', state: 'PAUSED', pos: 7 }); f.push({ event: 'media', state: 'PLAYING', pos: 8 }); f.push({ event: 'media', state: 'IDLE', idle: 'FINISHED' });
  assert.deepStrictEqual(ev, ['loading', 'playing', 'time', 'paused', 'playing', 'time', 'ended']); });
test('CastRendererPlayer: ERROR idle and failed load become unsupported; closed session becomes network', async () => { const f = fakeIo(), pl = P(f.io), errs = []; pl.on(e => { if (e.type === 'error') errs.push(e.kind); });
  await pl.load('http://h/a.mp3', { autoplay: true }); f.push({ event: 'media', state: 'IDLE', idle: 'ERROR' }); await pl.load('http://h/b.mp3', { autoplay: true }); f.push({ event: 'closed' });
  const g = fakeIo({ cmd: async () => ({ returnValue: false, error: 'cast: LOAD_FAILED' }) }), p2 = P(g.io), e2 = []; p2.on(e => { if (e.type === 'error') e2.push(e.kind); }); await p2.load('http://h/c.flac', { autoplay: true });
  assert.deepStrictEqual(errs, ['unsupported', 'network']); assert.deepStrictEqual(e2, ['unsupported']); });
test('CastRendererPlayer: a connect failure is a network error and can retry; volume events reach the callback; stop-cancel idle is ignored', async () => { let n = 0; const vol = [], f = fakeIo({ open: async () => { if (n++ === 0) throw new Error('refused'); } }), pl = P(f.io, { onVolume: v => vol.push(v) }), errs = []; pl.on(e => { if (e.type === 'error') errs.push(e.kind); });
  await pl.load('http://h/a.flac', { autoplay: true }); assert.deepStrictEqual(errs, ['network']); await pl.load('http://h/a.flac', { autoplay: true }); assert.strictEqual(f.calls.filter(c => c[0] === 'load').length, 1);
  const g = fakeIo(), p2 = P(g.io, { onVolume: v => vol.push(v) }); await p2.load('http://h/a.flac', { autoplay: true }); g.push({ event: 'volume', level: 0.37 }); g.push({ event: 'media', state: 'IDLE', idle: 'CANCELLED' }); assert.deepStrictEqual(vol, [37]); assert.strictEqual(errs.length, 1); });
