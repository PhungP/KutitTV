// Deterministic SAMPLE library for the Phase 1 UI prototype. Not real data, not a real scanner. Replaced by LibraryManager in Phase 2/3.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.fixtures = factory(); } })(this, function () {
  function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
  const ARTISTS = ['Trịnh Công Sơn', 'Khánh Ly', 'Hà Trần', 'Lệ Quyên', 'Mỹ Linh', 'Tuấn Ngọc', 'Julia Westlin', 'The Carpenters', 'Céline Dion', 'Joe Weed', 'Nils Frahm', 'Ólafur Arnalds'];
  const WORDS = ['Biển', 'Nhớ', 'Mưa', 'Hạ', 'Trắng', 'Đêm', 'Gió', 'Sài Gòn', 'Tình Ca', 'Cát Bụi', 'Em', 'Mùa Thu', 'Hoàng Hôn', 'Quiet', 'Hours', 'Winter', 'Light', 'Open', 'Slow', 'Pipeline', 'Close', 'Yesterday', 'Ghost', 'Natural'];
  const GENRES = ['Nhạc Việt', 'Pop', 'Jazz', 'Classical', 'Ambient', 'Acoustic'];
  const FORMATS = [{ fmt: 'FLAC', bits: 24, sr: 192000 }, { fmt: 'FLAC', bits: 24, sr: 96000 }, { fmt: 'FLAC', bits: 16, sr: 44100 }, { fmt: 'MP3', bits: 0, sr: 44100 }, { fmt: 'WAV', bits: 16, sr: 44100 }, { fmt: 'AAC', bits: 0, sr: 48000 }];
  function build(seed) {
    const r = rng(seed || 7), pick = a => a[Math.floor(r() * a.length)], albums = [], tracks = [];
    ARTISTS.forEach((artist, ai) => {
      const n = 3 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        const album = { id: 'al' + albums.length, title: pick(WORDS) + ' ' + pick(WORDS), artist, year: 1975 + Math.floor(r() * 49), genre: GENRES[(ai + k) % GENRES.length], tracks: [] }, f = FORMATS[Math.floor(r() * FORMATS.length)], cnt = 6 + Math.floor(r() * 8);
        for (let t = 1; t <= cnt; t++) {
          const tr = { id: 't' + tracks.length, title: pick(WORDS) + ' ' + pick(WORDS) + (r() < 0.3 ? ' ' + pick(WORDS) : ''), artist, albumId: album.id, album: album.title, genre: album.genre, dur: 150 + Math.floor(r() * 300), fmt: f.fmt, bits: f.bits, sr: f.sr, no: t, year: album.year, fav: r() < 0.12, added: albums.length };
          tracks.push(tr); album.tracks.push(tr.id);
        }
        albums.push(album);
      }
    });
    const byId = {}; tracks.forEach(t => { byId[t.id] = t; });
    const playlists = [{ id: 'p0', name: 'Buổi sáng', ids: tracks.filter((_, i) => i % 11 === 0).map(t => t.id) }, { id: 'p1', name: 'Đêm khuya', ids: tracks.filter((_, i) => i % 13 === 1).map(t => t.id) }, { id: 'p2', name: 'Hi-Res', ids: tracks.filter(t => t.sr >= 96000).slice(0, 60).map(t => t.id) }, { id: 'p3', name: 'Lái xe', ids: tracks.filter((_, i) => i % 17 === 3).map(t => t.id) }];
    const artists = ARTISTS.map(name => ({ name, albums: albums.filter(a => a.artist === name).map(a => a.id) }));
    const genres = GENRES.map(name => ({ name, ids: tracks.filter(t => t.genre === name).map(t => t.id) }));
    return { tracks, albums, artists, genres, playlists, byId };
  }
  return { build, ARTISTS };
});
