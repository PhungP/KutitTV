// Diacritic-insensitive token-prefix search. The index is built once and queried without scanning every track.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.search = factory(); } })(this, function () {
  const fold = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();
  const tokens = s => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
  function build(items, fieldsOf) {
    const map = new Map();                       // token -> Set(item index)
    items.forEach((it, i) => { for (const t of tokens(fieldsOf(it).join(' '))) { let s = map.get(t); if (!s) map.set(t, s = new Set()); s.add(i); } });
    const sorted = Array.from(map.keys()).sort();
    return { map, sorted, size: items.length };
  }
  function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
  // all query tokens must match (prefix) -> sorted item indexes (capped)
  function query(idx, q, limit) {
    const qt = tokens(q); if (!qt.length) return []; let acc = null;
    for (const t of qt) {
      const hit = new Set();
      for (let i = lowerBound(idx.sorted, t); i < idx.sorted.length && idx.sorted[i].startsWith(t); i++) idx.map.get(idx.sorted[i]).forEach(v => hit.add(v));
      acc = acc ? new Set(Array.from(acc).filter(v => hit.has(v))) : hit; if (!acc.size) return [];
    }
    return Array.from(acc).sort((a, b) => a - b).slice(0, limit || 200);
  }
  return { fold, tokens, build, query };
});
