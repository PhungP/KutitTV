// Focus "crawl": paste into the console of the running app (http://localhost:8765 or the TV inspector). Not a Node test.
// For every screen it presses a key sequence and asserts: exactly one focused element, inside the 5% safe area, nothing below the safe bottom, no JS errors.
(function () {
  const K = (c, n) => { for (let i = 0; i < (n || 1); i++) document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: c, bubbles: true, cancelable: true })); };
  const errs = []; window.addEventListener('error', e => errs.push(String(e.message)));
  const ids = ['home', 'now', 'library', 'artists', 'albums', 'genres', 'folders', 'search', 'playlists', 'queue', 'settings', 'browse'], issues = [];
  __kt.player.setQueue(__kt.ctx.lib.tracks.slice(0, 30), 0);
  const chk = (id, step) => { const n = document.querySelectorAll('.f').length; if (n !== 1) issues.push(id + ' @' + step + ': ' + n + ' focused elements'); const el = document.querySelector('.f'); if (el) { const r = el.getBoundingClientRect(); if (r.bottom > 1032 || r.top < 48 || r.right > 1830 || r.left < 90) issues.push(id + ' @' + step + ': focus outside safe area ' + JSON.stringify([r.left | 0, r.top | 0, r.right | 0, r.bottom | 0])); } };
  ids.forEach(id => { __kt.go(id); chk(id, 'enter'); [[40, 3], [39, 3], [40, 2], [38, 4], [37, 5], [39, 1], [40, 12], [38, 30]].forEach((s, i) => { K(s[0], s[1]); chk(id, 'seq' + i); });
    const bad = [].slice.call(document.querySelectorAll('.frame *')).filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 1032; }).length; if (bad) issues.push(id + ': ' + bad + ' elements below safe bottom'); K(461); });
  return { issues, errs };
})();
