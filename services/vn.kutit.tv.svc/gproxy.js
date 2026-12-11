// Loopback proxy for Google Drive audio. An <audio> element cannot send an Authorization header and Drive's access_token-in-URL form proved unreliable on the TV,
// so the app plays http://127.0.0.1:<port>/<secret>/f/<fileId>; this server adds the bearer token (refreshing it itself), forwards Range and streams the bytes back.
// Bound to 127.0.0.1 only and guarded by a random path secret so other apps on the TV cannot borrow the token. Node 12: no ?. / ??.
var http = require('http'), https = require('https'), crypto = require('crypto'), url = require('url');
function postForm(net, path, body, cb) {
  var data = Object.keys(body).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(body[k]); }).join('&'), done = false;
  function fin(e, j) { if (!done) { done = true; cb(e, j); } }
  var rq = net.mod.request({ host: net.tokenHost, port: net.tokenPort, path: path, method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(data) } }, function (r) {
    var b = ''; r.setEncoding('utf8'); r.on('data', function (c) { b += c; }); r.on('end', function () { var j = null; try { j = JSON.parse(b); } catch (e) {} if (r.statusCode === 200 && j && j.access_token) fin(null, j); else fin(new Error('token ' + r.statusCode + (j && j.error ? ' ' + j.error : ''))); });
  });
  rq.on('error', fin); rq.setTimeout(15000, function () { rq.abort(); fin(new Error('token timeout')); }); rq.end(data);
}
// opt: { clientId, clientSecret, refreshToken } -> Promise<{ port, secret, close() }>
function open(opt) {
  var net = Object.assign({ mod: https, tokenHost: 'oauth2.googleapis.com', tokenPort: 443, mediaHost: 'www.googleapis.com', mediaPort: 443 }, opt.net || {});   // overridable for tests
  var secret = crypto.randomBytes(12).toString('hex'), access = '', exp = 0, srv;
  function token(force, cb) { if (!force && access && Date.now() < exp) return cb(null, access);
    postForm(net, '/token', { grant_type: 'refresh_token', client_id: opt.clientId, client_secret: opt.clientSecret, refresh_token: opt.refreshToken }, function (e, j) { if (e) return cb(e); access = j.access_token; exp = Date.now() + (j.expires_in || 3600) * 1000 - 120000; cb(null, access); }); }
  function fetchMedia(id, range, tk, hops, cb) {   // follows a redirect or two; the bearer token only goes to googleapis.com
    var u = hops.u ? url.parse(hops.u) : { host: net.mediaHost, port: net.mediaPort, path: '/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true' };
    var h = {}; if (range) h.Range = range; if (!hops.u) h.Authorization = 'Bearer ' + tk;
    var rq = (hops.u ? https : net.mod).request({ host: u.hostname || u.host, port: u.port || undefined, path: u.path, method: 'GET', headers: h }, function (r) {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && hops.n < 3) { r.resume(); return fetchMedia(id, range, tk, { u: url.resolve('https://' + (u.host || net.mediaHost) + '/', r.headers.location), n: hops.n + 1 }, cb); } cb(null, r); });
    rq.on('error', cb); rq.setTimeout(20000, function () { rq.abort(); }); rq.end(); return rq; }
  srv = http.createServer(function (req, res) {
    var u = url.parse(req.url, true), m = /^\/([0-9a-f]+)\/f\/([A-Za-z0-9_-]+)$/.exec(u.pathname || '');
    if (!m || m[1] !== secret) { res.writeHead(404); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    var mime = /^audio\/[a-z0-9.+-]+$/.test(String(u.query.m || '')) ? u.query.m : '', up = null, gone = false; req.on('close', function () { gone = true; if (up) { try { up.abort(); } catch (e) {} } });
    function go(retry) { token(retry, function (e, tk) { if (e) { res.writeHead(502); return res.end(String(e.message || e)); }
      up = fetchMedia(m[2], req.headers.range || '', tk, { n: 0 }, function (err, r) { if (gone) return; if (err) { res.writeHead(502); return res.end(String(err.message || err)); }
        if (r.statusCode === 401 && !retry) { r.resume(); access = ''; return go(true); }
        var h = {}; ['content-type', 'content-length', 'content-range', 'etag', 'last-modified'].forEach(function (k) { if (r.headers[k]) h[k] = r.headers[k]; }); h['accept-ranges'] = 'bytes';
        if (mime && (!h['content-type'] || /octet-stream/.test(h['content-type']))) h['content-type'] = mime;
        res.writeHead(r.statusCode, h); if (req.method === 'HEAD') { r.resume(); return res.end(); } r.pipe(res); r.on('error', function () { try { res.end(); } catch (x) {} }); }); }); }
    go(false); });
  return new Promise(function (resolve, reject) { srv.on('error', reject); srv.listen(0, '127.0.0.1', function () { resolve({ port: srv.address().port, secret: secret, close: function () { try { srv.close(); } catch (e) {} } }); }); });
}
module.exports = { open: open };
