// =============================================================
//  seam.js — ピクセルアート向けシームカービングのコア実装
//  ブラウザと Node.js の両方から ES Module として使える。
//
//  画像の表現: { w, h, data: Uint8ClampedArray(RGBA, w*h*4) }
//  マスクの表現: Uint8Array(w*h)  1 = 保護, 0 = 通常
// =============================================================

/** 保護ピクセルに加算するコスト（シームが実質的に通れなくなる） */
export const PROTECT_COST = 1e7;
/**
 * 画像の端で「存在しない親」を表すコスト。
 * 記事では 1e9 だが、保護コスト 1e7 × 行数が 1e9 を超えると画像外の親を
 * 選んでしまうため、ここでは Infinity を使う。
 */
export const BIG = Infinity;

/** 空の画像を作る */
export function createImage(w, h, data) {
  return { w, h, data: data ?? new Uint8ClampedArray(w * h * 4) };
}

/** 画像の複製 */
export function cloneImage(img) {
  return { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) };
}

/**
 * 2 ピクセル間の色差 = |ΔR| + |ΔG| + |ΔB| + |ΔA|
 * i, j はピクセルの通し番号（data 上の位置は *4）
 */
function diff(d, i, j) {
  const a = i << 2;
  const b = j << 2;
  return (
    Math.abs(d[a] - d[b]) +
    Math.abs(d[a + 1] - d[b + 1]) +
    Math.abs(d[a + 2] - d[b + 2]) +
    Math.abs(d[a + 3] - d[b + 3])
  );
}

/**
 * 作業用の状態を作る。
 * 行のストライドは元の幅 W のまま固定し、現在幅 cw だけを縮めていく
 * （毎回メモリを確保し直さないため）。
 */
function makeState(img, mask) {
  const { w, h } = img;
  const orig = new Int32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) orig[y * w + x] = x;
  return {
    W: w,
    h,
    cw: w,
    data: new Uint8ClampedArray(img.data),
    mask: mask ? new Uint8Array(mask) : new Uint8Array(w * h),
    orig, // 各ピクセルが「元画像の何列目か」
    M: new Float64Array(w * h), // 累積コスト
    back: new Int8Array(w * h), // 親の方向 -1 / 0 / +1
  };
}

/**
 * 動的計画法で最小コストのシームを 1 本探す。
 * mode: 'forward'（前向きエネルギー, Rubinstein 2008）
 *       'backward'（古典的な勾配エネルギー, Avidan & Shamir 2007）
 * 戻り値: 各行のシーム位置（現在の座標系）
 */
function findSeam(st, mode, useMask = true) {
  const { W, h, cw, data, mask, M, back } = st;
  const forward = mode !== 'backward';

  for (let y = 0; y < h; y++) {
    const row = y * W;
    const prev = row - W;
    for (let x = 0; x < cw; x++) {
      const i = row + x;
      const L = row + (x > 0 ? x - 1 : x);
      const R = row + (x < cw - 1 ? x + 1 : x);
      const protect = useMask && mask[i] ? PROTECT_COST : 0;

      if (forward) {
        // 画素 x を消すと L と R が新しく隣り合う → その境界の色差がコスト
        const cu = diff(data, L, R);
        if (y === 0) {
          M[i] = cu + protect;
          back[i] = 0;
          continue;
        }
        const up = prev + x;
        // 斜めから来ると、真上の画素も新しい隣人になる
        const cl = cu + diff(data, up, L);
        const cr = cu + diff(data, up, R);
        const mL = x > 0 ? M[prev + x - 1] + cl : BIG;
        const mU = M[up] + cu;
        const mR = x < cw - 1 ? M[prev + x + 1] + cr : BIG;
        // 同点の優先順位: 左上 → 真上 → 右上
        let best = mL;
        let dir = -1;
        if (mU < best) { best = mU; dir = 0; }
        if (mR < best) { best = mR; dir = 1; }
        M[i] = best + protect;
        back[i] = dir;
      } else {
        // 古典的: その画素自身の勾配（左右差 + 上下差）
        const U = y > 0 ? i - W : i;
        const D = y < h - 1 ? i + W : i;
        const e = diff(data, L, R) + diff(data, U, D);
        if (y === 0) {
          M[i] = e + protect;
          back[i] = 0;
          continue;
        }
        const mL = x > 0 ? M[prev + x - 1] : BIG;
        const mU = M[prev + x];
        const mR = x < cw - 1 ? M[prev + x + 1] : BIG;
        let best = mL;
        let dir = -1;
        if (mU < best) { best = mU; dir = 0; }
        if (mR < best) { best = mR; dir = 1; }
        M[i] = best + e + protect;
        back[i] = dir;
      }
    }
  }

  // 最下行で最小のものを終点に（同点は最も左）
  const last = (h - 1) * W;
  let bx = 0;
  for (let x = 1; x < cw; x++) if (M[last + x] < M[last + bx]) bx = x;

  // 親をたどって上へ復元
  const seam = new Int32Array(h);
  seam[h - 1] = bx;
  for (let y = h - 1; y > 0; y--) seam[y - 1] = seam[y] + back[y * W + seam[y]];
  return seam;
}

/** シームを取り除き、各行を左に詰める */
function removeSeam(st, seam) {
  const { W, h, data, mask, orig } = st;
  const cw = st.cw;
  for (let y = 0; y < h; y++) {
    const row = y * W;
    const sx = seam[y];
    for (let x = sx; x < cw - 1; x++) {
      const i = row + x;
      orig[i] = orig[i + 1];
      mask[i] = mask[i + 1];
      const a = i << 2;
      data[a] = data[a + 4];
      data[a + 1] = data[a + 5];
      data[a + 2] = data[a + 6];
      data[a + 3] = data[a + 7];
    }
  }
  st.cw = cw - 1;
}

/**
 * シームの「削除順序」を計算する（重い処理。一度だけ行う）。
 * 各シームは「各行で元画像の何列目を取り除いたか」で保存されるので、
 * 縮小にも拡大（シーム挿入）にも同じ順序が使える。
 *
 * @returns {{ order: Int32Array[], cutProtected: number[] }}
 *   cutProtected[k] = k 本目までに切られた保護ピクセルの累計
 */
export function computeSeamOrder(img, mask, opts = {}) {
  const mode = opts.mode ?? 'forward';
  const minWidth = Math.max(1, opts.minWidth ?? 1);
  const st = makeState(img, mask);
  const order = [];
  const cutProtected = [];
  let cut = 0;
  while (st.cw > minWidth) {
    const seam = findSeam(st, mode, true);
    const o = new Int32Array(st.h);
    for (let y = 0; y < st.h; y++) {
      const i = y * st.W + seam[y];
      o[y] = st.orig[i];
      if (st.mask[i]) cut++;
    }
    order.push(o);
    cutProtected.push(cut);
    removeSeam(st, seam);
  }
  return { order, cutProtected };
}

/** 縮小: 順序の先頭 n 本を全行で取り除く（再構築は一瞬） */
export function narrow(img, order, n, mask) {
  const { w, h, data } = img;
  n = Math.min(n, order.length, w - 1);
  const removed = new Uint8Array(w * h);
  for (let k = 0; k < n; k++) {
    const s = order[k];
    for (let y = 0; y < h; y++) removed[y * w + s[y]] = 1;
  }
  const nw = w - n;
  const out = createImage(nw, h);
  const outMask = new Uint8Array(nw * h);
  for (let y = 0; y < h; y++) {
    let ox = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (removed[i]) continue;
      const o = y * nw + ox;
      out.data.set(data.subarray(i * 4, i * 4 + 4), o * 4);
      if (mask) outMask[o] = mask[i];
      ox++;
    }
  }
  return { img: out, mask: outMask };
}

/**
 * 拡大（シーム挿入）: 順序の先頭 k 本を「同時に」複製する。
 * 1 本ずつ挿入→再探索すると同じ場所ばかり伸びるため、同時に行うのが肝。
 * 各行で k 個の異なるピクセルがちょうど 1 回ずつ複製される。
 */
export function widen(img, order, k, mask) {
  const { w, h, data } = img;
  k = Math.min(k, order.length);
  const dup = new Uint8Array(w * h);
  for (let j = 0; j < k; j++) {
    const s = order[j];
    for (let y = 0; y < h; y++) dup[y * w + s[y]] = 1;
  }
  const nw = w + k;
  const out = createImage(nw, h);
  const outMask = new Uint8Array(nw * h);
  for (let y = 0; y < h; y++) {
    let ox = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const px = data.subarray(i * 4, i * 4 + 4);
      const reps = dup[i] ? 2 : 1;
      for (let r = 0; r < reps; r++) {
        const o = y * nw + ox;
        out.data.set(px, o * 4);
        if (mask) outMask[o] = mask[i];
        ox++;
      }
    }
  }
  return { img: out, mask: outMask };
}

/** 目標幅に合わせて縮小 or 拡大 */
export function resizeWidth(img, order, targetW, mask) {
  if (targetW === img.w) return { img: cloneImage(img), mask: mask ? new Uint8Array(mask) : new Uint8Array(img.w * img.h) };
  if (targetW < img.w) return narrow(img, order, img.w - targetW, mask);
  return widen(img, order, targetW - img.w, mask);
}

/** 転置（縦方向の処理は「転置 → 横方向の処理 → 転置」で行う） */
export function transpose(img) {
  const { w, h, data } = img;
  const out = createImage(h, w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) out.data.set(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (x * h + y) * 4);
  return out;
}

export function transposeMask(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + y] = mask[y * w + x];
  return out;
}

// -------------------------------------------------------------
//  可視化用
// -------------------------------------------------------------

/** 各画素のエネルギー（シームが通るときの基本コスト）を返す */
export function energyMap(img, mode = 'forward') {
  const { w, h, data } = img;
  const E = new Float64Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const L = y * w + (x > 0 ? x - 1 : x);
      const R = y * w + (x < w - 1 ? x + 1 : x);
      if (mode === 'backward') {
        const U = y > 0 ? i - w : i;
        const D = y < h - 1 ? i + w : i;
        E[i] = diff(data, L, R) + diff(data, U, D);
      } else {
        // 前向き: 消したときに生まれる境界 + 真上と接するときの最小の追加コスト
        let e = diff(data, L, R);
        if (y > 0) e += Math.min(diff(data, i - w, L), diff(data, i - w, R));
        E[i] = e;
      }
    }
  return E;
}

/** 元画像に対する累積コストマップ M（マスクなし）と最初のシーム */
export function costMap(img, mode = 'forward', mask = null) {
  const st = makeState(img, mask);
  const seam = findSeam(st, mode, !!mask);
  const out = new Float64Array(img.w * img.h);
  out.set(st.M.subarray(0, img.w * img.h));
  return { M: out, seam };
}

/** 各画素が何本目のシームで消えるか（消えない画素は -1） */
export function seamIndexMap(order, w, h) {
  const idx = new Int32Array(w * h).fill(-1);
  for (let k = 0; k < order.length; k++) {
    const s = order[k];
    for (let y = 0; y < h; y++) idx[y * w + s[y]] = k;
  }
  return idx;
}

/** 使われている色（RGBA）の集合 */
export function colorSet(img) {
  const s = new Set();
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) s.add(((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0);
  return s;
}

/** out の色がすべて src に含まれるか（＝新しい色が生まれていないか） */
export function onlyOriginalColors(src, out) {
  const a = colorSet(src);
  for (const c of colorSet(out)) if (!a.has(c)) return false;
  return true;
}

// -------------------------------------------------------------
//  比較用: クロップと最近傍スケール
// -------------------------------------------------------------

/** 中央クロップ（大きくする場合は透明で余白） */
export function cropCenter(img, tw, th) {
  const out = createImage(tw, th);
  const ox = Math.floor((img.w - tw) / 2);
  const oy = Math.floor((img.h - th) / 2);
  for (let y = 0; y < th; y++)
    for (let x = 0; x < tw; x++) {
      const sx = x + ox;
      const sy = y + oy;
      if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) continue;
      out.data.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * tw + x) * 4);
    }
  return out;
}

/** 最近傍法で引き伸ばし / 押し潰し */
export function scaleNearest(img, tw, th) {
  const out = createImage(tw, th);
  for (let y = 0; y < th; y++) {
    const sy = Math.min(img.h - 1, Math.floor(((y + 0.5) * img.h) / th));
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(img.w - 1, Math.floor(((x + 0.5) * img.w) / tw));
      out.data.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (y * tw + x) * 4);
    }
  }
  return out;
}

/**
 * 拡大表示されたピクセルアートの「本来のピクセルサイズ」を推定する。
 * 同色が連続する長さ（ラン）の最大公約数を取る。
 */
export function detectPixelScale(img) {
  const { w, h, data } = img;
  const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const same = (i, j) => data[i * 4] === data[j * 4] && data[i * 4 + 1] === data[j * 4 + 1] && data[i * 4 + 2] === data[j * 4 + 2] && data[i * 4 + 3] === data[j * 4 + 3];
  let g = 0;
  for (let y = 0; y < h && g !== 1; y++) {
    let run = 1;
    for (let x = 1; x < w; x++) {
      if (same(y * w + x, y * w + x - 1)) run++;
      else { g = gcd(g, run); run = 1; if (g === 1) break; }
    }
  }
  for (let x = 0; x < w && g !== 1; x++) {
    let run = 1;
    for (let y = 1; y < h; y++) {
      if (same(y * w + x, (y - 1) * w + x)) run++;
      else { g = gcd(g, run); run = 1; if (g === 1) break; }
    }
  }
  return Math.max(1, g || 1);
}

/** 1/s に縮小（各ブロックの左上を取る） */
export function downscale(img, s) {
  if (s <= 1) return img;
  const tw = Math.floor(img.w / s);
  const th = Math.floor(img.h / s);
  const out = createImage(tw, th);
  for (let y = 0; y < th; y++)
    for (let x = 0; x < tw; x++) {
      const i = (y * s * img.w + x * s) * 4;
      out.data.set(img.data.subarray(i, i + 4), (y * tw + x) * 4);
    }
  return out;
}
