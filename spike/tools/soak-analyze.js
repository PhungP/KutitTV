// usage: node soak-analyze.js <soak.jsonl>
const L = require('fs').readFileSync(process.argv[2], 'utf8').trim().split('\n').map(x => JSON.parse(x));
const S = L.filter(x => x.ev === 'sample'), T = x => Date.parse(x.t), hrs = (T(L[L.length - 1]) - T(L[0])) / 3600e3;
const slope = (pts) => { const n = pts.length; if (n < 3) return null; const mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n; let num = 0, den = 0; pts.forEach(p => { num += (p[0] - mx) * (p[1] - my); den += (p[0] - mx) ** 2; }); return num / den; };
const h0 = T(S[0]), pg = S.filter(x => x.postGcKB).map(x => [(T(x) - h0) / 3600e3, x.postGcKB]), raw = S.map(x => [(T(x) - h0) / 3600e3, x.heapKB]);
const last = S[S.length - 1] || {}, ev = k => L.filter(x => x.ev === k).length;
const playing = S.filter(x => x.status === 'playing').length;
console.log(JSON.stringify({ hours: +hrs.toFixed(2), samples: S.length, playingPct: +(100 * playing / S.length).toFixed(1), unresponsive: ev('unresponsive'), harnessRestarts: ev('harness-restart'), restartReasons: L.filter(x => x.ev === 'harness-restart').map(x => x.reason),
  stuckSamples: S.filter(x => x.stuck).length, trackChanges: last.soak && last.soak.changes, errorEntries: last.soak && last.soak.errorEntries, skips: last.soak && last.soak.skips, errKinds: last.soak && last.soak.errKinds, jsErrors: last.soak && last.soak.jsErrors, lastJsError: last.soak && last.soak.lastJsError, maxLoadGapMs: last.soak && last.soak.maxGapMs,
  heapKB: { first: S[0].heapKB, last: last.heapKB, min: Math.min(...S.map(x => x.heapKB)), max: Math.max(...S.map(x => x.heapKB)), slopeRawKBperHour: slope(raw) && +slope(raw).toFixed(1), postGcFirst: pg[0] && pg[0][1], postGcLast: pg.length && pg[pg.length - 1][1], postGcSlopeKBperHour: slope(pg) && +slope(pg).toFixed(1), postGcPoints: pg.length }, dom: { min: Math.min(...S.map(x => x.dom)), max: Math.max(...S.map(x => x.dom)) },
  hiddenSamples: S.filter(x => x.hidden).length, statuses: S.reduce((a, x) => (a[x.status] = (a[x.status] || 0) + 1, a), {}) }, null, 1));
