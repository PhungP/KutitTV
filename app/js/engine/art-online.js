// ArtOnline: finds album cover URLs from free public services. Sources, in order: iTunes Search API (no key), then MusicBrainz release search + Cover Art Archive.
// Only "artist + album title" strings are sent. Results (including misses) are cached through an injected store; requests are serialised with a minimum gap (MusicBrainz asks for <= 1 request/s).
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.ArtOnline = factory(); } })(this, function () {
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  // strip the noise folders carry: [FLAC], (1998), 24bit, "CD1", leading "Artist - "
  function cleanAlbum(s, artist) { let x = String(s || '').replace(/\[[^\]]*\]/g, ' ').replace(/\((?:19|20)\d\d\)/g, ' ').replace(/\b(?:24|16|32)\s*-?\s*bit\b/gi, ' ').replace(/\b(?:flac|hi-?res|dsd\d*|cd\s*\d|disc\s*\d)\b/gi, ' ').replace(/^\s*(?:19|20)\d\d\s*-\s*/, '');
    x = x.replace(/\s+/g, ' ').replace(/^[\s\-–]+|[\s\-–]+$/g, ''); const a = fold(artist); if (a) { const parts = x.split(/\s+-\s+/); if (parts.length > 1 && fold(parts[0]) === a) x = parts.slice(1).join(' - '); } return x.replace(/\s+/g, ' ').trim(); }
  const similar = (a, b) => { a = fold(a); b = fold(b); return !!a && !!b && (a === b || (a.length >= 4 && b.indexOf(a) >= 0) || (b.length >= 4 && a.indexOf(b) >= 0)); };
  function ArtOnline(o) {
    o = Object.assign({ fetchJson: null, store: null, gapMs: 1100, sleep: ms => new Promise(r => setTimeout(r, ms)), various: 'Nhiều nghệ sĩ' }, o);
    const mem = {}; let chain = Promise.resolve();
    const key = (ar, al) => fold(ar) + '|' + fold(al);
    async function itunes(ar, al) { const q = (ar && ar !== o.various ? ar + ' ' : '') + al, j = await o.fetchJson('https://itunes.apple.com/search?media=music&entity=album&limit=5&term=' + encodeURIComponent(q));
      for (const r of (j && j.results) || []) { const blind = !ar || ar === o.various; if (r.artworkUrl100 && (blind ? (fold(r.collectionName) === fold(al) && fold(al).length >= 6) : (similar(r.collectionName, al) && similar(r.artistName, ar)))) return r.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.'); } return ''; }
    async function mb(ar, al) { const q = 'release:"' + al.replace(/"/g, ' ') + '"' + (ar && ar !== o.various ? ' AND artist:"' + ar.replace(/"/g, ' ') + '"' : ''), j = await o.fetchJson('https://musicbrainz.org/ws/2/release/?fmt=json&limit=3&query=' + encodeURIComponent(q));
      for (const r of (j && j.releases) || []) if (r.score >= 90 && ((!ar || ar === o.various) ? fold(r.title) === fold(al) && fold(al).length >= 6 : similar(r.title, al))) return 'https://coverartarchive.org/release/' + r.id + '/front-500'; return ''; }
    // ---- candidates for the user to confirm. Matching is on diacritic-folded tokens (so "Trinh Cong Son" finds "Trịnh Công Sơn" and the reverse);
    // nothing is applied or cached here. Several queries are tried (album + artist, folded text, album only, artist only, track titles).
    const NOISE = { flac: 1, cd: 1, disc: 1, hi: 1, res: 1, hires: 1, bit: 1, khz: 1, the: 1, of: 1, va: 1, various: 1, artists: 1, single: 1, ep: 1, album: 1, deluxe: 1, edition: 1, remastered: 1, remaster: 1, live: 0 };
    const toks = s => fold(s).split(' ').filter(x => x && !NOISE[x]);
    const dice = (a, b) => { const A = toks(a), B = toks(b); if (!A.length || !B.length) return 0; const sb = {}; B.forEach(x => { sb[x] = (sb[x] || 0) + 1; }); let n = 0; A.forEach(x => { if (sb[x] > 0) { sb[x]--; n++; } });
      let sc = 2 * n / (A.length + B.length); const fa = A.join(' '), fb = B.join(' '); if (fa.length >= 4 && fb.length >= 4 && (fa.indexOf(fb) >= 0 || fb.indexOf(fa) >= 0)) sc = Math.max(sc, 0.8); return sc; };
    const best = (names, x) => names.reduce((m, n) => Math.max(m, dice(n, x)), 0);
    const pct = x => Math.round(Math.min(1, x) * 100);
    const foldTxt = s => fold(s);
    const itunes2 = async (term, entity, limit) => { const j = await o.fetchJson('https://itunes.apple.com/search?media=music&entity=' + entity + '&limit=' + limit + '&term=' + encodeURIComponent(term)); return (j && j.results) || []; };
    const gap = () => o.sleep(Math.min(o.gapMs, 350));
    // h = { artist, album, albumNames:[...], titles:[...] }  -> array (with .errors) sorted by score, best first
    async function gather(h) {
      const ar = h.artist && h.artist !== o.various ? h.artist : '', albums = [], seenA = {}; (h.albumNames || [h.album]).forEach(n => { const c = cleanAlbum(n, ar); if (c && !seenA[fold(c)]) { seenA[fold(c)] = 1; albums.push(c); } });
      const out = [], errors = [], put = c => { if (c.score >= 0.4) out.push(c); };
      const asAlbum = (r, via) => { if (!r.artworkUrl100) return; const al = best(albums, r.collectionName), art = ar ? dice(ar, r.artistName) : 0.5, sc = ar ? al * 0.6 + art * 0.4 : al * 0.9; if (al >= 0.9 || (al >= 0.5 && (!ar || art >= 0.3))) put({ url: r.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.'), source: 'iTunes Search (Apple)', name: r.collectionName || '', artist: r.artistName || '', year: String(r.releaseDate || '').slice(0, 4), score: sc, via }); };
      const guard = async (f) => { try { await f(); } catch (e) { errors.push(String(e && e.message || e)); } };
      const a0 = albums[0] || '';
      if (a0) { await guard(async () => { (await itunes2((ar ? ar + ' ' : '') + a0, 'album', 10)).forEach(r => asAlbum(r, 'album')); }); await gap();
        if (foldTxt((ar ? ar + ' ' : '') + a0) !== ((ar ? ar + ' ' : '') + a0).toLowerCase()) { await guard(async () => { (await itunes2(foldTxt((ar ? ar + ' ' : '') + a0), 'album', 10)).forEach(r => asAlbum(r, 'album (không dấu)')); }); await gap(); }
        if (ar && !out.length) { await guard(async () => { (await itunes2(a0, 'album', 10)).forEach(r => asAlbum(r, 'album')); }); await gap(); } }
      if (ar && !out.length) { await guard(async () => { (await itunes2(ar, 'album', 25)).forEach(r => asAlbum(r, 'nghệ sĩ')); }); await gap(); }
      for (const ti of (h.titles || []).slice(0, 3)) { if (out.length >= 6) break; await guard(async () => { (await itunes2((ar ? ar + ' ' : '') + ti, 'song', 8)).forEach(r => { if (!r.artworkUrl100) return; const st = dice(ti, r.trackName), art = ar ? dice(ar, r.artistName) : 0.5; if (st >= 0.7 && (!ar || art >= 0.4)) put({ url: r.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.'), source: 'iTunes Search (Apple)', name: r.collectionName || '', artist: r.artistName || '', year: String(r.releaseDate || '').slice(0, 4), score: (ar ? st * 0.5 + art * 0.4 : st * 0.7) - 0.05, via: 'bài hát: ' + ti }); }); }); await gap(); }
      // MusicBrainz release groups (+ Cover Art Archive); art may not exist for every group, the confirmation screen drops images that fail to load
      for (const al of albums.slice(0, 2)) { await guard(async () => { const q = 'releasegroup:"' + foldTxt(al).replace(/"/g, ' ') + '"' + (ar ? ' AND artist:"' + foldTxt(ar).replace(/"/g, ' ') + '"' : ''), j = await o.fetchJson('https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=6&query=' + encodeURIComponent(q));
        ((j && j['release-groups']) || []).forEach(r => { const a1 = best(albums, r.title), an = ((r['artist-credit'] || [])[0] || {}).name || '', art = ar ? dice(ar, an) : 0.5, sc = ar ? a1 * 0.6 + art * 0.4 : a1 * 0.9; if (a1 >= 0.9 || (a1 >= 0.5 && (!ar || art >= 0.3))) put({ url: 'https://coverartarchive.org/release-group/' + r.id + '/front-500', source: 'Cover Art Archive (MusicBrainz)', name: r.title || '', artist: an, year: String(r['first-release-date'] || '').slice(0, 4), score: sc - 0.02, via: 'album' }); }); }); await o.sleep(o.gapMs); }
      const seen = {}, list = out.sort((x, y) => y.score - x.score).filter(c => (seen[c.url] ? false : (seen[c.url] = 1))).slice(0, 10).map(c => Object.assign(c, { match: pct(c.score) }));
      list.errors = errors; if (!list.length && errors.length >= 2 && out.length === 0) { /* leave errors for the caller */ } return list; }
    return {
      // h: string artist + string album (old form) or { artist, album, albumNames, titles }
      candidates(ar, al, titles) { const h = typeof ar === 'object' && ar ? ar : { artist: ar, album: al, albumNames: [al], titles: titles || [] }; if (!cleanAlbum(h.album || (h.albumNames || [])[0], h.artist) && !(h.titles || []).length) return Promise.resolve([]);
        const p = chain.then(() => gather(h)); chain = p.then(() => {}, () => {}); return p; },
      // the user's decision: a url keeps it, '' means "no cover for this album" (find() then never asks again)
      decide(ar, al, url) { const k = key(ar, cleanAlbum(al, ar)); mem[k] = url; if (o.store) o.store.set(k, url); },
      cached(ar, al) { const k = key(ar, cleanAlbum(al, ar)); if (k in mem) return mem[k]; const v = o.store ? o.store.get(k) : undefined; if (v !== undefined) mem[k] = v; return v; },
      // -> Promise<string> ('' = nothing found). Network errors are NOT cached (retry next time).
      find(ar, al) { const album = cleanAlbum(al, ar), k = key(ar, album); if (!album) return Promise.resolve('');
        const c = this.cached(ar, al); if (c !== undefined) return Promise.resolve(c);
        const run = async () => { let url = ''; try { url = await itunes(ar, album); if (!url) { await o.sleep(o.gapMs); url = await mb(ar, album); } } catch (e) { await o.sleep(o.gapMs); return null; }
          mem[k] = url; if (o.store) o.store.set(k, url); await o.sleep(o.gapMs); return url; };
        const p = chain.then(run); chain = p.then(() => {}, () => {}); return p.then(v => v == null ? '' : v); },
    };
  }
  ArtOnline.cleanAlbum = cleanAlbum; ArtOnline.fold = fold; return ArtOnline;
});
