// KutitTV soak harness. usage: node soak.js <inspector-port> <hours> <outfile.jsonl>
// Drives nothing except (re)starting a long shuffled queue; everything else is the app's own behaviour. Samples every 30 s over the DevTools protocol.
const fs = require('fs'), connect = require('./cdpx.js');
const [port, hours, outFile] = [process.argv[2], +process.argv[3] || 8, process.argv[4]];
const log = o => fs.appendFileSync(outFile, JSON.stringify(Object.assign({ t: new Date().toISOString() }, o)) + '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let c = null;
async function wsUrl() { const r = await fetch('http://localhost:' + port + '/json'); const j = await r.json(); const p = j.find(x => x.type === 'page'); if (!p) throw new Error('no page'); return p.webSocketDebuggerUrl; }
async function ensure() { if (c) return c; c = await connect(await wsUrl()); c.onclose(() => { c = null; }); await c.cmd('HeapProfiler.enable'); await c.cmd('Runtime.enable'); return c; }
const INSTR = `(function(){ if(window.__soak) return 'already'; const P=__kt.player; const z=window.__soak={t0:Date.now(),changes:0,errorEntries:0,skips:0,jsErrors:0,errKinds:{},lastId:null,lastStatus:null,maxGapMs:0,gapStart:0,gaps:[]};
 window.addEventListener('error',e=>{z.jsErrors++;z.lastJsError=String(e.message).slice(0,200)}); window.addEventListener('unhandledrejection',e=>{z.jsErrors++;z.lastJsError='rej '+String(e.reason).slice(0,200)});
 P.on(S=>{ if(S.track&&S.track.id!==z.lastId){z.changes++;z.lastId=S.track.id} if(S.skipped&&S.skipped!==z.lastSkip){z.skips++;z.lastSkip=S.skipped}
   if(S.status!==z.lastStatus){ if(S.status==='error'){z.errorEntries++;const k=S.error&&S.error.kind;z.errKinds[k]=(z.errKinds[k]||0)+1} if((S.status==='loading'||S.status==='buffering')&&!z.gapStart)z.gapStart=performance.now(); if(S.status==='playing'&&z.gapStart){const g=Math.round(performance.now()-z.gapStart);z.gapStart=0;z.gaps.push(g);if(g>z.maxGapMs)z.maxGapMs=g;if(z.gaps.length>2000)z.gaps.shift()} z.lastStatus=S.status } });
 return 'installed'})()`;
const START = `(function(){ const P=__kt.player,L=__kt.ctx.lib; const ok=L.tracks.filter(t=>(t.fmt==='FLAC'||t.fmt==='PCM'||t.fmt==='WAV'||t.fmt==='MP3')&&t.url&&t.dur>20); let r=7;const rnd=()=>(r=(r*1103515245+12345)&0x7fffffff)/0x7fffffff; const pick=[];const pool=ok.slice(); while(pick.length<300&&pool.length){pick.push(pool.splice(Math.floor(rnd()*pool.length),1)[0])}
 if(!P.state.shuffle)P.toggleShuffle(); while(P.state.repeat!=='all')P.cycleRepeat(); P.setQueue(pick,0); return pick.length })()`;
const SAMPLE = `JSON.stringify((function(){const P=__kt.player,S=P.state,z=window.__soak||{};return {status:S.status,playing:S.playing,pos:Math.round(S.pos*10)/10,dur:Math.round(S.dur),track:S.track&&S.track.id,idx:S.index,qlen:S.queue.length,err:S.error&&S.error.kind,notice:S.notice||null,dom:document.querySelectorAll('*').length,hidden:document.hidden,vis:document.visibilityState,soak:{changes:z.changes,errorEntries:z.errorEntries,skips:z.skips,jsErrors:z.jsErrors,lastJsError:z.lastJsError,errKinds:z.errKinds,maxGapMs:z.maxGapMs,gapsN:(z.gaps||[]).length,upMs:Date.now()-z.t0}}})())`;
(async () => {
  log({ ev: 'start', hours, port }); const end = Date.now() + hours * 3600e3; let lastPos = null, lastTrack = null, stuck = 0, notPlaying = 0, restarts = 0, n = 0;
  while (Date.now() < end) {
    try {
      const k = await ensure(); if (n === 0) { await k.ev(INSTR); const q = await k.ev(START); log({ ev: 'queue-set', n: q }); }
      const s = JSON.parse(await k.ev(SAMPLE, 20000)); const hp = (await k.cmd('Runtime.getHeapUsage', {}, 20000)).result;
      const rec = Object.assign({ ev: 'sample', n, heapKB: Math.round(hp.usedSize / 1024), heapTotalKB: Math.round(hp.totalSize / 1024) }, s);
      // stall detection (harness-level observation, not recovery): "playing" but position and track unchanged over one interval
      if (s.status === 'playing' && s.track === lastTrack && lastPos !== null && Math.abs(s.pos - lastPos) < 0.5) { stuck++; rec.stuck = stuck; } else stuck = 0;
      lastPos = s.pos; lastTrack = s.track;
      if (n > 0 && n % 60 === 0) { await k.cmd('HeapProfiler.collectGarbage', {}, 60000); await sleep(800); const h2 = (await k.cmd('Runtime.getHeapUsage', {}, 20000)).result; rec.postGcKB = Math.round(h2.usedSize / 1024); }
      if (s.status === 'playing') notPlaying = 0; else notPlaying++;
      log(rec);
      // harness recovery only after the app has been silent for 2 minutes, and it is logged as such
      if (notPlaying >= 4 || stuck >= 4) { restarts++; log({ ev: 'harness-restart', reason: notPlaying >= 4 ? 'not-playing' : 'stuck', status: s.status, restarts }); await k.ev(START); notPlaying = 0; stuck = 0; }
    } catch (e) { log({ ev: 'unresponsive', error: String(e.message).slice(0, 200) }); c = null; }
    n++; await sleep(30000);
  }
  log({ ev: 'done', samples: n }); process.exit(0);
})();
