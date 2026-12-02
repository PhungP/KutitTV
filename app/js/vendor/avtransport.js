// Vendored from Kutit src/core/avtransport.js — unmodified copy.
// AVTransport + RenderingControl wrappers, DIDL-Lite metadata, time helpers.
(function () {
  const dep = n => (typeof require === 'function' ? require('./' + n) : self.G2P[n]);
  const xml = dep('xml'), upnp = dep('upnp');
  const pad = n => String(n).padStart(2, '0');
  function formatTime(sec) { if (!Number.isFinite(sec) || sec < 0) throw new Error('time: invalid seconds'); const s = Math.floor(sec); return Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); }
  function parseTime(t) { const m = /^(\d+):(\d{2}):(\d{2})(?:\.\d+)?$/.exec(String(t || '').trim()); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null; }
  const MIME = { mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/opus', dsf: 'audio/x-dsf', dff: 'audio/x-dff' };
  const mimeFor = name => { const m = /\.([a-z0-9]+)$/i.exec(name || ''); return (m && MIME[m[1].toLowerCase()]) || 'application/octet-stream'; };   // no optional chaining: also loaded by Node 12 on the TV
  function didl({ id = '1', title = '', artist = '', album = '', mime, url, pn = '', duration, size }) {
    if (!/^https?:\/\//i.test(url || '')) throw new Error('didl: url must be http(s)');
    const pi = 'http-get:*:' + mime + ':' + (pn ? 'DLNA.ORG_PN=' + pn + ';' : '') + 'DLNA.ORG_OP=01';
    const res = '<res protocolInfo="' + xml.esc(pi) + '"' + (duration !== undefined ? ' duration="' + formatTime(duration) + '"' : '') + (size !== undefined ? ' size="' + Number(size) + '"' : '') + '>' + xml.esc(url) + '</res>';
    return '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="' + xml.esc(id) + '" parentID="0" restricted="1"><dc:title>' + xml.esc(title) + '</dc:title>' +
      (artist ? '<upnp:artist>' + xml.esc(artist) + '</upnp:artist>' : '') + (album ? '<upnp:album>' + xml.esc(album) + '</upnp:album>' : '') + '<upnp:class>object.item.audioItem.musicTrack</upnp:class>' + res + '</item></DIDL-Lite>';
  }
  function client(desc, http, opts = {}) {
    const av = upnp.findService(desc, 'AVTransport'), rc = upnp.findService(desc, 'RenderingControl');
    const o = { http, ...opts };
    const need = (s, n) => { if (!s) throw new Error('device has no ' + n); return s; };
    const A = async (a, args) => upnp.call(need(av, 'AVTransport'), a, [['InstanceID', 0], ...args], o);
    const R = async (a, args) => upnp.call(need(rc, 'RenderingControl'), a, [['InstanceID', 0], ...args], o);
    const clampVol = v => { const n = Math.round(Number(v)); if (!Number.isFinite(n)) throw new Error('volume: not a number'); return Math.min(100, Math.max(0, n)); };
    return {
      hasAVTransport: !!av, hasRenderingControl: !!rc,
      setUri: (url, meta) => A('SetAVTransportURI', [['CurrentURI', url], ['CurrentURIMetaData', meta || '']]),
      play: () => A('Play', [['Speed', 1]]), pause: () => A('Pause', []), stop: () => A('Stop', []),
      seek: sec => A('Seek', [['Unit', 'REL_TIME'], ['Target', formatTime(sec)]]),
      async transportInfo() { const r = await A('GetTransportInfo', []); return r.ok ? { ok: true, state: r.values.CurrentTransportState, status: r.values.CurrentTransportStatus } : r; },
      async positionInfo() { const r = await A('GetPositionInfo', []); return r.ok ? { ok: true, duration: parseTime(r.values.TrackDuration), position: parseTime(r.values.RelTime), uri: r.values.TrackURI || '' } : r; },
      mediaInfo: () => A('GetMediaInfo', []),
      async getVolume() { const r = await R('GetVolume', [['Channel', 'Master']]); return r.ok ? { ok: true, volume: Number(r.values.CurrentVolume) } : r; },
      setVolume: async v => R('SetVolume', [['Channel', 'Master'], ['DesiredVolume', clampVol(v)]]),
      async getMute() { const r = await R('GetMute', [['Channel', 'Master']]); return r.ok ? { ok: true, mute: r.values.CurrentMute === '1' } : r; },
      setMute: m => R('SetMute', [['Channel', 'Master'], ['DesiredMute', m ? 1 : 0]]),
    };
  }
  const V = { formatTime, parseTime, mimeFor, didl, client };
  if (typeof module !== 'undefined' && module.exports) module.exports = V; else (self.G2P = self.G2P || {}).avtransport = V;
})();
