// helper module: connect(wsUrl) -> {ev(expr), cmd(method,params), close()}
module.exports = function connect(url) {
  return new Promise((resolve, reject) => { const s = new WebSocket(url); let id = 0; const pend = new Map();
    s.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
    s.onerror = () => reject(new Error('ws error')); 
    const cmd = (method, params, ms) => new Promise((res, rej) => { const i = ++id; const t = setTimeout(() => { pend.delete(i); rej(new Error('timeout ' + method)); }, ms || 60000); pend.set(i, d => { clearTimeout(t); res(d); }); s.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr, ms) => { const d = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, ms); if (d.error) throw new Error(JSON.stringify(d.error)); if (d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 300)); return d.result.result.value; };
    s.onopen = () => resolve({ ev, cmd, close: () => s.close(), onclose: f => { s.onclose = f; } }); });
};
