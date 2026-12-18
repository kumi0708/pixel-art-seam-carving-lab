// =============================================================
//  make-figures.js — README 用の図をすべてコードから生成する
//  実行: node scripts/make-figures.js   （出力先: docs/images/）
// =============================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createImage, computeSeamOrder, narrow, widen, resizeWidth, transpose, transposeMask,
  cropCenter, scaleNearest,
} from '../js/seam.js';
import { energyImage, costImage, heatImage, seamsImage, maskImage } from '../js/viz.js';
import { SCENES } from '../js/scenes.js';
import { encodePNG, encodeAPNG } from './png.js';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'images');
fs.mkdirSync(OUT, { recursive: true });

const BG = [11, 13, 34];
const FRAME = [0, 0, 0];
const GOLD = [255, 198, 77];
const WHITE = [230, 235, 255];
const MUTED = [154, 164, 214];
const RED = [255, 61, 110];
const GREEN = [63, 207, 156];

// ---------------- 5x7 ビットマップフォント ----------------
const FONT = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], N: [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a], X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x11, 0x0a, 0x04, 0x04, 0x04], Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  0: [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e], 1: [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  2: [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f], 3: [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  4: [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02], 5: [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  6: [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e], 7: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e], 9: [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ' ': [0, 0, 0, 0, 0, 0, 0], ':': [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0], '.': [0, 0, 0, 0, 0, 0x0c, 0x0c],
  '-': [0, 0, 0, 0x1f, 0, 0, 0], '/': [0, 0x01, 0x02, 0x04, 0x08, 0x10, 0], '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08], '%': [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
  '+': [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0], '=': [0, 0, 0x1f, 0, 0x1f, 0, 0], '>': [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  '*': [0, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0], ',': [0, 0, 0, 0, 0x0c, 0x04, 0x08], '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
};

function textWidth(str, s = 1) {
  return str.length * 6 * s - s;
}

function text(dst, str, x, y, color, s = 1) {
  for (const ch of str.toUpperCase()) {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 5; c++)
        if (g[r] & (1 << (4 - c))) fill(dst, x + c * s, y + r * s, s, s, color);
    x += 6 * s;
  }
}

// ---------------- 合成ヘルパー ----------------
function canvas(w, h, color = BG) {
  const img = createImage(w, h);
  fill(img, 0, 0, w, h, color);
  return img;
}

function fill(dst, x, y, w, h, c) {
  for (let j = Math.max(0, y); j < Math.min(dst.h, y + h); j++)
    for (let i = Math.max(0, x); i < Math.min(dst.w, x + w); i++) dst.data.set([c[0], c[1], c[2], 255], (j * dst.w + i) * 4);
}

/** src を s 倍（最近傍）で dst に貼る。透明画素は市松模様にする */
function blit(dst, src, x, y, s = 1) {
  for (let j = 0; j < src.h * s; j++)
    for (let i = 0; i < src.w * s; i++) {
      const dx = x + i, dy = y + j;
      if (dx < 0 || dy < 0 || dx >= dst.w || dy >= dst.h) continue;
      const k = ((Math.floor(j / s) * src.w) + Math.floor(i / s)) * 4;
      let c = [src.data[k], src.data[k + 1], src.data[k + 2]];
      if (src.data[k + 3] === 0) c = ((i >> 3) + (j >> 3)) % 2 ? [26, 31, 74] : [21, 26, 64];
      dst.data.set([c[0], c[1], c[2], 255], (dy * dst.w + dx) * 4);
    }
}

/** 枠付きでラベルの下に画像を置く */
function framed(dst, src, x, y, s, label, color = GOLD, sub = null) {
  if (label) text(dst, label, x, y, color, 2);
  const top = label ? y + 20 : y;
  fill(dst, x - 2, top - 2, src.w * s + 4, src.h * s + 4, FRAME);
  blit(dst, src, x, top, s);
  if (sub) text(dst, sub, x, top + src.h * s + 8, MUTED, 1);
}

function save(name, img) {
  const buf = encodePNG(img);
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`  ${name}  ${img.w}x${img.h}  ${(buf.length / 1024).toFixed(0)} KB`);
}

function scaleMask(mask, w, h, s) {
  const out = new Uint8Array(w * s * h * s);
  for (let y = 0; y < h * s; y++) for (let x = 0; x < w * s; x++) out[y * w * s + x] = mask[Math.floor(y / s) * w + Math.floor(x / s)];
  return out;
}

// ---------------- データ準備 ----------------
const data = Object.fromEntries(SCENES.map((s) => {
  const { img, mask } = s.make();
  const r = computeSeamOrder(img, mask);
  return [s.id, { img, mask, order: r.order }];
}));
const F = data.frozen;
const W0 = F.img.w, H0 = F.img.h;

console.log('generating figures →', OUT);

// 1. ギャラリー: 3 シーン × (縮小 / 元 / 拡大)
{
  const sizes = [140, 256, 380];
  const s = 2, gap = 24, pad = 32;
  const totalW = pad * 2 + sizes.reduce((a, b) => a + b * s, 0) + gap * 2;
  const rowH = H0 * s + 20 + gap;
  const img = canvas(totalW, pad * 2 + 30 + rowH * 3);
  text(img, 'SAME ART, ANY WIDTH - NO NEW COLORS, NO BLUR', pad, pad, WHITE, 3);
  SCENES.forEach((sc, r) => {
    const d = data[sc.id];
    let x = pad;
    sizes.forEach((w) => {
      const out = resizeWidth(d.img, d.order, w, d.mask).img;
      const label = w === 256 ? `ORIGINAL ${w}PX` : w < 256 ? `CARVED ${w}PX` : `WIDENED ${w}PX`;
      framed(img, out, x, pad + 40 + r * rowH, s, label, w === 256 ? WHITE : w < 256 ? RED : GREEN);
      x += w * s + gap;
    });
  });
  save('gallery.png', img);
}

// 2. 比較: クロップ / 最近傍スケール / シームカービング
{
  const tw = 150, s = 2, pad = 28, gap = 24;
  const img = canvas(pad * 2 + tw * s * 3 + gap * 2, pad * 2 + H0 * s + 30);
  const items = [
    ['CROP', cropCenter(F.img, tw, H0), MUTED],
    ['NEAREST SCALE', scaleNearest(F.img, tw, H0), MUTED],
    ['SEAM CARVING', narrow(F.img, F.order, W0 - tw, F.mask).img, GREEN],
  ];
  items.forEach(([label, im, c], i) => framed(img, im, pad + i * (tw * s + gap), pad, s, label, c));
  save('compare.png', img);
}

// 3. パイプライン: エネルギー → 累積コスト → 最初のシーム → 順序ヒートマップ
{
  const s = 2, pad = 28, gap = 28;
  const img = canvas(pad * 2 + W0 * s * 2 + gap, pad * 2 + (H0 * s + 22 + gap) * 2);
  const first = seamsImage(F.img, F.order, 1, [0, 255, 200]);
  const cells = [
    ['1. FORWARD ENERGY', energyImage(F.img, 'forward')],
    ['2. CUMULATIVE COST M (DP)', costImage(F.img, 'forward')],
    ['3. CHEAPEST SEAM', first],
    ['4. SEAM ORDER (YELLOW=FIRST)', heatImage(F.img, F.order, 150, 3)],
  ];
  cells.forEach(([label, im], k) => {
    const x = pad + (k % 2) * (W0 * s + gap);
    const y = pad + Math.floor(k / 2) * (H0 * s + 22 + gap);
    framed(img, im, x, y, s, label, GOLD);
  });
  save('pipeline.png', img);
}

// 4. 保護マスクあり / なし
{
  const tw = 120, s = 2, pad = 28, gap = 28;
  const noMask = computeSeamOrder(F.img, null).order;
  const rowH = H0 * s + 22 + gap;
  const img = canvas(pad * 2 + W0 * s * 2 + gap * 2 + tw * s, pad * 2 + rowH * 2);
  const x2 = pad + W0 * s + gap;
  const x3 = x2 + W0 * s + gap;
  framed(img, maskImage(F.img, F.mask), pad, pad, s, 'PROTECTION MASK (RED)', RED);
  framed(img, seamsImage(F.img, F.order, W0 - tw), x2, pad, s, `${W0 - tw} SEAMS WITH MASK`, GREEN);
  framed(img, narrow(F.img, F.order, W0 - tw, F.mask).img, x3, pad, s, `${tw}PX`, GREEN);
  framed(img, seamsImage(F.img, noMask, W0 - tw), x2, pad + rowH, s, `${W0 - tw} SEAMS WITHOUT MASK`, MUTED);
  framed(img, narrow(F.img, noMask, W0 - tw).img, x3, pad + rowH, s, `${tw}PX`, MUTED);
  text(img, 'WITHOUT A MASK THE SEAMS', pad, pad + rowH + 30, MUTED, 2);
  text(img, 'CUT THROUGH THE TREE', pad, pad + rowH + 54, MUTED, 2);
  text(img, 'AND THE TOWER.', pad, pad + rowH + 78, MUTED, 2);
  text(img, 'WITH A MASK (+10,000,000', pad, pad + rowH + 120, GREEN, 2);
  text(img, 'PER PIXEL) THEY GO AROUND.', pad, pad + rowH + 144, GREEN, 2);
  save('mask.png', img);
}

// 5. 拡大: 同時複製 vs 1 本ずつ挿入（素朴な方法）
{
  const k = 110, s = 2, pad = 28, gap = 28;
  const H = data.harbor;
  // 「元の何列目か」を色に埋め込んだ索引画像。同じ順序で widen すれば対応が追える
  const idx = createImage(W0, H0);
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) idx.data.set([x & 255, x >> 8, 0, 255], (y * W0 + x) * 4);
  /** 同じ元画素から 2 つ以上できた画素（＝複製された画素）を赤で示す */
  let maxCopies = 0;
  const copies = (out, idxOut) => {
    maxCopies = 0;
    const im = createImage(out.w, out.h, new Uint8ClampedArray(out.data));
    for (let y = 0; y < out.h; y++) {
      const cnt = new Map();
      for (let x = 0; x < out.w; x++) {
        const o = idxOut.data[(y * out.w + x) * 4] + idxOut.data[(y * out.w + x) * 4 + 1] * 256;
        cnt.set(o, (cnt.get(o) || 0) + 1);
      }
      for (let x = 0; x < out.w; x++) {
        const o = idxOut.data[(y * out.w + x) * 4] + idxOut.data[(y * out.w + x) * 4 + 1] * 256;
        const c = cnt.get(o);
        if (c > maxCopies) maxCopies = c;
        // 2 個 = 黄、3 個以上ほど赤く
        if (c > 1) im.data.set(c === 2 ? [255, 220, 60, 255] : c === 3 ? [255, 140, 40, 255] : [255, 30, 70, 255], (y * out.w + x) * 4);
      }
    }
    return im;
  };
  // 素朴な方法: 1 本探して複製 → また探す …
  let cur = H.img, curMask = H.mask, curIdx = idx;
  for (let i = 0; i < k; i++) {
    const one = computeSeamOrder(cur, curMask, { minWidth: cur.w - 1 }).order;
    const r = widen(cur, one, 1, curMask);
    curIdx = widen(curIdx, one, 1).img;
    cur = r.img;
    curMask = r.mask;
  }
  const good = widen(H.img, H.order, k, H.mask).img;
  const goodIdx = widen(idx, H.order, k).img;
  const OW = W0 + k;
  const rowH = H0 * s + 22 + gap;
  const img = canvas(pad * 2 + OW * s * 2 + gap, pad * 2 + rowH * 2);
  const goodCopies = copies(good, goodIdx);
  const goodMax = maxCopies;
  const naiveCopies = copies(cur, curIdx);
  const naiveMax = maxCopies;
  console.log(`  widen: max copies of one pixel — simultaneous ${goodMax}, naive ${naiveMax}`);
  framed(img, goodCopies, pad, pad, s, `SIMULTANEOUS - MAX ${goodMax} COPIES OF A PIXEL`, GREEN);
  framed(img, good, pad + OW * s + gap, pad, s, `RESULT ${W0}>${OW}PX`, GREEN);
  framed(img, naiveCopies, pad, pad + rowH, s, `NAIVE ONE-BY-ONE - MAX ${naiveMax} COPIES`, RED);
  framed(img, cur, pad + OW * s + gap, pad + rowH, s, 'RESULT', RED);
  save('widen.png', img);
}

// 6. ドットの倍率: 拡大済みのまま処理 vs 1 倍で処理してから拡大
{
  const k = 3, tw = 150;
  const big = scaleNearest(F.img, W0 * k, H0 * k);
  const bigMask = scaleMask(F.mask, W0, H0, k);
  const bigOrder = computeSeamOrder(big, bigMask).order;
  const wrong = narrow(big, bigOrder, (W0 - tw) * k + 1, bigMask).img; // 3 の倍数でない本数を削ると特に崩れる
  const right = scaleNearest(narrow(F.img, F.order, W0 - tw, F.mask).img, tw * k, H0 * k);
  // 木と旅人のあたりを拡大して見せる
  const crop = (im, x0, y0, w, h) => {
    const out = createImage(w, h);
    for (let y = 0; y < h; y++) out.data.set(im.data.subarray(((y0 + y) * im.w + x0) * 4, ((y0 + y) * im.w + x0 + w) * 4), y * w * 4);
    return out;
  };
  const cw = 150, ch = 110, s = 3, pad = 28, gap = 28;
  const img = canvas(pad * 2 + cw * s * 2 + gap, pad * 2 + ch * s + 40);
  framed(img, crop(wrong, 60, 200, cw, ch), pad, pad, s, 'CARVED AT 3X: SEAMS SPLIT BIG PIXELS', RED);
  framed(img, crop(right, 60, 200, cw, ch), pad + cw * s + gap, pad, s, 'CARVED AT 1X, THEN UPSCALED', GREEN);
  save('native-grid.png', img);
}

// 7. 前向きエネルギー vs 古典的エネルギー
{
  const tw = 130, s = 2, pad = 28, gap = 28;
  const D = data.desert;
  const back = computeSeamOrder(D.img, D.mask, { mode: 'backward' }).order;
  const img = canvas(pad * 2 + tw * s * 2 + gap, pad * 2 + H0 * s + 22);
  framed(img, narrow(D.img, back, W0 - tw, D.mask).img, pad, pad, s, 'BACKWARD (2007)', MUTED);
  framed(img, narrow(D.img, D.order, W0 - tw, D.mask).img, pad + tw * s + gap, pad, s, 'FORWARD (2008)', GREEN);
  save('forward-vs-backward.png', img);
}

// 8. 縦横どちらも（転置）
{
  const s = 2, pad = 28, gap = 28;
  const H = data.harbor;
  const r1 = resizeWidth(H.img, H.order, 200, H.mask);
  const ti = transpose(r1.img);
  const tm = transposeMask(r1.mask, r1.img.w, r1.img.h);
  const v = computeSeamOrder(ti, tm).order;
  const tall = transpose(resizeWidth(ti, v, 170, tm).img);
  const short = transpose(resizeWidth(ti, v, 96, tm).img);
  const img = canvas(pad * 2 + W0 * s + gap + 200 * s * 2 + gap, pad * 2 + 170 * s + 22);
  framed(img, H.img, pad, pad, s, `ORIGINAL ${W0}X${H0}`, WHITE);
  framed(img, short, pad + W0 * s + gap, pad, s, '200X96', GREEN);
  framed(img, tall, pad + W0 * s + gap + 200 * s + gap, pad, s, '200X170', GREEN);
  save('both-axes.png', img);
}

// 9. アニメーション（APNG）: 幅を往復させる
{
  const s = 2, maxW = 400, barH = 14;
  const frames = [];
  const delays = [];
  const seq = [];
  for (let w = W0; w >= 112; w -= 6) seq.push(w);
  for (let w = 112; w <= maxW; w += 6) seq.push(w);
  for (let w = maxW; w >= W0; w -= 6) seq.push(w);
  seq.push(W0);
  for (const w of seq) {
    const out = resizeWidth(F.img, F.order, w, F.mask).img;
    const fr = canvas(maxW * s, (H0 + barH) * s);
    blit(fr, out, Math.floor((maxW - w) / 2) * s, barH * s, s);
    const label = `WIDTH ${w}PX`;
    text(fr, label, Math.floor((maxW * s - textWidth(label, 2)) / 2), 6, w < W0 ? RED : w > W0 ? GREEN : WHITE, 2);
    frames.push(fr);
    delays.push(w === W0 || w === 112 || w === maxW ? 700 : 50);
  }
  const buf = encodeAPNG(frames, delays);
  fs.writeFileSync(path.join(OUT, 'demo.png'), buf);
  console.log(`  demo.png  ${frames.length} frames  ${(buf.length / 1024).toFixed(0)} KB`);
}

// 10. シームが 1 本ずつ消えていく様子（APNG）
{
  const s = 2;
  const frames = [];
  const delays = [];
  const D = data.desert;
  for (let n = 0; n <= 90; n += 3) {
    const base = narrow(D.img, D.order, n, D.mask);
    // 次に消える 3 本を赤で示す（元座標 → 現在座標に変換）
    const removed = new Uint8Array(W0 * H0);
    for (let k = 0; k < n; k++) for (let y = 0; y < H0; y++) removed[y * W0 + D.order[k][y]] = 1;
    const im = createImage(base.img.w, H0, new Uint8ClampedArray(base.img.data));
    for (let k = n; k < n + 3; k++)
      for (let y = 0; y < H0; y++) {
        const ox = D.order[k][y];
        let cx = 0;
        for (let x = 0; x < ox; x++) if (!removed[y * W0 + x]) cx++;
        im.data.set([255, 40, 80, 255], (y * im.w + cx) * 4);
      }
    const fr = canvas(W0 * s, H0 * s);
    blit(fr, im, 0, 0, s);
    frames.push(fr);
    delays.push(n === 0 ? 800 : 90);
  }
  const buf = encodeAPNG(frames, delays);
  fs.writeFileSync(path.join(OUT, 'carving.png'), buf);
  console.log(`  carving.png  ${frames.length} frames  ${(buf.length / 1024).toFixed(0)} KB`);
}

// 11. 3 つの元画像（README 冒頭のバナー用）
for (const sc of SCENES) save(`scene-${sc.id}.png`, scaleNearest(data[sc.id].img, W0 * 3, H0 * 3));
