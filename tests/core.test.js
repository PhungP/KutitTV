const test = require('node:test'), assert = require('node:assert/strict');
const nav = require('../app/js/core/nav.js'), S = require('../app/js/core/search.js'), F = require('../app/js/core/fixtures.js'), I = require('../app/js/core/i18n.js'), StubPlayer = require('../app/js/core/player-stub.js');

test('nextFocus prefers the aligned neighbour and returns null at edges', () => {
  const R = [{ id: 'a', x: 0, y: 0, w: 100, h: 50 }, { id: 'b', x: 120, y: 0, w: 100, h: 50 }, { id: 'c', x: 0, y: 70, w: 100, h: 50 }, { id: 'd', x: 120, y: 70, w: 100, h: 50 }, { id: 'e', x: 400, y: 5, w: 100, h: 50 }];
  assert.equal(nav.nextFocus(R, 'a', 'right'), 'b'); assert.equal(nav.nextFocus(R, 'b', 'right'), 'e'); assert.equal(nav.nextFocus(R, 'a', 'down'), 'c');
  assert.equal(nav.nextFocus(R, 'd', 'up'), 'b'); assert.equal(nav.nextFocus(R, 'a', 'left'), null); assert.equal(nav.nextFocus(R, 'a', 'up'), null); assert.equal(nav.nextFocus(R, 'zz', 'up'), 'a');
});
test('nextFocus does not jump over an aligned item to a diagonal one', () => {
  const R = [{ id: 'k', x: 0, y: 0, w: 80, h: 80 }, { id: 'near', x: 100, y: 0, w: 80, h: 80 }, { id: 'diag', x: 100, y: 200, w: 80, h: 80 }];
  assert.equal(nav.nextFocus(R, 'k', 'right'), 'near'); assert.equal(nav.nextFocus(R, 'k', 'down'), 'diag');
});
test('gridMove: rows, edges, partial last row', () => {
  assert.equal(nav.gridMove(0, 5, 12, 'right'), 1); assert.equal(nav.gridMove(4, 5, 12, 'right'), null); assert.equal(nav.gridMove(0, 5, 12, 'left'), null);
  assert.equal(nav.gridMove(2, 5, 12, 'down'), 7); assert.equal(nav.gridMove(9, 5, 12, 'down'), 11); assert.equal(nav.gridMove(11, 5, 12, 'down'), null); assert.equal(nav.gridMove(7, 5, 12, 'up'), 2); assert.equal(nav.gridMove(3, 5, 12, 'up'), null);
  assert.equal(nav.gridMove(11, 5, 12, 'right'), null); assert.equal(nav.gridMove(0, 1, 0, 'down'), null); assert.equal(nav.gridMove(3, 1, 10, 'down'), 4);
});
test('windowStart scrolls minimally and stays row aligned', () => {
  assert.equal(nav.windowStart(3, 0, 1, 8, 100), 0); assert.equal(nav.windowStart(8, 0, 1, 8, 100), 1); assert.equal(nav.windowStart(2, 5, 1, 8, 100), 2); assert.equal(nav.windowStart(99, 0, 1, 8, 100), 92);
  assert.equal(nav.windowStart(12, 0, 5, 2, 30), 5); assert.equal(nav.windowStart(0, 25, 5, 2, 30), 0); assert.equal(nav.windowStart(0, 0, 1, 8, 3), 0);
});
test('key map covers LG remote codes (Back 461, media keys 415/19/413/417/412)', () => {
  const m = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 13: 'ok', 461: 'back', 415: 'play', 19: 'pause', 413: 'stop', 417: 'ff', 412: 'rw' };
  for (const k in m) assert.equal(nav.keyName(+k), m[k]); assert.equal(nav.keyName(65), null);
});
test('search folds Vietnamese diacritics, matches token prefixes, ANDs tokens', () => {
  const items = [{ t: 'Biển Nhớ', a: 'Trịnh Công Sơn' }, { t: 'Đêm Mưa', a: 'Khánh Ly' }, { t: 'Hạ Trắng', a: 'Trịnh Công Sơn' }, { t: 'Natural', a: 'Céline Dion' }];
  const idx = S.build(items, x => [x.t, x.a]);
  assert.deepEqual(S.query(idx, 'bien'), [0]); assert.deepEqual(S.query(idx, 'TRINH'), [0, 2]); assert.deepEqual(S.query(idx, 'trinh ha'), [2]); assert.deepEqual(S.query(idx, 'dem mua'), [1]); assert.deepEqual(S.query(idx, 'celine nat'), [3]);
  assert.deepEqual(S.query(idx, 'zzz'), []); assert.deepEqual(S.query(idx, ''), []); assert.equal(S.fold('Đặng Thái Sơn'), 'dang thai son');
});
test('search stays fast on 20,000 tracks', () => {
  const items = Array.from({ length: 20000 }, (_, i) => ({ t: 'Bai hat so ' + i, a: 'Nghe si ' + (i % 500) })); const t0 = Date.now(), idx = S.build(items, x => [x.t, x.a]); const tb = Date.now() - t0;
  const t1 = Date.now(); const r = S.query(idx, 'nghe si 42', 50); const tq = Date.now() - t1; assert.ok(r.length > 0 && r.length <= 50); assert.ok(tb < 3000 && tq < 200, 'build ' + tb + 'ms query ' + tq + 'ms');
});
test('fixtures are deterministic and consistent', () => {
  const a = F.build(7), b = F.build(7); assert.equal(a.tracks.length, b.tracks.length); assert.equal(a.tracks[10].title, b.tracks[10].title); assert.ok(a.tracks.length > 300);
  a.albums.forEach(al => al.tracks.forEach(id => assert.equal(a.byId[id].albumId, al.id)));
});
test('i18n falls back to English, then the key', () => { I.set('en'); assert.equal(I.t('home'), 'Home'); I.set('vi'); assert.equal(I.t('home'), 'Trang chủ'); assert.equal(I.t('nope'), 'nope'); I.set('xx'); assert.equal(I.get(), 'vi'); });
test('StubPlayer: queue, repeat, shuffle, seek, prev restarts after 3 s', () => {
  let tick = null; const p = StubPlayer({ setInterval: f => { tick = f; return 1; }, clearInterval() {} }); const L = [1, 2, 3].map(n => ({ id: 't' + n, dur: 10 }));
  p.setQueue(L, 0); assert.equal(p.state.track.id, 't1'); assert.equal(p.state.playing, true);
  for (let i = 0; i < 10; i++) tick(); assert.equal(p.state.track.id, 't2'); assert.equal(p.state.pos, 0);
  p.seek(5); assert.equal(p.state.pos, 5); p.prev(); assert.equal(p.state.pos, 0); assert.equal(p.state.track.id, 't2'); p.prev(); assert.equal(p.state.track.id, 't1');
  p.cycleRepeat(); assert.equal(p.state.repeat, 'all'); p.next(); p.next(); p.next(); assert.equal(p.state.track.id, 't1'); p.cycleRepeat(); assert.equal(p.state.repeat, 'one');
  p.seek(9); tick(); tick(); assert.equal(p.state.track.id, 't1'); p.cycleRepeat(); p.pause(); assert.equal(p.state.playing, false);
  p.setQueue(L, 0); p.cycleRepeat(); p.cycleRepeat(); p.next(); p.next(); p.next(); assert.equal(p.state.playing, false);
  p.setQueue(L, 1); p.toggleShuffle(); assert.equal(p.state.track.id, 't2'); const seen = new Set([p.state.track.id]); for (let i = 0; i < 2; i++) { p.next(); seen.add(p.state.track.id); } assert.equal(seen.size, 3);
});
test('source guard: no optional chaining / nullish coalescing in app code (Chromium 79 safe)', () => {
  const fs = require('fs'), path = require('path'); const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(__dirname, '../app/js')).filter(f => f.endsWith('.js'))) { const s = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, "''"); assert.ok(!/\?\.[a-zA-Z_(\[]/.test(s) && !/\?\?/.test(s), f + ' uses ?. or ??'); }
});
