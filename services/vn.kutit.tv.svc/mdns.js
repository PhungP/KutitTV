// Minimal mDNS (RFC 6762) for finding Google Cast devices: build one PTR query, parse responses. Pure functions; sockets live in svc.js. Node 12 compatible.
'use strict';
var SERVICE = '_googlecast._tcp.local', MCAST = '224.0.0.251', PORT = 5353;
function encName(name) { var parts = name.split('.'), out = []; parts.forEach(function (p) { var b = Buffer.from(p, 'utf8'); out.push(Buffer.from([b.length]), b); }); out.push(Buffer.from([0])); return Buffer.concat(out); }
// type 12 = PTR, 1 = A. QU bit (0x8000) asks for a unicast reply to our ephemeral port (we never bind 5353, which the TV's own mDNS may own).
function buildQuery(name, type) { var h = Buffer.alloc(12); h.writeUInt16BE(1, 4); var q = Buffer.alloc(4); q.writeUInt16BE(type || 12, 0); q.writeUInt16BE(0x8001, 2); return Buffer.concat([h, encName(name || SERVICE), q]); }
function readName(buf, off) { var labels = [], jumped = false, end = off, guard = 0;
  while (guard++ < 64) { if (off >= buf.length) throw new Error('mdns: truncated name'); var len = buf[off];
    if (len === 0) { if (!jumped) end = off + 1; break; }
    if ((len & 0xc0) === 0xc0) { var ptr = ((len & 0x3f) << 8) | buf[off + 1]; if (!jumped) end = off + 2; jumped = true; off = ptr; continue; }
    labels.push(buf.toString('utf8', off + 1, off + 1 + len)); off += 1 + len; if (!jumped) end = off; }
  return { name: labels.join('.'), next: end }; }
function parse(buf) { // -> [{name,type,ttl,data}]
  if (buf.length < 12) return []; var qd = buf.readUInt16BE(4), an = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10), off = 12, out = [];
  try { for (var i = 0; i < qd; i++) { off = readName(buf, off).next + 4; }
    for (var j = 0; j < an; j++) { var n = readName(buf, off); off = n.next; var type = buf.readUInt16BE(off), ttl = buf.readUInt32BE(off + 4), rdlen = buf.readUInt16BE(off + 8), rd = off + 10, data = null; if (rd + rdlen > buf.length) break;
      if (type === 12) data = readName(buf, rd).name;
      else if (type === 33) { var t = readName(buf, rd + 6); data = { port: buf.readUInt16BE(rd + 4), target: t.name }; }
      else if (type === 1 && rdlen === 4) data = buf[rd] + '.' + buf[rd + 1] + '.' + buf[rd + 2] + '.' + buf[rd + 3];
      else if (type === 16) { var kv = {}, p = rd; while (p < rd + rdlen) { var l = buf[p]; var s = buf.toString('utf8', p + 1, p + 1 + l); var e = s.indexOf('='); if (e > 0) kv[s.slice(0, e)] = s.slice(e + 1); p += 1 + l; } data = kv; }
      out.push({ name: n.name, type: type, ttl: ttl, data: data }); off = rd + rdlen; } } catch (e) { /* keep what parsed */ }
  return out; }
// Merge records from any number of packets into device list [{id,name,ip,port,model}]. Devices without an address yet are returned in `missing` (host names to query for A).
function collect(recordSets) { var ptr = {}, srv = {}, txt = {}, a = {};
  recordSets.forEach(function (recs) { recs.forEach(function (r) { if (!r.data) return; var k = r.name.toLowerCase();
    if (r.type === 12 && k === SERVICE) ptr[String(r.data).toLowerCase()] = r.data; else if (r.type === 33) srv[k] = r.data; else if (r.type === 16) txt[k] = r.data; else if (r.type === 1) a[k] = r.data; }); });
  var devices = [], missing = [];
  Object.keys(ptr).forEach(function (k) { var s = srv[k]; if (!s) return; var ip = a[s.target.toLowerCase()]; if (!ip) { missing.push(s.target); return; } var t = txt[k] || {}, inst = ptr[k].replace('.' + SERVICE, '');
    devices.push({ id: t.id || inst, name: t.fn || inst, ip: ip, port: s.port, model: t.md || '' }); });
  return { devices: devices, missing: missing }; }
module.exports = { SERVICE: SERVICE, MCAST: MCAST, PORT: PORT, buildQuery: buildQuery, parse: parse, collect: collect, encName: encName };
