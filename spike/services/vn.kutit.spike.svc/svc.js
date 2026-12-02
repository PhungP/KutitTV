// KutitTV spike service: throw-away probes for S1 (fs/USB) and S2 (dgram / http / net). ES5 only (Node 0.12 compatible syntax).
var Service = require('webos-service');
var service = new Service('vn.kutit.spike.svc');

function tryRequire(n) { try { var m = require(n); return { m: m, ok: true }; } catch (e) { return { ok: false, err: String(e && e.message || e) }; } }

function listDir(p) {
  var fs = require('fs');
  try { var names = fs.readdirSync(p); return { ok: true, count: names.length, sample: names.slice(0, 30) }; }
  catch (e) { return { ok: false, err: String(e && e.code || e && e.message || e) }; }
}

function probeInfo() {
  var o = { node: process.version, platform: process.platform, arch: process.arch, versions: process.versions };
  try { o.uid = process.getuid(); o.gid = process.getgid(); } catch (e) { o.uidErr = String(e); }
  try { var os = require('os'); o.ifaces = os.networkInterfaces(); o.totalmem = os.totalmem(); o.freemem = os.freemem(); } catch (e) { o.osErr = String(e); }
  var mods = ['dgram', 'net', 'http', 'https', 'os', 'fs', 'child_process', 'crypto', 'webos-service'];
  o.modules = {};
  for (var i = 0; i < mods.length; i++) { var r = tryRequire(mods[i]); o.modules[mods[i]] = r.ok ? 'ok' : r.err; }
  return o;
}

function probeFs() {
  var dirs = ['/tmp/usb', '/media', '/media/internal', '/mnt', '/tmp', '/media/developer', '/var/lib'];
  var o = {};
  for (var i = 0; i < dirs.length; i++) o[dirs[i]] = listDir(dirs[i]);
  if (o['/tmp/usb'].ok) {
    var fs = require('fs'), names = o['/tmp/usb'].sample, deep = {};
    for (var j = 0; j < names.length && j < 6; j++) { deep['/tmp/usb/' + names[j]] = listDir('/tmp/usb/' + names[j]); }
    o.usbDeep = deep;
  }
  try { var w = '/media/internal/kutit-spike-write.txt'; require('fs').writeFileSync(w, 'x'); o.writeMediaInternal = 'ok'; require('fs').unlinkSync(w); } catch (e) { o.writeMediaInternal = String(e && e.code || e); }
  return o;
}

// SSDP M-SEARCH via dgram: reports whether bind/membership/send works and who answers within waitMs
function probeSsdp(waitMs, cb) {
  var d = tryRequire('dgram'); if (!d.ok) return cb({ ok: false, step: 'require', err: d.err });
  var out = { ok: true, steps: [], responses: [] }, done = false, sock;
  function finish() { if (done) return; done = true; try { sock.close(); } catch (e) {} cb(out); }
  try { sock = d.m.createSocket('udp4'); out.steps.push('createSocket ok'); } catch (e) { out.ok = false; out.err = String(e); return cb(out); }
  sock.on('error', function (e) { out.steps.push('socket error: ' + e); out.ok = false; finish(); });
  sock.on('message', function (msg, rinfo) { if (out.responses.length < 40) out.responses.push({ from: rinfo.address + ':' + rinfo.port, head: msg.toString().split('\r\n').slice(0, 6) }); });
  sock.bind(0, function () {
    out.steps.push('bind ok port ' + sock.address().port);
    try { sock.addMembership('239.255.255.250'); out.steps.push('addMembership ok'); } catch (e) { out.steps.push('addMembership FAIL ' + e); }
    var sts = ['ssdp:all', 'urn:schemas-upnp-org:device:MediaServer:1', 'urn:schemas-upnp-org:device:MediaRenderer:1'], sent = 0;
    sts.forEach(function (st) {
      var m = new Buffer('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ' + st + '\r\n\r\n');
      sock.send(m, 0, m.length, 1900, '239.255.255.250', function (err) { if (err) out.steps.push('send FAIL ' + st + ' ' + err); else { sent++; out.steps.push('send ok ' + st); } });
    });
    setTimeout(finish, waitMs || 5000);
  });
}

function probeHttp(url, cb) {
  var h = tryRequire('http'); if (!h.ok) return cb({ ok: false, err: h.err });
  var t0 = Date.now(), done = false;
  function fin(o) { if (done) return; done = true; o.ms = Date.now() - t0; cb(o); }
  try {
    var req = h.m.get(url, function (res) { var n = 0, head = ''; res.on('data', function (c) { n += c.length; if (head.length < 300) head += c.toString().slice(0, 300); }); res.on('end', function () { fin({ ok: true, status: res.statusCode, bytes: n, headers: res.headers, head: head.slice(0, 300) }); }); });
    req.on('error', function (e) { fin({ ok: false, err: String(e && e.message || e) }); });
    req.setTimeout(8000, function () { req.abort(); fin({ ok: false, err: 'timeout' }); });
  } catch (e) { fin({ ok: false, err: String(e) }); }
}

var server = null, keepAct = null, keepErr = null;
// TCP/HTTP listener on 0.0.0.0:port for holdMs; reachability from the LAN is checked from another machine (curl http://TV:port/)
function probeServe(port, holdMs, cb) {
  var h = tryRequire('http'); if (!h.ok) return cb({ ok: false, err: h.err });
  try { if (server) server.close(); } catch (e) {}
  var out = { ok: false };
  try {
    server = h.m.createServer(function (req, res) { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('kutit-spike-ok ' + new Date().toISOString() + '\n'); });
    server.on('error', function (e) { out.err = String(e && e.message || e); cb(out); });
    server.listen(port, '0.0.0.0', function () {
      out.ok = true; out.port = server.address().port; out.holdMs = holdMs; cb(out);
      setTimeout(function () { try { server.close(); } catch (e) {} server = null; }, holdMs);
    });
  } catch (e) { out.err = String(e); cb(out); }
}

service.register('probe', function (message) {
  var p = message.payload || {}, what = p.what || 'info', responded = false;
  function reply(o) { if (responded) return; responded = true; try { message.respond({ returnValue: true, what: what, result: o, t: Date.now() }); } catch (e) {} }
  try {
    if (what === 'info') return reply(probeInfo());
    if (what === 'fs') return reply(probeFs());
    if (what === 'ssdp') return probeSsdp(p.waitMs, reply);
    if (what === 'http') return probeHttp(p.url, reply);
    if (what === 'serve') {
      var mode = p.keep || 'none';
      if (mode === 'activity') { try { service.activityManager.create('kutit-keep', function (act) { keepAct = act; }); } catch (e) { keepErr = String(e); } }
      return probeServe(p.port || 8899, p.holdMs || 120000, function (o) {
        o.keep = mode; if (keepErr) o.keepErr = keepErr;
        if (mode === 'subscribe' && message.isSubscription) {
          responded = true; message.respond({ returnValue: true, what: what, result: o, t: Date.now() });
          var n = 0, iv = setInterval(function () { n++; try { message.respond({ returnValue: true, tick: n, t: Date.now() }); } catch (e) {} if (n * 2000 >= (p.holdMs || 120000)) clearInterval(iv); }, 2000);
        } else reply(o);
      });
    }
    return reply({ ok: false, err: 'unknown probe ' + what });
  } catch (e) { reply({ ok: false, err: 'exception: ' + String(e && e.stack || e) }); }
});
