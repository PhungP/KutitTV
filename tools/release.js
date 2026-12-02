#!/usr/bin/env node
/* KutitTV release tool.
   node tools/release.js manifest            regenerate app/web-manifest.js (packaged manifest) from app/web.src.json + appinfo.json
   node tools/release.js sign [--key PEM]    build dist/kutittv-web-<ver>.json signed with the ECDSA P-256 private key (default ~/.kutittv/ota-private.pem; never in the repo) */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), app = path.join(root, 'app');
const info = JSON.parse(fs.readFileSync(path.join(app, 'appinfo.json'), 'utf8')), src = JSON.parse(fs.readFileSync(path.join(app, 'web.src.json'), 'utf8'));
function manifest() { return { name: 'kutittv-web', version: info.version, shellApi: src.shellApi, minShell: src.minShell, styles: src.styles, scripts: src.scripts }; }
function writePackaged() { fs.writeFileSync(path.join(app, 'web-manifest.js'), 'window.KT_WEB_MANIFEST=' + JSON.stringify(manifest()) + ';\n'); }
function buildBundle(keyPem) {
  const files = {}, hashes = {};
  src.styles.concat(src.scripts).forEach(p => { files[p] = fs.readFileSync(path.join(app, p), 'utf8'); hashes[p] = crypto.createHash('sha256').update(files[p], 'utf8').digest('hex'); });
  const manifestText = JSON.stringify(Object.assign(manifest(), { files: hashes }));
  const sig = crypto.sign('sha256', Buffer.from(manifestText, 'utf8'), { key: keyPem, dsaEncoding: 'ieee-p1363' }).toString('base64');
  return { manifestText, sig, files };
}
module.exports = { buildBundle, manifest };
if (require.main === module) {
  const cmd = process.argv[2];
  if (cmd === 'manifest') { writePackaged(); console.log('app/web-manifest.js', info.version); }
  else if (cmd === 'sign') {
    const i = process.argv.indexOf('--key'), kp = i > 0 ? process.argv[i + 1] : path.join(process.env.HOME, '.kutittv', 'ota-private.pem');
    writePackaged(); const b = buildBundle(fs.readFileSync(kp)), out = path.join(root, 'dist'); fs.mkdirSync(out, { recursive: true });
    const f = path.join(out, 'kutittv-web-' + info.version + '.json'); fs.writeFileSync(f, JSON.stringify(b)); console.log(f, fs.statSync(f).size + ' bytes');
  } else { console.log('usage: release.js manifest | sign [--key pem]'); process.exit(1); }
}
