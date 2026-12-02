// NetworkSourceManager (Phase 2 scope): a UPnP/DLNA MediaServer given by its device-description URL -> browse + crawl into library tracks.
// NOT here (Phase 4): SSDP discovery (needs the JS service), renderer control (UPnPController). The SOAP transport is injected so this runs under Node tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../vendor/upnp.js'), require('../vendor/dlna.js'));
  else { root.KT = root.KT || {}; root.KT.NetworkSource = factory(root.G2P.upnp, root.G2P.dlna); }
})(this, function (upnp, dlna) {
  // XHR transport matching Kutit's http({url,method,headers,body,timeoutMs}) -> {status, body}
  function xhrHttp(XHR) {
    return req => new Promise((res, rej) => { const x = new XHR(); x.open(req.method || 'GET', req.url, true); x.timeout = req.timeoutMs || 15000; Object.keys(req.headers || {}).forEach(k => x.setRequestHeader(k, req.headers[k]));
      x.onload = () => res({ status: x.status, body: x.responseText }); x.onerror = () => rej(new Error('network')); x.ontimeout = () => rej(new Error('timeout')); x.send(req.body === undefined ? null : req.body); });
  }
  // probe(url) -> 'ok' | 'network'. Media servers usually send no CORS headers, so the response is OPAQUE (status unreadable): all we can learn is whether the server
  // answered at all (fetch resolves) or not (rejects / times out). That is exactly the dead-server vs bad-file distinction the player needs.
  function fetchProbe(fetchFn, AC, timeoutMs, setT) {
    return url => new Promise(res => { const ac = AC ? new AC() : null, done = v => { if (ac) { try { ac.abort(); } catch (e) {} } res(v); }; const tm = (setT || setTimeout)(() => done('network'), timeoutMs || 6000);
      try { fetchFn(url, { mode: 'no-cors', cache: 'no-store', headers: { Range: 'bytes=0-0' }, signal: ac ? ac.signal : undefined }).then(() => { clearTimeout(tm); done('ok'); }, () => { clearTimeout(tm); res('network'); }); } catch (e) { clearTimeout(tm); res('network'); } });
  }
  const NetworkSource = {
    xhrHttp, fetchProbe,
    // describe(): fetch + parse device.xml; returns {ok, device, cd} or {ok:false,error}
    async describe(http, locationUrl) {
      try { const r = await http({ url: locationUrl, method: 'GET', headers: {}, timeoutMs: 8000 }); if (r.status !== 200) return { ok: false, error: 'HTTP ' + r.status };
        const device = upnp.parseDeviceDescription(r.body, locationUrl), cd = upnp.findService(device, 'ContentDirectory'); if (!cd) return { ok: false, error: 'Thiết bị không có ContentDirectory' }; return { ok: true, device, cd }; }
      catch (e) { return { ok: false, error: String(e && e.message || e) }; }
    },
    // scan(): crawl the whole library (bounded, cancellable). Returns {tracks, summary}; the caller feeds tracks to LibraryManager.
    async scan(http, cd, o) { o = o || {}; const browse = dlna.makeBrowse(cd, http); return dlna.crawl({ browse, src: o.src || cd.controlUrl, root: o.root || '0', limits: o.limits, shouldCancel: o.shouldCancel, onProgress: o.onProgress, now: o.now }); },
  };
  return NetworkSource;
});
