// OutputRouter: one audio interface in front of several backends (this TV's <audio>, a network renderer). Only the ACTIVE backend's events are forwarded.
// use(name): stops the old output (so two devices never play at once) and returns the position to resume from; the controller then reload()s onto the new one.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.KT = root.KT || {}; root.KT.OutputRouter = factory(); } })(this, function () {
  function OutputRouter(local) {
    const subs = [], B = { tv: { name: 'tv', label: 'TV', player: local } }; let cur = 'tv'; const hooked = new Set();
    const emit = (from, e) => { if (from === cur) subs.slice().forEach(f => { try { f(e); } catch (x) { /* ignore */ } }); };
    function hook(name) { if (hooked.has(name)) return; hooked.add(name); B[name].player.on(e => emit(name, e)); }
    hook('tv'); const P = () => B[cur].player;
    return {
      on(f) { subs.push(f); }, off(f) { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); },
      get current() { return cur; }, get label() { return B[cur].label; }, names: () => Object.keys(B).map(k => ({ name: k, label: B[k].label })),
      register(name, label, player) { if (B[name] && B[name].player !== player && hooked.has(name)) { /* replaced renderer: old listeners stay but are ignored below */ } B[name] = { name, label, player }; hooked.delete(name); hook(name); },
      unregister(name) { if (name === 'tv') return; if (cur === name) this.use('tv'); if (B[name]) { try { B[name].player.dispose(); } catch (e) {} delete B[name]; hooked.delete(name); } },
      use(name) { if (!B[name] || name === cur) return B[cur].player.pos; const old = P(), at = old.pos; try { old.stop(); } catch (e) {} cur = name; return at; },
      get pos() { return P().pos; }, get dur() { return P().dur; }, get url() { return P().url; }, get playing() { return P().playing; },
      load(u, o) { return P().load(u, o); }, play() { return P().play(); }, pause() { return P().pause(); }, seek(s) { return P().seek(s); }, stop() { return P().stop(); }, dispose() { Object.keys(B).forEach(k => { try { B[k].player.dispose(); } catch (e) {} }); subs.length = 0; },
    };
  }
  return OutputRouter;
});
