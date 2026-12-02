// Pure navigation maths for 5-way (D-pad) control. No DOM: testable in Node. ES2017, no optional chaining (Chromium 79+).
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.nav = factory(); } })(this, function () {
  // Geometry: rects = [{id,x,y,w,h}], dir = left|right|up|down -> id of the best neighbour in that direction, or null.
  function nextFocus(rects, curId, dir) {
    const cur = rects.find(r => r.id === curId); if (!cur) return rects.length ? rects[0].id : null;
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2; let best = null, bestScore = Infinity;
    for (const r of rects) {
      if (r.id === curId) continue; const rx = r.x + r.w / 2, ry = r.y + r.h / 2; let main, cross, ok;
      if (dir === 'right') { main = r.x - (cur.x + cur.w); ok = rx > cx + 1 && r.x + r.w > cur.x + cur.w; cross = Math.abs(ry - cy); }
      else if (dir === 'left') { main = cur.x - (r.x + r.w); ok = rx < cx - 1 && r.x < cur.x; cross = Math.abs(ry - cy); }
      else if (dir === 'down') { main = r.y - (cur.y + cur.h); ok = ry > cy + 1 && r.y + r.h > cur.y + cur.h; cross = Math.abs(rx - cx); }
      else if (dir === 'up') { main = cur.y - (r.y + r.h); ok = ry < cy - 1 && r.y < cur.y; cross = Math.abs(rx - cx); }
      else return null;
      if (!ok) continue; if (main < 0) main = 0;
      const score = main + cross * 2.5;           // strongly prefer the neighbour that lines up with the current one
      if (score < bestScore) { bestScore = score; best = r.id; }
    }
    return best;
  }
  // Grid/list of n items laid out row-major with `cols` columns: new index, or null when the edge is reached.
  function gridMove(i, cols, n, dir) {
    if (n <= 0) return null;
    if (dir === 'left') return i % cols > 0 ? i - 1 : null;
    if (dir === 'right') return i % cols < cols - 1 && i + 1 < n ? i + 1 : null;
    if (dir === 'up') return i - cols >= 0 ? i - cols : null;
    if (dir === 'down') { if (i + cols < n) return i + cols; return Math.floor(i / cols) < Math.floor((n - 1) / cols) ? n - 1 : null; }
    return null;
  }
  // First visible index (row aligned) so that `index` stays inside a window of `rows` rows with the least scrolling.
  function windowStart(index, start, cols, rows, n) {
    const row = Math.floor(index / cols), maxRow = Math.max(0, Math.floor((n - 1) / cols) - rows + 1); let sr = Math.floor(start / cols);
    if (row < sr) sr = row; else if (row >= sr + rows) sr = row - rows + 1;
    return Math.min(Math.max(sr, 0), maxRow) * cols;
  }
  const KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok', 461: 'back', 27: 'back', 8: 'back', 415: 'play', 19: 'pause', 179: 'playpause', 413: 'stop', 417: 'ff', 412: 'rw', 176: 'next', 177: 'prev', 403: 'red', 404: 'green', 405: 'yellow', 406: 'blue' };
  const keyName = code => KEYS[code] || null;
  return { nextFocus, gridMove, windowStart, keyName, KEYS };
});
