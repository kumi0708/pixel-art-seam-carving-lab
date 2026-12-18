// =============================================================
//  painter.js — 手続き的にピクセルアートを描くための小さな道具箱
//  色を塗ると同時に、protect = true の間は保護マスクにも書き込む。
// =============================================================

/** "#rrggbb" → [r, g, b] */
export const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

/** 再現性のある乱数（シード付き） */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 4x4 Bayer 行列（オーダードディザ） */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

/**
 * t∈[0,1] を色のリストに割り当てる。境界付近だけディザで混ぜ、
 * それ以外はベタ塗りにする（ドット絵らしい「帯」になる）。
 */
export function dither(x, y, t, colors, sharp = 2.5) {
  const n = colors.length;
  const f = clamp01(t) * (n - 1);
  const i = Math.floor(f);
  let frac = f - i;
  frac = clamp01((frac - 0.5) * sharp + 0.5);
  const thr = (BAYER[y & 3][x & 3] + 0.5) / 16;
  return colors[Math.min(n - 1, i + (frac > thr ? 1 : 0))];
}

export class Painter {
  constructor(w, h, seed = 1) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
    this.mask = new Uint8Array(w * h);
    this.protect = false;
    this.rand = mulberry32(seed);
  }

  /** 乱数 [a, b) */
  rnd(a = 0, b = 1) {
    return a + (b - a) * this.rand();
  }

  set(x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
    this.data[i + 3] = 255;
    if (this.protect) this.mask[y * this.w + x] = 1;
  }

  get(x, y) {
    x = Math.max(0, Math.min(this.w - 1, Math.round(x)));
    y = Math.max(0, Math.min(this.h - 1, Math.round(y)));
    const i = (y * this.w + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2]];
  }

  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, typeof c === 'function' ? c(x + i, y + j) : c);
  }

  /**
   * 述語 inside(x, y) で形を定義して塗る。
   * 外側と接する画素は outline 色にする（ドット絵の輪郭線）。
   */
  shape(x0, y0, x1, y1, inside, fill, outline = null) {
    for (let y = Math.floor(y0); y <= y1; y++)
      for (let x = Math.floor(x0); x <= x1; x++) {
        if (!inside(x, y)) continue;
        const edge = outline && (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1));
        this.set(x, y, edge ? outline : typeof fill === 'function' ? fill(x, y) : fill);
      }
  }

  /** Bresenham の直線 */
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /** 文字列のドット絵（スプライト）を置く。'.' は透明 */
  sprite(x, y, rows, map, flip = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = map[row[i]];
        if (c) this.set(flip ? x + row.length - 1 - i : x + i, y + j, c);
      }
    });
  }

  toImage() {
    return { img: { w: this.w, h: this.h, data: this.data }, mask: this.mask };
  }
}
