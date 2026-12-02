/* KutitTV OTA core (shell, not updatable). Pure logic, WebCrypto injected, testable in Node. */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.KTOta = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const enc = s => new TextEncoder().encode(s);
  function b64(s) { if (typeof atob === 'function') { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } return new Uint8Array(Buffer.from(s, 'base64')); }
  const hex = buf => Array.from(new Uint8Array(buf)).map(x => ('0' + x.toString(16)).slice(-2)).join('');
  function cmpVer(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; } return 0; }
  const validVer = v => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(v));
  const safePath = p => typeof p === 'string' && /^[A-Za-z0-9_\-./]+$/.test(p) && p.indexOf('..') < 0 && p[0] !== '/';
  // bundle = { manifestText, sig(base64 P-256/SHA-256, P1363), files:{path:text} }.  Throws Error(code) on any problem.
  async function verifyBundle(bundle, o) {
    const subtle = o.subtle, fail = c => { throw new Error(c); };
    if (!bundle || typeof bundle.manifestText !== 'string' || typeof bundle.sig !== 'string' || !bundle.files) fail('format');
    const key = await subtle.importKey('jwk', o.pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(bundle.sig), enc(bundle.manifestText));
    if (!ok) fail('signature');
    let m; try { m = JSON.parse(bundle.manifestText); } catch (e) { fail('format'); }
    if (m.name !== 'kutittv-web' || !validVer(m.version) || !m.files || !Array.isArray(m.scripts) || !Array.isArray(m.styles)) fail('format');
    if ((m.minShell || 1) > o.shellApi) fail('shell');
    if (o.minVersion && cmpVer(m.version, o.minVersion) <= 0) fail('downgrade');
    const paths = Object.keys(m.files);
    for (const p of paths) { if (!safePath(p)) fail('path'); const t = bundle.files[p]; if (typeof t !== 'string') fail('missing'); if (hex(await subtle.digest('SHA-256', enc(t))) !== m.files[p]) fail('hash'); }
    m.scripts.concat(m.styles).forEach(p => { if (paths.indexOf(p) < 0) fail('missing'); });
    return m;
  }
  // GitHub release JSON -> { version, url } or null
  function pickRelease(rel) { if (!rel || !Array.isArray(rel.assets)) return null; const v = String(rel.tag_name || '').replace(/^v/, ''); if (!validVer(v)) return null; const a = rel.assets.find(x => x && x.name === 'kutittv-web-' + v + '.json'); return a && /^https:\/\//.test(a.browser_download_url) ? { version: v, url: a.browser_download_url, notes: String(rel.body || '').slice(0, 600) } : null; }
  // boot-state decision. st = { pending, bad:[] }, returns 'ota' | 'packaged'
  function decideBoot(st, hasActive) { if (!hasActive) return 'packaged'; return (st.pending || 0) >= 2 ? 'packaged' : 'ota'; }
  return { verifyBundle, cmpVer, pickRelease, decideBoot, validVer };
});
