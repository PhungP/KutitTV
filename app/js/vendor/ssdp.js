// Vendored from Kutit src/core/ssdp.js — unmodified copy.
// SSDP packet construction and response parsing (pure functions; sockets live in the net Worker).
(function () {
  const MCAST = '239.255.255.250', PORT = 1900;
  const TARGETS = ['urn:schemas-upnp-org:device:MediaRenderer:1', 'urn:schemas-upnp-org:device:MediaRenderer:2', 'upnp:rootdevice'];
  function buildMSearch(st, { mx = 2, host = MCAST + ':' + PORT } = {}) {
    if (!/^[\x21-\x7e]+$/.test(st)) throw new Error('ssdp: invalid ST');
    if (!Number.isInteger(mx) || mx < 1 || mx > 5) throw new Error('ssdp: MX must be 1..5');
    return 'M-SEARCH * HTTP/1.1\r\nHOST: ' + host + '\r\nMAN: "ssdp:discover"\r\nMX: ' + mx + '\r\nST: ' + st + '\r\n\r\n';
  }
  // Returns null for anything that is not a well-formed 200 response or NOTIFY alive.
  function parseResponse(text) {
    if (typeof text !== 'string' || text.length > 4096) return null;
    const lines = text.split(/\r?\n/); const first = lines[0] || '';
    const isResp = /^HTTP\/1\.1 200 /.test(first), isNotify = /^NOTIFY \* HTTP\/1\.1/.test(first);
    if (!isResp && !isNotify) return null;
    const h = {};
    for (const l of lines.slice(1)) { const k = l.indexOf(':'); if (k > 0) h[l.slice(0, k).trim().toLowerCase()] = l.slice(k + 1).trim(); }
    if (isNotify && (h.nts || '').toLowerCase() !== 'ssdp:alive') return null;
    const st = h.st || h.nt || ''; const usn = h.usn || '';
    const location = h.location || '';
    if (!/^https?:\/\/[^\s/]+/i.test(location)) return null;
    const udn = udnFromUsn(usn);
    if (!udn) return null;
    return { kind: isResp ? 'response' : 'notify', st, usn, udn, location, server: h.server || '', maxAge: maxAge(h['cache-control']) };
  }
  const udnFromUsn = usn => { const m = /^(uuid:[^:\s]+)/i.exec(usn || ''); return m ? m[1].toLowerCase() : ''; };
  const maxAge = cc => { const m = /max-age\s*=\s*(\d+)/i.exec(cc || ''); return m ? Number(m[1]) : 1800; };
  // Keep one entry per UDN (latest LOCATION wins); cap the number of devices to avoid unbounded growth.
  function dedupe(list, cap = 64) { const by = new Map(); for (const r of list) { if (!r || !r.udn) continue; if (by.has(r.udn) || by.size < cap) by.set(r.udn, r); } return [...by.values()]; }
  const ipOf = loc => { const m = /^https?:\/\/(\[[^\]]+\]|[^:/]+)/i.exec(loc); return m ? m[1] : ''; };
  const S = { MCAST, PORT, TARGETS, buildMSearch, parseResponse, udnFromUsn, dedupe, ipOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = S; else (self.G2P = self.G2P || {}).ssdp = S;
})();
