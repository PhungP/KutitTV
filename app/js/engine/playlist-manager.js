// PlaylistManager: favorites (set of track ids), recents (bounded, most-recent-first), user playlists. Persisted via StorageManager; ids that no longer exist are tolerated and pruned by view().
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.PlaylistManager = factory(); } })(this, function () {
  const KEY = 'playlists', V = 1;
  function PlaylistManager(storage, o) {
    o = Object.assign({ maxRecent: 50, now: Date.now, onChange: () => {} }, o); let fav = new Set(), recent = [], lists = []; let saveT = null;
    const save = () => { o.onChange(); if (!storage) return Promise.resolve(false); return storage.save(KEY, V, { fav: Array.from(fav), recent, lists }); };
    const api = {
      async load() { const d = storage ? await storage.load(KEY, V) : null; if (d) { fav = new Set(d.fav || []); recent = d.recent || []; lists = d.lists || []; } return !!d; },
      isFav: id => fav.has(id), toggleFav(id) { if (fav.has(id)) fav.delete(id); else fav.add(id); save(); return fav.has(id); }, favIds: () => Array.from(fav),
      pushRecent(id) { recent = [id].concat(recent.filter(x => x !== id)).slice(0, o.maxRecent); save(); }, recentIds: () => recent.slice(),
      create(name) { const id = 'pl' + o.now().toString(36) + lists.length; lists.push({ id, name: String(name || '').trim() || 'Danh sách mới', ids: [] }); save(); return id; },
      rename(id, name) { const l = lists.find(x => x.id === id); if (l && String(name).trim()) { l.name = String(name).trim(); save(); } return !!l; },
      remove(id) { const n = lists.length; lists = lists.filter(x => x.id !== id); if (lists.length !== n) save(); return lists.length !== n; },
      add(id, trackIds) { const l = lists.find(x => x.id === id); if (!l) return 0; let n = 0; for (const t of trackIds) if (l.ids.indexOf(t) < 0) { l.ids.push(t); n++; } if (n) save(); return n; },
      removeTrack(id, trackId) { const l = lists.find(x => x.id === id); if (!l) return false; const k = l.ids.indexOf(trackId); if (k < 0) return false; l.ids.splice(k, 1); save(); return true; },
      lists: () => lists.map(l => ({ id: l.id, name: l.name, ids: l.ids.slice() })),
      // view against the current library: only ids that still exist
      view(byId) { const ok = ids => ids.filter(id => byId[id]); return { favorites: ok(Array.from(fav)), recent: ok(recent), playlists: lists.map(l => ({ id: l.id, name: l.name, ids: ok(l.ids) })) }; },
    };
    return api;
  }
  return PlaylistManager;
});
