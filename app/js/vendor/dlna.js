// Vendored from Kutit (https://github.com/PhungP/Kutit) src/core/dlna.js — unmodified copy. Do not edit here.
// DLNA/UPnP MediaServer browsing: ContentDirectory Browse + DIDL-Lite parsing + a bounded, cancellable crawl that turns audio items into library tracks.
// Pure logic: the SOAP transport is injected (browse function), so this runs under Node tests.
(function () {
  const dep = n => (typeof require === 'function' ? require('./' + n) : self.G2P[n]);
  const xml = dep('xml'), upnp = dep('upnp');
  const SERVER_TARGETS = ['urn:schemas-upnp-org:device:MediaServer:1', 'urn:schemas-upnp-org:device:MediaServer:2', 'urn:schemas-upnp-org:service:ContentDirectory:1'];
  const MIME_EXT = { 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/x-dsf': 'dsf', 'audio/x-dff': 'dff', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'application/ogg': 'ogg', 'audio/opus': 'opus' };
  const durSec = s => { const m = /^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d+))?$/.exec(String(s || '').trim()); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number('0.' + m[4]) : 0) : 0; };
  const num = s => { const n = parseInt(s, 10); return Number.isFinite(n) && n > 0 ? n : 0; };
  const txt = (n, name) => { const c = n.children.find(x => x.name === name); return c ? c.text.trim() : ''; };
  const mimeOf = pi => { const p = String(pi || '').split(':'); return p.length >= 3 ? p[2].toLowerCase() : ''; };
  const extOfUrl = u => { const m = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(String(u || '')); return m ? m[1].toLowerCase() : ''; };
  const SKIP_CONTAINER = /photo|video|image|picture/i;
  const SKIP_TITLE = /^(pictures?|photos?|videos?|movies?|ảnh|hình ảnh|phim)$/i;       // MiniDLNA & co. use plain storage folders for these
  const FOLDER_VIEW = /^\[?\s*(browse )?(by )?folders?( view)?\s*\]?$|^\[?\s*thư mục\s*\]?$|^files?$/i, MUSIC_VIEW = /^(music|nhạc|âm nhạc|audio)$/i;   // the server's own "by folder" view of the library
  // Pick the audio resource of an item (first http-get res with an audio mime; else the first http-get one).
  function pickRes(item) {
    const all = item.children.filter(c => c.name === 'res' && /^https?:\/\//i.test(c.text.trim())).map(c => ({ url: c.text.trim(), protocolInfo: c.attrs.protocolInfo || '', mime: mimeOf(c.attrs.protocolInfo), size: num(c.attrs.size), dur: durSec(c.attrs.duration), bitrate: num(c.attrs.bitrate), sr: num(c.attrs.sampleFrequency), bits: num(c.attrs.bitsPerSample), ch: num(c.attrs.nrAudioChannels) }));
    return all.find(r => /^audio\//.test(r.mime) || r.mime === 'application/ogg') || all[0] || null;
  }
  // DIDL-Lite -> {containers, items}. Items are audio items only. Never throws on a single odd element.
  function parseDidl(src) {
    const root = xml.parse(src), out = { containers: [], items: [] };
    for (const n of root.children) {
      try {
        if (n.name === 'container') { const cls = txt(n, 'class'); if (SKIP_CONTAINER.test(cls) || SKIP_TITLE.test(txt(n, 'title')) || /^>>/.test(txt(n, 'title'))) continue; /* ">> Tag View" / ">> Hide Contents" are MinimServer navigation helpers, not music */ out.containers.push({ id: n.attrs.id || '', parentId: n.attrs.parentID || '', title: txt(n, 'title') || '(không tên)', cls, childCount: num(n.attrs.childCount) }); }
        else if (n.name === 'item') { const cls = txt(n, 'class'); if (!/object\.item\.audioItem/.test(cls)) continue; const res = pickRes(n); if (!res) continue;
          out.items.push({ id: n.attrs.id || '', parentId: n.attrs.parentID || '', title: txt(n, 'title') || '(không tên)', artist: txt(n, 'artist') || txt(n, 'creator'), albumArtist: '', album: txt(n, 'album'), genre: txt(n, 'genre'), track: num(txt(n, 'originalTrackNumber')), year: num((txt(n, 'date').match(/\d{4}/) || [])[0]), art: (txt(n, 'albumArtURI') && /^https?:\/\//i.test(txt(n, 'albumArtURI'))) ? txt(n, 'albumArtURI') : '', res }); }
      } catch (e) { /* skip this element */ }
    }
    return out;
  }
  // Browse one page of children. browseCall(objectId, start, count) -> {ok, values:{Result,NumberReturned,TotalMatches}} (see makeBrowse).
  function makeBrowse(service, http, opts = {}) {
    return async (objectId, start, count) => {
      const r = await upnp.call(service, 'Browse', [['ObjectID', objectId], ['BrowseFlag', 'BrowseDirectChildren'], ['Filter', '*'], ['StartingIndex', start], ['RequestedCount', count], ['SortCriteria', '']], { http, timeoutMs: opts.timeoutMs || 20000, retries: 1 });
      if (!r.ok) return { ok: false, error: r.kind === 'fault' ? 'UPnP ' + r.fault.code + ' ' + r.fault.description : r.kind === 'http' ? 'HTTP ' + r.status : String(r.error || r.kind) };
      return { ok: true, didl: r.values.Result || '', returned: num(r.values.NumberReturned), total: num(r.values.TotalMatches) };
    };
  }
  // codec only where the MIME fixes it (a .m4a may be AAC or ALAC, an .ogg Vorbis or Opus: those stay unknown)
  const MIME_CODEC = { 'audio/flac': 'FLAC', 'audio/x-flac': 'FLAC', 'audio/mpeg': 'MP3', 'audio/mp3': 'MP3', 'audio/x-dsf': 'DSD', 'audio/x-dff': 'DSD' };
  const mkTrack = (it, crumbs, src, now) => { const ext = MIME_EXT[it.res.mime] || extOfUrl(it.res.url) || 'bin';
    return { src, path: crumbs.concat(['#' + it.id]).join('/'), name: it.title, size: it.res.size, mtime: now, format: ext, title: it.title, artist: it.artist, album: it.album, genre: it.genre, track: it.track || null, year: it.year || null, durationSec: it.res.dur || null, sampleRate: it.res.sr || null, bits: it.res.bits || null, channels: it.res.ch || null, bitrateKbps: (it.res.size && it.res.dur) ? Math.round(it.res.size * 8 / it.res.dur / 1000) : it.res.bitrate ? Math.round(it.res.bitrate * 8 / 1000) : null, codec: MIME_CODEC[it.res.mime] || '', picture: null, url: it.res.url, art: it.art, mime: it.res.mime }; };
  // Servers expose the same files through several views (Album / Artist / Genre / Folders). Crawling all of them multiplies the work and fills the track cap with duplicates,
  // and the folder structure is what the Folders tab needs. So: use the server's "folders" view when it has one (at the root, or inside its Music node), else crawl everything.
  async function findFolderView(browse, root) {
    const kids = async id => { const r = await browse(id, 0, 100); if (!r.ok) return []; try { return parseDidl(r.didl).containers; } catch (e) { return []; } };
    const top = await kids(root); let f = top.find(c => FOLDER_VIEW.test(c.title)); if (f) return f.id;
    const music = top.find(c => MUSIC_VIEW.test(c.title)); if (music) { const inner = await kids(music.id); f = inner.find(c => FOLDER_VIEW.test(c.title)); if (f) return f.id; }
    return null;
  }
  // Crawl the tree below `root`. Bounded by tracks/containers/time/depth; one failing container is recorded and skipped, never aborts the scan.
  async function crawl({ browse, src, root = '0', limits = {}, shouldCancel = () => false, onProgress = () => {}, now = Date.now, preferFolders = true }) {
    const L = Object.assign({ maxTracks: 9000, maxContainers: 10000, maxMs: 12 * 60000, pageSize: 100, maxDepth: 12 }, limits), t0 = now(), tracks = [], errors = [], seen = new Set(), sum = { containers: 0, items: 0, tracks: 0, errors, cancelled: false, limited: '', ms: 0 };
    const seenUrl = new Set(); sum.duplicates = 0; sum.view = 'all';
    let startId = root; if (preferFolders !== false) { try { const f = await findFolderView(browse, root); if (f) { startId = f; sum.view = 'folders'; } } catch (e) {} }
    const stack = [{ id: startId, crumbs: [], depth: 0 }];
    while (stack.length) {
      if (shouldCancel()) { sum.cancelled = true; break; }
      if (now() - t0 > L.maxMs) { sum.limited = 'time'; break; } if (tracks.length >= L.maxTracks) { sum.limited = 'tracks'; break; } if (sum.containers >= L.maxContainers) { sum.limited = 'containers'; break; }
      const cur = stack.pop(); if (seen.has(cur.id)) continue; seen.add(cur.id); sum.containers++;
      let start = 0, total = Infinity, page = L.pageSize, kids = [];
      while (start < total) {
        if (shouldCancel()) { sum.cancelled = true; break; } if (now() - t0 > L.maxMs) { sum.limited = 'time'; break; }
        let r = await browse(cur.id, start, page); if (!r.ok && page > 20) { page = 20; r = await browse(cur.id, start, page); }   // some servers refuse big pages
        if (!r.ok) { errors.push(cur.crumbs.join('/') + ' (' + cur.id + '): ' + r.error); break; }
        let d; try { d = parseDidl(r.didl); } catch (e) { errors.push(cur.id + ': bad DIDL (' + e.message + ')'); break; }
        for (const it of d.items) { if (tracks.length >= L.maxTracks) { sum.limited = 'tracks'; break; } if (seenUrl.has(it.res.url)) { sum.duplicates++; continue; } seenUrl.add(it.res.url); tracks.push(mkTrack(it, cur.crumbs, src, now())); sum.items++; }
        kids = kids.concat(d.containers); total = r.total || 0; start += r.returned || 0; if (!r.returned) break;
        onProgress({ containers: sum.containers, tracks: tracks.length, current: cur.crumbs.join('/') });
      }
      if (cur.depth < L.maxDepth) for (let i = kids.length - 1; i >= 0; i--) stack.push({ id: kids[i].id, crumbs: cur.crumbs.concat([kids[i].title.replace(/\//g, '∕')]), depth: cur.depth + 1 });   // reversed: pops in server order
    }
    // the folders view turned out empty (odd server): fall back to crawling everything once
    if (sum.view === 'folders' && !tracks.length && !sum.cancelled && preferFolders !== false) return crawl({ browse, src, root, limits, shouldCancel, onProgress, now, preferFolders: false });
    sum.tracks = tracks.length; sum.ms = now() - t0; return { tracks, summary: sum };
  }
  const D = { SERVER_TARGETS, parseDidl, makeBrowse, crawl, durSec, MIME_EXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = D; else (self.G2P = self.G2P || {}).dlna = D;
})();
