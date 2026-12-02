// Renders the KutitTV logo (dark tile, amber "K" with a sound-bar) to PNG without external tools.
// usage: node tools/make-icons.js   -> app/img/icon-k.png (80), app/img/largeIcon-k.png (130), assets/logo-512.png, assets/logo.svg
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const BG = [10, 10, 11], FG = [240, 179, 90];
const SHAPES = [ // 0..100 units
  [[28,16],[41,16],[41,84],[28,84]],                      // stem
  [[41,52],[66,16],[82,16],[53,58]],                      // upper arm
  [[47,50],[53,58],[82,84],[66,84]],                      // leg
  [[88,40],[94,40],[94,60],[88,60]]                       // sound bar
];
const inside = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
function render(sz) {
  const SS = 4, W = 4, raw = Buffer.alloc(sz * (1 + sz * W));
  for (let y = 0; y < sz; y++) { raw[y * (1 + sz * W)] = 0; for (let x = 0; x < sz; x++) { let hit = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) { const u = (x + (sx + .5) / SS) / sz * 100, v = (y + (sy + .5) / SS) / sz * 100; if (SHAPES.some(p => inside(p, u, v))) hit++; }
    const k = hit / (SS * SS), o = y * (1 + sz * W) + 1 + x * W; for (let c = 0; c < 3; c++) raw[o + c] = Math.round(BG[c] + (FG[c] - BG[c]) * k); raw[o + 3] = 255; } }
  return raw;
}
const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
const crc = b => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(sz) { const h = Buffer.alloc(13); h.writeUInt32BE(sz, 0); h.writeUInt32BE(sz, 4); h[8] = 8; h[9] = 6; return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), ch('IHDR', h), ch('IDAT', zlib.deflateSync(render(sz))), ch('IEND', Buffer.alloc(0))]); }
const root = path.join(__dirname, '..');
fs.writeFileSync(path.join(root, 'app/img/icon-k.png'), png(80));
fs.writeFileSync(path.join(root, 'app/img/largeIcon-k.png'), png(130));
fs.writeFileSync(path.join(root, 'assets/logo-512.png'), png(512));
const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
fs.writeFileSync(path.join(root, 'assets/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="' + hex(BG) + '"/>' + SHAPES.map(p => '<polygon fill="' + hex(FG) + '" points="' + p.map(q => q.join(',')).join(' ') + '"/>').join('') + '</svg>\n');
console.log('ok');
