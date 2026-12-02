(function () {
  const KT = window.KT = window.KT || {};
  KT.h = function (tag, attrs) {
    const el = document.createElement(tag); attrs = attrs || {};
    for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k === 'style') el.style.cssText = v; else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; if (c == null || c === false) continue; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }
    return el;
  };
  const hue = KT.hue = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return x % 360; };
  // placeholder artwork (Phase 3 ArtworkManager supplies the real image): two-hue gradient + initial letter
  KT.artworkMgr = null;   // set by main.js in real mode
  KT.art = function (cls, key, label, url) { const el = KT.art0(cls, key, label); if (url && KT.artworkMgr) { const show = () => { el.style.backgroundImage = 'url("' + url + '")'; el.style.backgroundSize = 'cover'; el.setAttribute('data-i', ''); }; if (KT.artworkMgr.has(url)) show(); else KT.artworkMgr.ensure(url).then(ok => { if (ok) show(); }); } return el; };
  KT.art0 = function (cls, key, label) { const a = hue(key), b = (a + 48) % 360; return KT.h('div', { class: cls, 'data-i': (label || key).charAt(0).toUpperCase(), style: 'background:linear-gradient(145deg,hsl(' + a + ',34%,30%),hsl(' + b + ',38%,14%))' }); };
  KT.fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
  KT.cmp = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('vi').compare : (a, b) => String(a).localeCompare(b, 'vi');
  KT.qualityLine = t => t ? [t.fmt, t.bits ? t.bits + '-bit' : '', t.sr ? (t.sr / 1000) + ' kHz' : ''].filter(Boolean).join('  ·  ') : '';
  // Group: a set of [data-f] elements navigated by geometry (button rows, keyboard, tile rows). key(dir) -> true if focus moved
  KT.Group = function (root) {
    const g = { root, cur: null, active: false };
    const els = () => Array.prototype.slice.call(root.querySelectorAll('[data-f]'));
    const rects = () => els().map((e, i) => { const r = e.getBoundingClientRect(); return { id: i, x: r.left, y: r.top, w: r.width, h: r.height }; });
    g.set = function (el) { els().forEach(e => e.classList.remove('f')); g.cur = el; if (el && g.active) el.classList.add('f'); };
    g.activate = function (on, first) { g.active = on; if (on) { const list = els(); if (!g.cur || list.indexOf(g.cur) < 0) g.cur = (first && root.querySelector(first)) || list[0] || null; } g.set(g.cur); return !!g.cur; };
    g.key = function (dir) { const list = els(), i = list.indexOf(g.cur); const n = KT.nav.nextFocus(rects(), i, dir); if (n == null) return false; g.set(list[n]); return true; };
    g.ok = function () { if (g.cur && g.cur._ok) g.cur._ok(); };
    g.bind = function (el, fn) { el._ok = fn; el.addEventListener('mouseenter', () => { if (g.active) g.set(el); }); el.addEventListener('click', () => { g.set(el); fn(); }); return el; };
    return g;
  };
})();
