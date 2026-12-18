// =============================================================
//  viz.js — 可視化用の画像を作る（ブラウザと Node.js で共用）
// =============================================================
import { createImage, energyMap, costMap, seamIndexMap } from './seam.js';

const lerp = (a, b, t) => a + (b - a) * t;

/** 明るさ（グレースケール） */
function luma(d, i) {
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
}

/** 値の配列を、上位パーセンタイルで正規化した 0..1 に */
function normalize(arr, pct = 0.985, log = false) {
  const v = Array.from(arr, (x) => (log ? Math.log1p(x) : x)).sort((a, b) => a - b);
  const hi = v[Math.floor((v.length - 1) * pct)] || 1;
  return (x) => Math.min(1, (log ? Math.log1p(x) : x) / hi);
}

/** 熱っぽいカラーマップ（黒 → 紺 → 赤紫 → 橙 → 黄 → 白） */
const INFERNO = [
  [0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164],
];
export function inferno(t) {
  const f = Math.max(0, Math.min(1, t)) * (INFERNO.length - 1);
  const i = Math.min(INFERNO.length - 2, Math.floor(f));
  const u = f - i;
  return INFERNO[i].map((c, k) => Math.round(lerp(c, INFERNO[i + 1][k], u)));
}

/** エネルギーマップ: 平坦な場所は黒、輪郭は白 */
export function energyImage(img, mode) {
  const E = energyMap(img, mode);
  const n = normalize(E, 0.98);
  const out = createImage(img.w, img.h);
  for (let i = 0; i < E.length; i++) {
    const v = Math.round(Math.pow(n(E[i]), 0.7) * 255);
    out.data[i * 4] = v;
    out.data[i * 4 + 1] = v;
    out.data[i * 4 + 2] = v;
    out.data[i * 4 + 3] = 255;
  }
  return out;
}

/** 累積コストマップ（対数スケール）＋ 最初の 1 本のシーム */
export function costImage(img, mode) {
  const { M, seam } = costMap(img, mode);
  // 下の行ほど値が大きいので、行ごとに正規化して扇形の構造を見せる
  const out = createImage(img.w, img.h);
  for (let y = 0; y < img.h; y++) {
    let lo = Infinity, hi = -Infinity;
    for (let x = 0; x < img.w; x++) {
      const v = Math.log1p(M[y * img.w + x]);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (let x = 0; x < img.w; x++) {
      const t = (Math.log1p(M[y * img.w + x]) - lo) / (hi - lo || 1);
      const c = inferno(t);
      out.data.set([c[0], c[1], c[2], 255], (y * img.w + x) * 4);
    }
  }
  for (let y = 0; y < img.h; y++) out.data.set([0, 255, 200, 255], (y * img.w + seam[y]) * 4);
  return out;
}

/** 暗くしたグレースケールの下地 */
function dimBase(img, k = 0.35) {
  const out = createImage(img.w, img.h);
  for (let i = 0; i < img.w * img.h; i++) {
    const v = luma(img.data, i * 4) * k + 10;
    out.data.set([v, v, v * 1.15, 255], i * 4);
  }
  return out;
}

/** シームの順序ヒートマップ（早い＝黄色、遅い＝赤） */
export function heatImage(img, order, maxSeams = order.length, stride = 3) {
  const out = dimBase(img);
  const idx = seamIndexMap(order.slice(0, maxSeams), img.w, img.h);
  const n = Math.max(1, Math.min(maxSeams, order.length));
  for (let i = 0; i < idx.length; i++) {
    // stride 本おきに描くと、1 本 1 本の曲がり方が見える
    if (idx[i] < 0 || idx[i] % stride !== 0) continue;
    const t = idx[i] / n;
    const c = [255, Math.round(lerp(236, 30, t)), Math.round(lerp(80, 70, t))];
    out.data.set([c[0], c[1], c[2], 255], i * 4);
  }
  return out;
}

/** 先頭 n 本のシームを元画像の上に赤で重ねる */
export function seamsImage(img, order, n, color = [255, 40, 80]) {
  const out = createImage(img.w, img.h, new Uint8ClampedArray(img.data));
  for (let k = 0; k < Math.min(n, order.length); k++) {
    const s = order[k];
    for (let y = 0; y < img.h; y++) out.data.set([color[0], color[1], color[2], 255], (y * img.w + s[y]) * 4);
  }
  return out;
}

/** 保護マスクを半透明の赤で重ねる */
export function maskImage(img, mask) {
  const out = createImage(img.w, img.h, new Uint8ClampedArray(img.data));
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const d = out.data;
    d[i * 4] = Math.round(lerp(d[i * 4], 255, 0.55));
    d[i * 4 + 1] = Math.round(lerp(d[i * 4 + 1], 30, 0.55));
    d[i * 4 + 2] = Math.round(lerp(d[i * 4 + 2], 90, 0.55));
  }
  return out;
}
