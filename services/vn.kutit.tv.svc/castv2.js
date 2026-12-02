// Google Cast v2 sender: CastMessage protobuf framing + a small client for the Default Media Receiver. Node 12 compatible, transport injected (tls.connect) so it is testable.
'use strict';
var NS = { conn: 'urn:x-cast:com.google.cast.tp.connection', hb: 'urn:x-cast:com.google.cast.tp.heartbeat', recv: 'urn:x-cast:com.google.cast.receiver', media: 'urn:x-cast:com.google.cast.media' };
var DMR = 'CC1AD845';   // Default Media Receiver (Google's stock app; plays a URL)
function varint(n) { var o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); }
function field(num, wire, payload) { return Buffer.concat([varint(num * 8 + wire), payload]); }
function str(num, s) { var b = Buffer.from(s, 'utf8'); return field(num, 2, Buffer.concat([varint(b.length), b])); }
// CastMessage: 1 protocol_version(0) 2 source_id 3 destination_id 4 namespace 5 payload_type(0=STRING) 6 payload_utf8
function encode(m) { var body = Buffer.concat([field(1, 0, varint(0)), str(2, m.src), str(3, m.dst), str(4, m.ns), field(5, 0, varint(0)), str(6, m.payload)]); var h = Buffer.alloc(4); h.writeUInt32BE(body.length, 0); return Buffer.concat([h, body]); }
function readVarint(buf, o) { var r = 0, mul = 1, b; do { if (o >= buf.length) throw new Error('cast: truncated'); b = buf[o++]; r += (b & 127) * mul; mul *= 128; } while (b & 128); return { v: r, o: o }; }
function decode(body) { var m = { src: '', dst: '', ns: '', payload: '', binary: false }, o = 0;
  while (o < body.length) { var k = readVarint(body, o); o = k.o; var num = Math.floor(k.v / 8), wire = k.v & 7;
    if (wire === 0) { var v = readVarint(body, o); o = v.o; if (num === 5) m.binary = v.v === 1; }
    else if (wire === 2) { var l = readVarint(body, o); o = l.o; var s = body.toString('utf8', o, o + l.v); o += l.v; if (num === 2) m.src = s; else if (num === 3) m.dst = s; else if (num === 4) m.ns = s; else if (num === 6) m.payload = s; }
    else throw new Error('cast: bad wire type'); }
  return m; }
// stream framing: 4-byte big-endian length + body
function Framer(onMessage) { var buf = Buffer.alloc(0); return { push: function (chunk) { buf = Buffer.concat([buf, chunk]); while (buf.length >= 4) { var n = buf.readUInt32BE(0); if (n > 1048576) throw new Error('cast: frame too large'); if (buf.length < 4 + n) break; var body = buf.slice(4, 4 + n); buf = buf.slice(4 + n); onMessage(decode(body)); } } }; }

// CastClient: connect -> heartbeat -> launch DMR -> LOAD/PLAY/PAUSE/SEEK/STOP, status events. o.connect(cb) must return a duplex socket.
function CastClient(o) {
  o = Object.assign({ hbMs: 5000, pollMs: 1000, setInterval: setInterval, clearInterval: clearInterval, setTimeout: setTimeout, clearTimeout: clearTimeout }, o);
  var self = {}, sock = null, framer = null, reqId = 0, subs = [], waiters = {}, transport = '', mediaSession = 0, hbT = null, pollT = null, closed = false, volume = null, last = { state: 'IDLE' };
  function emit(e) { subs.slice().forEach(function (f) { try { f(e); } catch (x) {} }); }
  function send(ns, dst, obj) { if (!sock || closed) throw new Error('cast: not connected'); sock.write(encode({ src: 'sender-0', dst: dst, ns: ns, payload: JSON.stringify(obj) })); }
  function request(ns, dst, obj, ms) { return new Promise(function (res, rej) { var id = ++reqId; obj.requestId = id; var t = o.setTimeout(function () { delete waiters[id]; rej(new Error('cast: timeout ' + obj.type)); }, ms || 8000); waiters[id] = function (m) { o.clearTimeout(t); res(m); }; try { send(ns, dst, obj); } catch (e) { o.clearTimeout(t); delete waiters[id]; rej(e); } }); }
  function onMessage(m) { var j; try { j = JSON.parse(m.payload); } catch (e) { return; }
    if (j.requestId && waiters[j.requestId]) { var w = waiters[j.requestId]; delete waiters[j.requestId]; w(j); }
    if (m.ns === NS.hb) { if (j.type === 'PING') try { send(NS.hb, m.src, { type: 'PONG' }); } catch (e) {} return; }
    if (m.ns === NS.conn && j.type === 'CLOSE') { emit({ event: 'closed' }); return; }
    if (m.ns === NS.recv && j.type === 'RECEIVER_STATUS') { var st = j.status || {}; if (st.volume) { volume = { level: st.volume.level, muted: !!st.volume.muted }; emit({ event: 'volume', level: volume.level, muted: volume.muted }); }
      var app = (st.applications || []).filter(function (a) { return a.appId === DMR; })[0]; if (!app && transport) { transport = ''; mediaSession = 0; } return; }
    if (m.ns === NS.media && j.type === 'MEDIA_STATUS') { var s = (j.status || [])[0]; if (!s) return; mediaSession = s.mediaSessionId || mediaSession;
      last = { event: 'media', state: s.playerState, pos: s.currentTime || 0, dur: (s.media && s.media.duration) || last.dur || 0, idle: s.idleReason || '' }; emit(last); }
    if (m.ns === NS.media && (j.type === 'LOAD_FAILED' || j.type === 'INVALID_REQUEST' || j.type === 'LOAD_CANCELLED')) emit({ event: 'media', state: 'IDLE', idle: 'ERROR', pos: 0, dur: 0, reason: j.type + (j.reason ? ' ' + j.reason : '') }); }
  self.on = function (f) { subs.push(f); };
  self.connect = function () { return new Promise(function (res, rej) { var settled = false, t = o.setTimeout(function () { if (!settled) { settled = true; rej(new Error('cast: connect timeout')); } }, 8000);
    sock = o.connect(function () { if (settled) return; settled = true; o.clearTimeout(t); try { send(NS.conn, 'receiver-0', { type: 'CONNECT' }); } catch (e) { return rej(e); }
      hbT = o.setInterval(function () { try { send(NS.hb, 'receiver-0', { type: 'PING' }); } catch (e) {} }, o.hbMs); res(); });
    framer = Framer(onMessage); sock.on('data', function (d) { try { framer.push(d); } catch (e) { self.close(); } });
    sock.on('error', function (e) { if (!settled) { settled = true; o.clearTimeout(t); rej(e); } else emit({ event: 'closed', error: String(e && e.message || e) }); });
    sock.on('close', function () { if (!closed) emit({ event: 'closed' }); }); }); };
  self.launch = function () { if (transport) return Promise.resolve(); return request(NS.recv, 'receiver-0', { type: 'LAUNCH', appId: DMR }, 15000).then(function (j) { var app = ((j.status || {}).applications || []).filter(function (a) { return a.appId === DMR; })[0];
    if (!app || !app.transportId) throw new Error('cast: launch failed'); transport = app.transportId; send(NS.conn, transport, { type: 'CONNECT' }); }); };
  // media: {url, mime, title, artist, album, image, dur}
  self.load = function (media, startAt, autoplay) { return self.launch().then(function () { var md = { metadataType: 3, title: media.title || '', artist: media.artist || '', albumName: media.album || '' }; if (media.image) md.images = [{ url: media.image }];
    return request(NS.media, transport, { type: 'LOAD', media: { contentId: media.url, contentType: media.mime || 'audio/mpeg', streamType: 'BUFFERED', duration: media.dur || undefined, metadata: md }, autoplay: autoplay !== false, currentTime: startAt || 0 }, 20000); }).then(function (j) { if (j.type === 'LOAD_FAILED' || j.type === 'INVALID_REQUEST') throw new Error('cast: ' + j.type + (j.reason ? ' ' + j.reason : '')); startPoll(); return j; }); };
  function control(type, extra) { if (!transport || !mediaSession) return Promise.reject(new Error('cast: no media')); return request(NS.media, transport, Object.assign({ type: type, mediaSessionId: mediaSession }, extra || {})); }
  self.play = function () { return control('PLAY'); }; self.pause = function () { return control('PAUSE'); }; self.seek = function (sec) { return control('SEEK', { currentTime: sec }); };
  self.stop = function () { stopPoll(); var p = (transport && mediaSession) ? control('STOP') : Promise.resolve(); mediaSession = 0; return p; };
  self.setVolume = function (level) { return request(NS.recv, 'receiver-0', { type: 'SET_VOLUME', volume: { level: Math.max(0, Math.min(1, level)) } }); };
  self.getVolume = function () { return volume; };
  self.status = function () { if (!transport) return Promise.resolve(); return request(NS.media, transport, { type: 'GET_STATUS' }, 4000).catch(function () {}); };
  function startPoll() { if (pollT === null) pollT = o.setInterval(function () { self.status(); }, o.pollMs); } function stopPoll() { if (pollT !== null) { o.clearInterval(pollT); pollT = null; } }
  self.close = function () { if (closed) return; try { if (transport) send(NS.conn, transport, { type: 'CLOSE' }); } catch (e) {} try { send(NS.conn, 'receiver-0', { type: 'CLOSE' }); } catch (e) {} closed = true; stopPoll(); if (hbT !== null) o.clearInterval(hbT); try { sock.end(); } catch (e) {} try { sock.destroy(); } catch (e) {} };
  return self;
}
module.exports = { NS: NS, DMR: DMR, encode: encode, decode: decode, Framer: Framer, CastClient: CastClient };
