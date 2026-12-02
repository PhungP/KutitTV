// Vendored from Kutit (https://github.com/PhungP/Kutit) src/core/xml.js — unmodified copy. Do not edit here.
// Minimal, dependency-free XML parser (DOM-free: DOMParser is unverified on the TV and absent in Node).
// Namespace prefixes are stripped. Good for UPnP/SOAP/DIDL; not a general validating parser.
(function () {
  const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  const decode = s => s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === '#') { const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) && c <= 0x10ffff ? String.fromCodePoint(c) : m; }
    return Object.prototype.hasOwnProperty.call(ENT, e) ? ENT[e] : m;
  });
  const local = n => n.slice(n.indexOf(':') + 1);
  function parse(src) {
    if (typeof src !== 'string') throw new Error('xml: input must be a string');
    const root = { name: '#root', attrs: {}, children: [], text: '' };
    const stack = [root]; let i = 0; const n = src.length; let depth = 0;
    while (i < n) {
      const lt = src.indexOf('<', i);
      if (lt < 0) { addText(stack[stack.length - 1], src.slice(i)); break; }
      if (lt > i) addText(stack[stack.length - 1], src.slice(i, lt));
      if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) throw new Error('xml: unterminated comment'); i = e + 3; continue; }
      if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt + 9); if (e < 0) throw new Error('xml: unterminated CDATA'); stack[stack.length - 1].text += src.slice(lt + 9, e); i = e + 3; continue; }
      if (src[lt + 1] === '?' || src[lt + 1] === '!') { const e = src.indexOf('>', lt); if (e < 0) throw new Error('xml: unterminated declaration'); i = e + 1; continue; }
      const gt = findTagEnd(src, lt); if (gt < 0) throw new Error('xml: unterminated tag');
      const body = src.slice(lt + 1, gt);
      if (body[0] === '/') {
        const name = local(body.slice(1).trim()); const top = stack.pop();
        if (!top || top === root || top.name !== name) throw new Error('xml: mismatched closing tag </' + name + '>');
        depth--;
      } else {
        const self = body.endsWith('/'); const m = /^([^\s/>]+)([\s\S]*?)\/?$/.exec(body);
        if (!m) throw new Error('xml: bad tag');
        const node = { name: local(m[1]), attrs: parseAttrs(m[2]), children: [], text: '' };
        stack[stack.length - 1].children.push(node);
        if (!self) { stack.push(node); if (++depth > 64) throw new Error('xml: nesting too deep'); }
      }
      i = gt + 1;
    }
    if (stack.length !== 1) throw new Error('xml: unclosed tag <' + stack[stack.length - 1].name + '>');
    for (const c of root.children) return c;
    throw new Error('xml: no root element');
  }
  function addText(node, t) { node.text += decode(t); }
  function findTagEnd(s, from) { let q = null; for (let k = from + 1; k < s.length; k++) { const c = s[k]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') return k; } return -1; }
  function parseAttrs(s) { const o = {}; const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let m; while ((m = re.exec(s))) o[local(m[1])] = decode(m[3] !== undefined ? m[3] : m[4]); return o; }
  // helpers
  const kids = (n, name) => n.children.filter(c => c.name === name);
  const find = (n, ...path) => { let cur = n; for (const p of path) { cur = cur && cur.children.find(c => c.name === p); if (!cur) return null; } return cur; };
  const text = (n, ...path) => { const f = path.length ? find(n, ...path) : n; return f ? f.text.trim() : ''; };
  const walk = (n, name, out = []) => { for (const c of n.children) { if (c.name === name) out.push(c); walk(c, name, out); } return out; };
  const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  const X = { parse, kids, find, text, walk, esc, decode };
  if (typeof module !== 'undefined' && module.exports) module.exports = X; else (self.G2P = self.G2P || {}).xml = X;
})();
