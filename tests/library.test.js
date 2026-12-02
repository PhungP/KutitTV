const test = require('node:test'), assert = require('node:assert');
global.self = global;
const { LibraryManager } = require('../app/js/engine/library.js');
const PlaylistManager = require('../app/js/engine/playlist-manager.js');
const ArtworkManager = require('../app/js/engine/artwork.js');
const MetadataReader = require('../app/js/engine/metadata.js');
const NetworkSource = require('../app/js/engine/network-source.js');
const { StorageManager, memoryBackend } = require('../app/js/engine/storage.js');

const src = (n, o) => Object.assign({ url: 'http://nas/' + n + '.flac', title: 'Bài ' + n, artist: 'Trịnh Công Sơn', album: 'Album 1', genre: 'Nhạc Việt', track: n, durationSec: 200, codec: 'FLAC', bits: 24, sampleRate: 96000, src: 'nas' }, o);

test('Library: builds albums/artists/genres, stable ids, idempotent add, in-place arrays, revision', () => {
  const m = LibraryManager(), lib = m.lib, ref = lib.tracks;
  assert.equal(m.addSourceTracks([src(2), src(1), src(3, { album: 'Album 2', artist: 'Khánh Ly' })]), 3);
  assert.equal(lib.tracks, ref, 'same array object'); assert.equal(lib.tracks.length, 3); assert.equal(lib.albums.length, 2); assert.equal(lib.artists.length, 2); assert.equal(lib.genres.length, 1);
  const al = lib.albums.find(a => a.title === 'Album 1'); assert.deepEqual(al.tracks.map(id => lib.byId[id].no), [1, 2]);
  const id1 = lib.tracks[0].id, rev = lib.rev; assert.equal(m.addSourceTracks([src(1)]), 0); assert.ok(lib.rev > rev); assert.equal(lib.byId[id1].bits, 24);
});

test('Library: missing metadata is left unknown (0/empty), never invented', () => {
  const m = LibraryManager(); m.addSourceTracks([{ url: 'http://nas/x.mp3', title: 'X', src: 'nas' }]); const t = m.lib.tracks[0];
  assert.equal(t.bits, 0); assert.equal(t.sr, 0); assert.equal(t.dur, 0); assert.equal(t.artist, ''); assert.equal(m.lib.albums[0].title, '(không album)');
});

test('Library: snapshot/restore roundtrip and removeSource', () => {
  const a = LibraryManager(); a.addSourceTracks([src(1), src(2), src(3, { src: 'other' })]); const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const b = LibraryManager(); assert.equal(b.restore(snap), 3); assert.equal(b.lib.tracks.length, 3); assert.equal(b.removeSource('other'), 1); assert.equal(b.lib.tracks.length, 2);
});

test('Library: 10,000 tracks rebuild is fast enough', () => {
  const m = LibraryManager(), list = []; for (let i = 0; i < 10000; i++) list.push(src(i % 12 + 1, { url: 'http://nas/' + i + '.flac', album: 'A' + (i % 900), artist: 'Ar' + (i % 120) }));
  const t0 = Date.now(); m.addSourceTracks(list); const ms = Date.now() - t0; assert.equal(m.lib.tracks.length, 10000); assert.ok(ms < 3000, 'rebuild ms ' + ms);
});

test('PlaylistManager: favorites, recents (bounded, dedup), playlists, persistence, view prunes unknown ids', async () => {
  const st = StorageManager(memoryBackend()), p = PlaylistManager(st, { maxRecent: 3 });
  assert.equal(p.toggleFav('a'), true); assert.equal(p.toggleFav('a'), false); p.toggleFav('b'); ['1', '2', '3', '2', '4'].forEach(i => p.pushRecent(i)); assert.deepEqual(p.recentIds(), ['4', '2', '3']);
  const id = p.create('Sáng'); assert.equal(p.add(id, ['a', 'b', 'a']), 2); await new Promise(r => setTimeout(r, 5));
  const q = PlaylistManager(st); assert.equal(await q.load(), true); assert.deepEqual(q.favIds(), ['b']); assert.equal(q.lists()[0].name, 'Sáng');
  const v = q.view({ a: {}, '2': {} }); assert.deepEqual(v.playlists[0].ids, ['a']); assert.deepEqual(v.favorites, []);
});

test('ArtworkManager: concurrency limit, dedup, LRU bound, negative cache expires', async () => {
  let running = 0, peak = 0, calls = 0, fail = new Set(['bad']), now = 0; const gates = [];
  const load = url => { calls++; running++; peak = Math.max(peak, running); return new Promise((res, rej) => gates.push(() => { running--; fail.has(url) ? rej(new Error('x')) : res(); })); };
  const a = ArtworkManager(load, { max: 2, concurrency: 2, negativeMs: 1000, now: () => now });
  const ps = ['u1', 'u2', 'u3', 'u1'].map(u => a.ensure(u)); assert.equal(peak, 2); assert.equal(calls, 2);
  while (gates.length) { gates.shift()(); await new Promise(r => setImmediate(r)); } assert.deepEqual(await Promise.all(ps), [true, true, true, true]); assert.equal(calls, 3);
  const b = a.ensure('bad'); gates.shift()(); assert.equal(await b, false); assert.equal(await a.ensure('bad'), false); assert.equal(calls, 4); now = 2000; const c = a.ensure('bad'); assert.equal(calls, 5); gates.shift()(); await c;
  assert.ok(a.stats().loaded <= 2);
});

test('MetadataReader: reads FLAC technical info through Range reads (synthetic STREAMINFO)', async () => {
  const bytes = new Uint8Array(4 + 4 + 34 + 4); bytes.set([0x66, 0x4c, 0x61, 0x43], 0); bytes[4] = 0x80; bytes[7] = 34; // last-block STREAMINFO
  const sr = 96000, ch = 2, bps = 24, total = 96000 * 10; const v = (sr << 12) | ((ch - 1) << 9) | ((bps - 1) << 4) | 0; // sr(20) ch-1(3) bps-1(5) ... packed below
  const o = 8 + 10; bytes[o] = (sr >> 12) & 255; bytes[o + 1] = (sr >> 4) & 255; bytes[o + 2] = ((sr & 15) << 4) | (((ch - 1) & 7) << 1) | (((bps - 1) >> 4) & 1); bytes[o + 3] = (((bps - 1) & 15) << 4) | ((total / 2 ** 32) & 15); bytes[o + 4] = (total >>> 24) & 255; bytes[o + 5] = (total >>> 16) & 255; bytes[o + 6] = (total >>> 8) & 255; bytes[o + 7] = total & 255;
  const reqs = []; const http = async (url, h) => { reqs.push(h.Range); const m = /bytes=(\d+)-(\d+)/.exec(h.Range); return { status: 206, bytes: bytes.slice(+m[1], +m[2] + 1), total: bytes.length }; };
  const t = await MetadataReader(http).read({ id: 'x', url: 'http://nas/a.flac', path: 'Album/#0$folders$f1$*i2' }); assert.equal(t.codec, 'FLAC'); assert.equal(t.sampleRate, 96000); assert.equal(t.bits, 24); assert.ok(reqs.every(r => /^bytes=\d+-\d+$/.test(r)));
});

// ---- fake MediaServer: ContentDirectory over an injected http
const DESC = '<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaServer:1</deviceType><friendlyName>NAS</friendlyName><UDN>uuid:abc</UDN><serviceList><service><serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType><serviceId>urn:upnp-org:serviceId:ContentDirectory</serviceId><controlURL>/cd/control</controlURL><eventSubURL>/cd/ev</eventSubURL><SCPDURL>/cd/scpd</SCPDURL></service></serviceList></device></root>';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cont = (id, p, t) => '<container id="' + id + '" parentID="' + p + '" childCount="1"><dc:title>' + t + '</dc:title><upnp:class>object.container</upnp:class></container>';
const item = (id, p, t, n) => '<item id="' + id + '" parentID="' + p + '"><dc:title>' + t + '</dc:title><upnp:artist>Khánh Ly</upnp:artist><upnp:album>Hạ trắng</upnp:album><upnp:class>object.item.audioItem.musicTrack</upnp:class><upnp:originalTrackNumber>' + n + '</upnp:originalTrackNumber><res protocolInfo="http-get:*:audio/flac:*" size="30000000" duration="0:03:20.000" sampleFrequency="96000" bitsPerSample="24" nrAudioChannels="2">http://nas:9790/m/' + id + '.flac</res></item>';
const TREE = { '0': [cont('f', '0', 'Folders')], f: [cont('a', 'f', 'Hạ trắng')], a: [item('1', 'a', 'Một', 1), item('2', 'a', 'Hai', 2), '<item id="9" parentID="a"><dc:title>clip</dc:title><upnp:class>object.item.videoItem</upnp:class></item>'] };
function fakeHttp(log) { return async req => { log.push(req.method + ' ' + req.url); if (req.method === 'GET') return { status: 200, body: DESC };
  const id = /<ObjectID>([^<]*)</.exec(req.body)[1], kids = TREE[id] || [], start = +/<StartingIndex>(\d+)</.exec(req.body)[1], cnt = +/<RequestedCount>(\d+)</.exec(req.body)[1], page = kids.slice(start, start + cnt);
  const didl = '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">' + page.join('') + '</DIDL-Lite>';
  return { status: 200, body: '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:BrowseResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><Result>' + esc(didl) + '</Result><NumberReturned>' + page.length + '</NumberReturned><TotalMatches>' + kids.length + '</TotalMatches></u:BrowseResponse></s:Body></s:Envelope>' }; }; }

test('NetworkSource: describe + scan a fake DLNA server into library tracks (audio only, real metadata from DIDL)', async () => {
  const log = [], http = fakeHttp(log), d = await NetworkSource.describe(http, 'http://nas:9791/Upnp/device.xml'); assert.equal(d.ok, true); assert.equal(d.cd.controlUrl, 'http://nas:9791/cd/control');
  const { tracks, summary } = await NetworkSource.scan(http, d.cd, { src: 'nas' }); assert.equal(tracks.length, 2, JSON.stringify(summary)); assert.equal(tracks[0].bits, 24); assert.equal(tracks[0].sampleRate, 96000); assert.equal(tracks[0].durationSec, 200);
  const m = LibraryManager(); m.addSourceTracks(tracks); assert.equal(m.lib.albums.length, 1); assert.equal(m.lib.albums[0].title, 'Hạ trắng'); assert.equal(m.lib.tracks[0].url.indexOf('http://nas:9790/'), 0);
});

test('NetworkSource: describe reports unreachable servers instead of throwing', async () => {
  const r = await NetworkSource.describe(async () => { throw new Error('network'); }, 'http://nowhere/device.xml'); assert.equal(r.ok, false); assert.match(r.error, /network/);
});

test('NetworkSource.fetchProbe: server answered (even opaque) = ok; refused/timeout = network', async () => {
  const ok = NetworkSource.fetchProbe(async () => ({ type: 'opaque' }), null, 50), dead = NetworkSource.fetchProbe(async () => { throw new TypeError('Failed to fetch'); }, null, 50), hang = NetworkSource.fetchProbe(() => new Promise(() => {}), null, 20);
  assert.equal(await ok('http://x/a.flac'), 'ok'); assert.equal(await dead('http://x/a.flac'), 'network'); assert.equal(await hang('http://x/a.flac'), 'network');
});

test('Library: albums group by folder; compilations become one album; disc folders merge; folder name fills a missing album tag', () => {
  const m = LibraryManager(), P = (dir, n, o) => src(n, Object.assign({ path: dir + '/#' + n, url: 'http://nas/' + dir + n }, o));
  m.addSourceTracks([P('Music/Various/Hits', 1, { album: 'Hits', artist: 'A' }), P('Music/Various/Hits', 2, { album: 'Hits', artist: 'B' }), P('Music/X/Box/CD1', 3, { album: 'Box', artist: 'X' }), P('Music/X/Box/CD2', 4, { album: 'Box', artist: 'X' }), P('Music/Y/Untitled', 5, { album: '', artist: 'Y' })]);
  const al = m.lib.albums, by = t => al.find(a => a.title === t);
  assert.equal(al.length, 3); assert.equal(by('Hits').artist, 'Nhiều nghệ sĩ'); assert.equal(by('Hits').tracks.length, 2); assert.equal(by('Box').tracks.length, 2); assert.ok(by('Untitled'));
});
