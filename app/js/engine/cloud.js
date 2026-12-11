// Cloud sources: OneDrive (Microsoft Graph, device-code sign-in) and Google Drive (OAuth via phone pairing; legacy API key + shared folder).
// Everything is dependency-injected (fetch, storage, timers) so it is testable in Node. No tokens are ever logged.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.Cloud = factory(); } })(this, function () {
  const AUDIO = { flac: 'audio/flac', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav' };  // what the TV's <audio> can play (see KNOWN_LIMITATIONS)
  const extOf = n => { const m = /\.([A-Za-z0-9]+)$/.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
  const isAudio = n => !!AUDIO[extOf(n)];
  const stripExt = n => String(n || '').replace(/\.[A-Za-z0-9]{2,5}$/, '');
  const form = o => Object.keys(o).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');
  function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  // cover picker: prefers cover/folder/front/album art by name, otherwise any image
  const isImg = n => /\.(jpe?g|png|webp)$/i.test(String(n || ''));
  const pickCover = items => { const imgs = items.filter(x => isImg(x.name)); if (!imgs.length) return null; return imgs.filter(x => /^(cover|folder|front|album|artwork)\b/i.test(x.name))[0] || imgs[0]; };
  // cloud file -> UI track (same shape as LibraryManager.toTrack)
  function track(prov, f, folderName, path) { const ext = extOf(f.name); return { id: 'c' + prov + fnv(f.id), url: f.url, title: f.title || stripExt(f.name), artist: f.artist || '', album: f.album || folderName || '', albumId: 'c' + fnv(String(folderName || prov)), genre: '', year: f.year || 0, no: f.track || 0, dur: f.durSec || 0,
    ref: f.id, fmt: ext.toUpperCase(), bits: 0, sr: 0, ch: 0, kbps: 0, size: f.size || 0, mime: AUDIO[ext] || '', art: '', path: path || '', src: prov, cloud: true }; }

  // ---- OneDrive -------------------------------------------------------------------------------------------------
  function OneDrive(o) {
    o = Object.assign({ clientId: '', authority: 'common', embedded: null, fetch: null, store: null, now: Date.now, sleep: ms => new Promise(r => setTimeout(r, ms)) }, o);
    const KEY = 'kutittv.onedrive.v1', KEY2 = 'kutittv.onedrive.v2', base = 'https://login.microsoftonline.com/' + o.authority + '/oauth2/v2.0/', SCOPE = 'Files.Read.All offline_access', OLD_SCOPE = 'Files.Read offline_access', SHARED = '@shared';   // .All is what lets Graph read items other people shared with you
    // several accounts: [{ id, name, access, refresh, exp }]; the old single-token key is migrated once
    let accs = []; try { accs = JSON.parse((o.store && o.store.getItem(KEY2)) || 'null') || []; if (!accs.length && o.store) { const old = JSON.parse(o.store.getItem(KEY) || 'null'); if (old && old.refresh) { accs = [Object.assign({ id: 'a1', name: 'OneDrive' }, old)]; } } } catch (e) { accs = []; }
    const save = () => { if (o.store) { if (accs.length) o.store.setItem(KEY2, JSON.stringify(accs)); else o.store.removeItem(KEY2); o.store.removeItem(KEY); } };
    const find = id => (id ? accs.filter(x => x.id === id)[0] : accs[0]) || null;
    const post = async (path, body) => { const r = await o.fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(body) }); let j = {}; try { j = await r.json(); } catch (e) {} return { ok: r.ok, j }; };
    const setTok = (a, j) => { a.access = j.access_token; a.refresh = j.refresh_token || a.refresh || ''; a.exp = o.now() + (j.expires_in || 3600) * 1000 - 60000; save(); };
    const GRAPH = 'https://graph.microsoft.com/v1.0/', fid = s => String(s).split('|').pop(), fdrive = s => (String(s).indexOf('|') > 0 ? String(s).split('|')[0] : '');
    const itemBase = folderId => !folderId ? GRAPH + 'me/drive/root' : fdrive(folderId) ? GRAPH + 'drives/' + encodeURIComponent(fdrive(folderId)) + '/items/' + encodeURIComponent(fid(folderId)) : GRAPH + 'me/drive/items/' + encodeURIComponent(folderId);
    const api = {
      configured: () => !!o.clientId, signedIn: () => accs.some(x => x.refresh), canShared: id => ((find(id) || {}).scope || '') === SCOPE,
      accounts: () => accs.map(x => ({ id: x.id, name: x.name })),
      signOut(id) { accs = id ? accs.filter(x => x.id !== id) : []; save(); },
      // -> { userCode, url, expiresIn, interval }; then call poll(device) until it resolves
      async begin() { const r = await post('devicecode', { client_id: o.clientId, scope: SCOPE }); if (!r.ok || !r.j.device_code) throw new Error(r.j.error || 'devicecode'); return { device: r.j.device_code, userCode: r.j.user_code, url: r.j.verification_uri, expiresIn: r.j.expires_in, interval: r.j.interval || 5, message: r.j.message || '' }; },
      // resolves the new account id when signed in; false when expired/declined; honours slow_down; cancel() makes it resolve false. Signing in again with an account already added just refreshes it.
      async poll(d, ctl) { ctl = ctl || {}; let wait = d.interval * 1000; const until = o.now() + d.expiresIn * 1000;
        while (o.now() < until && !ctl.cancelled) { await o.sleep(wait); if (ctl.cancelled) return false; const r = await post('token', { client_id: o.clientId, grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: d.device });
          if (r.ok && r.j.access_token) { let did = '', name = ''; try { const me = await o.fetch('https://graph.microsoft.com/v1.0/me/drive?$select=id,owner', { headers: { Authorization: 'Bearer ' + r.j.access_token } }); if (me.ok) { const m = await me.json(); did = m.id || ''; name = (m.owner && m.owner.user && m.owner.user.displayName) || ''; } } catch (e) { /* name is optional */ }
            let a = did && accs.filter(x => x.did === did)[0]; if (!a) { let n = accs.length + 1; while (find('a' + n)) n++; a = { id: 'a' + n, did, name: name || 'OneDrive ' + n }; accs.push(a); } else if (name) a.name = name; a.scope = SCOPE; setTok(a, r.j); return a.id; }
          const e = r.j.error; if (e === 'slow_down') wait += 5000; else if (e !== 'authorization_pending') return false; } return false; },
      async token(id) { const a = find(id); if (!a) throw new Error('signin'); if (a.access && o.now() < a.exp) return a.access; const r = await post('token', { client_id: o.clientId, grant_type: 'refresh_token', refresh_token: a.refresh, scope: a.scope || OLD_SCOPE });
        if (!r.ok || !r.j.access_token) { if (r.j.error === 'invalid_grant') { accs = accs.filter(x => x !== a); save(); } throw new Error('signin'); } setTok(a, r.j); return a.access; },
      async graph(url, id) { const t = await api.token(id), r = await o.fetch(url, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); },
      // one account as a source of its own (same list() as the others)
      account(id) { return { id, name: (find(id) || {}).name || 'OneDrive', signedIn: () => !!find(id), list: (f, n, p) => api.list(f, n, p, id), cover: f => api.cover(f, id, 1), canShared: () => api.canShared(id),
        root: () => (find(id) || {}).root || null, setRoot(r) { const a = find(id); if (a) { if (r) a.root = { id: r.id, name: r.name }; else delete a.root; save(); } } }; },
      // first image of a folder (one page) -> url or ''
      async cover(folderId, accId, depth) { const u = itemBase(folderId) + '/children?$top=50&$select=id,name,size,file,folder,@microsoft.graph.downloadUrl'; let j;
        try { j = await api.graph(u + '&$expand=thumbnails($select=medium,large)', accId); } catch (e) { j = await api.graph(u, accId); }
        const v = j.value || [], c = pickCover(v.filter(x => x.file && x['@microsoft.graph.downloadUrl'])); if (c) return c['@microsoft.graph.downloadUrl'];
        for (const x of v) { const th = x.file && isAudio(x.name) && x.thumbnails && x.thumbnails[0]; const tu = th && ((th.large && th.large.url) || (th.medium && th.medium.url)); if (tu) return tu; }   // album art the service extracted from the audio file
        const tr = o.embedded && v.filter(x => x.file && isAudio(x.name) && x['@microsoft.graph.downloadUrl'])[0];   // last resort: the picture embedded in the first track
        if (tr) { const read = async (off, len) => { const r = await o.fetch(tr['@microsoft.graph.downloadUrl'], { headers: { Range: 'bytes=' + off + '-' + (off + len - 1) } }); if (!r.ok) throw new Error('http ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
          try { const e = await o.embedded(read, +tr.size || 0, tr.name); if (e) return e; } catch (x) { /* no embedded cover */ } }
        const d = depth === undefined ? 1 : depth, sub = v.filter(x => x.folder)[0]; return d > 0 && sub ? api.cover(sub.id, accId, d - 1) : ''; },
      // folderId '' = root. -> { folders:[{id,name}], files:[track], truncated }
      async sharedList(accId) { const j = await api.graph(GRAPH + 'me/drive/sharedWithMe?$top=200', accId), folders = [], files = [];
        for (const it of j.value || []) { const r = it.remoteItem || it, d = (r.parentReference && r.parentReference.driveId) || '', id = d ? d + '|' + r.id : r.id; if (r.folder) folders.push({ id, name: r.name || it.name });
          else if (isAudio(r.name || it.name)) { try { const f = await api.graph(GRAPH + 'drives/' + encodeURIComponent(d) + '/items/' + encodeURIComponent(r.id) + '?$select=id,name,size,audio,@microsoft.graph.downloadUrl', accId), a = f.audio || {}; if (f['@microsoft.graph.downloadUrl']) files.push(track('od', { id: d + '|' + r.id, name: f.name, size: f.size, url: f['@microsoft.graph.downloadUrl'], title: a.title, artist: a.artist || a.albumArtist, album: a.album, year: a.year, track: a.track, durSec: a.duration ? Math.round(a.duration / 1000) : 0 }, 'Shared', 'Shared')); } catch (e) { /* skip a file we cannot open */ } } }
        return { folders, files, cover: '', skipped: { unsupported: 0, nolink: 0, exts: [] }, truncated: false }; },
      async list(folderId, folderName, path, accId) { if (folderId === SHARED) return api.sharedList(accId); let url = itemBase(folderId) + '/children?$top=200&$select=id,name,size,folder,file,audio,@microsoft.graph.downloadUrl';
        const folders = [], files = [], imgs = [], skip = { unsupported: 0, nolink: 0, exts: [] }; let pages = 0;
        while (url && pages++ < 10) { let j = await api.graph(url, accId);
          if (/\$select=/.test(url) && (j.value || []).some(it => !it.folder && isAudio(it.name) && !it['@microsoft.graph.downloadUrl'])) { try { j = await api.graph(url.replace(/&\$select=[^&]*/, ''), accId); } catch (e) { /* keep the first answer */ } }
          /* some accounts only return the download link with the default fields */ for (const it of j.value || []) { if (it.folder) folders.push({ id: it.id, name: it.name }); else if (isImg(it.name) && it['@microsoft.graph.downloadUrl']) imgs.push({ name: it.name, url: it['@microsoft.graph.downloadUrl'] }); else if (!isAudio(it.name)) { skip.unsupported++; const x = extOf(it.name); if (x && skip.exts.indexOf(x) < 0 && skip.exts.length < 4) skip.exts.push(x); } else if (!it['@microsoft.graph.downloadUrl']) skip.nolink++; else if (isAudio(it.name) && it['@microsoft.graph.downloadUrl']) { const a = it.audio || {};
              files.push(track('od', { id: it.id, name: it.name, size: it.size, url: it['@microsoft.graph.downloadUrl'], title: a.title, artist: a.artist || a.albumArtist, album: a.album, year: a.year, track: a.track, durSec: a.duration ? Math.round(a.duration / 1000) : 0 }, folderName, path)); } } url = j['@odata.nextLink']; }
        const cv = pickCover(imgs); if (cv) files.forEach(f => { f.art = cv.url; });
        return { folders, files, cover: cv ? cv.url : '', skipped: skip, truncated: !!url }; },
    };
    return api;
  }

  // ---- Google Drive ------------------------------------------------------------------------------------------------
  // OAuth mode (preferred): "Desktop app" client id + secret, signed in once by pairing through the phone (service googleOpen); browses the whole Drive, no folder links.
  // Key mode (legacy fallback): API key + folders shared as "anyone with the link".
  function GDrive(o) {
    o = Object.assign({ apiKey: '', roots: [], fetch: null, clientId: '', clientSecret: '', store: null, now: Date.now, embedded: null, proxy: null }, o);
    const FOLDER = 'application/vnd.google-apps.folder', KEY = 'kutittv.gdrive.v1', API = 'https://www.googleapis.com/drive/v3/files', oauth = !!(o.clientId && o.clientSecret);
    let tok = null; try { tok = JSON.parse((o.store && o.store.getItem(KEY)) || 'null'); } catch (e) { tok = null; } if (tok && tok.cid !== o.clientId) tok = null;   // tokens belong to one client id
    const save = () => { if (o.store) { if (tok) o.store.setItem(KEY, JSON.stringify(tok)); else o.store.removeItem(KEY); } };
    const api = {
      mode: () => (oauth ? 'oauth' : 'key'),
      configured: () => oauth || (!!o.apiKey && o.roots.length > 0), signedIn: () => oauth && !!(tok && tok.refresh), roots: () => o.roots.slice(),
      setTokens(t) { tok = { cid: o.clientId, access: t.access, refresh: t.refresh || (tok && tok.refresh) || '', exp: o.now() + (t.expiresIn || 3600) * 1000 - 120000 }; save(); },
      signOut() { tok = null; save(); },
      cachedToken: () => (tok && tok.access) || '',
      creds: () => ({ clientId: o.clientId, clientSecret: o.clientSecret, refreshToken: (tok && tok.refresh) || '' }),
      async token() { if (!oauth || !tok) throw new Error('signin'); if (tok.access && o.now() < tok.exp) return tok.access;
        const r = await o.fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ grant_type: 'refresh_token', client_id: o.clientId, client_secret: o.clientSecret, refresh_token: tok.refresh }) }); let j = {}; try { j = await r.json(); } catch (e) {}
        if (!r.ok || !j.access_token) { if (j.error === 'invalid_grant') { tok = null; save(); throw new Error('signin'); } throw new Error('http ' + r.status); } api.setTokens({ access: j.access_token, expiresIn: j.expires_in }); return tok.access; },
      // folderId '' or 'root' = My Drive root (OAuth mode). -> { folders:[{id,name}], files:[track], truncated }
      async list(folderId, folderName, path) { const folders = [], files = [], imgs = [], skip = { unsupported: 0, nolink: 0, exts: [] }; let page = '', n = 0; const id = folderId || 'root', query = id === 'shared' && oauth ? 'sharedWithMe=true and trashed=false' : "'" + id + "' in parents and trashed=false";   // 'shared' = the "Shared with me" view (OAuth mode only)
        do { const url = API + '?pageSize=200&orderBy=folder,name&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=nextPageToken,files(id,name,mimeType,size,thumbnailLink)&q=' + encodeURIComponent(query) + (oauth ? '' : '&key=' + encodeURIComponent(o.apiKey)) + (page ? '&pageToken=' + encodeURIComponent(page) : '');
          let r; if (oauth) { const t = await api.token(); r = await o.fetch(url, { headers: { Authorization: 'Bearer ' + t } }); if (r.status === 401) { tok.exp = 0; const t2 = await api.token(); r = await o.fetch(url, { headers: { Authorization: 'Bearer ' + t2 } }); } } else r = await o.fetch(url);
          if (!r.ok) throw new Error('http ' + r.status); const j = await r.json();
          for (const it of j.files || []) { if (it.mimeType === FOLDER) folders.push({ id: it.id, name: it.name }); else if (isImg(it.name) && it.thumbnailLink) imgs.push({ name: it.name, url: it.thumbnailLink.replace(/=s\d+$/, '=s400') }); else if (!isAudio(it.name)) { skip.unsupported++; const x = extOf(it.name); if (x && skip.exts.indexOf(x) < 0 && skip.exts.length < 4) skip.exts.push(x); } else { const base = API + '/' + encodeURIComponent(it.id) + '?alt=media&supportsAllDrives=true'; const t = track('gd', { id: it.id, name: it.name, size: +it.size || 0, url: base + (oauth ? '' : '&key=' + encodeURIComponent(o.apiKey)) }, folderName, path);
              if (oauth) Object.defineProperty(t, 'url', { enumerable: true, get: () => { const px = o.proxy && o.proxy(); return px ? px.base + '/f/' + encodeURIComponent(it.id) + '?m=' + encodeURIComponent(AUDIO[extOf(it.name)] || '') : base + '&access_token=' + encodeURIComponent(api.cachedToken()); } });   // <audio> cannot send headers: through the TV-side proxy when it is up, else the current token in the URL   // <audio> cannot send headers: current token goes in the URL at play time
              files.push(t); } }
          page = j.nextPageToken || ''; } while (page && ++n < 10);
        const cv = oauth ? null : pickCover(imgs); if (cv) files.forEach(f => { f.art = cv.url; });   // OAuth mode: thumbnail links need the token, cover() downloads the image instead
        return { folders, files, cover: cv ? cv.url : '', skipped: skip, truncated: !!page }; },
      // is this file really downloadable with our token? (one byte; says why not: owner blocked downloads, no access, unknown file...)
      async check(fileId) { const t = await api.token(), r = await o.fetch(API + '/' + encodeURIComponent(fileId) + '?alt=media&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + t, Range: 'bytes=0-0' } }); if (r.ok || r.status === 206) return { ok: true, status: r.status };
        let reason = ''; try { const j = await r.json(), e = (j && j.error) || {}; reason = ((e.errors || [])[0] || {}).reason || e.message || ''; } catch (x) { /* no body */ } return { ok: false, status: r.status, reason }; },
      async cover(folderId, depth) { const get = async q => { const url = API + '?pageSize=50&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,size,thumbnailLink)&q=' + encodeURIComponent(q) + (oauth ? '' : '&key=' + encodeURIComponent(o.apiKey)); const r = oauth ? await o.fetch(url, { headers: { Authorization: 'Bearer ' + await api.token() } }) : await o.fetch(url); if (!r.ok) return []; return (await r.json()).files || []; };
        const v = await get("'" + (folderId || 'root') + "' in parents and trashed=false"), big = u => u.replace(/=s\d+$/, '=s400'), c = pickCover(v.filter(x => isImg(x.name) && (oauth ? +x.size < 4194304 : x.thumbnailLink)).map(x => ({ name: x.name, id: x.id, url: x.thumbnailLink ? big(x.thumbnailLink) : '' })));
        if (c && oauth) { try { const r = await o.fetch(API + '/' + encodeURIComponent(c.id) + '?alt=media&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + await api.token() } }); if (r.ok && typeof URL !== 'undefined' && URL.createObjectURL) return URL.createObjectURL(await r.blob()); } catch (e) { /* no cover */ } }   // private image: needs the token, so fetch it and hand the <img> a blob URL
        else if (c) return c.url;
        const au = v.filter(x => isAudio(x.name) && x.thumbnailLink)[0]; if (au) return big(au.thumbnailLink);
        const tr = o.embedded && v.filter(x => isAudio(x.name))[0];   // last resort: the picture embedded in the first track, read with byte ranges
        if (tr) { const url = API + '/' + encodeURIComponent(tr.id) + '?alt=media&supportsAllDrives=true' + (oauth ? '' : '&key=' + encodeURIComponent(o.apiKey));
          const read = async (off, len) => { const h = { Range: 'bytes=' + off + '-' + (off + len - 1) }; if (oauth) h.Authorization = 'Bearer ' + await api.token(); const r = await o.fetch(url, { headers: h }); if (!r.ok) throw new Error('http ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
          try { const e = await o.embedded(read, +tr.size || 0, tr.name); if (e) return e; } catch (x) { /* no embedded cover */ } }
        const d = depth === undefined ? 1 : depth, sub = v.filter(x => x.mimeType === FOLDER)[0]; return d > 0 && sub ? api.cover(sub.id, d - 1) : ''; },
    };
    return api;
  }
  // Google Drive folder link or bare id -> id
  function driveFolderId(s) { s = String(s || '').trim(); const m = /\/folders\/([A-Za-z0-9_-]+)/.exec(s) || /[?&]id=([A-Za-z0-9_-]+)/.exec(s); return m ? m[1] : (/^[A-Za-z0-9_-]{10,}$/.test(s) ? s : ''); }
  return { SHARED_OD: '@shared', SHARED_GD: 'shared', OneDrive, GDrive, isAudio, extOf, track, driveFolderId };
});
