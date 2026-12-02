// Cloud sources: OneDrive (Microsoft Graph, device-code sign-in) and Google Drive (public shared folder + API key).
// Everything is dependency-injected (fetch, storage, timers) so it is testable in Node. No tokens are ever logged.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.Cloud = factory(); } })(this, function () {
  const AUDIO = { flac: 'audio/flac', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav' };  // what the TV's <audio> can play (see KNOWN_LIMITATIONS)
  const extOf = n => { const m = /\.([A-Za-z0-9]+)$/.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
  const isAudio = n => !!AUDIO[extOf(n)];
  const stripExt = n => String(n || '').replace(/\.[A-Za-z0-9]{2,5}$/, '');
  const form = o => Object.keys(o).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');
  function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  // cloud file -> UI track (same shape as LibraryManager.toTrack)
  function track(prov, f, folderName, path) { const ext = extOf(f.name); return { id: 'c' + prov + fnv(f.id), url: f.url, title: f.title || stripExt(f.name), artist: f.artist || '', album: f.album || folderName || '', albumId: 'c' + fnv(String(folderName || prov)), genre: '', year: f.year || 0, no: f.track || 0, dur: f.durSec || 0,
    fmt: ext.toUpperCase(), bits: 0, sr: 0, ch: 0, kbps: 0, size: f.size || 0, mime: AUDIO[ext] || '', art: '', path: path || '', src: prov, cloud: true }; }

  // ---- OneDrive -------------------------------------------------------------------------------------------------
  function OneDrive(o) {
    o = Object.assign({ clientId: '', authority: 'common', fetch: null, store: null, now: Date.now, sleep: ms => new Promise(r => setTimeout(r, ms)) }, o);
    const KEY = 'kutittv.onedrive.v1', base = 'https://login.microsoftonline.com/' + o.authority + '/oauth2/v2.0/', SCOPE = 'Files.Read offline_access';
    let tok = null; try { tok = JSON.parse((o.store && o.store.getItem(KEY)) || 'null'); } catch (e) { tok = null; }
    const save = () => { if (o.store) { if (tok) o.store.setItem(KEY, JSON.stringify(tok)); else o.store.removeItem(KEY); } };
    const post = async (path, body) => { const r = await o.fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(body) }); let j = {}; try { j = await r.json(); } catch (e) {} return { ok: r.ok, j }; };
    const setTok = j => { tok = { access: j.access_token, refresh: j.refresh_token || (tok && tok.refresh) || '', exp: o.now() + (j.expires_in || 3600) * 1000 - 60000 }; save(); };
    const api = {
      configured: () => !!o.clientId, signedIn: () => !!(tok && tok.refresh),
      signOut() { tok = null; save(); },
      // -> { userCode, url, expiresIn, interval }; then call poll(device) until it resolves
      async begin() { const r = await post('devicecode', { client_id: o.clientId, scope: SCOPE }); if (!r.ok || !r.j.device_code) throw new Error(r.j.error || 'devicecode'); return { device: r.j.device_code, userCode: r.j.user_code, url: r.j.verification_uri, expiresIn: r.j.expires_in, interval: r.j.interval || 5, message: r.j.message || '' }; },
      // resolves true when signed in; false when expired/declined; honours slow_down; cancel() makes it resolve false
      async poll(d, ctl) { ctl = ctl || {}; let wait = d.interval * 1000; const until = o.now() + d.expiresIn * 1000;
        while (o.now() < until && !ctl.cancelled) { await o.sleep(wait); if (ctl.cancelled) return false; const r = await post('token', { client_id: o.clientId, grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: d.device });
          if (r.ok && r.j.access_token) { setTok(r.j); return true; } const e = r.j.error; if (e === 'slow_down') wait += 5000; else if (e !== 'authorization_pending') return false; } return false; },
      async token() { if (!tok) throw new Error('signin'); if (tok.access && o.now() < tok.exp) return tok.access; const r = await post('token', { client_id: o.clientId, grant_type: 'refresh_token', refresh_token: tok.refresh, scope: SCOPE });
        if (!r.ok || !r.j.access_token) { if (r.j.error === 'invalid_grant') { tok = null; save(); } throw new Error('signin'); } setTok(r.j); return tok.access; },
      async graph(url) { const t = await api.token(), r = await o.fetch(url, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); },
      // folderId '' = root. -> { folders:[{id,name}], files:[track], truncated }
      async list(folderId, folderName, path) { let url = 'https://graph.microsoft.com/v1.0/me/drive/' + (folderId ? 'items/' + encodeURIComponent(folderId) : 'root') + '/children?$top=200&$select=id,name,size,folder,file,audio,@microsoft.graph.downloadUrl';
        const folders = [], files = []; let pages = 0;
        while (url && pages++ < 10) { const j = await api.graph(url); for (const it of j.value || []) { if (it.folder) folders.push({ id: it.id, name: it.name }); else if (isAudio(it.name) && it['@microsoft.graph.downloadUrl']) { const a = it.audio || {};
              files.push(track('od', { id: it.id, name: it.name, size: it.size, url: it['@microsoft.graph.downloadUrl'], title: a.title, artist: a.artist || a.albumArtist, album: a.album, year: a.year, track: a.track, durSec: a.duration ? Math.round(a.duration / 1000) : 0 }, folderName, path)); } } url = j['@odata.nextLink']; }
        return { folders, files, truncated: !!url }; },
    };
    return api;
  }

  // ---- Google Drive (folder shared as "anyone with the link" + API key; the device-login flow cannot read existing Drive files) ----------------
  function GDrive(o) {
    o = Object.assign({ apiKey: '', roots: [], fetch: null }, o);   // roots: [{id, name}] shared folders
    const FOLDER = 'application/vnd.google-apps.folder';
    return {
      configured: () => !!o.apiKey && o.roots.length > 0, roots: () => o.roots.slice(),
      async list(folderId, folderName, path) { const folders = [], files = []; let page = '', n = 0;
        do { const url = 'https://www.googleapis.com/drive/v3/files?pageSize=200&fields=nextPageToken,files(id,name,mimeType,size)&q=' + encodeURIComponent("'" + folderId + "' in parents and trashed=false") + '&key=' + encodeURIComponent(o.apiKey) + (page ? '&pageToken=' + encodeURIComponent(page) : '');
          const r = await o.fetch(url); if (!r.ok) throw new Error('http ' + r.status); const j = await r.json();
          for (const it of j.files || []) { if (it.mimeType === FOLDER) folders.push({ id: it.id, name: it.name }); else if (isAudio(it.name)) files.push(track('gd', { id: it.id, name: it.name, size: +it.size || 0, url: 'https://www.googleapis.com/drive/v3/files/' + it.id + '?alt=media&key=' + encodeURIComponent(o.apiKey) }, folderName, path)); }
          page = j.nextPageToken || ''; } while (page && ++n < 10);
        return { folders, files, truncated: !!page }; },
    };
  }
  // Google Drive folder link or bare id -> id
  function driveFolderId(s) { s = String(s || '').trim(); const m = /\/folders\/([A-Za-z0-9_-]+)/.exec(s) || /[?&]id=([A-Za-z0-9_-]+)/.exec(s); return m ? m[1] : (/^[A-Za-z0-9_-]{10,}$/.test(s) ? s : ''); }
  return { OneDrive, GDrive, isAudio, extOf, track, driveFolderId };
});
