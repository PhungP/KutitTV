// KutitTV spike app. ES5 (Chromium 53+). Runs S1-S6 probes and keeps all results in window.__spike.results
// (read from the dev machine through `ares-inspect`; also shown on screen). Throw-away code, not product code.
(function () {
  var R = window.__spike = { results: {}, startedAt: Date.now(), keys: [], events: [] };
  var out = document.getElementById('o'), st = document.getElementById('s');
  var lines = [];
  function show(cls, t) { lines.push('<span class="' + (cls || '') + '">' + String(t).replace(/</g, '&lt;') + '</span>'); if (lines.length > 38) lines.shift(); out.innerHTML = lines.join('\n'); }
  function rec(id, ok, data) { R.results[id] = { ok: ok, data: data, t: Date.now() }; show(ok === true ? 'ok' : ok === false ? 'bad' : 'k', id + ' ' + (ok === true ? 'OK' : ok === false ? 'FAIL' : 'INFO') + ' ' + JSON.stringify(data).slice(0, 150)); try { localStorage.setItem('spike.results', JSON.stringify(R.results)); } catch (e) {} }
  function safe(fn) { try { return fn(); } catch (e) { return { threw: String(e && e.message || e) }; } }

  // ---- Luna through PalmServiceBridge (what webOSTV.js wraps); no download needed
  function luna(uri, params, cb, ms) {
    var done = false, b;
    function fin(o) { if (done) return; done = true; cb(o); }
    try { b = new PalmServiceBridge(); b.onservicecallback = function (m) { var o; try { o = JSON.parse(m); } catch (e) { o = { raw: m }; } fin(o); }; b.call(uri, JSON.stringify(params || {})); }
    catch (e) { return fin({ threw: String(e && e.message || e) }); }
    setTimeout(function () { fin({ timeout: true }); }, ms || 10000);
  }
  function lunaP(uri, params, ms) { return new Promise(function (res) { luna(uri, params, res, ms); }); }

  // ---- helpers
  function wavBlobUrl(sec) { var sr = 44100, n = sr * sec, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), i;
    function s(o, t) { for (var k = 0; k < t.length; k++) v.setUint8(o + k, t.charCodeAt(k)); }
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(2 * Math.PI * 440 * i / sr) * 8000, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); }
  function playTest(src, ms) { return new Promise(function (res) { var a = new Audio(), r = { src: String(src).slice(0, 120) }, t0 = Date.now(), done = false;
    function fin(x) { if (done) return; done = true; r.result = x; r.ms = Date.now() - t0; try { r.duration = a.duration; r.currentTime = a.currentTime; r.errCode = a.error && a.error.code; r.errMsg = a.error && a.error.message; a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {} res(r); }
    a.addEventListener('error', function () { fin('error'); }); a.addEventListener('canplay', function () { r.canplay = Date.now() - t0; });
    a.addEventListener('playing', function () { r.playing = Date.now() - t0; setTimeout(function () { fin(a.currentTime > 0.2 ? 'playing' : 'stalled'); }, 1500); });
    a.src = src; var p = a.play(); if (p && p.catch) p.catch(function (e) { r.playRejected = String(e && e.name || e); });
    setTimeout(function () { fin('timeout'); }, ms || 9000); }); }

  // ---- S6 + environment
  function sEnv() {
    var o = { ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, online: navigator.onLine,
      webOSSystem: typeof webOSSystem, palm: typeof PalmServiceBridge, webOS: typeof webOS, indexedDB: typeof indexedDB, serviceWorker: 'serviceWorker' in navigator,
      deviceInfo: safe(function () { return typeof webOSSystem !== 'undefined' ? JSON.parse(webOSSystem.deviceInfo) : null; }),
      launch: safe(function () { return typeof webOSSystem !== 'undefined' ? webOSSystem.launchParams : null; }) };
    rec('S6.env', null, o);
    return lunaP('luna://com.webos.service.connectionmanager/getStatus', {}).then(function (r) { rec('S6.connectionmanager', r && r.returnValue === true, r); })
      .then(function () { return lunaP('luna://com.palm.connectionmanager/getStatus', {}); }).then(function (r) { rec('S6.palm.connectionmanager', r && r.returnValue === true, r); });
  }

  // ---- S1 USB
  function s1() {
    var paths = [];
    return lunaP('luna://com.webos.service.mediaindexer/getDeviceList', { subscribe: false }).then(function (r) { rec('S1.mediaindexer.getDeviceList', r && r.returnValue === true, r); })
      .then(function () { return lunaP('luna://com.webos.service.mediaindexer/getAudioList', { count: 20 }); })
      .then(function (r) { rec('S1.mediaindexer.getAudioList', r && r.returnValue === true, r);
        var list = (r && r.audioList && r.audioList.results) || []; list.forEach(function (x) { if (x.file_path) paths.push(x.file_path); else if (x.uri) paths.push(x.uri.replace(/^file:\/\//, '')); }); })
      .then(function () { return lunaP('luna://com.webos.service.pdm/getAttachedStorageDeviceList', { subscribe: false }); })
      .then(function (r) { rec('S1.pdm.getAttachedStorageDeviceList', r && r.returnValue === true, r);
        ((r && r.storageDeviceList) || []).forEach(function (d) { R.usbRoots = (R.usbRoots || []).concat(d.rootPath || []); }); })
      .then(function () { return lunaP('luna://com.webos.service.mediaindexer/getAudioMetadata', { uri: paths[0] ? 'file://' + paths[0] : 'file:///tmp/usb/none' }); })
      .then(function (r) { rec('S1.mediaindexer.getAudioMetadata', r && r.returnValue === true, r); })
      .then(function () { if (!paths.length) { rec('S1.file.audio', null, 'no path from mediaindexer; test with a known path later'); return; }
        return playTest('file://' + paths[0], 10000).then(function (r) { rec('S1.file.audio', r.result === 'playing', r); })
          .then(function () { return new Promise(function (res) { var x = new XMLHttpRequest(); x.open('GET', 'file://' + paths[0]); x.setRequestHeader('Range', 'bytes=0-65535'); x.responseType = 'arraybuffer';
            x.onload = function () { rec('S1.file.xhr', true, { status: x.status, bytes: x.response && x.response.byteLength }); res(); };
            x.onerror = function () { rec('S1.file.xhr', false, { err: 'xhr error' }); res(); }; try { x.send(); } catch (e) { rec('S1.file.xhr', false, { threw: String(e) }); res(); } }); }); })
      .then(function () { return lunaP('luna://vn.kutit.spike.svc/probe', { what: 'fs' }); })
      .then(function (r) { rec('S1.service.fs', r && r.returnValue === true, r); });
  }

  // ---- S2 service network
  function s2() {
    return lunaP('luna://vn.kutit.spike.svc/probe', { what: 'info' }).then(function (r) { rec('S2.service.info', r && r.returnValue === true, r); })
      .then(function () { return lunaP('luna://vn.kutit.spike.svc/probe', { what: 'ssdp', waitMs: 5000 }, 15000); })
      .then(function (r) { rec('S2.service.ssdp', !!(r && r.result && r.result.ok), r); })
      .then(function () { return lunaP('luna://vn.kutit.spike.svc/probe', { what: 'serve', port: 8899, holdMs: 300000 }); })
      .then(function (r) { rec('S2.service.listen', !!(r && r.result && r.result.ok), r); })
      .then(function () { return new Promise(function (res) { var x = new XMLHttpRequest(); x.open('POST', 'http://192.168.x.1:9/'); x.setRequestHeader('SOAPAction', '"urn:test#x"'); x.setRequestHeader('Content-Type', 'text/xml');
        x.onload = function () { rec('S2.app.cors.soapPost', true, { status: x.status }); res(); }; x.onerror = function () { rec('S2.app.cors.soapPost', false, { err: 'xhr error (blocked/refused: see console/inspector)' }); res(); }; x.timeout = 6000; x.ontimeout = function () { rec('S2.app.cors.soapPost', null, { err: 'timeout' }); res(); }; try { x.send('<x/>'); } catch (e) { rec('S2.app.cors.soapPost', false, { threw: String(e) }); res(); } }); });
  }

  // ---- S3 audio
  function s3() {
    var a = document.createElement('audio'), types = ['audio/mpeg', 'audio/mp3', 'audio/aac', 'audio/mp4', 'audio/x-m4a', 'audio/mp4; codecs="mp4a.40.2"', 'audio/mp4; codecs="alac"', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/flac', 'audio/x-flac', 'audio/ogg', 'audio/ogg; codecs="vorbis"', 'audio/ogg; codecs="opus"', 'audio/opus', 'audio/webm; codecs="opus"', 'audio/aiff', 'audio/x-aiff', 'audio/x-dsf', 'audio/x-dff', 'audio/x-ms-wma', 'audio/L16'], m = {};
    types.forEach(function (t) { m[t] = a.canPlayType(t); }); rec('S3.canPlayType', null, m);
    var url = wavBlobUrl(3);
    return playTest(url, 7000).then(function (r) { rec('S3.wav.tone.blob', r.result === 'playing', r); })
      .then(function () { var a1 = new Audio(), a2 = new Audio(); a1.src = url; a2.src = url; var p1 = a1.play(), p2 = a2.play();
        return new Promise(function (res) { setTimeout(function () { var o = { a1paused: a1.paused, a2paused: a2.paused, t1: a1.currentTime, t2: a2.currentTime }; a1.pause(); a2.pause(); rec('S3.two.audio.elements', null, o); res(); }, 1500); }); })
      .then(function () { return fetch('config.json').then(function (r) { return r.json(); }).catch(function () { return { files: [] }; }); })
      .then(function (cfg) { var seq = Promise.resolve(); (cfg.files || []).forEach(function (f) { seq = seq.then(function () { return playTest(cfg.testBase + f, 12000).then(function (r) { rec('S3.file.' + f, r.result === 'playing', r); }); }); }); return seq; });
  }

  // ---- S4 lifecycle + S5 storage
  function s45() {
    var prev = null; try { prev = JSON.parse(localStorage.getItem('spike.s5') || 'null'); } catch (e) {}
    var hb = []; try { hb = JSON.parse(localStorage.getItem('spike.hb') || '[]'); } catch (e) {}
    rec('S4.prevRun', null, { prevHeartbeats: hb.slice(-5), maxGapMs: hb.length > 1 ? Math.max.apply(null, hb.slice(1).map(function (t, i) { return t - hb[i]; })) : null, hbCount: hb.length });
    var big = new Array(6 * 1024 * 1024 + 1).join('x'), ls;
    if (prev) { rec('S5.persisted', true, { fromPreviousLaunch: prev, lsBigStillThere: (localStorage.getItem('spike.big') || '').length }); }
    try { localStorage.setItem('spike.big', big); ls = 'ok 6MB'; } catch (e) { ls = 'FAIL ' + (e && e.name); }
    rec('S5.localStorage.6MB', ls.indexOf('ok') === 0, ls);
    try { localStorage.setItem('spike.s5', JSON.stringify({ wroteAt: new Date().toISOString(), ls: ls })); } catch (e) {}
    return new Promise(function (res) { var req = indexedDB.open('spike', 1); req.onupgradeneeded = function () { req.result.createObjectStore('b'); };
      req.onerror = function () { rec('S5.indexedDB', false, { err: String(req.error) }); res(); };
      req.onsuccess = function () { var db = req.result, tx = db.transaction('b', 'readwrite'), blob = new Uint8Array(20 * 1024 * 1024);
        tx.objectStore('b').get('prev').onsuccess = function (e) { if (e.target.result) rec('S5.indexedDB.persisted', true, { bytes: e.target.result.byteLength }); };
        tx.objectStore('b').put(blob, 'prev'); tx.oncomplete = function () { rec('S5.indexedDB.20MB', true, 'written'); res(); }; tx.onerror = function () { rec('S5.indexedDB.20MB', false, String(tx.error && tx.error.name)); res(); }; }; });
  }
  setInterval(function () { try { var hb = JSON.parse(localStorage.getItem('spike.hb') || '[]'); hb.push(Date.now()); localStorage.setItem('spike.hb', JSON.stringify(hb.slice(-200))); } catch (e) {} }, 5000);
  function ev(n, d) { R.events.push({ t: Date.now(), n: n, d: d }); show('k', 'event ' + n + ' ' + (d === undefined ? '' : JSON.stringify(d))); }
  document.addEventListener('visibilitychange', function () { ev('visibilitychange', document.visibilityState); });
  document.addEventListener('webOSRelaunch', function (e) { ev('webOSRelaunch', e.detail); });
  document.addEventListener('cursorStateChange', function (e) { ev('cursorStateChange', e.detail); });
  document.addEventListener('keydown', function (e) { R.keys.push({ keyCode: e.keyCode, key: e.key, code: e.code }); if (R.keys.length > 100) R.keys.shift(); show('k', 'key ' + e.keyCode + ' ' + e.key + ' ' + e.code); if (e.keyCode === 13) runAll(); });

  function step(name, fn) { st.textContent = 'running ' + name; return Promise.resolve().then(fn).catch(function (e) { rec(name + '.EXC', false, String(e && e.stack || e)); }); }
  function runAll() { if (R.running) return; R.running = true; var t0 = Date.now();
    return step('env', sEnv).then(function () { return step('S5', s45); }).then(function () { return step('S3', s3); }).then(function () { return step('S1', s1); }).then(function () { return step('S2', s2); })
      .then(function () { R.running = false; R.doneAt = Date.now(); st.textContent = 'done in ' + Math.round((Date.now() - t0) / 1000) + 's — OK=run again; Home/standby tests (S4): leave music running'; }); }
  R.runAll = runAll;
  setTimeout(runAll, 1500);
})();
