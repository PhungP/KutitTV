// QR Code encoder (byte mode, versions 1-10, ECC level L or M). Pure JS, no dependencies. Follows ISO/IEC 18004 (structure after the well-known public algorithm descriptions).
// KT.QR.encode(text, 'M') -> { size, get(x,y)->bool }.  KT.QR.draw(el, qr, px) paints into a DOM element (CSS grid of dark squares).
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.QR = factory(); } })(this, function () {
  const ECC = { L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26] }, BLOCKS = { L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5] }, FMT = { L: 1, M: 0 };
  const rawModules = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const dataCodewords = (v, e) => Math.floor(rawModules(v) / 8) - ECC[e][v - 1] * BLOCKS[e][v - 1];
  // GF(256), primitive polynomial 0x11D
  const EXP = new Array(512), LOG = new Array(256); (function () { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11D; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
  const gmul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
  function rsGenerator(deg) { let g = [1]; for (let i = 0; i < deg; i++) { const n = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { n[j] ^= g[j]; n[j + 1] ^= gmul(g[j], EXP[i]); } g = n; } return g; }   // highest degree first
  function rsRemainder(data, deg) { const g = rsGenerator(deg), r = new Array(deg).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); if (f) for (let i = 0; i < deg; i++) r[i] ^= gmul(g[i + 1], f); } return r; }
  function encode(text, ecl) {
    ecl = ecl === 'L' ? 'L' : 'M'; const bytes = Array.from(unescape(encodeURIComponent(String(text)))).map(c => c.charCodeAt(0));
    let ver = 1; for (; ver <= 10; ver++) { const cc = ver < 10 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCodewords(ver, ecl) * 8) break; } if (ver > 10) throw new Error('qr: text too long');
    const bits = []; const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8)); const cap = dataCodewords(ver, ecl) * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); } for (let p = 0xEC; data.length < dataCodewords(ver, ecl); p ^= 0xEC ^ 0x11) data.push(p);
    // blocks + error correction, interleaved
    const nb = BLOCKS[ecl][ver - 1], eccLen = ECC[ecl][ver - 1], rawCw = Math.floor(rawModules(ver) / 8), shortLen = Math.floor(rawCw / nb), numShort = nb - rawCw % nb, blocks = []; let k = 0;
    for (let i = 0; i < nb; i++) { const dl = shortLen - eccLen + (i < numShort ? 0 : 1), d = data.slice(k, k + dl); k += dl; blocks.push({ d, e: rsRemainder(d, eccLen) }); }
    const out = []; for (let i = 0; i < shortLen - eccLen + 1; i++) blocks.forEach(b => { if (i < b.d.length) out.push(b.d[i]); }); for (let i = 0; i < eccLen; i++) blocks.forEach(b => out.push(b.e[i]));
    // matrix
    const size = ver * 4 + 17, M = [], F = []; for (let i = 0; i < size; i++) { M.push(new Array(size).fill(false)); F.push(new Array(size).fill(false)); }
    const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= size || y >= size) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    if (ver >= 2) { const n = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, pos = [6]; for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); } }
    const drawFormat = (mask) => { const fd = (FMT[ecl] << 3) | mask; let r = fd; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const bitsF = ((fd << 10) | r) ^ 0x5412, bit = i => ((bitsF >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i)); set(8, size - 8, true); };
    drawFormat(0);
    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const v18 = (ver << 12) | r; for (let i = 0; i < 18; i++) { const b = ((v18 >>> i) & 1) !== 0, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, b); set(c, a, b); } }
    // zig-zag data placement
    let bi = 0, total = out.length * 8; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert; if (!F[y][x] && bi < total) { M[y][x] = ((out[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0; bi++; } } }
    const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const applyMask = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && maskFn[m](x, y)) M[y][x] = !M[y][x]; };
    function penalty() { let p = 0; const runs = line => { let s = 0, run = 1; for (let i = 1; i < line.length; i++) { if (line[i] === line[i - 1]) { run++; } else { if (run >= 5) s += run - 2; run = 1; } } if (run >= 5) s += run - 2; return s; };
      for (let y = 0; y < size; y++) { p += runs(M[y]); const col = []; for (let x = 0; x < size; x++) col.push(M[x][y]); p += runs(col); }
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) if (M[y][x] === M[y][x + 1] && M[y][x] === M[y + 1][x] && M[y][x] === M[y + 1][x + 1]) p += 3;
      const pat = [true, false, true, true, true, false, true, false, false, false, false], pat2 = pat.slice().reverse(); const scan = (get) => { let s = 0; for (let a = 0; a < size; a++) for (let b = 0; b <= size - 11; b++) { let m1 = true, m2 = true; for (let i = 0; i < 11; i++) { const v = get(a, b + i); if (v !== pat[i]) m1 = false; if (v !== pat2[i]) m2 = false; } if (m1) s += 40; if (m2) s += 40; } return s; };
      p += scan((a, b) => M[a][b]) + scan((a, b) => M[b][a]); let dark = 0; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (M[y][x]) dark++; p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10; return p; }
    let best = 0, bestP = Infinity; for (let m = 0; m < 8; m++) { applyMask(m); drawFormat(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } applyMask(m); }
    applyMask(best); drawFormat(best);
    return { size, version: ver, mask: best, get: (x, y) => M[y][x] };
  }
  // paint into a DOM element as one <i> per dark module (absolute positioned); quiet zone of 4 modules, white background
  function draw(el, qr, px) { px = px || 8; const q = 4, n = qr.size + 2 * q; el.innerHTML = ''; el.style.cssText += ';position:relative;background:#fff;width:' + n * px + 'px;height:' + n * px + 'px'; const frag = document.createDocumentFragment();
    for (let y = 0; y < qr.size; y++) { let x = 0; while (x < qr.size) { if (!qr.get(x, y)) { x++; continue; } let e = x; while (e < qr.size && qr.get(e, y)) e++; const r = document.createElement('i'); r.style.cssText = 'position:absolute;background:#000;left:' + (x + q) * px + 'px;top:' + (y + q) * px + 'px;width:' + (e - x) * px + 'px;height:' + px + 'px'; frag.appendChild(r); x = e; } } el.appendChild(frag); }
  return { encode, draw, dataCodewords };
});
