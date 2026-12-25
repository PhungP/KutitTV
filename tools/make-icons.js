// Builds the KutitTV icons from the logo artwork (assets/logo-source.png, drawn on black) without external tools.
// usage: node tools/make-icons.js   -> app/img/icon-play.png (80), app/img/largeIcon-play.png (130), app/img/logo-k.png (128, transparent, used inside the app), assets/logo-512.png
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
function decode(buf) {   // 8-bit RGB / RGBA, non-interlaced
  let p = 8, w = 0, hh = 0, type = 0; const idat = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8), d = buf.slice(p + 8, p + 8 + n); p += 12 + n;
    if (t === 'IHDR') { w = d.readUInt32BE(0); hh = d.readUInt32BE(4); type = d[9]; if (d[8] !== 8 || (type !== 2 && type !== 6) || d[12]) throw new Error('need an 8-bit non-interlaced RGB(A) PNG'); } else if (t === 'IDAT') idat.push(d); }
  const bpp = type === 6 ? 4 : 3, stride = w * bpp, raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * hh);
  for (let y = 0; y < hh; y++) { const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) { const v = raw[y * (stride + 1) + 1 + x], a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      let q = 0; if (f === 1) q = a; else if (f === 2) q = b; else if (f === 3) q = (a + b) >> 1; else if (f === 4) { const e = a + b - c, pa = Math.abs(e - a), pb = Math.abs(e - b), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = (v + q) & 255; } }
  return { w, h: hh, bpp, px };
}
const src = decode(fs.readFileSync(path.join(root, 'assets/logo-source.png')));
// the artwork's bounding box (the background is black)
let x0 = src.w, y0 = src.h, x1 = 0, y1 = 0;
for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) { const o = (y * src.w + x) * src.bpp; if (Math.max(src.px[o], src.px[o + 1], src.px[o + 2]) > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
// area-average resample of the square around the artwork; pad = free margin on each side as a fraction of the output
function render(sz, pad, transparent) {
  const side = Math.max(x1 - x0 + 1, y1 - y0 + 1) / (1 - 2 * pad), left = (x0 + x1 + 1) / 2 - side / 2, top = (y0 + y1 + 1) / 2 - side / 2, k = side / sz, raw = Buffer.alloc(sz * (1 + sz * 4));
  for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) { let r = 0, g = 0, b = 0; const n = Math.ceil(k);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const sx = Math.floor(left + (x + (i + .5) / n) * k), sy = Math.floor(top + (y + (j + .5) / n) * k); if (sx < 0 || sy < 0 || sx >= src.w || sy >= src.h) continue; const o = (sy * src.w + sx) * src.bpp; r += src.px[o]; g += src.px[o + 1]; b += src.px[o + 2]; }
    r /= n * n; g /= n * n; b /= n * n; let a = 1;
    if (transparent) { a = Math.min(1, Math.max(r, g, b) / 40); if (a > 0) { r = Math.min(255, r / a); g = Math.min(255, g / a); b = Math.min(255, b / a); } }
    const o = y * (1 + sz * 4) + 1 + x * 4; raw[o] = Math.round(r); raw[o + 1] = Math.round(g); raw[o + 2] = Math.round(b); raw[o + 3] = Math.round(a * 255); }
  return raw;
}
const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
const crc = b => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(sz, pad, transparent) { const h = Buffer.alloc(13); h.writeUInt32BE(sz, 0); h.writeUInt32BE(sz, 4); h[8] = 8; h[9] = 6; return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), ch('IHDR', h), ch('IDAT', zlib.deflateSync(render(sz, pad, transparent))), ch('IEND', Buffer.alloc(0))]); }
fs.writeFileSync(path.join(root, 'app/img/icon-play.png'), png(80, .08, false));
fs.writeFileSync(path.join(root, 'app/img/largeIcon-play.png'), png(130, .08, false));
fs.writeFileSync(path.join(root, 'app/img/logo-k.png'), png(128, 0, true));
fs.writeFileSync(path.join(root, 'assets/logo-512.png'), png(512, .08, false));
console.log('ok', [x0, y0, x1, y1].join(','));
