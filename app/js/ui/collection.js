// Collection: windowed list/grid. Only the visible rows are in the DOM (8 rows or 5x2 cells), whatever the library size.
(function () {
  const KT = window.KT, h = KT.h;
  KT.Collection = function (o) {   // o: {el, items, cols, rows, cellW, cellH, cell(item,i,focused)->Element, open(item,i), edge(dir)->bool, pager}
    const c = { index: 0, start: 0, active: false, items: o.items || [] }, cols = o.cols || 1, rows = o.rows || 8;
    const host = o.el; host.classList.toggle('grid', cols > 1);
    const pager = h('div', { class: 'pager' }); if (o.pagerHost) o.pagerHost.appendChild(pager);
    function render() {
      host.innerHTML = ''; const n = c.items.length; c.start = KT.nav.windowStart(c.index, c.start, cols, rows, n);
      for (let k = 0; k < cols * rows && c.start + k < n; k++) {
        const i = c.start + k, el = o.cell(c.items[i], i, c.active && i === c.index);
        if (cols > 1) { el.style.left = (k % cols) * o.cellW + 'px'; el.style.top = Math.floor(k / cols) * o.cellH + 'px'; el.style.width = o.cellW + 'px'; }
        el.addEventListener('mouseenter', () => { if (c.active && c.index !== i) { c.index = i; render(); } }); el.addEventListener('click', () => { c.index = i; c.active = true; render(); if (o.open) o.open(c.items[i], i); });
        host.appendChild(el);
      }
      if (n > cols * rows) { pager.textContent = (c.start + 1) + '–' + Math.min(n, c.start + cols * rows) + ' / ' + n; if (!pager.parentNode) host.appendChild(pager); } else pager.textContent = '';
    }
    c.render = render; c.set = (items, keepIndex) => { c.items = items; if (!keepIndex) { c.index = 0; c.start = 0; } c.index = Math.min(c.index, Math.max(0, items.length - 1)); render(); };
    c.activate = on => { c.active = on; render(); };
    c.key = function (dir) {
      if (dir === 'ok') { if (c.items.length && o.open) o.open(c.items[c.index], c.index); return true; }
      const n = KT.nav.gridMove(c.index, cols, c.items.length, dir); if (n == null) return o.edge ? o.edge(dir) : false; c.index = n; render(); return true;
    };
    host.addEventListener('wheel', e => { if (c.active || true) { c.key(e.deltaY > 0 ? 'down' : 'up'); e.preventDefault(); } }, { passive: false });
    render(); return c;
  };
})();
