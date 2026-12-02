// StorageManager: versioned key/value persistence behind an injectable backend. Never throws; a failing backend degrades to "not saved".
// Backends: memory (tests), localStorage (small: ~4 MB measured on webOS 22), IndexedDB (large: 20 MB written OK in the spike; durability after power loss NOT verified).
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.storage = factory(); } })(this, function () {
  function memoryBackend() { const m = new Map(); return { name: 'memory', get: async k => (m.has(k) ? m.get(k) : null), set: async (k, v) => { m.set(k, v); }, del: async k => { m.delete(k); }, keys: async () => Array.from(m.keys()) }; }
  function localBackend(ls, prefix) {
    const P = prefix || 'kutittv.';
    return { name: 'localStorage', get: async k => ls.getItem(P + k), set: async (k, v) => { ls.setItem(P + k, v); }, del: async k => { ls.removeItem(P + k); },
      keys: async () => { const o = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.indexOf(P) === 0) o.push(k.slice(P.length)); } return o; } };
  }
  function idbBackend(idb, dbName) {
    let dbp = null; const open = () => dbp || (dbp = new Promise((res, rej) => { const rq = idb.open(dbName || 'kutittv', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('kv'); rq.onsuccess = () => res(rq.result); rq.onerror = () => { dbp = null; rej(rq.error); }; }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode), st = t.objectStore('kv'); let out; const rq = fn(st); if (rq) rq.onsuccess = () => { out = rq.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));
    return { name: 'indexedDB', get: async k => { const v = await tx('readonly', s => s.get(k)); return v === undefined ? null : v; }, set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)), keys: () => tx('readonly', s => s.getAllKeys()) };
  }
  // value envelope {v: schemaVersion, t: savedAt, d: data}. A different schema version reads as "absent" (caller rebuilds) rather than being misread.
  function StorageManager(backend, opts) {
    const o = Object.assign({ now: Date.now, onError: () => {} }, opts), B = backend;
    return {
      backendName: B.name,
      async load(key, version) { try { const raw = await B.get(key); if (raw === null || raw === undefined) return null; const env = typeof raw === 'string' ? JSON.parse(raw) : raw; if (!env || env.v !== version) return null; return env.d; } catch (e) { o.onError('load ' + key, e); return null; } },
      async save(key, version, data) { try { const env = { v: version, t: o.now(), d: data }; await B.set(key, B.name === 'indexedDB' ? env : JSON.stringify(env)); return true; } catch (e) { o.onError('save ' + key, e); return false; } },
      async remove(key) { try { await B.del(key); return true; } catch (e) { o.onError('remove ' + key, e); return false; } },
    };
  }
  // Large data (library index) -> IndexedDB when present, else localStorage; small data -> localStorage.
  function auto(g) { g = g || (typeof window !== 'undefined' ? window : {}); const big = g.indexedDB ? idbBackend(g.indexedDB) : null, small = g.localStorage ? localBackend(g.localStorage) : memoryBackend(); return { small: StorageManager(small), big: StorageManager(big || small) }; }
  return { StorageManager, memoryBackend, localBackend, idbBackend, auto };
});
