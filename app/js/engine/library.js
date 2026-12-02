// LibraryManager: turns source tracks (DLNA crawl output) into the shape the UI reads {tracks, albums, artists, genres, playlists, byId}, incrementally, with a revision counter.
// The UI holds ONE object (`lib`) whose arrays are replaced in place on rebuild, so screens opened earlier keep a valid reference.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.LibraryManager = factory(); } })(this, function () {
  const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  const VARIOUS = 'Nhiều nghệ sĩ';
  // folder that holds the album: path minus the track segment ('#id'), minus a trailing disc folder (CD1 / Disc 2), so multi-disc albums stay one album
  const dirSegs = p => { const a = String(p || '').split('/').filter(Boolean); if (a.length && a[a.length - 1].charAt(0) === '#') a.pop(); if (a.length > 1 && /^(cd|dis[ck])\s*\d+$/i.test(a[a.length - 1])) a.pop(); return a; };
  const albumDir = p => { const a = dirSegs(p); return a.length >= 1 ? a.join('/') : ''; }, dirName = p => { const a = dirSegs(p); return a.length ? a[a.length - 1] : ''; };
  const COL = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator('vi') : null, cmp = COL ? COL.compare : (a, b) => a.localeCompare(b, 'vi');   // one Collator: far faster than localeCompare per call on the TV
  // source track (Kutit mkTrack shape) -> UI track. Missing metadata stays empty/0: the UI hides what is not known (no invented bit depth etc.).
  function toTrack(s) {
    const album = s.album || '', artist = s.artist || s.albumArtist || '';
    return { id: 'u' + fnv(s.url || s.path), url: s.url, title: s.title || s.name || '', artist, album, albumId: '', genre: s.genre || '', year: s.year || 0, no: s.track || 0, dur: s.durationSec || 0,
      fmt: (s.codec || s.format || '').toUpperCase(), bits: s.bits || 0, sr: s.sampleRate || 0, ch: s.channels || 0, kbps: s.bitrateKbps || 0, size: s.size || 0, mime: s.mime || '', art: s.art || '', path: s.path || '', src: s.src || '' };
  }
  function LibraryManager() {
    const lib = { tracks: [], albums: [], artists: [], genres: [], playlists: [], byId: {}, rev: 0 }; let raw = new Map();
    function rebuild() {
      const tracks = Array.from(raw.values()), albums = new Map(), byId = {};
      tracks.sort((a, b) => cmp(a.artist, b.artist) || cmp(a.album, b.album) || (a.no - b.no) || cmp(a.title, b.title));
      for (const t of tracks) { const dir = albumDir(t.path), key = dir ? fold(t.album) + '|' + dir : fold(t.artist) + '|' + fold(t.album || '(không album)'); t.albumId = 'al' + fnv(key); byId[t.id] = t;
        let al = albums.get(t.albumId); if (!al) { al = { id: t.albumId, title: t.album || dirName(t.path) || '(không album)', artist: t.artist || '(không rõ)', year: 0, genre: t.genre, art: '', tracks: [], _a: new Set() }; albums.set(t.albumId, al); }
        al.tracks.push(t.id); al._a.add(fold(t.artist)); if (!al.year && t.year) al.year = t.year; if (!al.art && t.art) al.art = t.art; }
      // several different artists in one album folder = a compilation: one album, artist "Nhiều nghệ sĩ" (the DIDL has no AlbumArtist)
      albums.forEach(a => { if (a._a.size > 1) a.artist = VARIOUS; delete a._a; });
      const al = Array.from(albums.values()).sort((a, b) => cmp(a.artist, b.artist) || cmp(a.title, b.title)), am = new Map(), gm = new Map();
      for (const a of al) { if (!am.has(a.artist)) am.set(a.artist, { name: a.artist, albums: [] }); am.get(a.artist).albums.push(a.id); }
      for (const t of tracks) { const g = t.genre || '(không rõ)'; if (!gm.has(g)) gm.set(g, { name: g, ids: [] }); gm.get(g).ids.push(t.id); }
      lib.tracks.length = 0; Array.prototype.push.apply(lib.tracks, tracks); lib.albums.length = 0; Array.prototype.push.apply(lib.albums, al);
      lib.artists.length = 0; Array.prototype.push.apply(lib.artists, Array.from(am.values()).sort((a, b) => cmp(a.name, b.name)));
      lib.genres.length = 0; Array.prototype.push.apply(lib.genres, Array.from(gm.values()).sort((a, b) => cmp(a.name, b.name)));
      for (const k of Object.keys(lib.byId)) delete lib.byId[k]; Object.assign(lib.byId, byId); lib.rev++;
    }
    return {
      lib, get revision() { return lib.rev; },
      // add/replace source tracks (idempotent per url); returns how many were new
      addSourceTracks(list, opts) { let n = 0; for (const s of list) { if (!s || !(s.url || s.path)) continue; const t = toTrack(s); if (!raw.has(t.id)) n++; const old = raw.get(t.id); if (old && old.fav) t.fav = old.fav; raw.set(t.id, t); } if (!opts || opts.rebuild !== false) rebuild(); return n; },
      removeSource(src) { let n = 0; for (const [k, t] of raw) if (t.src === src) { raw.delete(k); n++; } if (n) rebuild(); return n; },
      clear() { raw = new Map(); rebuild(); }, rebuild,
      // persistable snapshot of the raw tracks (small fields only) and its inverse
      snapshot() { return Array.from(raw.values()).map(t => { const o = Object.assign({}, t); delete o.fav; return o; }); },
      restore(arr) { raw = new Map(); for (const t of arr || []) if (t && t.id && t.url) raw.set(t.id, t); rebuild(); return raw.size; },
      setPlaylists(pl) { lib.playlists.length = 0; Array.prototype.push.apply(lib.playlists, pl); },
    };
  }
  return { LibraryManager, toTrack, fnv, fold, cmp, albumDir, VARIOUS };
});
