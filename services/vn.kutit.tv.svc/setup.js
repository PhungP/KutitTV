'use strict';
// One-shot LAN setup page: the TV shows a QR code, the phone opens this form and posts the cloud credentials back. Node 12, no dependencies.
var http = require('http'), crypto = require('crypto'), os = require('os');
function lanIp() { var n = os.networkInterfaces(), best = '';
  Object.keys(n).forEach(function (k) { (n[k] || []).forEach(function (a) { if (a.family === 'IPv4' && !a.internal && !best) best = a.address; }); });
  return best; }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
var PAGE = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KutitTV</title><style>' +
  'body{margin:0;background:#0a0a0b;color:#eee;font:17px/1.45 -apple-system,Segoe UI,Roboto,sans-serif;padding:22px;max-width:640px;margin:auto}h1{font-size:26px;font-weight:600;margin:6px 0 2px}p{color:#9a9aa2;margin:4px 0 18px}' +
  'label{display:block;margin:18px 0 6px;font-weight:600}small{display:block;color:#8a8a92;font-weight:400}input,textarea{width:100%;box-sizing:border-box;background:#18181b;color:#fff;border:1px solid #333;border-radius:10px;padding:12px;font:16px monospace}' +
  'textarea{min-height:110px}button{margin-top:24px;width:100%;padding:15px;border:0;border-radius:12px;background:#fff;color:#000;font-size:18px;font-weight:600}#m{margin-top:16px;text-align:center}</style></head><body>' +
  '<h1>KutitTV · Đám mây</h1><p>Điền thông tin rồi nhấn Gửi tới TV. Để trống mục nào bạn không dùng.</p>' +
  '<form id="f"><label>OneDrive — Application (client) ID<small>Azure Portal → App registrations; bật Allow public client flows</small></label><input name="onedriveClientId" autocomplete="off" autocapitalize="off" spellcheck="false">' +
  '<label>Google — API key<small>Google Cloud Console → Credentials; bật Google Drive API</small></label><input name="gdriveApiKey" autocomplete="off" autocapitalize="off" spellcheck="false">' +
  '<label>Thư mục Google Drive<small>Mỗi dòng một thư mục, dạng: Tên | liên kết (thư mục phải chia sẻ "Bất kỳ ai có liên kết")</small></label><textarea name="gdriveRoots" autocapitalize="off" spellcheck="false"></textarea>' +
  '<button type="submit">Gửi tới TV</button><div id="m"></div></form><script>' +
  'document.getElementById("f").onsubmit=function(e){e.preventDefault();var f=e.target,m=document.getElementById("m");m.textContent="Đang gửi…";' +
  'var b={onedriveClientId:f.onedriveClientId.value.trim(),gdriveApiKey:f.gdriveApiKey.value.trim(),gdriveRoots:f.gdriveRoots.value};' +
  'fetch("/save"+location.search,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json()}).then(function(j){m.textContent=j.ok?"Đã gửi. Xem màn hình TV.":"Lỗi: "+(j.error||"không gửi được")},function(){m.textContent="Không kết nối được TV."})};' +
  '</script></body></html>';
function parseRoots(text) { return String(text || '').split(/\r?\n/).map(function (l) { l = l.trim(); if (!l) return null; var i = l.indexOf('|'); return i < 0 ? { link: l, name: '' } : { name: l.slice(0, i).trim(), link: l.slice(i + 1).trim() }; }).filter(function (x) { return x && x.link; }).slice(0, 20); }
function clean(b) { b = b || {}; var s = function (v, n) { return typeof v === 'string' ? v.trim().slice(0, n) : ''; };
  return { onedriveClientId: s(b.onedriveClientId, 100), gdriveApiKey: s(b.gdriveApiKey, 200), gdriveRoots: Array.isArray(b.gdriveRoots) ? b.gdriveRoots.slice(0, 20).map(function (r) { return { name: s(r && r.name, 80), link: s(r && r.link, 400) }; }).filter(function (r) { return r.link; }) : parseRoots(b.gdriveRoots) }; }
// opt: { onSave(cfg), host (override), timeoutMs }  ->  Promise<{ port, token, ip, url, close() }>
function open(opt) { opt = opt || {};
  var token = crypto.randomBytes(12).toString('hex'), done = false, timer, srv;
  var close = function () { if (timer) clearTimeout(timer); try { srv.close(); } catch (e) {} };
  srv = http.createServer(function (req, res) {
    var u = new URL(req.url, 'http://x'); var okTok = u.searchParams.get('t') === token;
    var send = function (code, type, body) { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
    if (!okTok) return send(403, 'text/plain', 'forbidden');
    if (req.method === 'GET' && u.pathname === '/') return send(200, 'text/html', PAGE);
    if (req.method === 'POST' && u.pathname === '/save') { var buf = '', big = false;
      req.on('data', function (c) { buf += c; if (buf.length > 20000) { big = true; req.destroy(); } });
      req.on('end', function () { if (big || done) return send(done ? 409 : 413, 'application/json', JSON.stringify({ ok: false, error: done ? 'đã gửi' : 'quá lớn' }));
        var b; try { b = JSON.parse(buf); } catch (e) { return send(400, 'application/json', JSON.stringify({ ok: false, error: 'dữ liệu sai' })); }
        done = true; send(200, 'application/json', JSON.stringify({ ok: true })); try { opt.onSave && opt.onSave(clean(b)); } catch (e) {} setTimeout(close, 300); });
      return; }
    send(404, 'text/plain', 'not found'); });
  return new Promise(function (resolve, reject) { srv.on('error', reject);
    srv.listen(0, '0.0.0.0', function () { var port = srv.address().port, ip = opt.host || lanIp(); timer = setTimeout(close, opt.timeoutMs || 600000);
      resolve({ port: port, token: token, ip: ip, url: 'http://' + ip + ':' + port + '/?t=' + token, close: close }); }); });
}
module.exports = { open: open, clean: clean, parseRoots: parseRoots, lanIp: lanIp, PAGE: PAGE, esc: esc };
