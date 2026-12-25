/* KutitPlay shell boot (not updatable). Loads the web app either from the packaged files or from a verified OTA bundle in IndexedDB. */
(function () {
  'use strict';
  const O = window.KTOta, SHELL_API = 1, REPO = 'PhungP/KutitTV';
  const PUB = { kty: 'EC', crv: 'P-256', x: '2X7uLDx8QBaNHpQQ-jQqD9A1fBybhukknUSo5DEzgds', y: 'GdeBaxiyhxheronBEw4pVKQpkFoOjJR3Kz11LOEeHXQ' };
  const SK = 'kutittv.ota.boot', M = window.KT_WEB_MANIFEST; // packaged manifest from web-manifest.js
  const ls = { get() { try { return JSON.parse(localStorage.getItem(SK) || '{}'); } catch (e) { return {}; } }, set(v) { try { localStorage.setItem(SK, JSON.stringify(v)); } catch (e) {} } };
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open('kutittv.ota', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  const kv = { async get(k) { const d = await idb(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    async set(k, v) { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); if (v === undefined) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); } };
  const api = window.KT_OTA = { shellApi: SHELL_API, packaged: M.version, version: M.version, source: 'packaged', repo: REPO, note: '' };
  function addStyle(text) { const s = document.createElement('style'); s.textContent = text; document.head.appendChild(s); }
  function addScript(attrs, text) { return new Promise((res, rej) => { const s = document.createElement('script'); s.async = false; if (text != null) { const u = URL.createObjectURL(new Blob([text], { type: 'text/javascript' })); s.src = u; s.onload = () => { URL.revokeObjectURL(u); res(); }; } else { s.src = attrs; s.onload = () => res(); } s.onerror = () => rej(new Error('load ' + attrs)); document.body.appendChild(s); }); }
  async function loadPackaged() { M.styles.forEach(h => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; document.head.appendChild(l); }); for (const s of M.scripts) await addScript(s); }
  async function loadBundle(b, m) { m.styles.forEach(p => addStyle(b.files[p])); for (const s of m.scripts) await addScript(s, b.files[s]); api.version = m.version; api.source = 'ota'; }
  api.markGood = function () { const st = ls.get(); st.pending = 0; ls.set(st); };
  api.reset = async function () { await kv.set('active'); const st = ls.get(); st.pending = 0; ls.set(st); };
  api.check = async function () {
    const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('http ' + r.status);
    const p = O.pickRelease(await r.json()); if (!p) return { available: false, version: api.version };
    return { available: O.cmpVer(p.version, api.version) > 0, version: p.version, url: p.url, notes: p.notes, current: api.version };
  };
  api.install = async function (info) {
    const r = await fetch(info.url); if (!r.ok) throw new Error('http ' + r.status);
    const bundle = JSON.parse(await r.text());
    const m = await O.verifyBundle(bundle, { pub: PUB, subtle: crypto.subtle, shellApi: SHELL_API, minVersion: api.version });
    if (m.version !== info.version) throw new Error('version');
    await kv.set('active', bundle); const st = ls.get(); st.pending = 0; ls.set(st); return m.version;
  };
  (async function () {
    const st = ls.get(); let b = null;
    try { b = await kv.get('active'); } catch (e) {}
    const mode = O.decideBoot(st, !!b);
    if (b && mode === 'packaged') { try { await kv.set('active'); } catch (e) {} api.note = 'rolledBack'; st.pending = 0; st.lastBad = b.manifestText ? (JSON.parse(b.manifestText).version) : ''; ls.set(st); }
    if (mode === 'ota') {
      let m = null;
      try { m = await O.verifyBundle(b, { pub: PUB, subtle: crypto.subtle, shellApi: SHELL_API, minVersion: M.version }); } catch (e) { api.note = 'bundleRejected'; try { await kv.set('active'); } catch (x) {} }
      if (m) { st.pending = (st.pending || 0) + 1; ls.set(st); try { await loadBundle(b, m); return; } catch (e) { try { await kv.set('active'); } catch (x) {} st.pending = 0; ls.set(st); location.reload(); return; } }
    }
    await loadPackaged();
  })().catch(e => { document.body.textContent = 'KutitPlay: ' + e.message; });
})();
