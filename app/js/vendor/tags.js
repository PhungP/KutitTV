// Vendored from Kutit (https://github.com/PhungP/Kutit) src/core/tags.js — unmodified copy. Do not edit here.
// Audio tag + stream-info reader (MP3/ID3, FLAC, WAV). Works on any random-access source: read(offset, len) -> Promise<Uint8Array>.
// Never loads a whole file: only headers/tag blocks are read. Pictures are returned as {mime,start,length} references, not bytes.
(function () {
  const td = (enc) => new TextDecoder(enc);
  const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0, u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
  const clean = s => s.replace(/\u0000+$/g, '').replace(/^﻿/, '').trim();
  const MAXTAG = 4 * 1024 * 1024;   // do not read ID3 tags bigger than this (cover art lives inside)

  function decodeText(enc, b) {
    try { if (enc === 0) return clean(td('windows-1252').decode(b)); if (enc === 1) { const le = b[0] === 0xff && b[1] === 0xfe; return clean(td(le ? 'utf-16le' : 'utf-16be').decode(b.subarray(2))); } if (enc === 2) return clean(td('utf-16be').decode(b)); return clean(td('utf-8').decode(b)); } catch (e) { return ''; }
  }
  const TXT = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TPE2: 'albumArtist', TCON: 'genre', TRCK: 'track', TPOS: 'disc', TYER: 'year', TDRC: 'year', TLEN: 'lenMs', TT2: 'title', TP1: 'artist', TAL: 'album', TCO: 'genre', TRK: 'track' };
  async function readId3v2(read, size, base = 0) {
    const h = await read(base, 10); if (h.length < 10 || h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33) return null;
    const ver = h[3], flags = h[5], tagSize = syncsafe(h, 6); const out = { tagEnd: base + 10 + tagSize, tags: {}, picture: null, lyrics: '' };
    if (ver < 2 || ver > 4 || tagSize > MAXTAG || base + 10 + tagSize > size) { return out; }
    const b = await read(base + 10, tagSize); let p = 0;
    if (flags & 0x40 && ver >= 3) { const es = ver === 4 ? syncsafe(b, 0) : u32be(b, 0) + 4; p = es; }
    const idLen = ver === 2 ? 3 : 4, hdr = ver === 2 ? 6 : 10;
    while (p + hdr <= b.length) {
      if (b[p] === 0) break; const id = String.fromCharCode(...b.subarray(p, p + idLen));
      const fsz = ver === 2 ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5] : ver === 4 ? syncsafe(b, p + 4) : u32be(b, p + 4);
      const start = p + hdr; if (fsz <= 0 || start + fsz > b.length) break;
      const body = b.subarray(start, start + fsz);
      if (TXT[id] && !out.tags[TXT[id]]) out.tags[TXT[id]] = decodeText(body[0], body.subarray(1));
      else if ((id === 'USLT' || id === 'ULT') && !out.lyrics && body.length > 4) {   // unsynchronised lyrics: encoding, language(3), descriptor, text
        const enc = body[0]; let q = 4; if (enc === 1 || enc === 2) { while (q + 1 < body.length && !(body[q] === 0 && body[q + 1] === 0)) q += 2; q += 2; } else { while (q < body.length && body[q] !== 0) q++; q += 1; }
        out.lyrics = q < body.length ? decodeText(enc, body.subarray(q)) : '';
      }
      else if ((id === 'APIC' || id === 'PIC') && !out.picture) {
        const enc = body[0]; let q = 1; let mime;
        if (id === 'PIC') { mime = 'image/' + String.fromCharCode(...body.subarray(1, 4)).toLowerCase().replace('jpg', 'jpeg'); q = 4; } else { let e = q; while (e < body.length && body[e] !== 0) e++; mime = String.fromCharCode(...body.subarray(q, e)) || 'image/jpeg'; q = e + 1; }
        q += 1;  // picture type
        if (enc === 1 || enc === 2) { while (q + 1 < body.length && !(body[q] === 0 && body[q + 1] === 0)) q += 2; q += 2; } else { while (q < body.length && body[q] !== 0) q++; q += 1; }
        if (q < body.length) out.picture = { mime: /^image\//.test(mime) ? mime : 'image/jpeg', start: base + 10 + start + q, length: fsz - q };
      }
      p = start + fsz;
    }
    return out;
  }
  const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0], SR1 = [44100, 48000, 32000, 0], SR2 = [22050, 24000, 16000, 0], SR25 = [11025, 12000, 8000, 0];
  async function mp3Info(read, size, audioStart) {
    const b = await read(audioStart, 4096); let i = 0; for (; i + 4 < b.length; i++) if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0 && ((b[i + 1] >> 1) & 3) === 1 && ((b[i + 2] >> 4) & 15) !== 15 && ((b[i + 2] >> 2) & 3) !== 3) break;   // Layer III only
    if (i + 4 >= b.length) return null;
    const v = (b[i + 1] >> 3) & 3; if (v === 1) return null; const mpeg1 = v === 3, brI = (b[i + 2] >> 4) & 15, srI = (b[i + 2] >> 2) & 3, mono = ((b[i + 3] >> 6) & 3) === 3;
    const sr = (mpeg1 ? SR1 : v === 2 ? SR2 : SR25)[srI], br = (mpeg1 ? BR : BR2)[brI]; if (!sr || !br) return null; const spf = mpeg1 ? 1152 : 576;
    const info = { sampleRate: sr, channels: mono ? 1 : 2, bitrateKbps: br, durationSec: null, vbr: false };
    const xo = i + 4 + (mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17)); const tag = String.fromCharCode(...b.subarray(xo, xo + 4));
    if ((tag === 'Xing' || tag === 'Info') && xo + 12 <= b.length) { const f = u32be(b, xo + 4); if (f & 1) { const frames = u32be(b, xo + 8); info.durationSec = (frames * spf) / sr; info.vbr = tag === 'Xing'; if (f & 2) { const bytes = u32be(b, xo + 12); if (bytes && info.durationSec) info.bitrateKbps = Math.round((bytes * 8) / info.durationSec / 1000); } return info; } }
    info.durationSec = ((size - audioStart) * 8) / (br * 1000); return info;     // CBR estimate
  }
  function vorbisComments(b) {
    const o = {}; let p = 0; const vl = u32le(b, p); p += 4 + vl; const n = u32le(b, p); p += 4;
    for (let k = 0; k < n && p + 4 <= b.length; k++) { const l = u32le(b, p); p += 4; if (p + l > b.length) break; const s = td('utf-8').decode(b.subarray(p, p + l)); p += l; const e = s.indexOf('='); if (e > 0) { const key = s.slice(0, e).toUpperCase(); if (!(key in o)) o[key] = s.slice(e + 1).trim(); } }
    return o;
  }
  async function readFlac(read, size) {
    const m = await read(0, 4); if (!(m[0] === 0x66 && m[1] === 0x4c && m[2] === 0x61 && m[3] === 0x43)) return null;
    const r = { tags: {}, picture: null }; let p = 4, last = false, guard = 0;
    while (!last && p + 4 <= size && guard++ < 64) {
      const h = await read(p, 4); last = !!(h[0] & 0x80); const type = h[0] & 0x7f, len = (h[1] << 16) | (h[2] << 8) | h[3]; p += 4;
      if (type === 0 && len >= 34) { const b = await read(p, 34); const v = (BigInt(u32be(b, 10)) << 32n) | BigInt(u32be(b, 14)); r.sampleRate = Number((v >> 44n) & 0xfffffn); r.channels = Number((v >> 41n) & 7n) + 1; r.bits = Number((v >> 36n) & 31n) + 1; const total = Number(v & 0xfffffffffn); r.durationSec = r.sampleRate && total ? total / r.sampleRate : null; }
      else if (type === 4 && len < MAXTAG) r.tags = vorbisComments(await read(p, len));
      else if (type === 6 && !r.picture && len < 64 * 1024 * 1024) { const b = await read(p, Math.min(len, 4096)); let q = 4; const ml = u32be(b, q); q += 4; const mime = String.fromCharCode(...b.subarray(q, q + ml)); q += ml; const dl = u32be(b, q); q += 4 + dl + 16; const dataLen = u32be(b, q); q += 4; if (q <= len && dataLen <= len - q) r.picture = { mime: /^image\//.test(mime) ? mime : 'image/jpeg', start: p + q, length: dataLen }; }
      p += len;
    }
    r.audioStart = p; return r;
  }
  async function readWav(read, size) {
    const h = await read(0, 12); if (String.fromCharCode(...h.subarray(0, 4)) !== 'RIFF' || String.fromCharCode(...h.subarray(8, 12)) !== 'WAVE') return null;
    let p = 12; const r = {}; let guard = 0;
    while (p + 8 <= size && guard++ < 64) { const c = await read(p, 8); const id = String.fromCharCode(...c.subarray(0, 4)), len = u32le(c, 4);
      if (id === 'fmt ') { const b = await read(p + 8, Math.min(16, len)); r.channels = b[2] | (b[3] << 8); r.sampleRate = u32le(b, 4); r.bits = b[14] | (b[15] << 8); r.byteRate = u32le(b, 8); }
      else if (id === 'data') { r.dataLen = Math.min(len, size - p - 8); break; } p += 8 + len + (len & 1); }
    if (r.byteRate && r.dataLen !== undefined) r.durationSec = r.dataLen / r.byteRate; return r;
  }
  // DSF (Sony DSD stream file): 'DSD ' header (28 B, metadata pointer) + 'fmt ' chunk (sampling frequency, channels, sample count); ID3v2 at the metadata pointer.
  const u64le = (b, o) => Number(BigInt(u32le(b, o)) | (BigInt(u32le(b, o + 4)) << 32n));
  async function readDsf(read, size) {
    const h = await read(0, 92); if (h.length < 92 || String.fromCharCode(...h.subarray(0, 4)) !== 'DSD ' || String.fromCharCode(...h.subarray(28, 32)) !== 'fmt ') return null;
    const meta = u64le(h, 20), ch = u32le(h, 52), rate = u32le(h, 56), bits = u32le(h, 60), samples = u64le(h, 64);
    const r = { channels: ch, sampleRate: rate, bits, durationSec: rate ? samples / rate : null, tags: {}, picture: null, dsd: true };
    if (meta > 0 && meta < size) { const id3 = await readId3v2(read, size, meta); if (id3) { r.tags = id3.tags; r.picture = id3.picture; r.lyrics = id3.lyrics; } }
    return r;
  }

  // ---- MP4 / M4A (AAC, ALAC): walk the box tree reading headers only; moov may be at the end of the file.
  const fcc = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const u64be = (b, o) => u32be(b, o) * 4294967296 + u32be(b, o + 4);
  async function mp4Boxes(read, start, end) {          // list child boxes [{type, off, hdr, size}] of [start,end)
    const out = []; let p = start, guard = 0;
    while (p + 8 <= end && guard++ < 4096) {
      const h = await read(p, 16); if (h.length < 8) break; let size = u32be(h, 0), hdr = 8; const type = fcc(h, 4);
      if (size === 1) { if (h.length < 16) break; size = u64be(h, 8); hdr = 16; } else if (size === 0) size = end - p;
      if (size < hdr || p + size > end + 0) { if (p + size > end && size >= hdr) size = end - p; else break; }
      out.push({ type, off: p, hdr, size }); p += size;
    }
    return out;
  }
  const MP4_TXT = { '©nam': 'title', '©ART': 'artist', '©alb': 'album', 'aART': 'albumArtist', '©gen': 'genre', '©day': 'year', '©wrt': 'composer', '©lyr': 'lyrics' };
  const GENRES = ['Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise', 'AlternRock', 'Bass', 'Soul', 'Punk'];
  async function readMp4(read, size) {
    const top = await mp4Boxes(read, 0, size); if (!top.some(b => b.type === 'ftyp') && !top.some(b => b.type === 'moov')) return null;
    const r = { tags: {}, picture: null, codec: '' }; const moov = top.find(b => b.type === 'moov'); if (!moov) return r;
    const mc = await mp4Boxes(read, moov.off + moov.hdr, moov.off + moov.size);
    const mvhd = mc.find(b => b.type === 'mvhd'); let movieSec = null;
    if (mvhd) { const b = await read(mvhd.off + mvhd.hdr, 32); const v = b[0]; const ts = v === 1 ? u32be(b, 20) : u32be(b, 12), du = v === 1 ? u64be(b, 24) : u32be(b, 16); if (ts) movieSec = du / ts; }
    for (const trak of mc.filter(b => b.type === 'trak')) {      // first audio track
      const tc = await mp4Boxes(read, trak.off + trak.hdr, trak.off + trak.size), mdia = tc.find(b => b.type === 'mdia'); if (!mdia) continue;
      const dc = await mp4Boxes(read, mdia.off + mdia.hdr, mdia.off + mdia.size), hdlr = dc.find(b => b.type === 'hdlr'); if (!hdlr) continue;
      const hb = await read(hdlr.off + hdlr.hdr, 12); if (fcc(hb, 8) !== 'soun') continue;
      const mdhd = dc.find(b => b.type === 'mdhd'); if (mdhd) { const b = await read(mdhd.off + mdhd.hdr, 32); const v = b[0]; const ts = v === 1 ? u32be(b, 20) : u32be(b, 12), du = v === 1 ? u64be(b, 24) : u32be(b, 16); if (ts && du) r.durationSec = du / ts; }
      const minf = dc.find(b => b.type === 'minf'); if (!minf) break; const mi = await mp4Boxes(read, minf.off + minf.hdr, minf.off + minf.size), stbl = mi.find(b => b.type === 'stbl'); if (!stbl) break;
      const sc = await mp4Boxes(read, stbl.off + stbl.hdr, stbl.off + stbl.size), stsd = sc.find(b => b.type === 'stsd'); if (!stsd) break;
      const e = await read(stsd.off + stsd.hdr + 8, Math.min(512, stsd.size - stsd.hdr - 8)); if (e.length < 36) break; const fmt = fcc(e, 4);
      r.channels = (e[24] << 8) | e[25]; r.bits = (e[26] << 8) | e[27]; r.sampleRate = u32be(e, 32) >>> 16;
      if (fmt === 'alac') { r.codec = 'ALAC'; const k = findBox(e, 36, 'alac'); if (k >= 0 && k + 32 <= e.length) { const c = k + 8;   // 'alac' FullBox: type(4) + version/flags(4), then ALACSpecificConfig
          if (u32be(e, k - 4) >= 36) { r.bits = e[c + 5]; r.channels = e[c + 9] || r.channels; const sr = u32be(e, c + 20); if (sr) r.sampleRate = sr; } } }
      else if (fmt === 'mp4a') { r.codec = 'AAC'; r.bits = 0; const k = findBox(e, 36, 'esds'); if (k >= 0) { const o = findDecoderObject(e, k + 8); if (o === 0x69 || o === 0x6b) r.codec = 'MP3'; } }
      else r.codec = fmt.trim().toUpperCase();
      break;
    }
    if (!r.durationSec && movieSec) r.durationSec = movieSec;
    // tags: moov/udta/meta/ilst (meta is a FullBox: 4 bytes before its children)
    const udta = mc.find(b => b.type === 'udta'), metas = [];
    if (udta) { const uc = await mp4Boxes(read, udta.off + udta.hdr, udta.off + udta.size); for (const m of uc.filter(b => b.type === 'meta')) metas.push(m); }
    for (const m of mc.filter(b => b.type === 'meta')) metas.push(m);
    for (const m of metas) { const kc = await mp4Boxes(read, m.off + m.hdr + 4, m.off + m.size), il = kc.find(b => b.type === 'ilst'); if (!il) continue;
      for (const item of await mp4Boxes(read, il.off + il.hdr, il.off + il.size)) {
        const dk = (await mp4Boxes(read, item.off + item.hdr, item.off + item.size)).find(b => b.type === 'data'); if (!dk) continue;
        const pOff = dk.off + dk.hdr + 8, pLen = dk.size - dk.hdr - 8; if (pLen <= 0) continue; const flags = u32be(await read(dk.off + dk.hdr, 4), 0) & 0xffffff;
        if (item.type === 'covr') { if (!r.picture) r.picture = { mime: flags === 14 ? 'image/png' : 'image/jpeg', start: pOff, length: pLen }; continue; }
        if (pLen > 65536) continue; const pb = await read(pOff, pLen);
        if (MP4_TXT[item.type]) { if (!r.tags[MP4_TXT[item.type]]) r.tags[MP4_TXT[item.type]] = clean(td('utf-8').decode(pb)); }
        else if (item.type === 'trkn' && pb.length >= 4) r.tags.track = String((pb[2] << 8) | pb[3]); else if (item.type === 'disk' && pb.length >= 4) r.tags.disc = String((pb[2] << 8) | pb[3]);
        else if (item.type === 'gnre' && pb.length >= 2) { const g = GENRES[((pb[0] << 8) | pb[1]) - 1]; if (g && !r.tags.genre) r.tags.genre = g; }
      } }
    return r;
  }
  function findBox(b, from, type) { for (let i = from; i + 4 <= b.length; i++) if (fcc(b, i) === type) return i; return -1; }
  // esds: walk MPEG-4 descriptors to the DecoderConfigDescriptor (tag 4) and return its objectTypeIndication
  function findDecoderObject(b, p) { p += 4; for (let g = 0; g < 8 && p < b.length; g++) { const tag = b[p++]; let len = 0, n = 0; while (p < b.length && n++ < 4) { const c = b[p++]; len = (len << 7) | (c & 0x7f); if (!(c & 0x80)) break; } if (tag === 3) { p += 3; if (b[p - 1] & 0x80) p += 2; } else if (tag === 4) return b[p]; else break; } return -1; }

  // ---- Ogg (Vorbis, Opus): headers from the first pages, duration from the last page's granule position
  function oggPackets(b, maxPackets) {                  // parse as many whole packets as the buffer holds: [{bytes, page}]
    const out = []; let p = 0, cur = [], page = 0;
    while (p + 27 <= b.length && b[p] === 0x4f && b[p + 1] === 0x67 && b[p + 2] === 0x67 && b[p + 3] === 0x53) {
      const nseg = b[p + 26]; if (p + 27 + nseg > b.length) break; let dp = p + 27 + nseg, total = 0; for (let i = 0; i < nseg; i++) total += b[p + 27 + i];
      if (dp + total > b.length) break; let o = dp;
      for (let i = 0; i < nseg; i++) { const l = b[p + 27 + i]; cur.push(b.subarray(o, o + l)); o += l; if (l < 255) { const len = cur.reduce((a, x) => a + x.length, 0), m = new Uint8Array(len); let q = 0; for (const x of cur) { m.set(x, q); q += x.length; } out.push({ bytes: m, page }); cur = []; if (out.length >= maxPackets) return out; } }
      p = dp + total; page++;
    }
    return out;
  }
  async function readOgg(read, size) {
    const head = await read(0, Math.min(size, 1024 * 1024)); if (head.length < 28 || fcc(head, 0) !== 'OggS') return null;
    const pk = oggPackets(head, 3); if (!pk.length) return null; const id = pk[0].bytes, r = { tags: {}, picture: null }; let pre = 0, tagPk = null;
    if (id.length >= 30 && String.fromCharCode(...id.subarray(1, 7)) === 'vorbis' && id[0] === 1) { r.codec = 'Vorbis'; r.channels = id[11]; r.sampleRate = u32le(id, 12); const nom = u32le(id, 20); if (nom > 0 && nom < 4e6) r.nominalKbps = Math.round(nom / 1000); tagPk = pk.find((x, i) => i > 0 && x.bytes[0] === 3 && String.fromCharCode(...x.bytes.subarray(1, 7)) === 'vorbis'); if (tagPk) r.tags = vorbisComments(tagPk.bytes.subarray(7)); }
    else if (id.length >= 19 && String.fromCharCode(...id.subarray(0, 8)) === 'OpusHead') { r.codec = 'Opus'; r.channels = id[9]; pre = id[10] | (id[11] << 8); r.sampleRate = 48000; r.inputRate = u32le(id, 12); tagPk = pk.find((x, i) => i > 0 && String.fromCharCode(...x.bytes.subarray(0, 8)) === 'OpusTags'); if (tagPk) r.tags = vorbisComments(tagPk.bytes.subarray(8)); }
    else return null;
    // duration: granule position of the last page
    const tailLen = Math.min(size, 65536), tail = await read(size - tailLen, tailLen); let g = null;
    for (let i = tail.length - 27; i >= 0; i--) if (tail[i] === 0x4f && tail[i + 1] === 0x67 && tail[i + 2] === 0x67 && tail[i + 3] === 0x53) { g = u64le(tail, i + 6); break; }
    if (g !== null && g > 0 && g < 2 ** 52) r.durationSec = r.codec === 'Opus' ? Math.max(0, g - pre) / 48000 : g / r.sampleRate;
    return r;
  }

  // ---- DSDIFF (.dff): FRM8 container; big-endian 64-bit chunk sizes
  async function readDff(read, size) {
    const h = await read(0, 16); if (h.length < 16 || fcc(h, 0) !== 'FRM8' || fcc(h, 12) !== 'DSD ') return null;
    const r = { tags: {}, picture: null, dsd: true, codec: 'DSD', bits: 1 }; let p = 16, dsdBytes = 0, guard = 0;
    while (p + 12 <= size && guard++ < 256) {
      const c = await read(p, 12); const id = fcc(c, 0), len = u64be(c, 4), body = p + 12;
      if (id === 'PROP') { const pb = await read(body, Math.min(len, 4096)); if (fcc(pb, 0) === 'SND ') { let q = 4; while (q + 12 <= pb.length) { const sid = fcc(pb, q), sl = u64be(pb, q + 4);
          if (sid === 'FS  ') r.sampleRate = u32be(pb, q + 12); else if (sid === 'CHNL') r.channels = (pb[q + 12] << 8) | pb[q + 13]; else if (sid === 'CMPR') { const cm = fcc(pb, q + 12); if (cm === 'DST ') r.codec = 'DST'; }
          q += 12 + sl + (sl & 1); } } }
      else if (id === 'DSD ' || id === 'DST ') { dsdBytes = len; if (id === 'DST ') r.codec = 'DST'; }
      else if (id === 'ID3 ') { const t = await readId3v2(read, size, body); if (t) { r.tags = t.tags; r.picture = t.picture; r.lyrics = t.lyrics; } }
      p = body + len + (len & 1);
    }
    if (r.codec === 'DSD' && dsdBytes && r.sampleRate && r.channels) r.durationSec = (dsdBytes * 8) / r.channels / r.sampleRate;
    return r;
  }
  // ---- raw AAC (ADTS): only sample rate and channels are known without scanning the whole stream
  const ADTS_SR = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  async function readAdts(read) { const b = await read(0, 4096); for (let i = 0; i + 7 < b.length; i++) if (b[i] === 0xff && (b[i + 1] & 0xf6) === 0xf0) { const sr = ADTS_SR[(b[i + 2] >> 2) & 15]; if (!sr) continue; const ch = ((b[i + 2] & 1) << 2) | (b[i + 3] >> 6); return { tags: {}, picture: null, codec: 'AAC', sampleRate: sr, channels: ch || null }; } return null; }
  const EXT = f => ((/\.([a-z0-9]+)$/i.exec(f || '') || [])[1] || '').toLowerCase();
  const num = s => { const m = /^\d+/.exec(s || ''); return m ? Number(m[0]) : null; };
  const base = n => (n || '').replace(/\.[^.]+$/, '');
  // readTags(read, size, fileName) -> track metadata (never throws; unreadable files get filename-based info and `tagError`)
  async function readTags(read, size, fileName) {
    const ext = EXT(fileName); const t = { format: ext, title: '', artist: '', album: '', albumArtist: '', genre: '', track: null, disc: null, year: null, durationSec: null, sampleRate: null, bits: null, channels: null, bitrateKbps: null, picture: null, codec: '', composer: '' };
    try {
      if (ext === 'mp3') { t.codec = 'MP3'; const id3 = await readId3v2(read, size); const g = id3 ? id3.tags : {}; Object.assign(t, { title: g.title || '', artist: g.artist || '', album: g.album || '', albumArtist: g.albumArtist || '', genre: (g.genre || '').replace(/^\((\d+)\)$/, ''), track: num(g.track), disc: num(g.disc), year: num(g.year), picture: id3 ? id3.picture : null });
        const info = await mp3Info(read, size, id3 ? id3.tagEnd : 0); if (info) Object.assign(t, { durationSec: info.durationSec, sampleRate: info.sampleRate, channels: info.channels, bitrateKbps: info.bitrateKbps, vbr: info.vbr }); }
      else if (ext === 'flac') { const f = await readFlac(read, size); if (f) { t.codec = 'FLAC'; const g = f.tags; Object.assign(t, { title: g.TITLE || '', artist: g.ARTIST || '', album: g.ALBUM || '', albumArtist: g.ALBUMARTIST || '', genre: g.GENRE || '', track: num(g.TRACKNUMBER), disc: num(g.DISCNUMBER), year: num(g.DATE || g.YEAR), durationSec: f.durationSec, sampleRate: f.sampleRate, bits: f.bits, channels: f.channels, picture: f.picture }); if (f.durationSec) t.bitrateKbps = Math.round((size - f.audioStart) * 8 / f.durationSec / 1000); } }
      else if (ext === 'dsf') { const d = await readDsf(read, size); if (d) { t.codec = 'DSD'; const g = d.tags; Object.assign(t, { title: g.title || '', artist: g.artist || '', album: g.album || '', albumArtist: g.albumArtist || '', genre: g.genre || '', track: num(g.track), disc: num(g.disc), year: num(g.year), sampleRate: d.sampleRate, bits: d.bits, channels: d.channels, durationSec: d.durationSec, picture: d.picture, dsd: true }); if (d.durationSec) t.bitrateKbps = Math.round(d.sampleRate * d.channels * d.bits / 1000); } }
      else if (ext === 'dff') { const d = await readDff(read, size); if (d) { const g = d.tags || {}; Object.assign(t, { codec: d.codec, title: g.title || '', artist: g.artist || '', album: g.album || '', albumArtist: g.albumArtist || '', genre: g.genre || '', track: num(g.track), disc: num(g.disc), year: num(g.year), sampleRate: d.sampleRate || null, bits: 1, channels: d.channels || null, durationSec: d.durationSec || null, picture: d.picture, dsd: true }); if (d.durationSec && d.sampleRate) t.bitrateKbps = Math.round(d.sampleRate * (d.channels || 2) / 1000); } }
      else if (ext === 'm4a' || ext === 'mp4' || ext === 'alac') { const m = await readMp4(read, size); if (m) { const g = m.tags; Object.assign(t, { codec: m.codec, title: g.title || '', artist: g.artist || '', album: g.album || '', albumArtist: g.albumArtist || '', genre: g.genre || '', track: num(g.track), disc: num(g.disc), year: num(g.year), composer: g.composer || '', sampleRate: m.sampleRate || null, bits: m.bits || null, channels: m.channels || null, durationSec: m.durationSec || null, picture: m.picture }); if (m.durationSec) t.bitrateKbps = Math.round(size * 8 / m.durationSec / 1000); } }
      else if (ext === 'ogg' || ext === 'oga' || ext === 'opus') { const o = await readOgg(read, size); if (o) { const g = o.tags; Object.assign(t, { codec: o.codec, title: g.TITLE || '', artist: g.ARTIST || '', album: g.ALBUM || '', albumArtist: g.ALBUMARTIST || '', genre: g.GENRE || '', track: num(g.TRACKNUMBER), disc: num(g.DISCNUMBER), year: num(g.DATE || g.YEAR), composer: g.COMPOSER || '', sampleRate: o.sampleRate || null, channels: o.channels || null, durationSec: o.durationSec || null }); if (o.durationSec) t.bitrateKbps = Math.round(size * 8 / o.durationSec / 1000); else if (o.nominalKbps) t.bitrateKbps = o.nominalKbps; } }
      else if (ext === 'aac') { const a = await readAdts(read); if (a) Object.assign(t, { codec: a.codec, sampleRate: a.sampleRate, channels: a.channels }); }
      else if (ext === 'wav') { const w = await readWav(read, size); if (w) { t.codec = 'PCM'; Object.assign(t, { sampleRate: w.sampleRate, bits: w.bits, channels: w.channels, durationSec: w.durationSec || null }); } }
    } catch (e) { t.tagError = String(e && e.message || e); }
    if (!t.title) t.title = base(fileName); return t;
  }
  // Embedded lyrics, read on demand (they can be large, so they are never stored in the library index). Returns '' when the file has none.
  async function readLyrics(read, size, fileName) {
    const ext = EXT(fileName), clip = s => String(s || '').slice(0, 200000).trim();
    try {
      if (ext === 'mp3') { const id3 = await readId3v2(read, size); return clip(id3 && id3.lyrics); }
      if (ext === 'flac') { const f = await readFlac(read, size); return clip(f && (f.tags.LYRICS || f.tags.UNSYNCEDLYRICS)); }
      if (ext === 'dsf') { const d = await readDsf(read, size); return clip(d && d.lyrics); }
      if (ext === 'dff') { const d = await readDff(read, size); return clip(d && d.lyrics); }
      if (ext === 'm4a' || ext === 'mp4') { const m = await readMp4(read, size); return clip(m && m.tags.lyrics); }
      if (ext === 'ogg' || ext === 'oga' || ext === 'opus') { const o = await readOgg(read, size); return clip(o && (o.tags.LYRICS || o.tags.UNSYNCEDLYRICS)); }
    } catch (e) { /* unreadable: no lyrics */ }
    return '';
  }
  const T = { readLyrics, readTags, readId3v2, readFlac, readWav, readDsf, readMp4, readOgg, readDff, readAdts, mp3Info, vorbisComments };
  if (typeof module !== 'undefined' && module.exports) module.exports = T; else (self.G2P = self.G2P || {}).tags = T;
})();
