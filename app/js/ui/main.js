(function () {
  const KT = window.KT, h = KT.h, t = k => KT.i18n.t(k), root = document.getElementById('root');
  const KEY = 'kutittv.settings.v1', settings = { lang: 'vi', margin: 5, shift: false, theme: 'min', libStart: 'folders', artNet: false, server: '' };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  // REAL mode = a music server (UPnP MediaServer device.xml URL) is set. Otherwise the Phase 1 sample data + StubPlayer (clearly labelled "sample data").
  const real = !!settings.server, store = real ? KT.storage.auto() : null;
  let lib, player, router = null, LM = null, PM = null, artwork = null, idx = null, idxRev = -1;
  const scan = { state: 'idle', tracks: 0, containers: 0, error: '', total: 0 };
  if (real) {
    LM = KT.LibraryManager.LibraryManager(); lib = LM.lib; PM = KT.PlaylistManager(store.small);
    const audio = new Audio(); audio.preload = 'auto';
    router = KT.OutputRouter(KT.HtmlAudioPlayer(() => audio));
    player = KT.PlaybackController(router, { storage: store.small, resolve: id => lib.byId[id] || null, probe: KT.NetworkSource.fetchProbe(window.fetch.bind(window), window.AbortController) });
    artwork = KT.artworkMgr = KT.ArtworkManager(url => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(); im.onerror = () => rej(new Error('img')); im.src = url; }));
  } else { lib = KT.fixtures.build(7); player = KT.StubPlayer(); lib.tracks.forEach(x => { x.fav = x.fav; }); }
  // ---- network: discovery through the JS service, server/output selection
  const luna = window.PalmServiceBridge ? KT.discovery.lunaBridge(window.PalmServiceBridge) : async () => ({ returnValue: false, error: 'no PalmServiceBridge' }), xhr = KT.NetworkSource.xhrHttp(XMLHttpRequest);
  let outputName = 'TV', outputKey = 'tv', outputKind = 'tv';
  let rcClient = null, volume = null;   // volume of the selected network renderer (null = unknown / TV)
  const refreshVolume = async () => { volume = null; if (!rcClient || !rcClient.hasRenderingControl) return; try { const r = await rcClient.getVolume(); volume = r && r.ok ? r.volume : null; } catch (e) { volume = null; } if (curId === 'now') go('now', true); };
  const net = {
    find: async () => { const [u, c] = await Promise.all([KT.discovery.find(luna, xhr), KT.discovery.findCast(luna).catch(() => [])]); if (!u.ok && !c.length) return u; return { ok: true, devices: (u.devices || []).concat(c) }; }, output: () => outputName, kind: () => outputKind,
    volume: () => volume, canVolume: () => !!(rcClient && rcClient.hasRenderingControl && volume !== null),
    async setVolume(delta) { if (!rcClient || volume === null) return; const v = Math.max(0, Math.min(100, volume + delta)); try { const r = await rcClient.setVolume(v); if (r && r.ok) volume = v; } catch (e) { /* keep old value */ } if (curId === 'now') go('now', true); },
    // manual entry: verify it really is a MediaServer before saving
    async setServerUrl(v) { if (!/^https?:\/\/[^\s/]+/i.test(v)) return 'http://…'; const d = await KT.NetworkSource.describe(xhr, v); if (!d.ok) return t('badServer') + ': ' + d.error; settings.server = v; applySettings(); KT.storage.auto().big.remove('library').then(() => location.reload(), () => location.reload()); return null; },
    choose(kind, it) {
      if (kind === 'server') { settings.server = it.d.location; applySettings(); KT.storage.auto().big.remove('library').then(() => location.reload(), () => location.reload()); return; }
      if (!router) return; const was = player.state.playing || player.state.status === 'loading' || player.state.status === 'buffering';
      if (outputKey !== 'tv') router.unregister(outputKey);
      if (it.tv) { const at = router.use('tv'); outputKey = 'tv'; outputKind = 'tv'; outputName = 'TV'; rcClient = null; volume = null; player.reload(at, was); }
      else if (it.d.cast) { outputKey = 'r:' + it.d.udn; outputKind = 'cast'; const cp = KT.CastRendererPlayer(KT.discovery.castIo(luna, KT.discovery.lunaSub(window.PalmServiceBridge), it.d), { onVolume: v => { volume = v; if (curId === 'now') go('now', true); } });
        rcClient = { hasRenderingControl: true, getVolume: async () => ({ ok: false }), setVolume: async v => { await cp.setVolume(v / 100); return { ok: true }; } }; volume = null; router.register(outputKey, it.d.name, cp); const at = router.use(outputKey); outputName = it.d.name; player.reload(at, was); }
      else { outputKey = 'r:' + it.d.udn; outputKind = 'upnp'; rcClient = window.G2P.avtransport.client(it.d.desc, xhr); router.register(outputKey, it.d.name, KT.UpnpRendererPlayer(rcClient)); refreshVolume(); const at = router.use(outputKey); outputName = it.d.name; player.reload(at, was); }
      pop(); go('settings', true);
    },
  };
  const meta = real ? KT.MetadataReader(KT.discovery.rangeHttp(luna)) : null; let lastMeta = null;
  const searchIndexOf = () => { if (!idx || idxRev !== lib.rev) { idx = KT.search.build(lib.tracks, x => [x.title, x.artist, x.album]); idxRev = lib.rev; } return idx; };
  const status = () => (scan.state === 'scanning' ? t('scanning') + ' · ' + scan.tracks : scan.state === 'error' ? t('scanFail') + ': ' + scan.error : real ? lib.tracks.length + ' ' + t('songs') : '');
  const OT = window.KT_OTA || null, ota = { s: 'idle', info: null, msg: '' };
  function otaText() { const k = { idle: 'otaCheck', checking: 'otaChecking', latest: 'otaLatest', avail: 'otaAvail', installing: 'otaInstalling', ready: 'otaReady', error: 'otaError' }[ota.s]; return (OT ? 'v' + OT.version + '  ·  ' : '') + t(k) + (ota.s === 'avail' ? ' v' + ota.info.version : '') + (ota.s === 'error' ? ' (' + ota.msg + ')' : ''); }
  async function otaAct(done) {
    if (!OT) return; const run = async fn => { try { await fn(); } catch (e) { ota.s = 'error'; ota.msg = String(e && e.message || e).slice(0, 40); } done(); };
    if (ota.s === 'ready') { location.reload(); return; } if (ota.s === 'checking' || ota.s === 'installing') return;
    if (ota.s === 'avail') { ota.s = 'installing'; done(); run(async () => { await OT.install(ota.info); ota.s = 'ready'; }); return; }
    ota.s = 'checking'; done(); run(async () => { const r = await OT.check(); ota.info = r; ota.s = r.available ? 'avail' : 'latest'; });
  }
  const cloudFetch = window.fetch ? window.fetch.bind(window) : null, CFGKEY = 'kutittv.cloudcfg';
  const loadCfg = () => { let u = {}; try { u = JSON.parse(window.localStorage.getItem(CFGKEY) || '{}') || {}; } catch (e) { u = {}; } const base = Object.assign({ onedriveClientId: '', googleClientId: '', googleClientSecret: '', gdriveApiKey: '', gdriveRoots: [] }, window.KT_CLOUD_CFG || {});
    return { onedriveClientId: u.onedriveClientId || base.onedriveClientId, googleClientId: u.googleClientId || base.googleClientId, googleClientSecret: u.googleClientSecret || base.googleClientSecret, gdriveApiKey: u.gdriveApiKey || base.gdriveApiKey, gdriveRoots: (u.gdriveRoots && u.gdriveRoots.length) ? u.gdriveRoots : base.gdriveRoots }; };
  // cover picture inside an audio file, read through byte ranges (tags.js decides where it is)
  const embeddedArt = async (read, total, name) => { try { const tg = await window.G2P.tags.readTags(read, total, name), p = tg && tg.picture; if (!p || !p.length || p.length > 4194304) return ''; const b = await read(p.start, p.length); return URL.createObjectURL(new Blob([b], { type: p.mime || 'image/jpeg' })); } catch (e) { return ''; } };
  // Google Drive audio goes through a loopback proxy in the JS service (it adds the bearer token, refreshes it, forwards Range); the subscription keeps the service alive
  let gpx = null, gpSub = null; const gdProxy = { ensure: () => new Promise(res => { if (gpx) return res(true); if (!window.PalmServiceBridge || !cloudSvc) return res(false); const c = cloudSvc.gd.creds(); if (!c.refreshToken) return res(false); let done = false; const fin = v => { if (!done) { done = true; res(v); } }; setTimeout(() => fin(false), 6000);
      gpSub = KT.discovery.lunaSub(window.PalmServiceBridge)('gdriveProxy', c, m => { if (m.returnValue && m.event === 'ready') { gpx = { base: 'http://127.0.0.1:' + m.port + '/' + m.secret }; fin(true); } else if (!m.returnValue) { gpx = null; fin(false); } }); }), reset: () => { gpx = null; if (gpSub) { try { gpSub.cancel(); } catch (e) {} gpSub = null; } } };
  const buildCloud = () => { const CFG = loadCfg(), gRoots = CFG.gdriveRoots.map(r => ({ id: KT.Cloud.driveFolderId(r.id || r.link || r) || '', name: r.name || '' })).filter(r => r.id); return { info: { gOauth: !!(CFG.googleClientId && CFG.googleClientSecret), odId: !!CFG.onedriveClientId, gKey: !!CFG.gdriveApiKey, gLinks: CFG.gdriveRoots.length, gValid: gRoots.length }, od: KT.Cloud.OneDrive({ clientId: CFG.onedriveClientId, embedded: embeddedArt, fetch: cloudFetch, store: window.localStorage }), gd: KT.Cloud.GDrive({ proxy: () => gpx, embedded: embeddedArt, apiKey: CFG.gdriveApiKey, roots: gRoots, fetch: cloudFetch, clientId: CFG.googleClientId, clientSecret: CFG.googleClientSecret, store: window.localStorage }) }; };
  const cloudSvc = KT.Cloud ? buildCloud() : null;
  // kind = the form that was submitted: it only replaces its own source's settings, so saving one never wipes the other
  const cloudApply = (cfg, kind) => { if (!cloudSvc) return; try { const c = loadCfg(), g = kind !== 'onedrive', o = kind !== 'google'; window.localStorage.setItem(CFGKEY, JSON.stringify({ onedriveClientId: o ? cfg.onedriveClientId || '' : c.onedriveClientId, googleClientId: g ? cfg.googleClientId || '' : c.googleClientId, googleClientSecret: g ? cfg.googleClientSecret || '' : c.googleClientSecret, gdriveApiKey: g ? cfg.gdriveApiKey || c.gdriveApiKey || '' : c.gdriveApiKey, gdriveRoots: g ? cfg.gdriveRoots || c.gdriveRoots || [] : c.gdriveRoots })); } catch (e) { /* ignore */ } Object.assign(cloudSvc, buildCloud()); };
  const googleOpen = onMsg => { const C = loadCfg(); return window.PalmServiceBridge && C.googleClientId && C.googleClientSecret ? KT.discovery.lunaSub(window.PalmServiceBridge)('googleOpen', { clientId: C.googleClientId, clientSecret: C.googleClientSecret }, onMsg) : null; };
  const setupOpen = (onMsg, kind) => window.PalmServiceBridge ? KT.discovery.lunaSub(window.PalmServiceBridge)('setupOpen', { kind: kind === 'google' ? 'google' : 'onedrive' }, onMsg) : null;
  const NAV = ['home', 'now', 'browse', 'search', 'playlists', 'cloud', 'settings'];
  let railIdx = 0, curId = 'home', zone = 'rail', stack = [], rail, stageHost, mini, railEls = [];
  const ctx = { gdProxy, lib, player, settings, get art() { return artSvc; }, cloud: cloudSvc, cloudApply, setupOpen, googleOpen, ota: { text: otaText, act: otaAct, has: !!OT }, get searchIndex() { return searchIndexOf(); }, real, artwork, status, net, pm: PM, scanning: () => scan.state === 'scanning', cancelScan: () => { scan.cancel = true; }, go, push, pop, change, rescan,
    onFav(tk) { if (PM) { if (PM.isFav(tk.id) !== !!tk.fav) PM.toggleFav(tk.id); } } };
  function paintStatus() { const d = document.querySelector('.demo'); if (d) d.textContent = real ? status() : t('demo'); }
  async function rescan() {
    if (!real || scan.state === 'scanning') return; scan.state = 'scanning'; scan.cancel = false; scan.tracks = 0; scan.error = ''; paintStatus();
    const http = KT.NetworkSource.xhrHttp(XMLHttpRequest), d = await KT.NetworkSource.describe(http, settings.server);
    if (!d.ok) { scan.state = 'error'; scan.error = d.error; paintStatus(); return; }
    try { const r = await KT.NetworkSource.scan(http, d.cd, { src: settings.server, shouldCancel: () => scan.cancel, onProgress: p => { scan.tracks = p.tracks; scan.containers = p.containers; paintStatus(); } });
      if (r.summary.cancelled) { scan.state = 'idle'; paintStatus(); return; }
      LM.removeSource(settings.server); LM.addSourceTracks(r.tracks); markFavs(); scan.state = 'idle'; scan.total = r.tracks.length; scan.summary = r.summary;
      store.big.save('library', 1, LM.snapshot()); }
    catch (e) { scan.state = 'error'; scan.error = String(e && e.message || e); }
    paintStatus(); if (curId === 'home' || curId === 'browse' || curId === 'settings') go(curId, true);
  }
  function markFavs() { if (PM) lib.tracks.forEach(x => { x.fav = PM.isFav(x.id); }); }
  const marks = window.__marks = [['js', Math.round(performance.now())]], mk = n => marks.push([n, Math.round(performance.now())]);
  async function boot() {
    if (!real) return; mk('boot'); await PM.load(); mk('pm'); const snap = await store.big.load('library', 1); mk('idb:' + (snap ? snap.length : 0)); if (snap && snap.length) { LM.restore(snap); markFavs(); mk('restore'); }
    await player.restore(); mk('session'); paintStatus(); if (curId === 'home') go('home', true); mk('painted'); if (!lib.tracks.length) rescan();
  }
  // leaving the app freezes JS, so a network renderer would keep playing with nobody tracking it: pause it first (the TV's own audio is stopped by webOS)
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (player.flush) player.flush(); } });

  function applySettings() { KT.i18n.set(settings.lang); document.documentElement.lang = settings.lang; document.documentElement.setAttribute('data-theme', settings.theme === 'glass' ? 'glass' : 'min'); const m = settings.margin / 100; document.documentElement.style.setProperty('--safe-x', Math.round(1920 * m) + 'px'); document.documentElement.style.setProperty('--safe-y', Math.round(1080 * m) + 'px'); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {} }
  function change(id) { if (id === 'lang') settings.lang = settings.lang === 'vi' ? 'en' : 'vi'; if (id === 'margin') settings.margin = settings.margin >= 7 ? 0 : settings.margin + (settings.margin === 0 ? 3 : 2); if (id === 'shift') settings.shift = !settings.shift; if (id === 'theme') settings.theme = settings.theme === 'glass' ? 'min' : 'glass'; if (id === 'libStart') settings.libStart = settings.libStart === 'hub' ? 'folders' : 'hub'; if (id === 'artNet') { settings.artNet = !settings.artNet; if (settings.artNet) onlineArt(); } applySettings(); if (id === 'lang') { const keep = railIdx; build(); railIdx = keep; go('settings', true); } shiftTimer(); }
  let shiftIv = null, shiftN = 0; function shiftTimer() { if (shiftIv) { clearInterval(shiftIv); shiftIv = null; } root.style.transform = ''; if (settings.shift) shiftIv = setInterval(() => { shiftN = (shiftN + 1) % 4; const o = [[0, 0], [4, 2], [-4, -2], [2, -4]][shiftN]; root.style.transform = 'translate(' + o[0] + 'px,' + o[1] + 'px)'; }, 60000); }

  function build() {
    root.innerHTML = ''; const fr = h('div', { class: 'frame' }); rail = h('div', { class: 'rail' }); stageHost = h('div', {}); fr.appendChild(rail); fr.appendChild(stageHost); root.appendChild(fr);
    rail.appendChild(h('div', { class: 'brand' }, h('img', { class: 'logo', src: 'img/logo-k.png', onerror: e => { const i = e.target; if (i.src.indexOf('icon-k') < 0) i.src = 'img/icon-k.png'; } }), 'Kutit', h('b', { class: 'wm', text: 'Play' }))); railEls = NAV.map((id, i) => { const el = h('div', { class: 'nav', text: t(id), onclick: () => { railIdx = i; go(id); }, onmouseenter: () => { if (zone === 'rail' && railIdx !== i) { railIdx = i; paintRail(); } } }); rail.appendChild(el); return el; });
    mini = h('div', { class: 'mini' }); rail.appendChild(mini);
    root.appendChild(h('div', { class: 'demo', text: real ? status() : t('demo') }));
    paintRail(); paintMini();
  }
  function paintRail() { railEls.forEach((el, i) => { el.classList.toggle('cur', NAV[i] === curId && !(zone === 'rail' && railIdx === i)); el.classList.toggle('f', zone === 'rail' && railIdx === i); }); }
  function paintMini() { const s = player.state; mini.innerHTML = ''; if (!s.track) return; mini.appendChild(h('div', { style: 'color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis', text: s.track.title })); mini.appendChild(h('div', { style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:20px', text: (s.playing ? t('now') : t('pause')) + '  ·  ' + KT.fmtTime(s.pos) })); const q = KT.fmtChips(s.track).filter(c => /bit|kHz|^[A-Z0-9]+$/.test(c.text)).map(c => c.text).join(' · ') || ''; if (q) mini.appendChild(h('div', { style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:20px;color:var(--accent)', text: q })); }
  const top = () => stack[stack.length - 1];
  function show(scr) { stageHost.innerHTML = ''; stageHost.appendChild(scr.el); rail.style.display = scr.wide ? 'none' : ''; }
  function setZone(z) { zone = z; const s = top(); if (z === 'stage') { if (!(s && s.enter && s.enter())) zone = 'rail'; } else if (s && s.leave) s.leave(); paintRail(); }
  function dispose(s) { if (s && s.leave) s.leave(); if (s && s.dispose) s.dispose(); }
  function go(id, keepZone) { stack.forEach(dispose); stack = []; curId = id; if (NAV.indexOf(id) >= 0) railIdx = NAV.indexOf(id); const s = KT.screens[id](ctx); stack.push(s); show(s); paintRail(); if (!keepZone || zone === 'stage') { zone = 'rail'; setZone('stage'); } }
  function push(s) { const prev = top(); if (prev && prev.leave) prev.leave(); stack.push(s); show(s); zone = 'rail'; setZone('stage'); }
  function pop() { if (stack.length < 2) return false; const s = stack.pop(); dispose(s); const p = top(); show(p); zone = 'rail'; setZone('stage'); if (p.refresh) p.refresh(); return true; }
  function exitApp() { try { if (window.webOSSystem && webOSSystem.platformBack) return webOSSystem.platformBack(); } catch (e) {} try { window.close(); } catch (e) {} }

  document.addEventListener('keydown', e => {
    const k = KT.nav.keyName(e.keyCode); if (!k) return; e.preventDefault();
    if (k === 'play') return player.play(); if (k === 'pause') return player.pause(); if (k === 'playpause') return player.toggle(); if (k === 'stop') { player.pause(); player.seek(0); return; }
    if (k === 'ff') return player.seek(player.state.pos + 10); if (k === 'rw') return player.seek(player.state.pos - 10); if (k === 'next') return player.next(); if (k === 'prev') return player.prev();
    if (zone === 'rail') {
      if (k === 'up') { if (railIdx > 0) railIdx--; paintRail(); } else if (k === 'down') { if (railIdx < NAV.length - 1) railIdx++; paintRail(); }
      else if (k === 'ok') go(NAV[railIdx]); else if (k === 'right') { if (NAV[railIdx] !== curId) go(NAV[railIdx]); else setZone('stage'); }
      else if (k === 'back') { if (curId !== 'home') { railIdx = 0; go('home'); } else exitApp(); }
      return;
    }
    const s = top(); if (k === 'back') { if (s.key && s.key('back')) return; if (pop()) return; if (s.wide) { go('home'); return; } setZone('rail'); return; }
    if (s.key(k)) return;
    if (k === 'left') { if (s.wide) return; setZone('rail'); }
  });
  // fill in technical info the server did not give (bit depth, sample rate, codec) from the file's own tags, read through the service
  function enrich(tk) { if (!meta || (tk.bits && tk.sr && tk.fmt)) return; meta.read(tk).then(tg => { if (!tg) return; if (!tk.bits && tg.bits) tk.bits = tg.bits; if (!tk.sr && tg.sampleRate) tk.sr = tg.sampleRate; if (!tk.fmt && tg.codec) tk.fmt = tg.codec; if (!tk.dur && tg.durationSec) tk.dur = Math.round(tg.durationSec); }).catch(() => {}); }
  let lastRecent = null; player.on(S => { paintMini(); if (S.track && S.playing && S.track.id !== lastMeta) { lastMeta = S.track.id; enrich(S.track); } if (PM && S.track && S.playing && S.track.id !== lastRecent) { lastRecent = S.track.id; PM.pushRecent(S.track.id); } });
  applySettings(); build(); shiftTimer(); go('home'); boot(); setZone('rail'); window.__kt = { ctx, go, player, router, meta, net, get zone() { return zone; } };


  // ---- the TV's own sound output (speaker / optical / ARC / ...): read-only, reported by webOS. The app cannot change it (that is a TV setting).
  const SOUND = { tv_speaker: 'soundTv', external_optical: 'soundOptical', external_arc: 'soundArc', tv_external_speaker: 'soundTvExt', lineout: 'soundLine', headphone: 'soundHeadphone', bt_soundbar: 'soundBt', soundbar: 'soundBar', tv_speaker_bluetooth: 'soundTvBt', external_speaker: 'soundExt' };
  const sound = { raw: '' }; window.__sound = sound;
  function soundName() { return sound.raw ? (SOUND[sound.raw] ? t(SOUND[sound.raw]) : sound.raw) : ''; }
  (function watchSound() { if (!window.PalmServiceBridge) return; try { const b = new PalmServiceBridge(); b.onservicecallback = m => { let j = {}; try { j = JSON.parse(m); } catch (e) {} if (j.returnValue && j.soundOutput && j.soundOutput !== sound.raw) { sound.raw = j.soundOutput; if (curId === 'now' || curId === 'settings') go(curId, true); } }; b.call('luna://com.webos.service.audio/getSoundOutput', JSON.stringify({ subscribe: true })); } catch (e) {} })();
  net.sound = soundName;
  // ---- cover art from free public sources (opt-in). Nothing is downloaded or applied on its own: the user reviews each album's candidate
  // (source + pixel size shown) in the settings > cover art review screen; only "artist + album" text is sent to iTunes Search / MusicBrainz.
  const AK = 'kutittv.artnet.v2'; let artCache = {}; try { artCache = JSON.parse(localStorage.getItem(AK) || '{}'); } catch (e) {}
  const artStore = { get: k => artCache[k], set: (k, v) => { artCache[k] = v; try { localStorage.setItem(AK, JSON.stringify(artCache)); } catch (e) {} } };
  let AO = null; const aoGet = () => AO || (AO = KT.ArtOnline({ store: artStore, fetchJson: u => fetch(u).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }) }));
  const who = al => /không rõ/i.test(al.artist) ? '' : al.artist;
  const applyArt = (al, u) => { al.art = u; al.tracks.forEach(id => { const tk = lib.byId[id]; if (tk && !tk.art) tk.art = u; }); };
  function onlineArt() {   // only re-applies covers the user already approved (cache), no network
    if (!real || !KT.ArtOnline) return; const ao = aoGet(); lib.albums.forEach(al => { if (al.art) return; const u = ao.cached(who(al), al.title); if (u) applyArt(al, u); }); if (curId === 'home' || curId === 'browse') go(curId, true); }
  const artSvc = { on: () => !!settings.artNet && !!real && !!KT.ArtOnline, pending: () => { const ao = aoGet(); return lib.albums.filter(al => !al.art && ao.cached(who(al), al.title) === undefined); },
    candidates: al => { const tks = al.tracks.map(id => lib.byId[id]).filter(Boolean), folders = [], seg = tk => { const sg = String(tk.path || '').split('/').filter(Boolean); if (sg.length && sg[sg.length - 1].charAt(0) === '#') sg.pop(); return sg.length ? sg[sg.length - 1] : ''; };
      tks.slice(0, 6).forEach(tk => { const f = seg(tk); if (f && folders.indexOf(f) < 0) folders.push(f); });
      return aoGet().candidates({ artist: who(al), album: al.title, albumNames: [al.title].concat(folders.slice(0, 2)), titles: tks.map(tk => tk.title).filter(Boolean).slice(0, 3) }); }, accept: (al, u) => { aoGet().decide(who(al), al.title, u); applyArt(al, u); }, skip: al => aoGet().decide(who(al), al.title, '') };
  if (settings.artNet) setTimeout(onlineArt, 1500);
  // ---- keep the screen saver from stopping local playback (best effort: needs the Wake Lock API, which the TV may refuse)
  let wl = null; window.__wake = 'idle';
  async function wake(on) { try { if (!on) { if (wl) { await wl.release(); wl = null; } window.__wake = 'off'; return; } if (wl || !navigator.wakeLock || document.hidden) return; wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); window.__wake = 'on'; } catch (e) { wl = null; window.__wake = 'err ' + (e && e.name); } }
  player.on(S => { wake(!!(S.playing && outputKey === 'tv')); });
  document.addEventListener('keydown', () => { if (player.state.playing && outputKey === 'tv') wake(true); }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && player.state.playing && outputKey === 'tv') wake(true); });
  if (OT) setTimeout(() => OT.markGood(), 6000);
})();
