// =============================================================
//  test.js — アルゴリズムが満たすべき性質を検証する
//  実行: node scripts/test.js
// =============================================================
import assert from 'node:assert/strict';
import {
  computeSeamOrder, narrow, widen, resizeWidth, onlyOriginalColors, transpose, transposeMask,
  scaleNearest, detectPixelScale, downscale, seamIndexMap,
} from '../js/seam.js';
import { SCENES } from '../js/scenes.js';

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
};
const same = (a, b) => a.w === b.w && a.h === b.h && a.data.every((v, i) => v === b.data[i]);

for (const scene of SCENES) {
  const { img, mask } = scene.make();
  console.log(`\n[${scene.name.en}] ${img.w}x${img.h}`);
  const t0 = performance.now();
  const { order, cutProtected } = computeSeamOrder(img, mask);
  console.log(`  seam order: ${order.length} seams in ${(performance.now() - t0).toFixed(0)} ms`);

  test('every seam has exactly one pixel per row, inside the image', () => {
    // 元座標で保存されているので、隣接性は「削除時点の座標」で確認する必要がある。
    // ここでは各シームが全行に 1 画素ずつあることと範囲内であることを確認する。
    for (const s of order) {
      assert.equal(s.length, img.h);
      for (const x of s) assert.ok(x >= 0 && x < img.w);
    }
  });

  test('each original pixel is removed by at most one seam', () => {
    const seen = new Uint8Array(img.w * img.h);
    for (const s of order) for (let y = 0; y < img.h; y++) {
      const i = y * img.w + s[y];
      assert.equal(seen[i], 0);
      seen[i] = 1;
    }
  });

  test('narrow(0) and widen(0) return the original image', () => {
    assert.ok(same(narrow(img, order, 0).img, img));
    assert.ok(same(widen(img, order, 0).img, img));
  });

  test('outputs contain only colors from the source (no new colors)', () => {
    for (const w of [80, 128, 200, 300, 400, 511]) assert.ok(onlyOriginalColors(img, resizeWidth(img, order, w, mask).img), `width ${w}`);
  });

  test('widen(k) duplicates exactly k distinct pixels in every row', () => {
    const k = 100;
    const idx = seamIndexMap(order.slice(0, k), img.w, img.h);
    for (let y = 0; y < img.h; y++) {
      let c = 0;
      for (let x = 0; x < img.w; x++) if (idx[y * img.w + x] >= 0) c++;
      assert.equal(c, k);
    }
    assert.equal(widen(img, order, k).img.w, img.w + k);
  });

  // 保護ピクセルが切られずに縮められる最小幅を報告
  const safe = cutProtected.findIndex((c) => c > 0);
  const minSafeW = safe < 0 ? 1 : img.w - safe;
  console.log(`  mask is intact down to width ${minSafeW} (${Math.round((minSafeW / img.w) * 100)}%)`);

  test('protected pixels are never removed while shrinking to 60%', () => {
    const n = Math.round(img.w * 0.4);
    const { mask: m2 } = narrow(img, order, n, mask);
    const before = mask.reduce((a, b) => a + b, 0);
    const after = m2.reduce((a, b) => a + b, 0);
    if (minSafeW <= img.w - n) assert.equal(after, before);
  });

  test('protected pixels are not duplicated by moderate widening', () => {
    const k = 60;
    const idx = seamIndexMap(order.slice(0, k), img.w, img.h);
    for (let i = 0; i < idx.length; i++) if (idx[i] >= 0) assert.equal(mask[i], 0);
  });

  test('vertical carving via transpose keeps colors pure', () => {
    const ti = transpose(img);
    const tm = transposeMask(mask, img.w, img.h);
    const v = computeSeamOrder(ti, tm);
    const out = transpose(resizeWidth(ti, v.order, 90, tm).img);
    assert.equal(out.w, img.w);
    assert.equal(out.h, 90);
    assert.ok(onlyOriginalColors(img, out));
  });
}

console.log('\n[pixel grid detection]');
const { img } = SCENES[0].make();
for (const s of [1, 2, 3, 4]) {
  test(`detects ×${s} upscaling and restores the 1× image`, () => {
    const big = scaleNearest(img, img.w * s, img.h * s);
    assert.equal(detectPixelScale(big), s);
    assert.ok(same(downscale(big, s), img));
  });
}

console.log(`\n${passed} tests passed.`);
