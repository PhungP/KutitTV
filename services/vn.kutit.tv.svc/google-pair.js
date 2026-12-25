'use strict';
// Google Drive sign-in by pairing through the phone (same approach as GRAPE2Play): Google's device flow only grants drive.file, which cannot read existing music.
// The TV serves a small LAN page; the phone signs in with a Google "Desktop app" OAuth client (PKCE, loopback redirect). The browser ends on
// http://127.0.0.1:PORT/?code=... (unreachable on the phone - normal); the user pastes that address back here and the code is exchanged for tokens.
var http = require('http'), https = require('https'), crypto = require('crypto'), qs = require('querystring'), setup = require('./setup.js');
var SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
function b64url(b) { return b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function exchangeHttps(params, cb) {
  var body = qs.stringify(params), req = https.request({ host: 'oauth2.googleapis.com', path: '/token', method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, function (res) {
    var d = ''; res.on('data', function (c) { d += c; }); res.on('end', function () { var j; try { j = JSON.parse(d); } catch (e) { return cb(new Error('bad reply')); } if (res.statusCode >= 200 && res.statusCode < 300) cb(null, j); else cb(new Error(j.error_description || j.error || ('http ' + res.statusCode))); }); });
  req.setTimeout(15000, function () { req.destroy(new Error('timeout')); }); req.on('error', cb); req.end(body);
}
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function page(authUrl, err) {
  return '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KutitPlay · Google Drive</title><style>' +
    'body{font:17px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;background:#02040a;color:#eee;padding:22px;max-width:640px;margin:auto}h1{font-size:24px}a.b{display:inline-block;padding:14px 22px;background:linear-gradient(90deg,#1268ff,#22d3ff);color:#fff;border-radius:12px;text-decoration:none;font-weight:600}' +
    'p{color:#a8a39a}textarea{width:100%;box-sizing:border-box;background:#18181b;color:#fff;border:1px solid #333;border-radius:10px;padding:12px;font:15px monospace;min-height:120px}button{margin-top:14px;width:100%;padding:15px;border:0;border-radius:12px;background:#22d3ff;color:#000;font-size:18px;font-weight:600}.e{color:#ff8a70;font-weight:600}</style></head><body>' +
    '<h1>KutitPlay · Đăng nhập Google Drive</h1>' + (err ? '<p class="e">' + esc(err) + '</p>' : '') +
    '<p><b>1.</b> Bấm nút, đăng nhập Google và cho phép xem Drive.</p><p><a class="b" target="_blank" rel="noopener" href="' + esc(authUrl) + '">Đăng nhập Google</a></p>' +
    '<p>Nếu Google báo “chưa xác minh ứng dụng”: chọn <b>Nâng cao → Tiếp tục</b>.</p>' +
    '<p><b>2.</b> Sau khi cho phép, trình duyệt báo không mở được <code>127.0.0.1</code> — đó là bình thường. Sao chép <b>toàn bộ địa chỉ</b> trên thanh địa chỉ và dán vào ô dưới.</p>' +
    '<form method="post" action="/code' + '" id="f"><textarea name="u" placeholder="http://127.0.0.1:…/?code=…" autocapitalize="off" spellcheck="false"></textarea><button type="submit">Gửi tới TV</button></form>' +
    '<script>document.getElementById("f").action="/code"+location.search</script></body></html>';
}
function done() { return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:18px sans-serif;background:#02040a;color:#eee;padding:24px"><h2>✓ Xong</h2><p>Quay lại màn hình TV.</p></body>'; }
// opt: { clientId, clientSecret, host, onTokens({access,refresh,expiresIn}), exchange(params, cb), timeoutMs }  ->  Promise<{ url, port, authUrl, close() }>
function open(opt) {
  var token = crypto.randomBytes(12).toString('hex'), verifier = b64url(crypto.randomBytes(48)), challenge = b64url(crypto.createHash('sha256').update(verifier).digest()), ex = opt.exchange || exchangeHttps, finished = false, timer, srv, port, authUrl, redirect;
  var close = function () { if (timer) clearTimeout(timer); try { srv.close(); } catch (e) {} };
  var send = function (res, code, html) { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(html); };
  srv = http.createServer(function (req, res) {
    var u = new URL(req.url, 'http://x'); if (u.searchParams.get('t') !== token) return send(res, 403, 'forbidden');
    if (req.method === 'GET' && u.pathname === '/') return send(res, 200, page(authUrl));
    if (req.method === 'POST' && u.pathname === '/code') { var buf = '';
      req.on('data', function (c) { buf += c; if (buf.length > 20000) req.destroy(); });
      req.on('end', function () { var raw = (qs.parse(buf).u || '').trim(), m = /[?&]code=([^&\s]+)/.exec(raw), code = m ? decodeURIComponent(m[1]) : raw;
        if (code.length < 10) return send(res, 200, page(authUrl, 'Chưa thấy mã trong nội dung đã dán. Hãy sao chép toàn bộ địa chỉ trên thanh địa chỉ.'));
        if (finished) return send(res, 200, page(authUrl, 'Đã nhận mã trước đó.'));
        ex({ code: code, client_id: opt.clientId, client_secret: opt.clientSecret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier }, function (err, j) {
          if (err) return send(res, 200, page(authUrl, 'Đổi mã thất bại: ' + err.message + '. Mã chỉ dùng một lần — bấm “Đăng nhập Google” làm lại.'));
          if (!j.refresh_token) return send(res, 200, page(authUrl, 'Google không trả về refresh token. Vào myaccount.google.com/permissions gỡ quyền của ứng dụng rồi thử lại.'));
          finished = true; send(res, 200, done()); try { opt.onTokens && opt.onTokens({ access: j.access_token, refresh: j.refresh_token, expiresIn: j.expires_in || 3600 }); } catch (e) {} setTimeout(close, 300); }); });
      return; }
    send(res, 404, 'not found'); });
  return new Promise(function (resolve, reject) { srv.on('error', reject);
    srv.listen(0, '0.0.0.0', function () { port = srv.address().port; var ip = opt.host || setup.lanIp(); redirect = 'http://127.0.0.1:' + port; timer = setTimeout(close, opt.timeoutMs || 900000);
      authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + qs.stringify({ client_id: opt.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'select_account consent', code_challenge: challenge, code_challenge_method: 'S256' });
      resolve({ port: port, authUrl: authUrl, ip: ip, url: 'http://' + ip + ':' + port + '/?t=' + token, close: close }); }); });
}
module.exports = { open: open, SCOPE: SCOPE, page: page };
