// Network discovery + the Luna bridge to the KutitTV JS service. Everything platform-specific is injected (luna, http) so it runs under Node tests.
//  find(): service SSDP -> fetch each device.xml (app-side XHR, which works on webOS) -> classify MediaServer (ContentDirectory) / MediaRenderer (AVTransport).
//  rangeHttp(): byte ranges through the service, for servers that send no CORS headers (MetadataReader's http).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../vendor/upnp.js'));
  else { root.KT = root.KT || {}; root.KT.discovery = factory(root.G2P.upnp); }
})(this, function (upnp) {
  const SVC = 'luna://vn.kutit.tv.svc/';
  // Luna through PalmServiceBridge (what webOSTV.js wraps). Resolves {returnValue:false,error} on any failure; never rejects.
  function lunaBridge(Bridge) {
    return (method, params, ms) => new Promise(res => { let done = false; const fin = o => { if (!done) { done = true; res(o); } };
      try { const b = new Bridge(); b.onservicecallback = m => { let o; try { o = JSON.parse(m); } catch (e) { o = { returnValue: false, error: 'bad reply' }; } fin(o); }; b.call(SVC + method, JSON.stringify(params || {})); }
      catch (e) { fin({ returnValue: false, error: String(e && e.message || e) }); } setTimeout(() => fin({ returnValue: false, error: 'timeout' }), ms || 12000); });
  }
  // Luna subscription (stays open; the service stays alive while it does). onMsg gets every reply. -> { cancel() }
  function lunaSub(Bridge) { return (method, params, onMsg) => { const b = new Bridge(); b.onservicecallback = m => { let o; try { o = JSON.parse(m); } catch (e) { o = { returnValue: false, error: 'bad reply' }; } onMsg(o); }; b.call(SVC + method, JSON.stringify(Object.assign({ subscribe: true }, params || {}))); return { cancel() { try { b.cancel(); } catch (e) { /* ignore */ } } }; }; }
  // Google Cast speakers (mDNS, in the service) -> same device shape as find()
  async function findCast(luna, o) { o = o || {}; const r = await luna('castDiscover', { waitMs: o.waitMs || 3500 }, (o.waitMs || 3500) + 6000); if (!r || !r.returnValue) return [];
    return (r.devices || []).map(d => ({ udn: 'cast:' + d.id, name: d.name, kind: 'renderer', cast: true, location: '', ip: d.ip, port: d.port, model: d.model, manufacturer: 'Google Cast' })); }
  // io for CastRendererPlayer: the CASTV2 session lives in the service, held by the subscription
  function castIo(luna, sub, d) { let s = null; return {
    open: onEvent => new Promise((res, rej) => { let first = true; s = sub('castOpen', { ip: d.ip, port: d.port }, o => { if (first) { first = false; if (o.returnValue && o.event === 'connected') res(); else rej(new Error(o.error || 'cast connect failed')); return; } onEvent(o); }); setTimeout(() => { if (first) { first = false; rej(new Error('cast connect timeout')); } }, 12000); }),
    cmd: (action, params) => luna('castCmd', Object.assign({ ip: d.ip, action }, params || {}), 30000),
    close() { try { luna('castCmd', { ip: d.ip, action: 'close' }, 3000); } catch (e) { /* ignore */ } if (s) { s.cancel(); s = null; } } }; }
  const ipOf = loc => { const m = /^https?:\/\/([^:/]+)/i.exec(loc || ''); return m ? m[1] : ''; };
  async function find(luna, http, o) {
    o = o || {}; const r = await luna('discover', { waitMs: o.waitMs || 3500 }, (o.waitMs || 3500) + 6000);
    if (!r || !r.returnValue) return { ok: false, error: (r && r.error) || 'service unavailable', devices: [] };
    const out = await Promise.all((r.devices || []).map(async d => {
      try { const res = await http({ url: d.location, method: 'GET', headers: {}, timeoutMs: 5000 }); if (res.status !== 200) return null;
        const desc = upnp.parseDeviceDescription(res.body, d.location), cd = upnp.findService(desc, 'ContentDirectory'), av = upnp.findService(desc, 'AVTransport');
        const kind = cd ? 'server' : av ? 'renderer' : ''; if (!kind) return null;
        return { udn: desc.udn, name: desc.friendlyName || ipOf(d.location), kind, location: d.location, ip: ipOf(d.location), model: desc.model, manufacturer: desc.manufacturer, desc };
      } catch (e) { return null; } }));
    const seen = new Set(), list = out.filter(x => x && !seen.has(x.udn + x.kind) && seen.add(x.udn + x.kind));
    list.sort((a, b) => a.name.localeCompare(b.name)); return { ok: true, devices: list };
  }
  const b64ToBytes = (s, atobFn) => { const bin = (atobFn || atob)(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  // http(url, {Range:'bytes=a-b'}) -> {status, bytes, total}
  function rangeHttp(luna, atobFn) {
    return async (url, headers) => { const m = /bytes=(\d+)-(\d+)/.exec((headers && headers.Range) || ''); const start = m ? +m[1] : 0, len = m ? +m[2] - start + 1 : 65536;
      const r = await luna('range', { url, start, len }, 15000); if (!r || !r.returnValue) throw new Error((r && r.error) || 'range failed'); return { status: r.status, total: r.total || 0, bytes: b64ToBytes(r.b64 || '', atobFn) }; };
  }
  return { lunaBridge, lunaSub, findCast, castIo, find, rangeHttp, b64ToBytes, ipOf };
});
