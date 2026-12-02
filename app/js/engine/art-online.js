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
    return {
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
