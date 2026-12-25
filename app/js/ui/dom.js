(function () {
  const KT = window.KT = window.KT || {};
  KT.h = function (tag, attrs) {
    const el = document.createElement(tag); attrs = attrs || {};
    for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k === 'style') el.style.cssText = v; else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; if (c == null || c === false) continue; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }
    return el;
  };
  const hue = KT.hue = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) % 360; };
  // placeholder artwork (Phase 3 ArtworkManager supplies the real image): two-hue gradient + initial letter
  KT.artworkMgr = null;   // set by main.js in real mode
  KT.art = function (cls, key, label, url) { const el = KT.art0(cls, key, label); if (url && KT.artworkMgr) { const show = () => { el.style.backgroundImage = 'url("' + url + '")'; el.style.backgroundSize = 'cover'; el.setAttribute('data-i', ''); }; if (KT.artworkMgr.has(url)) show(); else KT.artworkMgr.ensure(url).then(ok => { if (ok) show(); }); } return el; };
  KT.art0 = function (cls, key, label) { const a = 190 + hue(key) % 55, b = a + 22; return KT.h('div', { class: cls, 'data-i': (label || key).charAt(0).toUpperCase(), style: 'background:linear-gradient(145deg,hsl(' + a + ',62%,34%),hsl(' + b + ',70%,12%))' }); };

  // line icons (24x24 viewBox, currentColor). KT.icon(name, px) -> <span class="ic">
  const IC = { prev: '<path d="M6 5v14M19 5L9 12l10 7z"/>', next: '<path d="M18 5v14M5 5l10 7-10 7z"/>', play: '<path d="M7 4l13 8-13 8z"/>', pause: '<path d="M8 4v16M16 4v16"/>',
    shuffle: '<path d="M3 7h3c4 0 5 10 9 10h6M3 17h3c1.5 0 2.5-1.2 3.4-2.7M13 8.5C13.8 7.6 14.6 7 15.6 7H21M18 4l3 3-3 3M18 14l3 3-3 3"/>', repeat: '<path d="M4 11V9a3 3 0 013-3h13M17 3l3 3-3 3M20 13v2a3 3 0 01-3 3H4M7 21l-3-3 3-3"/>',
    heart: '<path d="M12 20s-7-4.6-9-9.2C1.5 7.2 4 4 7.2 4c2 0 3.7 1 4.8 2.6C13.1 5 14.800 4 16.800 4 20 4 22.500 7.200 21 10.800 19 15.400 12 20 12 20z"/>', plus: '<path d="M12 5v14M5 12h14"/>', queue: '<path d="M4 6h16M4 12h16M4 18h9M17 15v6l4-3z"/>',
    speaker: '<path d="M5 3h14v18H5zM12 8.200a1.200 1.200 0 100 .1M12 17a3.500 3.500 0 100-.1"/>', volm: '<path d="M4 9h4l5-4v14l-5-4H4zM17 10l4 4M21 10l-4 4"/>', volp: '<path d="M4 9h4l5-4v14l-5-4H4zM16 8c2 1.800 2 6.200 0 8M19 5c3.800 3.500 3.800 10.500 0 14"/>', folder: '<path d="M3 6h7l2 2h9v11H3z"/>' };
  KT.icon = function (name, px, fill) { const e = document.createElement('span'); e.className = 'ic'; e.innerHTML = '<svg viewBox="0 0 24 24" width="' + (px || 40) + '" height="' + (px || 40) + '" fill="' + (fill ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (IC[name] || '') + '</svg>'; return e; };
  KT.fmtChips = function (tk) { if (!tk) return []; const c = [], hi = (tk.bits || 0) >= 24 || (tk.sr || 0) > 48000; if (tk.fmt) c.push({ text: tk.fmt, hi: false }); if (tk.bits) c.push({ text: tk.bits + '-bit', hi }); if (tk.sr) c.push({ text: (tk.sr / 1000) + ' kHz', hi }); if (tk.kbps) c.push({ text: tk.kbps + ' kbps' }); if (tk.ch) c.push({ text: tk.ch === 1 ? 'Mono' : tk.ch === 2 ? 'Stereo' : tk.ch + ' ch' }); return c; };
  KT.fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };
  KT.cmp = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('vi').compare : (a, b) => String(a).localeCompare(b, 'vi');
  KT.qualityLine = t => t ? [t.fmt, t.bits ? t.bits + '-bit' : '', t.sr ? (t.sr / 1000) + ' kHz' : ''].filter(Boolean).join('  ·  ') : '';
  // Group: a set of [data-f] elements navigated by geometry (button rows, keyboard, tile rows). key(dir) -> true if focus moved
  KT.Group = function (root) {
    const g = { root, cur: null, active: false };
    const els = () => Array.prototype.slice.call(root.querySelectorAll('[data-f]'));
    const rects = () => els().map((e, i) => { const r = e.getBoundingClientRect(); return { id: i, x: r.left, y: r.top, w: r.width, h: r.height }; });
    g.set = function (el) { els().forEach(e => e.classList.remove('f')); g.cur = el; if (el && g.active) el.classList.add('f'); if (g.onFocus) g.onFocus(el); };
    g.activate = function (on, first) { g.active = on; if (on) { const list = els(); if (!g.cur || list.indexOf(g.cur) < 0) g.cur = (first && root.querySelector(first)) || list[0] || null; } g.set(g.cur); return !!g.cur; };
    g.key = function (dir) { const list = els(), i = list.indexOf(g.cur); const n = KT.nav.nextFocus(rects(), i, dir); if (n == null) return false; g.set(list[n]); return true; };
    g.ok = function () { if (g.cur && g.cur._ok) g.cur._ok(); };
    g.bind = function (el, fn) { el._ok = fn; el.addEventListener('mouseenter', () => { if (g.active) g.set(el); }); el.addEventListener('click', () => { g.set(el); fn(); }); return el; };
    return g;
  };
})();
