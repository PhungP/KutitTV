// ArtworkManager: resolves + preloads album art URLs with a concurrency limit, a bounded LRU of loaded results and a short negative cache for failures.
// Image loading is injected (load(url) -> Promise) so it is testable; in the app it wraps `new Image()`. No bytes are decoded or kept here: the browser's own cache holds pixels.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.ArtworkManager = factory(); } })(this, function () {
  function ArtworkManager(load, o) {
    o = Object.assign({ max: 200, concurrency: 3, negativeMs: 20000, now: Date.now }, o); const ok = new Map(), bad = new Map(), inflight = new Map(), wait = []; let running = 0;
    function pump() { while (running < o.concurrency && wait.length) { const j = wait.shift(); running++; load(j.url).then(() => { ok.set(j.url, true); if (ok.size > o.max) ok.delete(ok.keys().next().value); j.res(true); }, () => { bad.set(j.url, o.now()); j.res(false); }).then(() => { inflight.delete(j.url); running--; pump(); }); } }
    return {
      // -> Promise<boolean>: true when the image is loadable. Same URL concurrently = one load. Failed URLs are not retried for negativeMs.
      ensure(url) { if (!url) return Promise.resolve(false); if (ok.has(url)) { const v = ok.get(url); ok.delete(url); ok.set(url, v); return Promise.resolve(true); }
        const b = bad.get(url); if (b !== undefined) { if (o.now() - b < o.negativeMs) return Promise.resolve(false); bad.delete(url); }
        if (inflight.has(url)) return inflight.get(url); const p = new Promise(res => wait.push({ url, res })); inflight.set(url, p); pump(); return p; },
      has: url => ok.has(url),
      stats: () => ({ loaded: ok.size, failed: bad.size, running, waiting: wait.length }),
    };
  }
  return ArtworkManager;
});
