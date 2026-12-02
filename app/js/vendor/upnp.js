// Vendored from Kutit (https://github.com/PhungP/Kutit) src/core/upnp.js — unmodified copy. Do not edit here.
// UPnP device description parsing and SOAP engine. Transport is injected (`http`) so this runs on Node and on the TV.
(function () {
  const dep = n => (typeof require === 'function' ? require('./' + n) : self.G2P[n]);
  const xml = dep('xml');
  const resolve = (rel, base) => { if (!rel) return ''; try { return new URL(rel, base).href; } catch (e) { return ''; } };
  function parseDeviceDescription(src, locationUrl) {
    const root = xml.parse(src);
    if (root.name !== 'root') throw new Error('upnp: not a device description');
    const dev = xml.find(root, 'device'); if (!dev) throw new Error('upnp: no <device>');
    const base = xml.text(root, 'URLBase') || locationUrl;
    const services = xml.walk(dev, 'service').map(s => ({
      type: xml.text(s, 'serviceType'), id: xml.text(s, 'serviceId'),
      controlUrl: resolve(xml.text(s, 'controlURL'), base), eventSubUrl: resolve(xml.text(s, 'eventSubURL'), base), scpdUrl: resolve(xml.text(s, 'SCPDURL'), base),
    })).filter(s => s.type && s.controlUrl);
    const udn = xml.text(dev, 'UDN').toLowerCase();
    if (!udn) throw new Error('upnp: device has no UDN');
    return { udn, friendlyName: xml.text(dev, 'friendlyName'), manufacturer: xml.text(dev, 'manufacturer'), model: xml.text(dev, 'modelName'),
      modelNumber: xml.text(dev, 'modelNumber'), deviceType: xml.text(dev, 'deviceType'), locationUrl: locationUrl || '', services };
  }
  // newest version of a service family, e.g. findService(d, 'AVTransport')
  function findService(desc, family) {
    const re = new RegExp('^urn:schemas-upnp-org:service:' + family + ':(\\d+)$'); let best = null, bv = -1;
    for (const s of desc.services) { const m = re.exec(s.type); if (m && Number(m[1]) > bv) { best = s; bv = Number(m[1]); } }
    return best;
  }
  const ACTION_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
  function soapEnvelope(serviceType, action, args = []) {
    if (!ACTION_RE.test(action)) throw new Error('soap: invalid action name');
    const body = args.map(([k, v]) => { if (!ACTION_RE.test(k)) throw new Error('soap: invalid argument name'); return '<' + k + '>' + xml.esc(v === undefined || v === null ? '' : v) + '</' + k + '>'; }).join('');
    return '<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:' + action + ' xmlns:u="' + xml.esc(serviceType) + '">' + body + '</u:' + action + '></s:Body></s:Envelope>';
  }
  const soapAction = (serviceType, action) => '"' + serviceType + '#' + action + '"';
  function parseSoapResponse(src, action) {
    const root = xml.parse(src); const body = xml.find(root, 'Body'); if (!body) throw new Error('soap: no Body');
    const fault = xml.find(body, 'Fault'); if (fault) return { fault: parseFault(root) };
    const resp = body.children.find(c => c.name === action + 'Response') || body.children[0];
    if (!resp) throw new Error('soap: empty Body');
    const values = {}; for (const c of resp.children) values[c.name] = c.text;
    return { values };
  }
  function parseFault(srcOrRoot) {
    const root = typeof srcOrRoot === 'string' ? xml.parse(srcOrRoot) : srcOrRoot;
    const err = xml.walk(root, 'UPnPError')[0];
    if (err) return { code: Number(xml.text(err, 'errorCode')) || 0, description: xml.text(err, 'errorDescription'), faultString: xml.text(root, 'Body', 'Fault', 'faultstring') };
    return { code: 0, description: xml.text(root, 'Body', 'Fault', 'faultstring') || 'SOAP fault', faultString: '' };
  }
  // call(): never throws. http({url,method,headers,body,timeoutMs}) -> {status, body} or throws on network/timeout.
  async function call(service, action, args, { http, timeoutMs = 8000, retries = 1 } = {}) {
    const url = service.controlUrl, body = soapEnvelope(service.type, action, args);
    const headers = { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: soapAction(service.type, action) };
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      let res;
      try { res = await http({ url, method: 'POST', headers, body, timeoutMs }); }
      catch (e) { lastErr = e; continue; }                     // retry network errors only
      if (res.status === 200) { try { const p = parseSoapResponse(res.body, action); return p.fault ? { ok: false, kind: 'fault', fault: p.fault } : { ok: true, values: p.values }; } catch (e) { return { ok: false, kind: 'bad-response', error: String(e.message) }; } }
      if (res.status === 500) { try { return { ok: false, kind: 'fault', fault: parseFault(res.body), status: 500 }; } catch (e) { return { ok: false, kind: 'bad-response', status: 500, error: String(e.message) }; } }
      return { ok: false, kind: 'http', status: res.status };   // no retry on definite HTTP answers
    }
    return { ok: false, kind: 'network', error: String(lastErr && lastErr.message || lastErr) };
  }
  const U = { parseDeviceDescription, findService, soapEnvelope, soapAction, parseSoapResponse, parseFault, call, resolve };
  if (typeof module !== 'undefined' && module.exports) module.exports = U; else (self.G2P = self.G2P || {}).upnp = U;
})();
