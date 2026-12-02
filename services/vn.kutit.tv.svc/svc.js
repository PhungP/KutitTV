// KutitTV network helper (webOS JS service, Node 12 measured on webOS 22).
//  discover {waitMs}            -> SSDP M-SEARCH for MediaServer / MediaRenderer; returns de-duplicated raw responses (the app fetches device.xml itself).
//  range {url,start,len}        -> LAN-only HTTP GET with Range; returns {status,total,b64}. Exists because media servers usually send no CORS headers, so the app cannot read bytes itself.
// One-shot calls: the service is started on demand and may die ~5 s after the last call (measured); nothing here relies on staying alive.
var Service = require('webos-service');
var dgram = require('dgram'), http = require('http'), url = require('url');
var ssdp = require('./ssdp.js');
var service = new Service('vn.kutit.tv.svc');

var TARGETS = ['urn:schemas-upnp-org:device:MediaServer:1', 'urn:schemas-upnp-org:device:MediaRenderer:1'];

function discover(waitMs, cb) {
  var found = [], done = false, sock;
  function finish() { if (done) return; done = true; try { sock.close(); } catch (e) {} cb({ ok: true, devices: ssdp.dedupe(found, 64) }); }
  try { sock = dgram.createSocket('udp4'); } catch (e) { return cb({ ok: false, error: String(e) }); }
  sock.on('error', function (e) { if (!done) { done = true; try { sock.close(); } catch (x) {} cb({ ok: false, error: String(e) }); } });
  sock.on('message', function (msg) { var r = ssdp.parseResponse(msg.toString()); if (r) found.push(r); });
  sock.bind(0, function () {
    try { sock.addMembership(ssdp.MCAST); } catch (e) { /* send-only still works */ }
    // two rounds: UDP is lossy
    [0, 600].forEach(function (delay) { setTimeout(function () { TARGETS.forEach(function (st) { var m = Buffer.from(ssdp.buildMSearch(st, { mx: 2 })); sock.send(m, 0, m.length, ssdp.PORT, ssdp.MCAST, function () {}); }); }, delay); });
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

service.register('discover', function (message) { var p = message.payload || {}; discover(p.waitMs, function (o) { o.returnValue = o.ok; try { message.respond(o); } catch (e) {} }); });
service.register('range', function (message) { range(message.payload || {}, function (o) { o.returnValue = !!o.ok; try { message.respond(o); } catch (e) {} }); });
