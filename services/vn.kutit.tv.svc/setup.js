'use strict';
// One-shot LAN setup page: the TV shows a QR code, the phone opens this form and posts the cloud credentials back. Node 12, no dependencies.
var http = require('http'), crypto = require('crypto'), os = require('os');
function lanIp() { var n = os.networkInterfaces(), best = '';
  Object.keys(n).forEach(function (k) { (n[k] || []).forEach(function (a) { if (a.family === 'IPv4' && !a.internal && !best) best = a.address; }); });
  return best; }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
var PAGE_HEAD = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KutitPlay</title><style>' +
  'body{margin:0;background:#02040a;color:#eee;font:17px/1.45 -apple-system,Segoe UI,Roboto,sans-serif;padding:22px;max-width:640px;margin:auto}h1{font-size:26px;font-weight:600;margin:6px 0 2px}p{color:#9a9aa2;margin:4px 0 14px}' +
  'section{border-top:1px solid #2a2a2e;margin-top:26px;padding-top:6px}h2{font-size:21px;margin:12px 0 4px}h2 span{font-weight:400;color:#22d3ff;font-size:15px;margin-left:8px}' +
  'label{display:block;margin:16px 0 6px;font-weight:600}small{display:block;color:#8a8a92;font-weight:400}ol{color:#9a9aa2;padding-left:20px;margin:6px 0}input,textarea{width:100%;box-sizing:border-box;background:#18181b;color:#fff;border:1px solid #333;border-radius:10px;padding:12px;font:16px monospace}' +
  'textarea{min-height:100px}button{margin-top:28px;width:100%;padding:15px;border:0;border-radius:12px;background:linear-gradient(90deg,#1268ff,#22d3ff);color:#fff;font-size:18px;font-weight:600}#m{margin-top:16px;text-align:center}.w{color:#ff8a70}</style></head><body>' +
  '<h1>KutitPlay · Đám mây</h1><form id="f">'; 

var PAGE_OD = '<section><h2>OneDrive<span>cần đăng nhập Microsoft trên TV</span></h2><p>Điền Client ID ở đây, rồi trên TV chọn "Thêm tài khoản OneDrive". Có thể thêm nhiều tài khoản.</p>' +
  '<label>Application (client) ID<small>Azure Portal → App registrations; bật Allow public client flows</small></label><input name="onedriveClientId" autocomplete="off" autocapitalize="off" spellcheck="false"></section>';
var PAGE_G = '<section><h2>Google Drive<span>đăng nhập trên điện thoại, đọc toàn bộ Drive</span></h2><p>Không cần liên kết thư mục. Cần một OAuth client loại <b>Desktop app</b>: Google Cloud Console → APIs &amp; Services → bật <b>Google Drive API</b> → Credentials → Create OAuth client ID → <b>Desktop app</b>.</p>' +
  '<label>Client ID<small>dạng …apps.googleusercontent.com</small></label><input name="googleClientId" autocomplete="off" autocapitalize="off" spellcheck="false">' +
  '<label>Client secret<small>dạng GOCSPX-… (Google vẫn yêu cầu với loại Desktop, không thực sự bí mật)</small></label><input name="googleClientSecret" autocomplete="off" autocapitalize="off" spellcheck="false"></section>';
var PAGE_TAIL = '<div id="w" class="w"></div><button type="submit">Gửi tới TV</button><div id="m"></div></form><script>' +
  'document.getElementById("f").onsubmit=function(e){e.preventDefault();var f=e.target,m=document.getElementById("m"),w=document.getElementById("w");w.textContent="";' +
  'var id=f.googleClientId?f.googleClientId.value.trim():"",sec=f.googleClientSecret?f.googleClientSecret.value.trim():"";if((id&&!sec)||(!id&&sec)){w.textContent="Cần điền cả Client ID và Client secret.";return}' +
  'if(id&&!/\\.apps\\.googleusercontent\\.com$/.test(id)){w.textContent="Client ID phải kết thúc bằng .apps.googleusercontent.com";return}' +
  'm.textContent="Đang gửi…";var b={onedriveClientId:f.onedriveClientId?f.onedriveClientId.value.trim():"",googleClientId:id,googleClientSecret:sec};' +
  'fetch("/save"+location.search,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json()}).then(function(j){m.textContent=j.ok?"Đã gửi. Xem kết quả trên màn hình TV.":"Lỗi: "+(j.error||"không gửi được")},function(){m.textContent="Không kết nối được TV."})};' +
  '</script></body></html>';
function parseRoots(text) { return String(text || '').split(/\r?\n/).map(function (l) { l = l.trim(); if (!l) return null; var i = l.indexOf('|'); return i < 0 ? { link: l, name: '' } : { name: l.slice(0, i).trim(), link: l.slice(i + 1).trim() }; }).filter(function (x) { return x && x.link; }).slice(0, 20); }
function clean(b) { b = b || {}; var s = function (v, n) { return typeof v === 'string' ? v.trim().slice(0, n) : ''; };
  return { onedriveClientId: s(b.onedriveClientId, 100), googleClientId: s(b.googleClientId, 200), googleClientSecret: s(b.googleClientSecret, 100), gdriveApiKey: s(b.gdriveApiKey, 200), gdriveRoots: Array.isArray(b.gdriveRoots) ? b.gdriveRoots.slice(0, 20).map(function (r) { return { name: s(r && r.name, 80), link: s(r && r.link, 400) }; }).filter(function (r) { return r.link; }) : parseRoots(b.gdriveRoots) }; }
function pageFor(kind) { return PAGE_HEAD + (kind === 'google' ? PAGE_G : PAGE_OD) + PAGE_TAIL; }
// opt: { onSave(cfg), host (override), timeoutMs }  ->  Promise<{ port, token, ip, url, close() }>
function open(opt) { opt = opt || {};
  var token = crypto.randomBytes(12).toString('hex'), done = false, timer, srv;
  var close = function () { if (timer) clearTimeout(timer); try { srv.close(); } catch (e) {} };
  srv = http.createServer(function (req, res) {
    var u = new URL(req.url, 'http://x'); var okTok = u.searchParams.get('t') === token;
    var send = function (code, type, body) { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
    if (!okTok) return send(403, 'text/plain', 'forbidden');
    if (req.method === 'GET' && u.pathname === '/') return send(200, 'text/html', pageFor(opt.kind));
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
module.exports = { open: open, clean: clean, parseRoots: parseRoots, lanIp: lanIp, PAGE: pageFor('onedrive'), pageFor: pageFor, esc: esc };
