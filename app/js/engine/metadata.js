// MetadataReader: reads tags/technical info of ONE track over HTTP Range using Kutit's tags.js (read(offset,len) based). Used lazily (e.g. the playing track), not for the whole library.
// http(url, headers) -> Promise<{status, bytes:Uint8Array, total}>  (injected; app version wraps XHR arraybuffer)
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('../vendor/tags.js')); else { root.KT = root.KT || {}; root.KT.MetadataReader = factory(root.G2P.tags); } })(this, function (tags) {
  function MetadataReader(http, o) {
    o = Object.assign({ cache: 100 }, o); const cache = new Map();
    return {
      async read(track) {
        if (!track || !track.url) return null; if (cache.has(track.id)) return cache.get(track.id); let total = track.size || 0;
        const read = async (off, len) => { const r = await http(track.url, { Range: 'bytes=' + off + '-' + (off + len - 1) }); if (r.status !== 206 && r.status !== 200) throw new Error('HTTP ' + r.status); if (r.total) total = r.total; return r.bytes; };
        if (!total) { const r = await http(track.url, { Range: 'bytes=0-0' }); total = r.total || 0; }
        const leaf = track.url.split('#')[0].split('?')[0].split('/').pop(), name = /\.[a-z0-9]{2,5}$/i.test(leaf) ? leaf : leaf + '.' + String(track.fmt || '').toLowerCase();   // extension picks the parser; track.path ends in the server's object id, not a filename
        const t = await tags.readTags(read, total, name); cache.set(track.id, t); if (cache.size > o.cache) cache.delete(cache.keys().next().value); return t;
      },
    };
  }
  return MetadataReader;
});
