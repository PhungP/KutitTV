// usage: node cdp.js <ws-url> "<js expression>"  -> prints JSON result
const [ws, expr] = process.argv.slice(2); const s = new WebSocket(ws);
s.onopen = () => s.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
s.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) { console.log(JSON.stringify(d.result && d.result.result ? d.result.result.value : d, null, 1)); process.exit(0); } };
s.onerror = e => { console.error('ws error'); process.exit(1); };
setTimeout(() => { console.error('timeout'); process.exit(2); }, 30000);
