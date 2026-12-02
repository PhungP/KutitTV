const test = require('node:test'), assert = require('assert'), A = require('../app/js/engine/art-online.js');
const mk = (routes, calls) => async u => { calls.push(u); for (const k in routes) if (u.indexOf(k) >= 0) { const v = routes[k]; if (v instanceof Error) throw v; return v; } return {}; };
const mem = () => { const m = {}; return { get: k => m[k], set: (k, v) => { m[k] = v; }, m }; };
const base = f => ({ fetchJson: f, gapMs: 0, sleep: () => Promise.resolve() });
test('cleanAlbum strips format/year noise and artist prefix', () => {
  assert.strictEqual(A.cleanAlbum('24bit - Adele - 21 [FLAC] (2011)', 'Adele'), '21');
  assert.strictEqual(A.cleanAlbum('Candle In The Wind (1998) [FLAC]', 'X'), 'Candle In The Wind'); });
test('iTunes hit gives 600px url and is cached', async () => { const calls = [], s = mem(); const a = A(Object.assign(base(mk({ itunes: { results: [{ collectionName: '21', artistName: 'Adele', artworkUrl100: 'https://x/a/100x100bb.jpg' }] } }, calls)), { store: s }));
  assert.strictEqual(await a.find('Adele', '21'), 'https://x/a/600x600bb.jpg'); assert.strictEqual(await a.find('Adele', '21'), 'https://x/a/600x600bb.jpg'); assert.strictEqual(calls.length, 1); });
test('wrong artist is rejected, falls back to MusicBrainz/CAA', async () => { const calls = []; const a = A(base(mk({ itunes: { results: [{ collectionName: '21', artistName: 'Someone Else', artworkUrl100: 'https://x/100x100bb.jpg' }] }, musicbrainz: { releases: [{ id: 'abc', score: 100, title: '21' }] } }, calls)));
  assert.strictEqual(await a.find('Adele', '21'), 'https://coverartarchive.org/release/abc/front-500'); });
test('miss is cached as empty; network error is not cached', async () => { const calls = [], s = mem(); const a = A(Object.assign(base(mk({}, calls)), { store: s })); assert.strictEqual(await a.find('A', 'Nothing Here'), ''); assert.strictEqual(await a.find('A', 'Nothing Here'), ''); assert.strictEqual(calls.length, 2);
  const b = A(Object.assign(base(mk({ itunes: new Error('net') }, [])), { store: mem() })); assert.strictEqual(await b.find('A', 'Z'), ''); assert.strictEqual(b.cached('A', 'Z'), undefined); });
test('compilations search by title only', async () => { const calls = []; const a = A(base(mk({ itunes: { results: [] } }, calls))); await a.find('Nhiều nghệ sĩ', 'Greatest Hits'); assert.ok(!/Nhi/.test(decodeURIComponent(calls[0]))); });
test('unknown artist requires an exact, reasonably long title', async () => { const r = { results: [{ collectionName: 'LH2 Deluxe', artistName: 'X', artworkUrl100: 'https://x/100x100bb.jpg' }, { collectionName: 'LH2', artistName: 'Y', artworkUrl100: 'https://y/100x100bb.jpg' }] };
  assert.strictEqual(await A(base(mk({ itunes: r }, []))).find('', 'LH2'), ''); r.results.push({ collectionName: 'Tokyo Square', artistName: 'Z', artworkUrl100: 'https://z/100x100bb.jpg' }); assert.strictEqual(await A(base(mk({ itunes: r }, []))).find('', 'Tokyo Square'), 'https://z/600x600bb.jpg'); });
