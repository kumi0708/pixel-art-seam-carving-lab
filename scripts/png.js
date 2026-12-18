// =============================================================
//  png.js — 依存ライブラリなしの PNG / APNG エンコーダ（Node.js 用）
// =============================================================
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function ihdr(w, h) {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(w, 0);
  b.writeUInt32BE(h, 4);
  b[8] = 8; // bit depth
  b[9] = 6; // RGBA
  return chunk('IHDR', b);
}

function compress(img) {
  const { w, h, data } = img;
  // 行ごとに None / Sub / Up / Paeth から「差分の絶対値和」が最小のフィルタを選ぶ
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  const cand = [0, 1, 2, 4].map(() => Buffer.alloc(stride));
  const paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const off = y * stride;
    let best = 0, bestSum = Infinity;
    [0, 1, 2, 4].forEach((f, k) => {
      const out = cand[k];
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const x = data[off + i];
        const a = i >= 4 ? data[off + i - 4] : 0;
        const b = y > 0 ? data[off - stride + i] : 0;
        const c = i >= 4 && y > 0 ? data[off - stride + i - 4] : 0;
        const v = f === 0 ? x : f === 1 ? x - a : f === 2 ? x - b : x - paeth(a, b, c);
        out[i] = v & 0xff;
        sum += out[i] < 128 ? out[i] : 256 - out[i];
      }
      if (sum < bestSum) { bestSum = sum; best = k; }
    });
    raw[y * (stride + 1)] = [0, 1, 2, 4][best];
    cand[best].copy(raw, y * (stride + 1) + 1);
  }
  return zlib.deflateSync(raw, { level: 9 });
}

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function encodePNG(img) {
  return Buffer.concat([SIG, ihdr(img.w, img.h), chunk('IDAT', compress(img)), chunk('IEND', Buffer.alloc(0))]);
}

/** アニメーション PNG。frames はすべて同じサイズ。delays はミリ秒 */
export function encodeAPNG(frames, delays) {
  const { w, h } = frames[0];
  const parts = [SIG, ihdr(w, h)];
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(frames.length, 0);
  actl.writeUInt32BE(0, 4); // 無限ループ
  parts.push(chunk('acTL', actl));
  let seq = 0;
  frames.forEach((f, i) => {
    const fc = Buffer.alloc(26);
    fc.writeUInt32BE(seq++, 0);
    fc.writeUInt32BE(w, 4);
    fc.writeUInt32BE(h, 8);
    fc.writeUInt32BE(0, 12);
    fc.writeUInt32BE(0, 16);
    fc.writeUInt16BE(delays[i] ?? 80, 20);
    fc.writeUInt16BE(1000, 22);
    fc[24] = 0; // dispose: none
    fc[25] = 0; // blend: source
    parts.push(chunk('fcTL', fc));
    const z = compress(f);
    if (i === 0) parts.push(chunk('IDAT', z));
    else {
      const sq = Buffer.alloc(4);
      sq.writeUInt32BE(seq++);
      parts.push(chunk('fdAT', Buffer.concat([sq, z])));
    }
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
