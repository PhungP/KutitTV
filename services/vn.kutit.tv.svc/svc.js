// KutitTV network helper (webOS JS service, Node 12 measured on webOS 22).
//  discover {waitMs}            -> SSDP M-SEARCH for MediaServer / MediaRenderer; returns de-duplicated raw responses (the app fetches device.xml itself).
//  range {url,start,len}        -> LAN-only HTTP GET with Range; returns {status,total,b64}. Exists because media servers usually send no CORS headers, so the app cannot read bytes itself.
// One-shot calls: the service is started on demand and may die ~5 s after the last call (measured); nothing here relies on staying alive.
var Service = require('webos-service');
var dgram = require('dgram'), http = require('http'), url = require('url');
var setup = require('./setup.js'), gpair = require('./google-pair.js'), gproxy = require('./gproxy.js'), ssdp = require('./ssdp.js'), mdns = require('./mdns.js'), castv2 = require('./castv2.js'), tls = require('tls');
var service = new Service('vn.kutit.tv.svc');

// Some renderers (JBL L75ms, measured) answer only the version-2 / service-type searches, so MediaRenderer:1 alone misses them
var TARGETS = ['urn:schemas-upnp-org:device:MediaServer:1', 'urn:schemas-upnp-org:device:MediaRenderer:1', 'urn:schemas-upnp-org:device:MediaRenderer:2', 'urn:schemas-upnp-org:service:AVTransport:1', 'urn:schemas-upnp-org:service:AVTransport:2'];

function discover(waitMs, cb, opt) {
  opt = opt || {}; var targets = opt.st && opt.st.length ? opt.st : TARGETS, dest = opt.host && isLan(opt.host) ? opt.host : ssdp.MCAST;
  var found = [], done = false, sock;
  function finish() { if (done) return; done = true; try { sock.close(); } catch (e) {} cb({ ok: true, devices: ssdp.dedupe(found, 64) }); }
  try { sock = dgram.createSocket('udp4'); } catch (e) { return cb({ ok: false, error: String(e) }); }
  sock.on('error', function (e) { if (!done) { done = true; try { sock.close(); } catch (x) {} cb({ ok: false, error: String(e) }); } });
  sock.on('message', function (msg) { var r = ssdp.parseResponse(msg.toString()); if (r) found.push(r); });
  sock.bind(0, function () {
    try { sock.addMembership(ssdp.MCAST); } catch (e) { /* send-only still works */ }
    // two rounds: UDP is lossy
    [0, 600].forEach(function (delay) { setTimeout(function () { targets.forEach(function (st) { var m = Buffer.from(ssdp.buildMSearch(st, { mx: 2 })); sock.send(m, 0, m.length, ssdp.PORT, dest, function () {}); }); }, delay); });
    setTimeout(finish, Math.max(1500, Math.min(waitMs || 3500, 8000)));
  });
}

// private LAN only (RFC1918, link-local, loopback): this must not become a general web proxy
function isLan(host) { var m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host); if (!m) return false; var a = +m[1], b = +m[2]; return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a === 127; }
function range(p, cb) {
  var u; try { u = url.parse(String(p.url || '')); } catch (e) { return cb({ ok: false, error: 'bad url' }); }
  if (u.protocol !== 'http:' || !isLan(u.hostname)) return cb({ ok: false, error: 'only http to a LAN address is allowed' });
  var start = Math.max(0, p.start | 0), len = Math.max(1, Math.min(p.len | 0 || 65536, 1048576)), end = start + len - 1, done = false;
  function fin(o) { if (done) return; done = true; cb(o); }
  var req = http.get({ hostname: u.hostname, port: u.port || 80, path: u.path, headers: { Range: 'bytes=' + start + '-' + end } }, function (res) {
    var chunks = [], n = 0;
    res.on('data', function (c) { if (n >= len) return; chunks.push(c); n += c.length; if (n >= len + 1024) { req.abort(); } });
    res.on('end', function () { var buf = Buffer.concat(chunks).slice(0, len), cr = /\/(\d+)\s*$/.exec(res.headers['content-range'] || ''), total = cr ? +cr[1] : (res.statusCode === 200 ? +res.headers['content-length'] || 0 : 0); fin({ ok: true, status: res.statusCode, total: total, b64: buf.toString('base64') }); });
    res.on('error', function (e) { fin({ ok: false, error: String(e && e.message || e) }); });
  });
  req.on('error', function (e) { fin({ ok: false, error: String(e && e.message || e) }); });
  req.setTimeout(8000, function () { req.abort(); fin({ ok: false, error: 'timeout' }); });
}

// ---- Google Cast: mDNS discovery + one CASTV2 session per speaker, kept alive by the app's open subscription (castOpen)
function castDiscover(waitMs, cb) {
  var sets = [], done = false, sock;
  function finish() { if (done) return; done = true; try { sock.close(); } catch (e) {} cb({ ok: true, devices: mdns.collect(sets).devices }); }
  try { sock = dgram.createSocket('udp4'); } catch (e) { return cb({ ok: false, error: String(e) }); }
  sock.on('error', function (e) { if (!done) { done = true; try { sock.close(); } catch (x) {} cb({ ok: false, error: String(e) }); } });
  sock.on('message', function (msg) { sets.push(mdns.parse(msg)); });
  sock.bind(0, function () {
    var q = mdns.buildQuery(mdns.SERVICE, 12), send = function (b) { sock.send(b, 0, b.length, mdns.PORT, mdns.MCAST, function () {}); };
    [0, 700, 1500].forEach(function (d) { setTimeout(function () { send(q); }, d); });
    setTimeout(function () { var miss = mdns.collect(sets).missing; miss.forEach(function (h) { send(mdns.buildQuery(h, 1)); }); }, 2000);   // SRV seen but no A record yet
    setTimeout(finish, Math.max(2500, Math.min(waitMs || 3500, 8000)));
  });
}
var casts = {};   // ip -> { client, subs }
function castOpen(message) {
  var p = message.payload || {}, ip = String(p.ip || ''), port = p.port | 0 || 8009;
  if (!isLan(ip)) return message.respond({ returnValue: false, error: 'only a LAN address is allowed' });
  if (casts[ip]) { try { casts[ip].client.close(); } catch (e) {} delete casts[ip]; }
  var client = castv2.CastClient({ connect: function (cb) { return tls.connect({ host: ip, port: port, rejectUnauthorized: false }, cb); } });   // Cast devices use self-issued certificates
  casts[ip] = { client: client, msg: message };
  client.on(function (e) { e.returnValue = true; try { message.respond(e); } catch (x) {} if (e.event === 'closed' && casts[ip] && casts[ip].client === client) delete casts[ip]; });
  client.connect().then(function () { message.respond({ returnValue: true, event: 'connected' }); }, function (e) { delete casts[ip]; message.respond({ returnValue: false, error: String(e && e.message || e) }); });
}
function castCmd(message) {
  var p = message.payload || {}, s = casts[String(p.ip || '')], reply = function (o) { try { message.respond(o); } catch (e) {} };
  if (!s) return reply({ returnValue: false, error: 'no session' }); var c = s.client, a = p.action, r;
  try { if (a === 'load') r = c.load(p.media || {}, p.startAt || 0, p.autoplay !== false); else if (a === 'play') r = c.play(); else if (a === 'pause') r = c.pause(); else if (a === 'seek') r = c.seek(+p.sec || 0); else if (a === 'stop') r = c.stop(); else if (a === 'volume') r = c.setVolume(+p.level); else if (a === 'close') { c.close(); delete casts[p.ip]; r = Promise.resolve(); } else return reply({ returnValue: false, error: 'bad action' }); }
  catch (e) { return reply({ returnValue: false, error: String(e && e.message || e) }); }
  r.then(function () { reply({ returnValue: true }); }, function (e) { reply({ returnValue: false, error: String(e && e.message || e) }); });
}
service.register('castDiscover', function (message) { castDiscover((message.payload || {}).waitMs, function (o) { o.returnValue = o.ok; try { message.respond(o); } catch (e) {} }); });
service.register('castOpen', castOpen, function (message) { var ip = String((message.payload || {}).ip || ''); if (casts[ip] && casts[ip].msg === message) { try { casts[ip].client.close(); } catch (e) {} delete casts[ip]; } });
service.register('castCmd', castCmd);
var gpairs = [];   // Google pairing pages held open by the app's subscription (googleOpen)
service.register('googleOpen', function (message) { var p = message.payload || {};
  gpairs.forEach(function (x) { try { x.h.close(); } catch (e) {} }); gpairs = [];
  if (!p.clientId || !p.clientSecret) return message.respond({ returnValue: false, error: 'missing client id/secret' });
  gpair.open({ clientId: String(p.clientId), clientSecret: String(p.clientSecret), onTokens: function (t) { try { message.respond({ returnValue: true, event: 'tokens', tokens: t }); } catch (e) {} } }).then(function (h) {
    gpairs.push({ h: h, msg: message }); message.respond({ returnValue: true, event: 'ready', url: h.url, ip: h.ip, port: h.port });
  }, function (e) { message.respond({ returnValue: false, error: String(e && e.message || e) }); });
}, function (message) { gpairs = gpairs.filter(function (x) { if (x.msg === message) { try { x.h.close(); } catch (e) {} return false; } return true; }); });
var gprox = [];   // Drive audio proxy held open by the app's subscription (gdriveProxy): keeps the service alive while Google audio plays
service.register('gdriveProxy', function (message) { var p = message.payload || {};
  gprox.forEach(function (x) { try { x.h.close(); } catch (e) {} }); gprox = [];
  if (!p.clientId || !p.clientSecret || !p.refreshToken) return message.respond({ returnValue: false, error: 'missing credentials' });
  gproxy.open({ clientId: String(p.clientId), clientSecret: String(p.clientSecret), refreshToken: String(p.refreshToken) }).then(function (h) {
    gprox.push({ h: h, msg: message }); message.respond({ returnValue: true, event: 'ready', port: h.port, secret: h.secret });
  }, function (e) { message.respond({ returnValue: false, error: String(e && e.message || e) }); });
}, function (message) { gprox = gprox.filter(function (x) { if (x.msg === message) { try { x.h.close(); } catch (e) {} return false; } return true; }); });
var setups = [];   // phone setup pages held open by the app's subscription (setupOpen)
service.register('setupOpen', function (message) {
  setups.forEach(function (x) { try { x.h.close(); } catch (e) {} }); setups = [];
  var kind = (message.payload && message.payload.kind) === 'google' ? 'google' : 'onedrive';
  setup.open({ kind: kind, onSave: function (cfg) { try { message.respond({ returnValue: true, event: 'saved', kind: kind, cfg: cfg }); } catch (e) {} } }).then(function (h) {
    setups.push({ h: h, msg: message }); message.respond({ returnValue: true, event: 'ready', url: h.url, ip: h.ip, port: h.port });
  }, function (e) { message.respond({ returnValue: false, error: String(e && e.message || e) }); });
}, function (message) { setups = setups.filter(function (x) { if (x.msg === message) { try { x.h.close(); } catch (e) {} return false; } return true; }); });
service.register('discover', function (message) { var p = message.payload || {}; discover(p.waitMs, function (o) { o.returnValue = o.ok; try { message.respond(o); } catch (e) {} }, { st: Array.isArray(p.st) ? p.st.map(String).slice(0, 6) : null, host: p.host }); });
service.register('range', function (message) { range(message.payload || {}, function (o) { o.returnValue = !!o.ok; try { message.respond(o); } catch (e) {} }); });
