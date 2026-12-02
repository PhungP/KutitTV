// Vendored from Kutit src/core/queue.js — unmodified copy. Do not edit here.
// Play queue: ordering, repeat (off/all/one), shuffle. Pure logic; injectable RNG for tests.
(function () {
  class Queue {
    constructor(rng = Math.random) { this.rng = rng; this.items = []; this.order = []; this.pos = -1; this.repeat = 'off'; this.shuffle = false; }
    _rebuild(keepId) {
      const idx = this.items.map((_, i) => i);
      if (this.shuffle) for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      this.order = idx;
      if (keepId !== undefined) { const cur = this.items.findIndex(t => t.id === keepId); if (cur >= 0) { const at = this.order.indexOf(cur); [this.order[0], this.order[at]] = [this.order[at], this.order[0]]; this.pos = 0; return; } }
      this.pos = this.order.length ? 0 : -1;
    }
    set(items, startId) {
      const seen = new Set(); this.items = items.filter(t => t && t.id !== undefined && !seen.has(t.id) && seen.add(t.id));
      if (!this.shuffle) { this.order = this.items.map((_, i) => i); const s = startId === undefined ? 0 : this.items.findIndex(t => t.id === startId); this.pos = this.items.length ? Math.max(0, s) : -1; }
      else this._rebuild(startId === undefined ? undefined : startId), this.pos = this.items.length ? 0 : -1;
      return this.current();
    }
    current() { return this.pos >= 0 ? this.items[this.order[this.pos]] || null : null; }
    get length() { return this.items.length; }
    setShuffle(on) { const cur = this.current(); this.shuffle = !!on; if (!this.items.length) return; if (on) this._rebuild(cur && cur.id); else { this.order = this.items.map((_, i) => i); this.pos = cur ? this.items.findIndex(t => t.id === cur.id) : 0; } }
    setRepeat(r) { if (!['off', 'all', 'one'].includes(r)) throw new Error('queue: bad repeat mode'); this.repeat = r; }
    cycleRepeat() { this.setRepeat({ off: 'all', all: 'one', one: 'off' }[this.repeat]); return this.repeat; }
    // auto=true: called because a track ended (repeat-one replays); auto=false: user pressed Next.
    next(auto) {
      if (!this.items.length) return null;
      if (auto && this.repeat === 'one') return this.current();
      if (this.pos + 1 < this.order.length) { this.pos++; return this.current(); }
      if (this.repeat === 'all') { if (this.shuffle) this._rebuild(); else this.pos = 0; return this.current(); }
      return null;   // end of queue
    }
    // position > 3 s restarts the current track (common behaviour); otherwise go to the previous one.
    prev(positionSec = 0) {
      if (!this.items.length) return null;
      if (positionSec > 3 || this.pos === 0) { if (positionSec > 3 || this.repeat !== 'all') return { restart: true, track: this.current() }; this.pos = this.order.length - 1; return { restart: false, track: this.current() }; }
      this.pos--; return { restart: false, track: this.current() };
    }
    // Persistable form: track ids only (the library resolves them again), play order, position, modes. restore() drops ids the resolver no longer knows.
    snapshot() { const cur = this.current(); return { v: 1, ids: this.items.map(t => t.id), order: this.order.slice(), pos: this.pos, cur: cur ? cur.id : null, repeat: this.repeat, shuffle: this.shuffle }; }
    restore(snap, resolve) {
      if (!snap || snap.v !== 1 || !Array.isArray(snap.ids)) return false;
      const items = [], map = new Map(); snap.ids.forEach((id, i) => { const t = resolve(id); if (t) { map.set(i, items.length); items.push(t); } });
      if (!items.length) return false;
      this.items = items; this.repeat = ['off', 'all', 'one'].includes(snap.repeat) ? snap.repeat : 'off'; this.shuffle = !!snap.shuffle;
      const ord = (Array.isArray(snap.order) ? snap.order : []).filter(i => map.has(i)).map(i => map.get(i));
      this.order = ord.length === items.length && new Set(ord).size === ord.length ? ord : items.map((_, i) => i);
      const k = items.findIndex(t => t.id === snap.cur); this.pos = k >= 0 ? this.order.indexOf(k) : 0; return true;
    }
    // ---- editing (all keep the current track current; none of them changes what is playing)
    posOf(id) { const k = this.items.findIndex(t => t.id === id); return k < 0 ? -1 : this.order.indexOf(k); }
    // place tracks right after the current one (an already-queued track is moved there instead of duplicated; the current track is left alone)
    insertNext(tracks) {
      let n = 0; const curItem = this.pos >= 0 ? this.order[this.pos] : -1; let at = this.pos + 1;
      for (const t of tracks) {
        if (!t || t.id === undefined) continue; const k = this.items.findIndex(x => x.id === t.id);
        if (k === curItem && k >= 0) continue;
        if (k >= 0) { const from = this.order.indexOf(k); this.order.splice(from, 1); if (from < at) at--; this.order.splice(at, 0, k); at++; n++; }
        else { this.items.push(t); this.order.splice(at, 0, this.items.length - 1); at++; n++; }
      }
      if (curItem >= 0) this.pos = this.order.indexOf(curItem); else if (this.order.length) this.pos = 0; return n;
    }
    // append tracks at the end of the play order; returns how many were new
    append(tracks) { let n = 0; for (const t of tracks) if (t && t.id !== undefined && this.add(t)) n++; if (n && this.pos < 0 && this.order.length) this.pos = 0; return n; }
    // move a track to position `to` of the play order (0-based); the current track stays current
    move(id, to) {
      const k = this.items.findIndex(t => t.id === id); if (k < 0) return false; const curItem = this.pos >= 0 ? this.order[this.pos] : -1, from = this.order.indexOf(k);
      to = Math.max(0, Math.min(this.order.length - 1, to)); if (to === from) return true; this.order.splice(from, 1); this.order.splice(to, 0, k); this.pos = curItem >= 0 ? this.order.indexOf(curItem) : this.pos; return true;
    }
    // drop everything except the current track
    clearOthers() { const cur = this.current(); this.items = cur ? [cur] : []; this.order = cur ? [0] : []; this.pos = cur ? 0 : -1; return this.items.length; }
    jumpTo(id) { const p = this.posOf(id); if (p < 0) return null; this.pos = p; return this.current(); }
    add(track) { if (this.items.some(t => t.id === track.id)) return false; this.items.push(track); this.order.push(this.items.length - 1); return true; }
    remove(id) {
      const k = this.items.findIndex(t => t.id === id); if (k < 0) return false; const cur = this.current();
      this.items.splice(k, 1); this.order = this.order.filter(i => i !== k).map(i => (i > k ? i - 1 : i));
      if (!this.order.length) this.pos = -1; else if (cur && cur.id === id) this.pos = Math.min(this.pos, this.order.length - 1); else this.pos = this.order.indexOf(this.items.findIndex(t => cur && t.id === cur.id));
      return true;
    }
  }
  const Q = { Queue };
  if (typeof module !== 'undefined' && module.exports) module.exports = Q; else (self.G2P = self.G2P || {}).queue = Q;
})();
