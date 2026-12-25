// The 12 screens. Each screen: {el, key(k)->handled, enter(), leave(), dispose()}. They read data through ctx.lib and drive playback only through ctx.player.
(function () {
  const KT = window.KT, h = KT.h, t = k => KT.i18n.t(k);
  const S = KT.screens = {};
  const frame = (title, sub, wide) => { const el = h('div', { class: 'stage' + (wide ? ' wide' : '') }), body = h('div', { class: 'body' }); el.appendChild(h('div', { class: 'title', text: title })); el.appendChild(h('div', { class: 'sub', text: sub || '' })); el.appendChild(body); return { el, body }; };
  const noop = () => {};

  function trackRow(ctx, tr, i, focused, opt) {
    const cur = ctx.player.state.track && ctx.player.state.track.id === tr.id;
    return h('div', { class: 'row' + (focused ? ' f' : '') + (cur ? ' play' : '') },
      h('div', { class: 'n', text: (opt && opt.numbers === 'track') ? String(tr.no) : String(i + 1) }),
      h('div', { class: 'main' }, h('div', { class: 'l' }, tr.fav ? h('span', { class: 'fav', text: '♥' }) : null, tr.title), h('div', { class: 's', text: tr.artist + '  ·  ' + tr.album })),
      h('div', { class: 'r', text: KT.fmtTime(tr.dur) }));
  }
  const playFrom = (ctx, list, i) => { ctx.player.setQueue(list, i); ctx.go('now'); };

  // list of tracks (+ optional button bar). Zones: bar <-> list.
  function trackScreen(ctx, o) {
    const f = frame(o.title, o.sub || (o.tracks.length + ' ' + t('songs'))), self = { el: f.el }; let zone = 'list';
    const bar = h('div', { class: 'bar' }), listEl = h('div', { style: 'position:absolute;left:24px;right:24px;top:' + (o.bar ? 104 : 0) + 'px;bottom:0' });
    let tracks = o.tracks; const buttons = o.bar ? o.bar(self, ctx) : [];
    const grp = KT.Group(bar); buttons.forEach(b => { bar.appendChild(grp.bind(h('div', { class: 'btn' + (b.on ? ' on' : ''), 'data-f': '', text: b.label }), b.fn)); });
    const col = KT.Collection({ pagerHost: f.el, el: listEl, items: tracks, rows: 8, cell: (tr, i, fo) => trackRow(ctx, tr, i, fo, o), open: (tr, i) => (o.onOpen ? o.onOpen(tr, i, self) : playFrom(ctx, tracks, i)), edge: d => { if (d === 'up' && buttons.length) { setZone('bar'); return true; } return false; } });
    function setZone(z) { zone = z; grp.activate(z === 'bar' && self.active); col.activate(z === 'list' && self.active); }
    if (o.bar) f.body.appendChild(bar); f.body.appendChild(listEl);
    self.setTracks = (list, sub) => { tracks = list; col.set(list); if (sub != null) f.el.querySelector('.sub').textContent = sub; };
    self.enter = () => { self.active = true; setZone(o.bar && o.startOnBar ? 'bar' : 'list'); return true; }; self.leave = () => { self.active = false; grp.activate(false); col.activate(false); };
    self.key = k => { if (zone === 'bar') { if (k === 'ok') { grp.ok(); return true; } if (k === 'down') { setZone('list'); return true; } return grp.key(k); } return col.key(k); };
    self.refresh = () => col.render(); return self;
  }
  const allBar = (ctx, list) => self => [{ label: t('playAll'), fn: () => playFrom(ctx, list, 0) }, { label: t('shuffle'), fn: () => { if (!ctx.player.state.shuffle) ctx.player.toggleShuffle(); playFrom(ctx, list, Math.floor(Math.random() * list.length)); } }];
  const byIds = (ctx, ids) => ids.map(id => ctx.lib.byId[id]);

  // ---- Library (all songs) with sort toolbar
  const sortCache = {};
  S.library = ctx => {
    let sort = 'title'; const C = KT.cmp, cmp = { title: (a, b) => C(a.title, b.title), artist: (a, b) => C(a.artist, b.artist) || C(a.title, b.title) };
    const sorted = k => { const c = sortCache[k]; if (c && c.rev === ctx.lib.rev && c.n === ctx.lib.tracks.length) return c.list; const list = ctx.lib.tracks.slice().sort(cmp[k]); sortCache[k] = { rev: ctx.lib.rev, n: ctx.lib.tracks.length, list }; return list; };
    const sc = trackScreen(ctx, { title: t('library'), tracks: sorted('title'), bar: self => [{ label: t('sortTitle'), on: true, fn: () => pick('title') }, { label: t('sortArtist'), fn: () => pick('artist') }], startOnBar: false });
    function pick(k) { sort = k; sc.setTracks(sorted(k)); const bs = sc.el.querySelectorAll('.btn'); bs[0].classList.toggle('on', k === 'title'); bs[1].classList.toggle('on', k === 'artist'); }
    return sc;
  };
  S.favorites = ctx => { const l = ctx.lib.tracks.filter(x => x.fav); return trackScreen(ctx, { title: t('favorites'), tracks: l, bar: allBar(ctx, l) }); };
  S.albumDetail = (ctx, album) => { const l = byIds(ctx, album.tracks); return trackScreen(ctx, { title: album.title, sub: album.artist + '  ·  ' + album.year + '  ·  ' + l.length + ' ' + t('songs'), tracks: l, numbers: 'track', bar: allBar(ctx, l) }); };
  S.listDetail = (ctx, name, ids, listId) => { let l = byIds(ctx, ids).filter(Boolean), editing = false, renamed = false, sc;
    const user = !!(listId && ctx.pm);
    sc = trackScreen(ctx, { title: name, tracks: l, onOpen: (tr, i, self) => { if (editing) { ctx.pm.removeTrack(listId, tr.id); l = l.filter(x => x.id !== tr.id); self.setTracks(l); } else playFrom(ctx, l, i); },
      bar: (l.length || listId) ? (self => (l.length ? allBar(ctx, l)(self) : []).concat(user ? [{ label: t('edit'), fn: () => { editing = !editing; const bs = self.el.querySelectorAll('.btn'); bs[bs.length - 3].classList.toggle('on', editing); } },
        { label: t('rename'), fn: () => ctx.push(S.textEntry(ctx, { title: t('rename'), hint: name, value: name, chars: 'abcdefghijklmnopqrstuvwxyz0123456789-_.,', onDone: v => { if (!v) return t('nameHint'); ctx.pm.rename(listId, v); renamed = true; return null; } })) },
        { label: t('deleteList'), fn: () => { ctx.pm.remove(listId); ctx.pop(); } }] : listId ? [{ label: t('deleteList'), fn: () => { ctx.pm.remove(listId); ctx.pop(); } }] : [])) : null });
    sc.refresh = () => { if (renamed) { renamed = false; ctx.pop(); } }; return sc; };

  // ---- plain list of rows (artists, genres, playlists, settings, folders)
  function rowsScreen(ctx, o) {
    const f = frame(o.title, o.sub || ''), self = { el: f.el }, listEl = h('div', { style: 'position:absolute;left:24px;right:24px;top:0;bottom:0' }); f.body.appendChild(listEl);
    const cur = () => (self.col ? self.col.items : o.items);
    const col = KT.Collection({ pagerHost: f.el, el: listEl, items: o.items, rows: o.rows || 8, cell: (it, i, fo) => { const prev = i > 0 ? cur()[i - 1] : null;
      return h('div', { class: 'row' + (fo ? ' f' : '') + (it.accent ? ' acc' : '') }, o.groups ? h('div', { class: 'g', text: it.grp && (!prev || prev.grp !== it.grp) ? it.grp : '' }) : null, h('div', { class: 'main' }, h('div', { class: 'l', text: it.label }), it.sub ? h('div', { class: 's', text: it.sub }) : null), h('div', { class: 'r' }, it.st ? h('span', { class: 'dot ' + it.st }) : null, it.right || '')); }, open: it => o.open(it, self), edge: () => false });
    self.col = col; self.enter = () => { self.active = true; col.activate(true); return true; }; self.leave = () => { self.active = false; col.activate(false); }; self.key = k => col.key(k); if (o.extra) f.body.appendChild(o.extra);
    return self;
  }
  S.artists = ctx => { const AM = {}; ctx.lib.albums.forEach(x => { AM[x.id] = x; }); return rowsScreen(ctx, { title: t('artists'), sub: ctx.lib.artists.length + '', items: ctx.lib.artists.map(a => ({ label: a.name, sub: a.albums.length + ' album', right: a.albums.reduce((n, id) => n + AM[id].tracks.length, 0) + ' ' + t('songs'), a })), open: it => ctx.push(S.albumsGrid(ctx, it.a.name, it.a.albums.map(id => AM[id]))) }); };
  S.genres = ctx => rowsScreen(ctx, { title: t('genres'), items: ctx.lib.genres.map(g => ({ label: g.name, right: g.ids.length + ' ' + t('songs'), g })), open: it => ctx.push(S.listDetail(ctx, it.g.name, it.g.ids)) });
  S.playlists = ctx => {
    const demo = () => { const fav = ctx.lib.tracks.filter(x => x.fav).map(x => x.id); return [{ label: t('favorites'), right: fav.length + ' ' + t('songs'), name: t('favorites'), ids: fav }].concat(ctx.lib.playlists.map(p => ({ label: p.name, right: p.ids.length + ' ' + t('songs'), name: p.name, ids: p.ids }))); };
    const items = () => { if (!ctx.pm) return demo(); const v = ctx.pm.view(ctx.lib.byId);
      return [{ grp: t('grpSystem'), label: t('favorites'), right: v.favorites.length + ' ' + t('songs'), name: t('favorites'), ids: v.favorites }, { grp: t('grpSystem'), label: t('recent'), right: v.recent.length + ' ' + t('songs'), name: t('recent'), ids: v.recent }]
        .concat(v.playlists.map(p => ({ grp: t('grpMine'), label: p.name, right: p.ids.length + ' ' + t('songs'), name: p.name, ids: p.ids, id: p.id }))).concat([{ grp: t('grpMine'), label: t('newList'), right: '', create: true, accent: true }]); };
    const sc = rowsScreen(ctx, { title: t('playlists'), groups: !!ctx.pm, items: items(), open: it => { if (it.create) { ctx.pm.create('Danh sách ' + (ctx.pm.lists().length + 1)); sc.refresh(); return; } ctx.push(S.listDetail(ctx, it.name, it.ids, it.id)); } });
    sc.refresh = () => sc.col.set(items(), true); return sc; };
  // choose a playlist to add one track to (opened from Now Playing)
  S.pickList = (ctx, track) => { const items = () => ctx.pm.lists().map(p => ({ label: p.name, right: p.ids.length + ' ' + t('songs'), id: p.id })).concat([{ label: t('newList'), create: true }]);
    return rowsScreen(ctx, { title: t('pickList'), sub: track.title, items: items(), open: it => { const id = it.create ? ctx.pm.create('Danh sách ' + (ctx.pm.lists().length + 1)) : it.id; ctx.pm.add(id, [track.id]); ctx.pop(); } }); };
  // Library hub: one rail entry that leads to songs / artists / albums / genres / folders
  S.hub = ctx => { const L = ctx.lib, HUB = [['library', L.tracks.length, 'songs'], ['artists', L.artists.length, ''], ['albums', L.albums.length, ''], ['genres', L.genres.length, ''], ['folders', '', '']];
    return rowsScreen(ctx, { title: t('browse'), items: HUB.map(x => ({ label: t(x[0]), right: x[1] === '' ? '' : x[1] + (x[2] ? ' ' + t(x[2]) : ''), id: x[0] })), open: it => ctx.push(it.id === 'folders' ? S.sources(ctx) : S[it.id](ctx)) }); };
  // ---- Folders: the real folder tree (from track paths), grid or list view, folders first then the tracks inside
  const folderCache = { rev: -1, n: -1, root: null };
  function folderTree(L) {
    if (folderCache.root && folderCache.rev === L.rev && folderCache.n === L.tracks.length) return folderCache.root;
    const mk = name => ({ name, kids: new Map(), tracks: [], count: 0, art: '' }), root = mk('');
    for (const tr of L.tracks) { const segs = String(tr.path || '').split('/').filter(Boolean); if (segs.length && segs[segs.length - 1].charAt(0) === '#') segs.pop(); let n = root, chain = [root];
      for (const sg of segs) { let k = n.kids.get(sg); if (!k) { k = mk(sg); n.kids.set(sg, k); } n = k; chain.push(n); }
      n.tracks.push(tr); chain.forEach(c => { c.count++; if (!c.art && tr.art) c.art = tr.art; }); }
    folderCache.rev = L.rev; folderCache.n = L.tracks.length; folderCache.root = root; return root;
  }
  const subtreeTracks = n => { let out = []; n.kids.forEach(k => { out = out.concat(subtreeTracks(k)); }); return out.concat(n.tracks); };
  let folderView = 'grid'; try { folderView = localStorage.getItem('kutittv.folderview') === 'list' ? 'list' : 'grid'; } catch (e) {}
  // the sources' own logos (files in img/: the OneDrive app icon, the Google Drive icon, a server mark for the NAS)
  const BRAND = { gd: 'img/src-gd.svg', od: 'img/src-od.png', nas: 'img/src-nas.svg' };
  // Root of the folder view: one entry per music source (NAS / Google Drive / OneDrive), each opening its own tree
  S.sources = ctx => { const C = ctx.cloud, od = C && C.od, gd = C && C.gd, L = ctx.lib;
    const items = () => { const a = [{ label: 'NAS', sub: L.tracks.length ? L.tracks.length + ' ' + t('songs') : t('none'), art: BRAND.nas, id: 'nas' }];
      if (gd) a.push({ label: 'Google Drive', art: BRAND.gd, sub: gd.signedIn() ? t('stOk') : gd.configured() ? t('stCfg') : t('notConfigured'), id: 'gd' });
      if (od) { const n = od.accounts().length; a.push({ label: 'OneDrive', art: BRAND.od, sub: n ? n + ' ' + t('accounts') : od.configured() ? t('stNoLogin') : t('notConfigured'), id: 'od' }); }
      return a; };
    const open = it => {
      if (it.id === 'nas') ctx.push(S.folders(ctx));
      else if (it.id === 'gd') { if (gd.mode() === 'oauth' && gd.signedIn()) ctx.push(S.cloudFolder(ctx, 'gd', 'root', 'Google Drive', '')); else if (gd.mode() === 'oauth') ctx.push(S.googleLogin(ctx)); else ctx.push(S.cloud(ctx)); }
      else if (it.id === 'od') { const ac = od.accounts(); if (!od.configured()) ctx.push(S.cloudSetup(ctx, 'onedrive')); else if (!ac.length) ctx.push(S.cloudLogin(ctx)); else if (ac.length === 1) ctx.push(S.cloudFolder(ctx, 'od:' + ac[0].id, '', 'OneDrive  ·  ' + ac[0].name, '')); else ctx.push(S.odAccounts(ctx)); } };
    const f = frame(t('folders'), t('srcSub')), self = { el: f.el }, bar = h('div', { class: 'bar' }), host = h('div', { style: 'position:absolute;left:0;right:0;top:104px;bottom:0' });
    let col = null, zone = 'list', mode = folderView, list = items(); const grp = KT.Group(bar);
    function mount() { host.innerHTML = ''; Array.prototype.forEach.call(f.el.querySelectorAll('.pager'), e => e.parentNode.removeChild(e)); host.style.left = mode === 'list' ? '24px' : '0'; host.style.right = mode === 'list' ? '24px' : '0';
      const o = mode === 'list' ? { rows: 7, cell: (it, i, fo) => h('div', { class: 'row' + (fo ? ' f' : '') }, KT.art('th', it.label, it.label, it.art), h('div', { class: 'main' }, h('div', { class: 'l', text: it.label }), h('div', { class: 's', text: it.sub })), h('div', { class: 'r', text: '>' })) }
        : { cols: 5, rows: 2, cellW: 272, cellH: 360, cell: (it, i, fo) => h('div', { class: 'cell' + (fo ? ' f' : '') }, KT.art('art', it.label, it.label, it.art), h('div', { class: 't', text: it.label }), h('div', { class: 's', text: it.sub })) };
      col = KT.Collection(Object.assign({ pagerHost: f.el, el: host, items: list, open, edge: d => { if (d === 'up') { setZone('bar'); return true; } return false; } }, o)); setZone(zone); }
    function setZone(z) { zone = z; grp.activate(z === 'bar' && self.active); if (col) col.activate(z === 'list' && self.active); }
    function setMode(m) { mode = folderView = m; try { localStorage.setItem('kutittv.folderview', m); } catch (e) {} const bs = bar.querySelectorAll('.btn'); bs[0].classList.toggle('on', m === 'grid'); bs[1].classList.toggle('on', m === 'list'); mount(); }
    [{ label: t('viewGrid'), on: mode === 'grid', fn: () => setMode('grid') }, { label: t('viewList'), on: mode === 'list', fn: () => setMode('list') }, { label: t('recentFolders'), fn: () => ctx.push(S.recentDirs(ctx)) }, { label: t('libMenu'), fn: () => ctx.push(S.hub(ctx)) }].forEach(b => bar.appendChild(grp.bind(h('div', { class: 'btn' + (b.on ? ' on' : ''), 'data-f': '', text: b.label }), b.fn)));
    f.body.appendChild(bar); f.body.appendChild(host); mount();
    self.enter = () => { self.active = true; setZone(zone); return true; }; self.leave = () => { self.active = false; grp.activate(false); if (col) col.activate(false); };
    self.key = k => { if (zone === 'bar') { if (k === 'ok') { grp.ok(); return true; } if (k === 'down') { setZone('list'); return true; } return grp.key(k); } return col ? col.key(k) : false; };
    self.refresh = () => { list = items(); if (col) col.set(list, true); }; return self; };
  S.odAccounts = ctx => { const od = ctx.cloud.od; return rowsScreen(ctx, { title: 'OneDrive', sub: t('srcOd'), items: od.accounts().map(x => ({ label: x.name, right: '>', acc: x })).concat([{ label: t('addOd'), right: '', add: true }]), open: it => { if (it.add) ctx.push(S.cloudLogin(ctx)); else ctx.push(S.cloudFolder(ctx, 'od:' + it.acc.id, '', 'OneDrive  ·  ' + it.acc.name, '')); } }); };
  S.browse = ctx => ctx.settings.libStart === 'hub' ? S.hub(ctx) : S.sources(ctx);
  // recently opened folders (paths), newest first, kept in localStorage
  const RD = 'kutittv.recentdirs.v1';
  const recentDirs = () => { try { const a = JSON.parse(localStorage.getItem(RD) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const pushRecentDir = path => { if (!path.length) return; const k = path.join('/'); const a = [path].concat(recentDirs().filter(x => x.join('/') !== k)).slice(0, 12); try { localStorage.setItem(RD, JSON.stringify(a)); } catch (e) {} };
  const nodeAt = (L, path) => { let n = folderTree(L); for (const sg of path) { n = n.kids.get(sg); if (!n) return null; } return n; };
  S.recentDirs = ctx => { const items = recentDirs().map(pth => ({ pth, n: nodeAt(ctx.lib, pth) })).filter(x => x.n).map(x => ({ label: x.pth[x.pth.length - 1], sub: x.pth.slice(0, -1).join(' / '), right: x.n.count + ' ' + t('songs'), pth: x.pth }));
    return rowsScreen(ctx, { title: t('recentFolders'), sub: items.length + '', items: items.length ? items : [{ label: t('none'), right: '', none: true }], open: it => { if (!it.none) ctx.push(S.folders(ctx, it.pth)); } }); };
  S.folders = (ctx, path) => { path = path || []; const L = ctx.lib; let node = folderTree(L);
    for (const sg of path) { node = node.kids.get(sg) || node; }
    const dirs = Array.from(node.kids.values()).sort((a, b) => KT.cmp(a.name, b.name)).map(n => ({ dir: n })), trs = node.tracks.map(tr => ({ tr })), items = dirs.concat(trs);
    const f = frame(path.length ? path[path.length - 1] : t('folders'), (path.length ? path.slice(0, -1).concat(['']).join('  /  ').replace(/  \/  $/, '  ·  ') : '') + dirs.length + ' ' + t('folders').toLowerCase() + '  ·  ' + trs.length + ' ' + t('songs')), self = { el: f.el }, bar = h('div', { class: 'bar' }), host = h('div', { style: 'position:absolute;left:0;right:0;top:104px;bottom:0' });
    let col = null, zone = 'list', mode = folderView; const grp = KT.Group(bar);
    const open = it => { if (it.dir) { pushRecentDir(path.concat(it.dir.name)); ctx.push(S.folders(ctx, path.concat(it.dir.name))); } else { pushRecentDir(path); playFrom(ctx, node.tracks, node.tracks.indexOf(it.tr)); } };
    const label = it => it.dir ? it.dir.name : it.tr.title, subl = it => it.dir ? it.dir.count + ' ' + t('songs') : it.tr.artist, artUrl = it => it.dir ? it.dir.art : it.tr.art;
    function mount() { host.innerHTML = ''; Array.prototype.forEach.call(f.el.querySelectorAll('.pager'), e => e.parentNode.removeChild(e)); host.style.left = mode === 'list' ? '24px' : '0'; host.style.right = mode === 'list' ? '24px' : '0';
      const o = mode === 'list' ? { rows: 7, cell: (it, i, fo) => h('div', { class: 'row' + (fo ? ' f' : '') }, KT.art('th', label(it), label(it), artUrl(it)), h('div', { class: 'main' }, h('div', { class: 'l', text: label(it) }), h('div', { class: 's', text: subl(it) })), h('div', { class: 'r', text: it.dir ? '>' : '' })) }
        : { cols: 5, rows: 2, cellW: 272, cellH: 360, cell: (it, i, fo) => h('div', { class: 'cell' + (fo ? ' f' : '') }, KT.art('art', label(it), label(it), artUrl(it)), h('div', { class: 't', text: label(it) }), h('div', { class: 's', text: subl(it) })) };
      col = KT.Collection(Object.assign({ pagerHost: f.el, el: host, items, open, edge: d => { if (d === 'up') { setZone('bar'); return true; } return false; } }, o)); setZone(zone); }
    function setZone(z) { zone = z; grp.activate(z === 'bar' && self.active); if (col) col.activate(z === 'list' && self.active); }
    function setMode(m) { mode = folderView = m; try { localStorage.setItem('kutittv.folderview', m); } catch (e) {} const bs = bar.querySelectorAll('.btn'); bs[0].classList.toggle('on', m === 'grid'); bs[1].classList.toggle('on', m === 'list'); mount(); }
    [{ label: t('viewGrid'), on: mode === 'grid', fn: () => setMode('grid') }, { label: t('viewList'), on: mode === 'list', fn: () => setMode('list') }].concat(node.count ? [{ label: t('playAll'), fn: () => { pushRecentDir(path); playFrom(ctx, subtreeTracks(node), 0); } }] : []).concat(path.length ? [] : [{ label: t('recentFolders'), fn: () => ctx.push(S.recentDirs(ctx)) }, { label: t('libMenu'), fn: () => ctx.push(S.hub(ctx)) }]).forEach(b => bar.appendChild(grp.bind(h('div', { class: 'btn' + (b.on ? ' on' : ''), 'data-f': '', text: b.label }), b.fn)));
    f.body.appendChild(bar); f.body.appendChild(host); if (!items.length) host.appendChild(h('div', { class: 'empty', text: t('noMusic') })); else mount();
    self.enter = () => { self.active = true; setZone(items.length ? 'list' : 'bar'); return true; }; self.leave = () => { self.active = false; grp.activate(false); if (col) col.activate(false); };
    self.key = k => { if (zone === 'bar') { if (k === 'ok') { grp.ok(); return true; } if (k === 'down' && items.length) { setZone('list'); return true; } return grp.key(k); } return col ? col.key(k) : false; };
    self.refresh = () => { if (col) col.render(); }; return self; };

  // ---- Albums (artwork grid)
  S.albumsGrid = (ctx, title, albums) => { const f = frame(title, albums.length + ' album'), self = { el: f.el }, host = h('div', { style: 'position:absolute;left:0;right:0;top:0;bottom:0' }); f.body.appendChild(host);
    const col = KT.Collection({ pagerHost: f.el, el: host, items: albums, cols: 5, rows: 2, cellW: 272, cellH: 384, cell: (al, i, fo) => h('div', { class: 'cell' + (fo ? ' f' : '') }, KT.art('art', al.id, al.title, al.art), h('div', { class: 't', text: al.title }), h('div', { class: 's', text: al.artist + '  ·  ' + al.year })), open: al => ctx.push(S.albumDetail(ctx, al)), edge: () => false });
    self.enter = () => { self.active = true; col.activate(true); return true; }; self.leave = () => { self.active = false; col.activate(false); }; self.key = k => col.key(k); return self; };
  S.albums = ctx => S.albumsGrid(ctx, t('albums'), ctx.lib.albums);

  // ---- Queue
  S.queue = ctx => { const P = ctx.player, q = P.state.queue; const f = frame(t('queue'), q.length ? q.length + ' ' + t('songs') : t('empty')), self = { el: f.el }, host = h('div', { style: 'position:absolute;left:24px;right:24px;top:0;bottom:0' }); f.body.appendChild(host);
    const col = KT.Collection({ pagerHost: f.el, el: host, items: q, rows: 8, cell: (tr, i, fo) => trackRow(ctx, tr, i, fo), open: (tr, i) => { P.jump(i); ctx.go('now'); }, edge: () => false }); col.index = Math.max(0, P.state.index); col.render();
    self.enter = () => { self.active = true; col.activate(true); return true; }; self.leave = () => { self.active = false; col.activate(false); }; self.key = k => col.key(k); return self; };

  // ---- Device picker (music server / output renderer), found by SSDP through the JS service
  S.devices = (ctx, kind) => { const hint = k => [{ label: t(k), right: '', none: true }];
    const sc = rowsScreen(ctx, { title: t(kind === 'server' ? 'server' : 'output'), items: hint('searching'), open: it => { if (!it.none) ctx.net.choose(kind, it); } });
    ctx.net.find().then(r => { if (sc.dead) return; const dv = r.devices.filter(d => d.kind === kind).map(d => ({ label: d.name, right: (kind === 'renderer' ? (d.cast ? 'Cast  ·  ' : 'UPnP  ·  ') : '') + d.ip, d }));
      const items = (kind === 'renderer' ? [{ label: t('thisTv'), right: ctx.net.output() === 'TV' ? '●' : '', tv: true }] : []).concat(dv); sc.col.set(items.length ? items : hint(r.ok ? 'noDevice' : 'svcFail'), true); });
    const dz = sc.leave; sc.dispose = () => { sc.dead = true; }; return sc; };

  // ---- Online cover art: review one album at a time. Source and pixel size are always on screen; nothing is applied without a click.
  S.artReview = ctx => { const items = () => { const p = ctx.art.pending(); return p.length ? p.slice(0, 300).map(al => ({ label: al.title, sub: al.artist || '', right: '>', al })) : [{ label: t('artNone'), sub: '', right: '', none: true }]; };
    const sc = rowsScreen(ctx, { title: t('artReview'), sub: t('artPrivacy'), items: items(), open: it => { if (!it.none) ctx.push(S.artPick(ctx, it.al)); } });
    sc.refresh = () => sc.col.set(items(), true); return sc; };
  S.artPick = (ctx, al) => { const f = frame(al.title, (al.artist || '') + '  ·  ' + t('artPrivacy')), self = { el: f.el }, box = h('div', { class: 'artbox' }), prev = h('div', { class: 'artprev' }), info = h('div', { class: 'artinfo' }), bar = h('div', { class: 'bar' }), grp = KT.Group(bar);
    let list = null, i = 0, dead = false, tick = 0; box.appendChild(prev); box.appendChild(info); f.body.appendChild(box); f.body.appendChild(h('div', { class: 'bar', style: 'position:absolute;left:0;bottom:0' }, bar));
    const line = (k, v, cls) => info.appendChild(h('div', { class: 'artline' + (cls ? ' ' + cls : '') }, h('b', { text: k }), h('span', { text: v })));
    const say = txt => { info.innerHTML = ''; info.appendChild(h('div', { class: 's2', text: txt })); prev.style.backgroundImage = 'none'; };
    function show() { const c = list[i], my = ++tick; info.innerHTML = ''; prev.style.backgroundImage = 'none';
      line(t('artSource'), c.source); line(t('artSize'), t('artMeasuring'), 'sz'); line(t('artMatch'), [c.name, c.artist, c.year].filter(Boolean).join('  ·  ')); if (c.match) line(t('artScore'), c.match + '%' + (c.via ? '  ·  ' + t('artVia') + ' ' + c.via : '')); line(t('artHost'), c.url.replace(/^https?:\/\//, '').split('/')[0]); line(t('artIndex'), (i + 1) + ' / ' + list.length);
      const im = new Image(); im.onload = () => { if (dead || my !== tick) return; prev.style.backgroundImage = 'url("' + c.url + '")'; const z = info.querySelector('.sz span'); if (z) z.textContent = im.naturalWidth + ' × ' + im.naturalHeight + ' px'; };
      im.onerror = () => { if (dead || my !== tick) return; list.splice(i, 1); if (!list.length) { say(t('artNoMatch') + ' (' + t('artLoadFail') + ')'); return; } i = i % list.length; show(); }; im.src = c.url; }
    const btn = (label, fn, pri) => bar.appendChild(grp.bind(h('div', { class: 'btn' + (pri ? ' pri' : ''), 'data-f': '', text: label }), fn));
    btn(t('artUse'), () => { if (list && list.length) { ctx.art.accept(al, list[i].url); ctx.pop(); } }, true); btn(t('artOther'), () => { if (list && list.length > 1) { i = (i + 1) % list.length; show(); } else if (list && list.length) { const z = info.querySelector('.sz span'); if (z) z.textContent = t('artNoOther'); } });
    btn(t('artSkip'), () => { ctx.art.skip(al); ctx.pop(); }); btn(t('goBack'), () => ctx.pop());
    say(t('cloudWait')); ctx.art.candidates(al).then(r => { if (dead) return; list = r; if (!r.length) say(r.errors && r.errors.length >= 2 ? t('cloudFail') + ' (' + String(r.errors[0]).slice(0, 40) + ')' : t('artNoMatch')); else show(); }, e => { if (!dead) say(t('cloudFail') + ' (' + String(e && e.message || e).slice(0, 40) + ')'); });
    self.enter = () => { self.active = true; grp.activate(true); return true; }; self.leave = () => { self.active = false; grp.activate(false); }; self.dispose = () => { dead = true; };
    self.key = k => { if (k === 'ok') { grp.ok(); return true; } return grp.key(k); }; return self; };

  // ---- Settings
  S.settings = ctx => { const st = ctx.settings, LANG = { vi: 'Tiếng Việt', en: 'English' };
    const G = k => t(k);
    const items = () => [{ grp: G('grpAppearance'), label: t('language'), right: LANG[st.lang], id: 'lang' }, { grp: G('grpAppearance'), label: t('theme'), right: st.theme === 'glass' ? t('themeGlass') : t('themeMin'), id: 'theme' }, { grp: G('grpAppearance'), label: t('safeMargin'), right: st.margin + '%', id: 'margin' }, { grp: G('grpAppearance'), label: t('pixelShift'), right: st.shift ? t('on') : t('off'), id: 'shift' },
      { grp: G('grpLibrary'), label: t('libStart'), right: st.libStart === 'hub' ? t('libMenu') : t('folders'), id: 'libStart' }, { grp: G('grpLibrary'), label: t('artNet'), right: st.artNet ? t('on') : t('off'), id: 'artNet' }].concat(st.artNet && ctx.art && ctx.art.on() ? [{ grp: G('grpLibrary'), label: t('artReview'), right: ctx.art.pending().length + ' album', id: 'artReview' }] : [])
      .concat(ctx.real ? [{ grp: G('grpLibrary'), label: ctx.scanning() ? t('stopScan') : t('rescan'), right: ctx.status(), id: 'rescan' }] : [])
      .concat(ctx.real ? [{ grp: G('grpAudio'), label: t('output'), right: ctx.net.output(), id: 'output' }] : []).concat(ctx.net && ctx.net.sound && ctx.net.sound() ? [{ grp: G('grpAudio'), label: t('soundOut'), right: ctx.net.sound(), id: 'soundinfo' }] : [])
      .concat([{ grp: G('grpNetwork'), label: t('server'), right: (st.server || '').replace(/^https?:\/\//, '').split('/')[0] || t('notSet'), id: 'server' }, { grp: G('grpNetwork'), label: t('serverUrl'), right: '', id: 'serverUrl' }])
      .concat(ctx.ota.has ? [{ grp: G('grpUpdates'), label: t('update'), right: ctx.ota.text(), id: 'update' }] : [])
      .concat([{ grp: G('grpAbout'), label: 'KutitPlay ' + (window.KT_OTA ? window.KT_OTA.version : '') + (window.KT_OTA && window.KT_OTA.source === 'ota' ? '  ·  OTA' : ''), sub: t('developer') + ' Phan Kim Phụng  ·  github.com/PhungP', right: '', none: true }]);
    const sc = rowsScreen(ctx, { title: t('settings'), groups: true, rows: 9, items: items(), open: it => { if (it.none) return; if (it.id === 'update') { ctx.ota.act(() => { if (!sc.dead) sc.col.set(items(), true); }); return; } if (it.id === 'rescan') { if (ctx.scanning()) ctx.cancelScan(); else ctx.rescan(); setTimeout(() => sc.col.set(items(), true), 50); return; } if (it.id === 'serverUrl') { ctx.push(S.textEntry(ctx, { title: t('serverUrl'), hint: t('urlHint'), value: st.server || 'http://', long: true, chars: 'abcdefghijklmnopqrstuvwxyz0123456789.:/-_?=&%', onDone: v => ctx.net.setServerUrl(v) })); return; } if (it.id === 'server') { ctx.push(S.devices(ctx, 'server')); return; } if (it.id === 'output') { ctx.push(S.devices(ctx, 'renderer')); return; } if (it.id === 'artReview') { ctx.push(S.artReview(ctx)); return; } ctx.change(it.id); sc.col.set(items(), true); } }); return sc; };

  // ---- Home
  S.home = ctx => { const L = ctx.lib, P = ctx.player, hi = L.tracks.filter(x => (x.bits || 0) >= 24 || (x.sr || 0) > 48000).length;
    const f = frame(t('home'), ''), self = { el: f.el }; f.el.classList.add('nohead');
    const root = h('div', { class: 'home' }), g = KT.Group(root); f.body.appendChild(root);
    const tr = P.state.track || L.tracks[0], txt = h('div', { class: 'htxt' }); root.appendChild(txt);
    const favIds = ctx.pm ? ctx.pm.view(L.byId).favorites : [], rd = recentDirs().map(pth => ({ pth, n: nodeAt(L, pth) })).filter(x => x.n).slice(0, 8);
    if (!tr) { txt.classList.add('none'); txt.appendChild(h('div', { class: 'k', text: ctx.status ? ctx.status() : '' })); txt.appendChild(h('div', { class: 'h', text: t('noMusic') })); txt.appendChild(h('div', { class: 'al', text: t('noMusicHint') })); const ac = h('div', { class: 'acts' }); ac.appendChild(g.bind(h('div', { class: 'btn pri', 'data-f': '', text: t('settings') }), () => ctx.go('settings'))); txt.appendChild(ac); }
    else {
      root.appendChild(KT.art('art hcov', tr.albumId || 'x', tr.album || tr.title, tr.art));
      txt.appendChild(h('div', { class: 'k', text: P.state.playing ? t('now') : t('resume') })); txt.appendChild(h('div', { class: 'h', text: tr.title })); txt.appendChild(h('div', { class: 'a', text: tr.artist }));
      const al = [tr.album, tr.year || ''].filter(Boolean).join('  ·  '); if (al) txt.appendChild(h('div', { class: 'al', text: al }));
      const chips = h('div', { class: 'chips' }); KT.fmtChips(tr).forEach(c => chips.appendChild(h('span', { class: 'chip' + (c.hi ? ' hi' : ''), text: c.text }))); txt.appendChild(chips);
      const ac = h('div', { class: 'acts' }); ac.appendChild(g.bind(h('div', { class: 'btn pri', 'data-f': '', text: P.state.track ? t('now') : t('play') }), () => { if (!P.state.track) P.setQueue([tr], 0); ctx.go('now'); }));
      if (favIds.length) ac.appendChild(g.bind(h('div', { class: 'btn', 'data-f': '', text: t('favorites') + '  ' + favIds.length }), () => ctx.push(S.listDetail(ctx, t('favorites'), favIds))));
      if (rd.length) ac.appendChild(g.bind(h('div', { class: 'btn', 'data-f': '', text: t('recentFolders') }), () => ctx.push(S.recentDirs(ctx))));
      txt.appendChild(ac); }
    // one row only: recently played albums, else suggestions (art first, any album to fill) so the page is never empty
    const seen = {}, ra = []; (ctx.pm ? ctx.pm.recentIds() : []).forEach(id => { const tk = L.byId[id]; if (tk && !seen[tk.albumId]) { seen[tk.albumId] = 1; const al = L.albums.find(a => a.id === tk.albumId); if (al) ra.push(al); } });
    const sugg = ra.length ? [] : L.albums.filter(a => a.art).concat(L.albums.filter(a => !a.art)).slice(0, 6), list = (ra.length ? ra : sugg).slice(0, 6);
    if (tr && list.length) { const rowh = h('div', { class: 'rowh' }); rowh.appendChild(h('div', { class: 'h2', text: ra.length ? t('recent') : t('suggest') })); const row = h('div', { class: 'tiles' }); rowh.appendChild(row); root.appendChild(rowh);
      list.forEach(x => row.appendChild(g.bind(h('div', { class: 'tile', 'data-f': '' }, KT.art('art', x.id, x.title, x.art), h('div', { class: 't', text: x.title })), () => ctx.push(S.albumDetail(ctx, x))))); }
    if (L.tracks.length) root.appendChild(h('div', { class: 'hstat', text: [L.tracks.length + ' ' + t('songs'), L.albums.length + ' album', L.artists.length + ' ' + t('artists').toLowerCase(), hi ? hi + ' Hi-Res' : ''].filter(Boolean).join('   ·   ') }));
    self.enter = () => { self.active = true; return g.activate(true); }; self.leave = () => { self.active = false; g.activate(false); }; self.key = k => k === 'ok' ? (g.ok(), true) : g.key(k); return self; };

  // ---- Cloud (OneDrive / Google Drive)
  S.cloud = ctx => { const C = ctx.cloud;
    const items = () => { const od = C.od, gd = C.gd, I = C.info || {}, a = [{ grp: t('grpSetup'), label: t('setupOd'), right: 'QR', id: 'setup-od', accent: true }, { grp: t('grpSetup'), label: t('setupGg'), right: 'QR', id: 'setup-gg' }];
      if (!od.configured()) a.push({ grp: t('grpSources'), label: 'OneDrive', right: t('notConfigured'), id: 'od-setup' });
      else { od.accounts().forEach(x => a.push({ grp: t('grpSources'), label: 'OneDrive  ·  ' + x.name, right: t('stOk'), st: 'on', id: 'od', acc: x }));
        a.push({ grp: t('grpSources'), label: t('addOd'), right: od.accounts().length ? '' : t('stNoLogin'), st: od.accounts().length ? '' : 'warn', id: 'od-add' });
        od.accounts().forEach(x => a.push({ grp: t('grpSources'), label: t('signOut') + ' OneDrive  ·  ' + x.name, right: '', id: 'od-out', acc: x })); }
      if (gd.mode() === 'oauth') a.push(gd.signedIn() ? { grp: t('grpSources'), label: 'Google Drive', right: t('stOk'), st: 'on', id: 'gd-root' } : { grp: t('grpSources'), label: 'Google Drive', right: t('stNoLogin'), st: 'warn', id: 'gd-login' });
      else if (gd.configured()) gd.roots().forEach(r => a.push({ grp: t('grpSources'), label: 'Google Drive  ·  ' + (r.name || r.id), right: t('stCfg'), st: 'warn', id: 'gd', root: r })); else a.push({ grp: t('grpSources'), label: 'Google Drive', right: I.gKey ? t('gdNoFolder') : t('notConfigured'), st: I.gKey ? 'err' : '', id: 'gd-none' });
      if (gd.signedIn()) a.push({ grp: t('grpSources'), label: t('signOut') + ' Google Drive', right: '', id: 'gd-out' });
      return a; };
    const sc = rowsScreen(ctx, { title: t('cloud'), sub: t('cloudSub'), groups: true, items: items(), open: it => { const od = C.od;
      if (it.id === 'setup-od' || it.id === 'od-setup') ctx.push(S.cloudSetup(ctx, 'onedrive'));
      else if (it.id === 'setup-gg' || it.id === 'gd-none') ctx.push(S.cloudSetup(ctx, 'google'));
      else if (it.id === 'od') ctx.push(S.cloudFolder(ctx, 'od:' + it.acc.id, '', 'OneDrive  ·  ' + it.acc.name, ''));
      else if (it.id === 'od-add') ctx.push(S.cloudLogin(ctx));
      else if (it.id === 'od-out') { od.signOut(it.acc.id); sc.col.set(items(), true); }
      else if (it.id === 'gd-login') ctx.push(S.googleLogin(ctx));
      else if (it.id === 'gd-root') ctx.push(S.cloudFolder(ctx, 'gd', 'root', 'Google Drive', ''));
      else if (it.id === 'gd-out') { C.gd.signOut(); if (ctx.gdProxy) ctx.gdProxy.reset(); sc.col.set(items(), true); }
      else if (it.id === 'gd') ctx.push(S.cloudFolder(ctx, 'gd', it.root.id, it.root.name || 'Google Drive', it.root.name || ''));
    } });
    sc.refresh = () => sc.col.set(items(), true); return sc; };
  S.cloudSetup = (ctx, kind) => { const f = frame(kind === 'google' ? t('setupGg') : t('setupOd'), kind === 'google' ? t('ggSub') : t('odSub')), self = { el: f.el }, box = h('div', { class: 'cloudbox setupbox' }); f.body.appendChild(box); let sub = null, dead = false; const gb = KT.Group(f.body), cancel = () => { dead = true; if (sub) sub.cancel(); ctx.pop(); }; f.body.appendChild(h('div', { class: 'bar', style: 'position:absolute;left:0;bottom:0' }, gb.bind(h('div', { class: 'btn pri', 'data-f': '', text: t('goBack') }), cancel)));
    const say = txt => { box.innerHTML = ''; box.appendChild(h('div', { class: 's2', text: txt })); };
    const show = d => { box.innerHTML = ''; const qr = h('div', { class: 'qr' }), side = h('div', { class: 'qrside' });
      try { KT.QR.draw(qr, KT.QR.encode(d.url, 'M'), 9); } catch (e) { qr.textContent = ''; }
      side.appendChild(h('div', { class: 's2', text: t('setupStep1') })); side.appendChild(h('div', { class: 's2', text: t('setupStep2') })); side.appendChild(h('div', { class: 'urlline', text: d.url.replace(/^http:\/\//, '') })); side.appendChild(h('div', { class: 's2 dim', text: t('setupNote') }));
      box.appendChild(qr); box.appendChild(side); };
    say(t('cloudWait'));
    if (!ctx.setupOpen) say(t('cloudFail')); else sub = ctx.setupOpen(m => { if (dead) return; if (!m.returnValue) return say(t('cloudFail') + ' (' + String(m.error || '').slice(0, 50) + ')');
      if (m.event === 'ready') show(m); else if (m.event === 'saved') { ctx.cloudApply(m.cfg || {}, kind); dead = true; if (sub) sub.cancel(); say(t('setupDone')); const gd = ctx.cloud.gd, I = ctx.cloud.info || {}, lines = [t('setupDone')], show2 = () => { box.innerHTML = ''; lines.forEach(l => box.appendChild(h('div', { class: 's2', text: l }))); }; let wait = 2200;
        if (kind === 'onedrive') { lines.push('OneDrive: ' + t('addOd')); show2(); wait = 2500; }
        else if (I.gOauth) { lines.push('Google Drive: ' + t('gdNeedLogin')); show2(); wait = 4000; }
        else if (I.gKey && !I.gValid) { lines.push('Google Drive: ' + t('gdNoFolder')); show2(); wait = 6000; }
        else if (!I.gKey && I.gLinks) { lines.push('Google Drive: ' + t('gdNoKey')); show2(); wait = 6000; }
        else if (gd.configured()) { lines.push('Google Drive: ' + t('cloudWait')); show2(); wait = 8000; const r0 = gd.roots()[0]; gd.list(r0.id, r0.name, r0.name).then(r => { lines[1] = 'Google Drive: ' + t('stOk') + ' — ' + r.folders.length + ' ' + t('folders').toLowerCase() + ', ' + r.files.length + ' ' + t('songs'); show2(); }, e => { const x = String(e && e.message || e); lines[1] = 'Google Drive: ' + (/ 400$/.test(x) ? t('badKey') : / 403$/.test(x) ? t('noAccess') + ' — ' + t('noAccessHint') : / 404$/.test(x) ? t('noFolder') + ' — ' + t('noFolderHint') : t('cloudFail') + ' (' + x.slice(0, 40) + ')'); show2(); }); }
        setTimeout(() => { ctx.pop(); }, wait); } }, kind);
    if (!sub && ctx.setupOpen) say(t('cloudFail'));
    self.enter = () => { self.active = true; return gb.activate(true); }; self.leave = () => { self.active = false; gb.activate(false); }; self.key = k => { if (k === 'back') { dead = true; if (sub) sub.cancel(); return false; } if (k === 'ok') { gb.ok(); } return true; }; self.dispose = () => { dead = true; if (sub) sub.cancel(); }; return self; };
  S.googleLogin = ctx => { const f = frame('Google Drive', t('gLoginSub')), self = { el: f.el }, box = h('div', { class: 'cloudbox setupbox' }); f.body.appendChild(box); let sub = null, dead = false;
    const gb = KT.Group(f.body), end = () => { dead = true; if (sub) sub.cancel(); }; f.body.appendChild(h('div', { class: 'bar', style: 'position:absolute;left:0;bottom:0' }, gb.bind(h('div', { class: 'btn pri', 'data-f': '', text: t('goBack') }), () => { end(); ctx.pop(); })));
    const say = (...l) => { box.innerHTML = ''; box.classList.remove('setupbox'); l.forEach(x => box.appendChild(h('div', { class: 's2', text: x }))); };
    const show = d => { box.innerHTML = ''; box.classList.add('setupbox'); const qr = h('div', { class: 'qr' }), side = h('div', { class: 'qrside' }); try { KT.QR.draw(qr, KT.QR.encode(d.url, 'M'), 9); } catch (e) { /* ignore */ }
      side.appendChild(h('div', { class: 's2', text: '1. ' + t('gStep1') })); side.appendChild(h('div', { class: 's2', text: '2. ' + t('gStep2') })); side.appendChild(h('div', { class: 'urlline', text: d.url.replace(/^http:\/\//, '') })); side.appendChild(h('div', { class: 's2 dim', text: t('setupNote') })); box.appendChild(qr); box.appendChild(side); };
    say(t('cloudWait'));
    sub = ctx.googleOpen ? ctx.googleOpen(m => { if (dead) return; if (!m.returnValue) return say(t('cloudFail') + ' (' + String(m.error || '').slice(0, 50) + ')');
      if (m.event === 'ready') show(m); else if (m.event === 'tokens') { end(); const gd = ctx.cloud.gd; gd.setTokens(m.tokens); if (ctx.gdProxy) ctx.gdProxy.reset(); say(t('setupDone'), 'Google Drive: ' + t('cloudWait'));
        gd.list('root', 'Google Drive', '').then(r => { say(t('setupDone'), 'Google Drive: ' + t('stOk') + ' — ' + r.folders.length + ' ' + t('folders').toLowerCase() + ', ' + r.files.length + ' ' + t('songs')); setTimeout(() => ctx.pop(), 2500); },
          e => { const x = String(e && e.message || e); say('Google Drive: ' + (/ 403$/.test(x) ? t('noAccess') + ' — ' + t('driveApiHint') : t('cloudFail') + ' (' + x.slice(0, 40) + ')')); setTimeout(() => ctx.pop(), 7000); }); } }) : null;
    if (!sub) say(t('cloudFail'));
    self.enter = () => { self.active = true; return gb.activate(true); }; self.leave = () => { self.active = false; gb.activate(false); }; self.key = k => { if (k === 'back') { end(); return false; } if (k === 'ok') gb.ok(); return true; }; self.dispose = end; return self; };
  S.cloudLogin = ctx => { const od = ctx.cloud.od, f = frame('OneDrive', t('signIn')), self = { el: f.el }, ctl = { cancelled: false }, gb = KT.Group(f.body);
    const box = h('div', { class: 'cloudbox' }, h('div', { class: 's2', text: t('cloudWait') })); f.body.appendChild(box); f.body.appendChild(h('div', { class: 'bar', style: 'position:absolute;left:0;bottom:0' }, gb.bind(h('div', { class: 'btn pri', 'data-f': '', text: t('goBack') }), () => { ctl.cancelled = true; ctx.pop(); })));
    od.begin().then(d => { if (ctl.cancelled) return; box.innerHTML = ''; const left = h('div', { class: 'qrside' }), qr = h('div', { class: 'qr' }); try { KT.QR.draw(qr, KT.QR.encode(d.url, 'M'), 8); } catch (e) { /* ignore */ }
      left.appendChild(h('div', { class: 's2', text: t('cloudStep1') })); left.appendChild(h('div', { class: 'big', text: d.url.replace(/^https?:\/\//, '') })); left.appendChild(h('div', { class: 's2', text: t('cloudStep2') })); left.appendChild(h('div', { class: 'code', text: d.userCode })); left.appendChild(h('div', { class: 's2', text: t('cloudStep3') })); box.classList.add('setupbox'); box.appendChild(qr); box.appendChild(left);
      od.poll(d, ctl).then(ok => { if (ctl.cancelled) return; if (ok) { ctl.cancelled = true; ctx.pop(); const ac = od.accounts().filter(x => x.id === ok)[0]; ctx.push(S.cloudFolder(ctx, 'od:' + ok, '', 'OneDrive  ·  ' + (ac ? ac.name : ''), '')); } else { box.innerHTML = ''; box.appendChild(h('div', { class: 's2', text: t('cloudFail') })); } }); },
      e => { if (!ctl.cancelled) { box.innerHTML = ''; box.appendChild(h('div', { class: 's2', text: t('cloudFail') + ' (' + String(e && e.message || e).slice(0, 60) + ')' })); } });
    self.enter = () => { self.active = true; return gb.activate(true); }; self.leave = () => { self.active = false; gb.activate(false); }; self.key = k => { if (k === 'back') { ctl.cancelled = true; return false; } if (k === 'ok') { gb.ok(); } return true; }; self.dispose = () => { ctl.cancelled = true; }; return self; };
  // cloud folder: same grid / list view as the NAS folders, with cover art per folder (looked up lazily, a few at a time)
  const coverCache = {};
  S.cloudFolder = (ctx, prov, id, name, path) => { const isOd = prov.indexOf('od:') === 0, src = isOd ? ctx.cloud.od.account(prov.slice(3)) : ctx.cloud[prov], atTop = !path, state = { dead: false };
    const myRoot = isOd ? src.root() : null; if (isOd && atTop && myRoot) { id = myRoot.id; path = myRoot.name; }   // a music folder was chosen for this account: stay inside it
    const f = frame(name, path || (isOd ? 'OneDrive' : 'Google Drive')), self = { el: f.el }, bar = h('div', { class: 'bar' }), host = h('div', { style: 'position:absolute;left:0;right:0;top:104px;bottom:0' });
    let col = null, zone = 'bar', mode = folderView, items = [], files = []; const grp = KT.Group(bar), subEl = () => f.el.querySelector('.sub');
    const label = it => it.dir ? it.dir.name : it.tr.title, subl = it => it.dir ? (it.dir.shared ? t('sharedTag') : '') : (it.tr.artist || ''), artUrl = it => it.dir ? it.dir.art : it.tr.art;
    const play = i => { const go = () => playFrom(ctx, files, i);
      if (prov === 'gd' && src.mode && src.mode() === 'oauth') { const tk = files[i];
        src.token().then(() => Promise.all([ctx.gdProxy ? ctx.gdProxy.ensure() : false, src.check(tk.ref)]).then(a => a[1]), () => null).then(r => { if (state.dead) return; if (!r) { ctx.pop(); return; } if (r.ok) { go(); return; }
          const why = /cannotDownload|downloadRestricted|forbidden/i.test(r.reason) || r.status === 403 ? t('gdNoDownload') : r.status === 404 ? t('gdNotFound') : r.status === 401 ? t('authErr') : t('cloudFail'); subEl().textContent = why + '  (HTTP ' + r.status + (r.reason ? ' · ' + String(r.reason).slice(0, 40) : '') + ')'; }, () => { if (!state.dead) subEl().textContent = t('cloudFail'); }); }
      else go(); };
    const open = it => { if (it.none) return; if (it.dir) ctx.push(S.cloudFolder(ctx, prov, it.dir.id, it.dir.name, (path ? path + ' / ' : '') + it.dir.name)); else play(files.indexOf(it.tr)); };
    function mount() { host.innerHTML = ''; Array.prototype.forEach.call(f.el.querySelectorAll('.pager'), e => e.parentNode.removeChild(e)); host.style.left = mode === 'list' ? '24px' : '0'; host.style.right = mode === 'list' ? '24px' : '0';
      if (items.length === 1 && items[0].none) { host.appendChild(h('div', { class: 'empty', text: items[0].label + (items[0].sub ? '  ·  ' + items[0].sub : '') })); col = null; return; }
      const o = mode === 'list' ? { rows: 7, cell: (it, i, fo) => h('div', { class: 'row' + (fo ? ' f' : '') }, KT.art('th', label(it), label(it), artUrl(it)), h('div', { class: 'main' }, h('div', { class: 'l', text: label(it) }), h('div', { class: 's', text: subl(it) })), h('div', { class: 'r', text: it.dir ? '>' : '' })) }
        : { cols: 5, rows: 2, cellW: 272, cellH: 360, cell: (it, i, fo) => h('div', { class: 'cell' + (fo ? ' f' : '') }, KT.art('art', label(it), label(it), artUrl(it)), h('div', { class: 't', text: label(it) }), h('div', { class: 's', text: subl(it) })) };
      col = KT.Collection(Object.assign({ pagerHost: f.el, el: host, items, open, edge: d => { if (d === 'up') { setZone('bar'); return true; } return false; } }, o)); setZone(zone); }
    function setZone(z) { zone = z; grp.activate(z === 'bar' && self.active); if (col) col.activate(z === 'list' && self.active); }
    function setMode(m) { mode = folderView = m; try { localStorage.setItem('kutittv.folderview', m); } catch (e) {} const bs = bar.querySelectorAll('.btn'); bs[0].classList.toggle('on', m === 'grid'); bs[1].classList.toggle('on', m === 'list'); mount(); }
    const btns = [{ label: t('viewGrid'), on: mode === 'grid', fn: () => setMode('grid') }, { label: t('viewList'), on: mode === 'list', fn: () => setMode('list') }];
    let playBtn = null, rootBtn = null;
    btns.forEach(b => bar.appendChild(grp.bind(h('div', { class: 'btn' + (b.on ? ' on' : ''), 'data-f': '', text: b.label }), b.fn)));
    if (isOd && atTop && myRoot) rootBtn = { label: t('odChangeRoot'), fn: () => { src.setRoot(null); ctx.pop(); ctx.push(S.cloudFolder(ctx, prov, '', name, '')); } };
    else if (isOd && id) rootBtn = { label: t('odSetRoot'), fn: () => { src.setRoot({ id, name: path ? path.split(' / ').pop() : name }); const el = bar.querySelector('.rootbtn'); if (el) el.textContent = t('odRootSet'); } };
    if (rootBtn) { const el = h('div', { class: 'btn rootbtn', 'data-f': '', text: rootBtn.label }); bar.appendChild(grp.bind(el, rootBtn.fn)); }
    f.body.appendChild(bar); f.body.appendChild(host);
    self.enter = () => { self.active = true; setZone(col ? zone : 'bar'); return true; }; self.leave = () => { self.active = false; grp.activate(false); if (col) col.activate(false); };
    self.key = k => { if (zone === 'bar' || !col) { if (k === 'ok') { grp.ok(); return true; } if (k === 'down' && col) { setZone('list'); return true; } return grp.key(k); } return col.key(k); };
    self.refresh = () => { if (col) col.render(); }; self.dispose = () => { state.dead = true; };
    items = [{ none: true, label: t('scanning') + '…' }]; mount();
    const fetchCovers = dirs => { const todo = dirs.slice(0, 40), ck = d => prov + '|' + d.id; let dirty = false, timer = null, next = 0;
      const flush = () => { timer = null; if (!state.dead && col && dirty) { dirty = false; col.set(items, true); } };
      const worker = async () => { while (next < todo.length && !state.dead) { const d = todo[next++], key = ck(d); if (coverCache[key] === undefined) { try { coverCache[key] = await src.cover(d.id); } catch (e) { coverCache[key] = ''; } } if (coverCache[key]) { d.art = coverCache[key]; dirty = true; if (!timer) timer = setTimeout(flush, 500); } } };
      for (let i = 0; i < 3; i++) worker(); };
    const SH = isOd ? KT.Cloud.SHARED_OD : KT.Cloud.SHARED_GD, inShared = id === SH, canShared = atTop && ((prov === 'gd' && src.mode && src.mode() === 'oauth' && (id === 'root' || !id)) || (isOd && !id));
    const sharedP = canShared ? src.list(SH, name, '').catch(() => null) : null; let curDirs = [], lastSub = '';
    src.list(id, name, path || name).then(r => { if (state.dead) return; files = r.files; const dirs = r.folders.sort((a, b) => KT.cmp(a.name, b.name)); curDirs = dirs;
      dirs.forEach(d => { const c = coverCache[prov + '|' + d.id]; if (c) d.art = c; });
      items = dirs.map(d => ({ dir: d })).concat(files.map(tr => ({ tr })));
      if (files.length && !playBtn) { playBtn = true; bar.insertBefore(grp.bind(h('div', { class: 'btn', 'data-f': '', text: t('playAll') + ' (' + files.length + ')' }), () => play(0)), bar.children[2] || null); }
      const sk = r.skipped || {}, hint = (sk.unsupported ? '  ·  ' + sk.unsupported + ' ' + t('skipFiles') + (sk.exts && sk.exts.length ? ' (.' + sk.exts.join(', .') + ')' : '') : '') + (sk.nolink ? '  ·  ' + sk.nolink + ' ' + t('skipNoLink') : '');
      if (!items.length) items = [{ none: true, label: t('none'), sub: inShared && isOd ? t('sharedEmptyOd') : hint.replace(/^  ·  /, '') }]; subEl().textContent = lastSub = (path || '') + (path ? '  ·  ' : '') + dirs.length + ' ' + t('folders').toLowerCase() + '  ·  ' + files.length + ' ' + t('songs') + hint;
      if (files.length && !r.cover) { const ck = prov + '|' + id; Promise.resolve(coverCache[ck] !== undefined ? coverCache[ck] : src.cover(id).catch(() => '')).then(u => { coverCache[ck] = u || ''; if (u && !state.dead) { files.forEach(x => { x.art = u; }); if (col) col.set(items, true); } }); }
      zone = 'list'; mount(); if (self.active) setZone('list'); fetchCovers(dirs);
      // folders / songs other people shared with you sit in the same root list, tagged "shared"
      if (sharedP) sharedP.then(sr => { if (state.dead) return;
        if (!sr) { if (isOd && src.canShared && !src.canShared()) subEl().textContent = lastSub + '  ·  ' + t('sharedNeedLoginShort'); return; }
        const fresh = []; sr.folders.forEach(d => { if (!curDirs.some(x => x.id === d.id) && !fresh.some(x => x.id === d.id)) fresh.push(Object.assign(d, { shared: true })); }); const newFiles = sr.files.filter(f => !files.some(x => x.id === f.id));
        if (!fresh.length && !newFiles.length) return; curDirs = curDirs.concat(fresh).sort((a, b) => KT.cmp(a.name, b.name)); files = files.concat(newFiles); items = curDirs.map(d => ({ dir: d })).concat(files.map(tr => ({ tr })));
        if (files.length && !playBtn) { playBtn = true; bar.insertBefore(grp.bind(h('div', { class: 'btn', 'data-f': '', text: t('playAll') + ' (' + files.length + ')' }), () => play(0)), bar.children[2] || null); }
        subEl().textContent = (path || '') + (path ? '  ·  ' : '') + curDirs.length + ' ' + t('folders').toLowerCase() + '  ·  ' + files.length + ' ' + t('songs'); if (col) col.set(items, true); else mount(); fetchCovers(fresh); }); },
      e => { if (state.dead) return; if (String(e && e.message) === 'signin') { ctx.pop(); return; } const m = String(e && e.message || e);
        if (inShared && isOd && src.canShared && !src.canShared()) { items = [{ none: true, label: t('sharedNeedLogin') }]; mount(); return; }
        items = [/ 400$/.test(m) ? { none: true, label: t('badKey'), sub: t('badKeyHint') } : / 403$/.test(m) ? { none: true, label: t('noAccess'), sub: t('noAccessHint') } : / 404$/.test(m) ? { none: true, label: t('noFolder'), sub: t('noFolderHint') } : / 401$/.test(m) ? { none: true, label: t('authErr') } : { none: true, label: t('cloudFail') + ' (' + m.slice(0, 40) + ')' }]; mount(); });
    return self; };

  // ---- Search
  S.search = ctx => { const f = frame(t('search'), ''), self = { el: f.el }; let q = '', zone = 'kb';
    const idx = ctx.searchIndex, kb = h('div', { class: 'kb' }), box = h('div', { class: 'qbox ph', text: t('typeToSearch') }), keys = h('div', { class: 'keys' }), g = KT.Group(kb);
    kb.appendChild(box); kb.appendChild(keys); 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').forEach(ch => keys.appendChild(g.bind(h('div', { class: 'key', 'data-f': '', text: ch }), () => type(q + ch))));
    keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('space') }), () => type(q + ' '))); keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('back') }), () => type(q.slice(0, -1)))); keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('clear') }), () => type('')));
    const resEl = h('div', { class: 'res' }), colHost = h('div', { style: 'position:absolute;left:0;right:0;top:0;bottom:0' }); let results = [];
    resEl.appendChild(colHost); f.body.appendChild(kb);
    const col2 = KT.Collection({ pagerHost: f.el, el: colHost, items: [], rows: 8, cell: (tr, i, fo) => trackRow(ctx, tr, i, fo), open: (tr, i) => playFrom(ctx, results, i), edge: d => { if (d === 'left') { setZone('kb'); return true; } return false; } });
    f.body.appendChild(resEl);
    function type(s) { q = s; box.textContent = q || t('typeToSearch'); box.classList.toggle('ph', !q); results = q ? KT.search.query(idx, q, 200).map(i => ctx.lib.tracks[i]) : []; col2.set(results); f.el.querySelector('.sub').textContent = q ? (results.length ? results.length + ' ' + t('songs') : t('noResult')) : ''; }
    function setZone(z) { zone = z; g.activate(z === 'kb' && self.active, '.key'); col2.activate(z === 'res' && self.active); }
    self.enter = () => { self.active = true; setZone('kb'); return true; }; self.leave = () => { self.active = false; g.activate(false); col2.activate(false); };
    self.key = k => { if (zone === 'kb') { if (k === 'ok') { g.ok(); return true; } if (g.key(k)) return true; if (k === 'right' && results.length) { setZone('res'); return true; } return false; } return col2.key(k); }; return self; };

  // ---- Text entry with an on-screen keyboard (remote only). o: {title, hint, value, chars, onDone(value) -> null | error string | Promise of those, long}
  S.textEntry = (ctx, o) => { const f = frame(o.title, o.hint || ''), self = { el: f.el }; let v = o.value || '', busy = false;
    const kb = h('div', { class: 'kb', style: o.long ? 'width:1100px' : '' }), box = h('div', { class: 'qbox' + (o.long ? ' long' : ''), style: o.long ? 'width:1100px' : '' }), keys = h('div', { class: 'keys', style: o.long ? 'width:1100px' : '' }), err = h('div', { class: 'terr' }), g = KT.Group(kb);
    kb.appendChild(box); kb.appendChild(keys); kb.appendChild(err); f.body.appendChild(kb);
    const paint = () => { box.textContent = v + '▏'; }, set = s => { v = s; err.textContent = ''; paint(); };
    (o.chars || 'abcdefghijklmnopqrstuvwxyz0123456789').split('').forEach(ch => keys.appendChild(g.bind(h('div', { class: 'key', 'data-f': '', text: ch }), () => set(v + ch))));
    keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('space') }), () => set(v + ' '))); keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('back') }), () => set(v.slice(0, -1)))); keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('clear') }), () => set('')));
    keys.appendChild(g.bind(h('div', { class: 'key w', 'data-f': '', text: t('done') }), async () => { if (busy) return; busy = true; err.textContent = t('checking'); let r; try { r = await o.onDone(v.trim()); } catch (e) { r = String(e && e.message || e); } busy = false; if (r) err.textContent = r; else { err.textContent = ''; ctx.pop(); } }));
    paint(); self.enter = () => { self.active = true; return g.activate(true, '.key'); }; self.leave = () => { self.active = false; g.activate(false); };
    self.key = k => { if (k === 'ok') { g.ok(); return true; } return g.key(k); }; return self; };

  // ---- Now Playing
  S.now = ctx => { const P = ctx.player, st = P.state, self = { el: h('div', { class: 'stage wide' }), wide: true }, root = h('div', { class: 'np' }); self.el.appendChild(root);
    const cover = KT.art('cover', 'none', '♪'), t1 = h('div', { class: 't1' }), t2 = h('div', { class: 't2' }), t3 = h('div', { class: 't3' }), chips = h('div', { class: 'chips npchips' }), stat = h('div', { class: 'npstat' });
    const g = KT.Group(root), B = {}, hint = h('div', { class: 'nphint' });
    const devBtn = g.bind(h('div', { class: 'npdev', 'data-f': '' }), () => ctx.push(S.devices(ctx, 'renderer'))); B.dev0 = devBtn;
    const info = h('div', { class: 'info' }, t1, t2, t3, chips, stat);
    const fill = h('i'), prog = h('div', { class: 'prog', 'data-f': '' }, h('div', { class: 'track' }, fill)), tl = h('div', {}), tr = h('div', {}); prog.appendChild(h('div', { class: 'times' }, tl, tr));
    const ctl = h('div', { class: 'ctl' }), r1 = h('div', { class: 'bar' }), r2 = h('div', { class: 'bar' }); ctl.appendChild(r1); ctl.appendChild(r2); ctl.appendChild(hint); const next = h('div', { class: 'next' });
    root.appendChild(cover); root.appendChild(h('div', { class: 'col' }, devBtn, info, prog, ctl)); root.appendChild(next);
    const ib = (row, id, icon, label, fn, big) => { const e = g.bind(h('div', { class: 'btn ic' + (big ? ' big' : ''), 'data-f': '' }), fn); e._label = label; e._icon = icon; e.appendChild(KT.icon(icon, big ? 52 : 40, icon === 'play' || icon === 'pause' || icon === 'prev' || icon === 'next')); row.appendChild(B[id] = e); return e; };
    ib(r1, 'shuf', 'shuffle', () => t('shuffle'), () => P.toggleShuffle()); ib(r1, 'prev', 'prev', () => t('prev'), () => P.prev()); ib(r1, 'play', 'play', () => st.playing ? t('pause') : t('play'), () => P.toggle(), true); ib(r1, 'next', 'next', () => t('next'), () => P.next()); ib(r1, 'rep', 'repeat', () => t('repeat') + ': ' + t(st.repeat === 'off' ? 'repeatOff' : st.repeat === 'all' ? 'repeatAll' : 'repeatOne'), () => P.cycleRepeat());
    ib(r2, 'fav', 'heart', () => t('favorite'), () => { if (st.track) { st.track.fav = !st.track.fav; if (ctx.onFav) ctx.onFav(st.track); update(); } });
    if (ctx.pm) ib(r2, 'pl', 'plus', () => t('addToList'), () => { if (st.track) ctx.push(S.pickList(ctx, st.track)); });
    ib(r2, 'q', 'queue', () => t('queue'), () => ctx.push(S.queue(ctx))); ib(r2, 'dev', 'speaker', () => t('output') + ': ' + (ctx.net ? ctx.net.output() : 'TV'), () => ctx.push(S.devices(ctx, 'renderer')));
    if (ctx.net && ctx.net.canVolume()) { ib(r2, 'vm', 'volm', () => t('volume') + ' −', () => ctx.net.setVolume(-5)); ib(r2, 'vp', 'volp', () => t('volume') + ' +', () => ctx.net.setVolume(5)); }
    g.onFocus = el => { hint.textContent = el && el._label ? el._label() : ''; };
    prog._ok = () => {}; prog.addEventListener('mouseenter', () => { if (g.active) g.set(prog); }); prog.addEventListener('click', e => { const r = prog.getBoundingClientRect(); if (st.track) P.seek(st.track.dur * (e.clientX - r.left) / r.width); });
    function update() {
      const tk = st.track, out = ctx.net ? ctx.net.output() : 'TV';
      t1.textContent = tk ? tk.title : t('nothingPlaying'); t2.textContent = tk ? tk.artist : ''; t3.textContent = tk ? [tk.album, tk.year || ''].filter(Boolean).join('  ·  ') : '';
      chips.innerHTML = ''; KT.fmtChips(tk).forEach(c => chips.appendChild(h('span', { class: 'chip' + (c.hi ? ' hi' : ''), text: c.text })));
      stat.textContent = st.notice && !st.error ? st.notice : st.error ? st.error.text + (st.error.retrying ? ' · ' + t('scanning').toLowerCase() + '…' : '') : ''; stat.classList.toggle('err', !!st.error);
      const kd = ctx.net && ctx.net.kind ? ctx.net.kind() : 'tv', vol = ctx.net && ctx.net.volume() !== null ? ctx.net.volume() : null, snd = out === 'TV' && ctx.net && ctx.net.sound ? ctx.net.sound() : '';
      devBtn.innerHTML = ''; devBtn.appendChild(h('span', { class: 'kd', text: kd === 'cast' ? 'Google Cast' : kd === 'upnp' ? 'UPnP' : 'TV' })); devBtn.appendChild(h('span', { text: kd === 'tv' ? (snd || '') : out + (vol !== null ? '  ·  ' + vol : '') }));
      fill.style.width = tk ? (100 * st.pos / tk.dur) + '%' : '0%'; tl.textContent = KT.fmtTime(st.pos); tr.textContent = tk ? '−' + KT.fmtTime(tk.dur - st.pos) : '';
      const pb = B.play; pb.innerHTML = ''; pb.appendChild(KT.icon(st.playing ? 'pause' : 'play', 52, true));
      B.rep.innerHTML = ''; B.rep.appendChild(KT.icon('repeat', 40)); if (st.repeat === 'one') B.rep.appendChild(h('span', { class: 'badge', text: '1' }));
      B.fav.innerHTML = ''; B.fav.appendChild(KT.icon('heart', 40, !!(tk && tk.fav)));
      B.shuf.classList.toggle('on', st.shuffle); B.rep.classList.toggle('on', st.repeat !== 'off'); B.fav.classList.toggle('on', !!(tk && tk.fav)); B.dev.classList.toggle('on', out !== 'TV');
      if (g.cur && g.cur._label) hint.textContent = g.cur._label();
      const nx = st.queue[st.index + 1]; next.innerHTML = ''; next.appendChild(h('b', { text: st.queue.length ? (st.index + 1) + ' / ' + st.queue.length : '' })); if (nx) { next.appendChild(h('b', { text: t('upNext') })); next.appendChild(document.createTextNode(nx.title + '  ·  ' + nx.artist)); }
      if (tk && tk.art && ctx.artwork && cover._art !== tk.art) { const u = tk.art; cover._art = u; cover.style.backgroundImage = 'none'; ctx.artwork.ensure(u).then(ok => { if (ok && cover._art === u) { cover._ok = u; cover.style.backgroundImage = 'url("' + u + '")'; cover.style.backgroundSize = 'cover'; cover.setAttribute('data-i', ''); } }); }
      if (tk && cover._ok !== tk.art) { cover.setAttribute('data-i', tk.album.charAt(0).toUpperCase()); const hh = KT.hue(tk.albumId); cover.style.background = 'linear-gradient(145deg,hsl(' + (190 + hh % 55) + ',62%,34%),hsl(' + (212 + hh % 55) + ',70%,12%))'; }
    }
    P.on(update); update();
    self.enter = () => { self.active = true; return g.activate(true, '[data-f]:not(.prog)') && (g.set(B.play), true); }; self.leave = () => { self.active = false; g.activate(false); }; self.dispose = () => P.off(update);
    self.key = k => { if (k === 'ok') { g.ok(); return true; } if (g.cur === prog && (k === 'left' || k === 'right')) { if (st.track) P.seek(st.pos + (k === 'right' ? 10 : -10)); return true; } return g.key(k); };
    return self; };
})();
