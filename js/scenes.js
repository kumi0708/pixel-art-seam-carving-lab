// =============================================================
//  scenes.js — デモ用のピクセルアートを手続き的に生成する
//  すべてシード固定なので、毎回まったく同じ絵になる。
//  主役（塔・木・旅人など）は描くと同時に保護マスクへ登録する。
// =============================================================
import { Painter, hex, dither } from './painter.js';

const W = 256;
const H = 128;

/** パレット文字列の配列 → RGB 配列 */
const pal = (...list) => list.map(hex);

/** 山並みの稜線: 複数の峰の「最も高いところ」を取る */
function ridgeFn(peaks, noise) {
  return (x) => {
    let y = Infinity;
    for (const p of peaks) y = Math.min(y, p.y + Math.abs(x - p.x) * p.s);
    return y + noise(x);
  };
}

/** 一番近い峰（陰影の向きを決めるため） */
function nearestPeak(peaks, x) {
  let best = peaks[0];
  let by = Infinity;
  for (const p of peaks) {
    const y = p.y + Math.abs(x - p.x) * p.s;
    if (y < by) { by = y; best = p; }
  }
  return best;
}

// -------------------------------------------------------------
//  1. 氷雪の塔 — 夜の雪原、オーロラ、石の塔、雪の大樹、旅人
// -------------------------------------------------------------
function frozenSpire() {
  const p = new Painter(W, H, 7);
  const sky = pal('#090a22', '#10153f', '#19245a', '#243578', '#34509a', '#4a6cb4', '#6a8ac8');
  const aur = pal('#1a5f66', '#23947f', '#3fcf9c', '#a6f5cf');
  const groundTop = 92;

  // 空（ディザのかかった帯グラデーション）
  p.rect(0, 0, W, groundTop, (x, y) => dither(x, y, y / 92, sky));

  // 星
  for (let i = 0; i < 110; i++) {
    const x = p.rnd(0, W) | 0, y = p.rnd(0, 62) | 0;
    p.set(x, y, p.rand() < 0.3 ? hex('#ffffff') : hex(p.rand() < 0.5 ? '#9fb6f2' : '#c9d6ff'));
  }
  for (const [x, y] of [[30, 10], [88, 6], [150, 14], [118, 40], [12, 46], [244, 44]]) {
    const c = hex('#e8f0ff');
    p.set(x, y, hex('#ffffff'));
    p.set(x - 1, y, c); p.set(x + 1, y, c); p.set(x, y - 1, c); p.set(x, y + 1, c);
    p.set(x - 2, y, hex('#7f96d8')); p.set(x + 2, y, hex('#7f96d8'));
    p.set(x, y - 2, hex('#7f96d8')); p.set(x, y + 2, hex('#7f96d8'));
  }

  // オーロラ（波打つカーテン）
  for (let x = 0; x < W; x++) {
    const yc = 26 + 7 * Math.sin(x * 0.04) + 4 * Math.sin(x * 0.113 + 1.3);
    const curtain = 0.55 + 0.45 * Math.sin(x * 0.55) * Math.sin(x * 0.09 + 2);
    for (let y = Math.floor(yc - 16); y < yc + 4; y++) {
      if (y < 0) continue;
      const d = y < yc ? (yc - y) / 16 : (y - yc) / 4;
      const t = (1 - d) * curtain * (0.5 + 0.5 * Math.sin(x * 0.021 + 0.5));
      if (t <= 0.08) continue;
      const c = dither(x, y, t, [null, ...aur]);
      if (c) p.set(x, y, c);
    }
  }

  // 月（右上）と暈
  const mx = 226, my = 19;
  p.shape(mx - 15, my - 15, mx + 15, my + 15, (x, y) => {
    const d = Math.hypot(x - mx, y - my);
    return d > 10.5 && d < 14;
  }, (x, y) => ((x + y) % 2 === 0 ? hex('#3c5aa6') : null));
  p.shape(mx - 10, my - 10, mx + 10, my + 10, (x, y) => Math.hypot(x - mx, y - my) <= 9.5, (x, y) => {
    if (Math.hypot(x - mx - 3, y - my + 2) > 9.5) return hex('#c4bc8e');
    return hex('#f5f1d4');
  });
  for (const [cx, cy, r] of [[mx - 3, my + 2, 2], [mx + 2, my - 4, 1.4], [mx + 4, my + 3, 1.2], [mx - 5, my - 3, 1]]) {
    p.shape(cx - 3, cy - 3, cx + 3, cy + 3, (x, y) => Math.hypot(x - cx, y - cy) <= r, hex('#d9d2a6'));
  }

  // 遠くの山（大気遠近で淡く）
  const farPeaks = [
    { x: 20, y: 52, s: 0.9 }, { x: 70, y: 44, s: 0.75 }, { x: 118, y: 56, s: 0.8 },
    { x: 165, y: 40, s: 0.7 }, { x: 240, y: 50, s: 0.85 },
  ];
  const farRidge = ridgeFn(farPeaks, (x) => 1.5 * Math.sin(x * 0.6) + Math.sin(x * 1.7));
  for (let x = 0; x < W; x++) {
    const r = Math.round(farRidge(x));
    const pk = nearestPeak(farPeaks, x);
    const lit = x < pk.x;
    for (let y = r; y < groundTop; y++) {
      const depth = y - r;
      let c;
      if (y < pk.y + 9 + 2 * Math.sin(x * 0.9)) c = hex(lit ? '#c9d5f0' : '#8a9dce');
      else c = hex(lit ? '#4b5e9e' : '#33407c');
      if (depth === 0) c = hex(lit ? '#e4ecff' : '#a8b8e2');
      p.set(x, y, c);
    }
  }

  // 近くの山
  const midPeaks = [{ x: -10, y: 62, s: 0.6 }, { x: 52, y: 66, s: 0.55 }, { x: 140, y: 64, s: 0.5 }, { x: 214, y: 60, s: 0.62 }];
  const midRidge = ridgeFn(midPeaks, (x) => 1.2 * Math.sin(x * 0.37) + 0.8 * Math.sin(x * 1.3));
  for (let x = 0; x < W; x++) {
    const r = Math.round(midRidge(x));
    const pk = nearestPeak(midPeaks, x);
    const lit = x < pk.x;
    for (let y = r; y < groundTop; y++) {
      let c;
      if (y < pk.y + 6 + 2 * Math.sin(x * 0.7 + 1)) c = hex(lit ? '#eef3ff' : '#b4c3ea');
      else c = hex(lit ? '#2c3b74' : '#1f2958');
      if (y === r) c = hex('#f6f9ff');
      p.set(x, y, c);
    }
  }

  // 森（小さな針葉樹の列）
  const pine = (cx, base, hgt) => {
    p.shape(cx - hgt / 2.4, base - hgt, cx + hgt / 2.4, base, (x, y) => {
      const t = (y - (base - hgt)) / hgt;
      return y <= base && Math.abs(x - cx) <= t * hgt * 0.38 + 0.3;
    }, (x, y) => {
      if ((y - (base - hgt)) % 3 === 0 && x <= cx) return hex('#dfe8fb');
      return hex(x < cx ? '#1c4c4e' : '#123236');
    });
  };
  for (let x = 2; x < W; x += 0) {
    const hgt = 5 + Math.floor(p.rnd(0, 7));
    if (!(x > 66 && x < 128)) pine(x, groundTop + 1, hgt);
    x += 3 + Math.floor(p.rnd(0, 6));
  }

  // 雪原
  const snow = pal('#9aa9d8', '#b9c7ec', '#d6e1fa', '#edf3ff', '#fbfdff');
  p.rect(0, groundTop, W, H - groundTop, (x, y) => {
    const wave = 2 * Math.sin(x * 0.05 + y * 0.3);
    return dither(x, y, (y - groundTop + wave) / (H - groundTop), snow);
  });
  // 吹きだまりの影
  for (let k = 0; k < 7; k++) {
    const cx = p.rnd(0, W), cy = p.rnd(groundTop + 6, H - 4), len = p.rnd(10, 26);
    for (let x = cx - len; x < cx + len; x++) {
      const y = Math.round(cy + 1.5 * Math.sin((x - cx) * 0.2));
      p.set(x, y, hex('#a7b6e2'));
    }
  }

  // 凍った湖
  const lx = 92, ly = 106;
  p.shape(lx - 32, ly - 7, lx + 32, ly + 7, (x, y) => ((x - lx) / 31) ** 2 + ((y - ly) / 6) ** 2 <= 1,
    (x, y) => {
      if ((x + y * 3) % 23 === 0 || (x - y * 2) % 29 === 0) return hex('#c4d8f8');
      return dither(x, y, (y - ly + 6) / 12, pal('#5b78bf', '#7896d6', '#97b4ea'));
    }, hex('#4a62a4'));

  // 足跡（旅人の来た道）
  for (let i = 0; i < 14; i++) {
    const x = 20 + i * 7, y = Math.round(118 - i * 0.9);
    p.set(x, y, hex('#8f9fd1'));
    p.set(x + 3, y - 2, hex('#8f9fd1'));
  }

  // ---- ここから主役（保護対象） ----
  p.protect = true;

  // 雪をかぶった大樹
  const tx = 34, tBase = 104;
  p.rect(tx - 2, tBase - 10, 5, 11, (x) => hex(x < tx ? '#6a4532' : x === tx + 2 ? '#2e1c18' : '#4a2f24'));
  const tree = (yBottom, half, height) => {
    const yTop = yBottom - height;
    const inside = (x, y) => {
      if (y < yTop || y > yBottom) return false;
      const t = (y - yTop) / height;
      const edge = half * t + Math.sin(x * 1.3 + y) * 0.8;
      return Math.abs(x - tx) <= edge;
    };
    p.shape(tx - half - 2, yTop, tx + half + 2, yBottom, inside, (x, y) => {
      // 上面の雪
      if (!inside(x, y - 2) || !inside(x, y - 1)) return hex(x < tx ? '#f4f8ff' : '#c4d1f0');
      if ((y - yBottom) === 0) return hex('#0c2426');
      const t = (x - (tx - half)) / (2 * half);
      return dither(x, y, t, pal('#2f7a5e', '#1f5848', '#143c36', '#0d2a29'));
    }, hex('#081618'));
  };
  tree(tBase - 9, 20, 18);
  tree(tBase - 21, 16, 17);
  tree(tBase - 33, 12, 16);
  tree(tBase - 45, 8, 14);
  // 頂上の星飾り
  p.sprite(tx - 2, tBase - 63, ['..y..', '.yYy.', 'yYWYy', '.yYy.', '..y..'], { y: hex('#d48a1e'), Y: hex('#ffd34d'), W: hex('#fffbe0') });

  // 石の塔
  const cx = 192, base = 106, top = 42, half = 12;
  const stone = (x, y) => {
    const row = Math.floor((y - top) / 4);
    const off = row % 2 ? 3 : 0;
    if ((y - top) % 4 === 3) return hex('#30334c');
    if ((x - cx + half + off + 60) % 7 === 6) return hex('#30334c');
    const t = (x - (cx - half)) / (2 * half);
    const n = ((x * 13 + row * 7) % 5) / 5 * 0.15;
    return dither(x, y, t + n, pal('#a6acd0', '#8389ad', '#676c91', '#4d5174', '#3a3d5a'));
  };
  p.shape(cx - half, top, cx + half, base, (x, y) => x >= cx - half && x <= cx + half && y >= top && y <= base, stone, hex('#15162a'));
  // 胸壁
  p.shape(cx - half - 4, top - 6, cx + half + 4, top + 3, (x, y) => {
    if (x < cx - half - 4 || x > cx + half + 4 || y < top - 6 || y > top + 3) return false;
    if (y < top - 2) return Math.floor((x - (cx - half - 4)) / 4) % 2 === 0;
    return true;
  }, (x, y) => (y <= top - 6 + 1 ? hex('#eef4ff') : stone(x, y)), hex('#15162a'));
  // 円錐の屋根
  const roofTop = 8, roofBase = top - 6;
  p.shape(cx - 16, roofTop, cx + 16, roofBase, (x, y) => {
    if (y < roofTop || y > roofBase) return false;
    const t = (y - roofTop) / (roofBase - roofTop);
    return Math.abs(x - cx) <= t * 15 + 0.5;
  }, (x, y) => {
    const t = (y - roofTop) / (roofBase - roofTop);
    const u = (x - cx) / (t * 15 + 1);
    if (y < roofTop + 5 && u < 0.2) return hex('#f2f6ff');
    if ((y - roofTop) % 3 === 0) return hex('#5a2244');
    return dither(x, y, (u + 1) / 2, pal('#d77aa8', '#b04f85', '#8a3666', '#64234a'));
  }, hex('#22101e'));
  // 旗
  p.line(cx, 1, cx, roofTop, hex('#4a3a3a'));
  p.sprite(cx + 1, 1, ['RRRRrr.', 'RRRRRrr', 'rRRRRr.', '.rr....'], { R: hex('#ee5a52'), r: hex('#a8323a') });
  // 窓（暖かい光）
  const win = (wx, wy) => p.sprite(wx, wy, ['.ooo.', 'oYYYo', 'oYWYo', 'oYYYo', 'oyyyo', 'ooooo'],
    { o: hex('#15162a'), Y: hex('#ffc64d'), W: hex('#fff3b0'), y: hex('#e07a2c') });
  win(cx - 2, 54);
  win(cx - 8, 72);
  win(cx + 4, 72);
  // 扉
  p.sprite(cx - 4, base - 10, [
    '..ooooo..', '.oBBBBBo.', 'oBbBBBbBo', 'oBbBBBbBo', 'oBbBBYbBo', 'oBbBBBbBo', 'oBbBBBbBo', 'oBbBBBbBo', 'oBbBBBbBo', 'ooooooooo', 'ooooooooo',
  ], { o: hex('#15162a'), B: hex('#5c3a26'), b: hex('#3b2418'), Y: hex('#ffd34d') });
  // 塔の根元の雪
  for (let x = cx - half - 2; x <= cx + half + 2; x++) p.set(x, base, hex('#f4f8ff'));
  p.protect = false;
  // 扉から漏れる光（保護しない）
  for (let y = base + 1; y < base + 8; y++)
    for (let x = cx - 8; x <= cx + 8; x++)
      if ((x + y) % 2 === 0 && Math.abs(x - cx) < 8 - (y - base)) p.set(x, y, hex('#f7e6b6'));
  p.protect = true;

  // 旅人（フード付きマント＋ランタン）
  const vx = 124, vy = 92;
  p.sprite(vx, vy, [
    '....oooo....',
    '...oRRRRo...',
    '..oRRrrRRo..',
    '..oRrffrRo..',
    '..oRfefeRo..',
    '.ooRRffRRoo.',
    'oRRRRRRRRRRo',
    'oRRrRRRRrRRo',
    'oRrrRRRRrrRo',
    '.oRRRRRRRRo.',
    '.oRRrRRrRRo.',
    '.oRRRRRRRRo.',
    '..oRRRRRRo..',
    '..oBBooBBo..',
    '..oBB..BBo..',
    '..oo....oo..',
  ], { o: hex('#2a0f16'), R: hex('#c4404f'), r: hex('#7c2232'), f: hex('#f2c49c'), e: hex('#3a2020'), B: hex('#4a3428') });
  // 杖とランタン
  p.line(vx + 12, vy + 2, vx + 12, vy + 15, hex('#5c3a26'));
  p.line(vx + 12, vy + 2, vx + 15, vy + 2, hex('#5c3a26'));
  p.sprite(vx + 14, vy + 3, ['.o.', 'oYo', 'oWo', 'ooo'], { o: hex('#3a2a20'), Y: hex('#ffd34d'), W: hex('#fffbe0') });
  p.protect = false;
  // ランタンの光（雪の上）
  for (let y = vy - 2; y < vy + 20; y++)
    for (let x = vx + 6; x < vx + 26; x++) {
      const d = Math.hypot(x - vx - 15, (y - vy - 6) * 1.2);
      if (d > 4 && d < 9 && (x + y) % 2 === 0 && p.mask[y * W + x] === 0) {
        const c = p.get(x, y);
        if (c[2] > 200) p.set(x, y, hex('#fff1c9'));
      }
    }

  // 降る雪
  for (let i = 0; i < 70; i++) {
    const x = p.rnd(0, W) | 0, y = p.rnd(0, groundTop) | 0;
    if (p.mask[y * W + x]) continue;
    p.set(x, y, hex('#f0f5ff'));
  }

  return p.toImage();
}

// -------------------------------------------------------------
//  2. 夕暮れの港 — 夕日、雲、灯台、帆船、港町
// -------------------------------------------------------------
function sunsetHarbor() {
  const p = new Painter(W, H, 21);
  const horizon = 74;
  const sky = pal('#22134a', '#3a1d63', '#622874', '#9a3875', '#cf4f6c', '#ec775e', '#f8a85f', '#ffd78a');
  p.rect(0, 0, W, horizon, (x, y) => dither(x, y, y / horizon, sky, 3));

  // 星（上空だけ）
  for (let i = 0; i < 30; i++) p.set(p.rnd(0, W), p.rnd(0, 16), hex(p.rand() < 0.5 ? '#ffffff' : '#c7a8e8'));

  // レトロな縞模様の夕日
  const sx = 150, sy = 66, sr = 17;
  p.shape(sx - sr, sy - sr, sx + sr, horizon - 1, (x, y) => {
    if (Math.hypot(x - sx, y - sy) > sr) return false;
    if (y > sy - 4) {
      const band = (y - (sy - 4)) % 5;
      const gap = 1 + Math.floor((y - (sy - 4)) / 5);
      return band >= Math.min(gap, 4);
    }
    return true;
  }, (x, y) => dither(x, y, (y - (sy - sr)) / (2 * sr), pal('#fff6c4', '#ffe08a', '#ffbe63', '#ff9454'), 3));

  // 雲（下から夕日に照らされる）
  const cloud = (cx, cy, len, th) => {
    const blobs = [];
    for (let i = 0; i < 5; i++) blobs.push([cx + p.rnd(-len, len), cy + p.rnd(-th / 2, th / 3), p.rnd(len * 0.35, len * 0.7), p.rnd(th * 0.6, th)]);
    const inside = (x, y) => blobs.some(([bx, by, rx, ry]) => ((x - bx) / rx) ** 2 + ((y - by) / ry) ** 2 <= 1);
    p.shape(cx - len * 2, cy - th * 2, cx + len * 2, cy + th * 2, inside, (x, y) => {
      if (!inside(x, y + 2)) return hex('#ffc97e');
      if (!inside(x, y + 4)) return hex('#f08a6e');
      if (!inside(x, y - 2)) return hex('#a84f86');
      return hex('#c25f7e');
    });
  };
  cloud(48, 24, 22, 5);
  cloud(104, 12, 16, 4);
  cloud(212, 30, 26, 5);
  cloud(176, 48, 14, 3);
  cloud(20, 52, 12, 3);

  // 鳥
  for (const [x, y] of [[96, 34], [104, 30], [110, 37], [232, 14]]) {
    const c = hex('#2b1838');
    p.set(x, y, c); p.set(x - 1, y - 1, c); p.set(x + 1, y - 1, c); p.set(x - 2, y - 1, c); p.set(x + 2, y - 1, c);
  }

  // 遠くの島
  p.shape(90, horizon - 6, 140, horizon, (x, y) => y >= horizon - 5 + 4 * ((x - 90) / 50 - 0.5) ** 2 * 4 && y < horizon, hex('#5c2c66'));
  p.shape(176, horizon - 4, 205, horizon, (x, y) => y >= horizon - 3 + ((x - 190) / 8) ** 2 && y < horizon, hex('#6a3370'));

  // 海
  const sea = pal('#8a4580', '#653a78', '#432f69', '#2c285c', '#1c1f4a');
  p.rect(0, horizon, W, H - horizon, (x, y) => dither(x, y, (y - horizon) / (H - horizon), sea, 3));
  // 波のきらめき
  for (let i = 0; i < 90; i++) {
    const y = Math.floor(p.rnd(horizon + 2, H));
    const x = p.rnd(0, W);
    const len = 2 + (y - horizon) / 10;
    const c = hex(p.rand() < 0.5 ? '#9a5490' : '#4a3a7c');
    for (let k = 0; k < len; k++) p.set(x + k, y, c);
  }
  // 夕日の映り込み
  for (let y = horizon + 1; y < H; y += 2) {
    const spread = 6 + (y - horizon) * 0.55;
    for (let k = 0; k < 3; k++) {
      const x = sx + p.rnd(-spread, spread);
      const len = p.rnd(2, 4 + (y - horizon) / 8);
      const c = hex(['#ffe08a', '#ffbe63', '#ff9454'][Math.floor(p.rnd(0, 3))]);
      for (let i = 0; i < len; i++) p.set(x + i, y, c);
    }
  }

  // 左の崖
  const cliffTop = (x) => 50 + Math.max(0, (x - 58)) * 1.6 + Math.sin(x * 0.3) * 1.2;
  p.shape(0, 40, 92, H - 1, (x, y) => x >= 0 && x <= 92 && y >= cliffTop(x) && y < H, (x, y) => {
    const d = y - cliffTop(x);
    if (d < 2) return hex('#8cbf5f');
    if (d < 4) return hex('#4f8a4a');
    if (d < 5) return hex('#2f5a3a');
    const lit = !((x + 1) <= 92 && y >= cliffTop(x + 1)) || ((x * 7 + Math.floor(y / 6) * 3) % 11 < 3);
    if ((x * 3 + y * 5) % 17 === 0) return hex('#3a2038');
    return dither(x, y, (x / 92) * 0.6 + (lit ? 0.4 : 0), pal('#3a2240', '#58304e', '#7a4260', '#a35a6e'), 2);
  }, hex('#1a0e1e'));
  // 崖下の白波
  for (let y = 96; y < H; y++) {
    const x = 58 + (y - 50) / 1.6;
    if (y % 3 === 0) p.set(x + 1, y, hex('#f6d2e0'));
  }

  // ---- 主役（保護対象） ----
  p.protect = true;
  // 灯台
  const lx = 30, lBase = 52, lTop = 18;
  p.shape(lx - 8, lTop, lx + 8, lBase, (x, y) => {
    if (y < lTop || y > lBase) return false;
    const t = (y - lTop) / (lBase - lTop);
    return Math.abs(x - lx) <= 4 + t * 3.5;
  }, (x, y) => {
    const stripe = Math.floor((y - lTop) / 6) % 2 === 0;
    const t = (x - lx + 8) / 16;
    return stripe
      ? dither(x, y, t, pal('#fff4e6', '#f0dcd0', '#c8a8b4'), 3)
      : dither(x, y, t, pal('#ff6a5e', '#d83a44', '#9a2440'), 3);
  }, hex('#22101e'));
  // ギャラリー（手すり）
  p.rect(lx - 7, lTop - 1, 15, 2, hex('#3a2a4a'));
  for (let x = lx - 7; x <= lx + 7; x += 2) p.set(x, lTop - 2, hex('#3a2a4a'));
  p.rect(lx - 7, lTop - 3, 15, 1, hex('#3a2a4a'));
  // 灯室
  p.sprite(lx - 4, lTop - 10, [
    '...ooo...', '..oDDDo..', '.oDDDDDo.', 'ooooooooo', 'oYWWWWWYo', 'oYWWWWWYo', 'oyYYYYYyo',
  ], { o: hex('#22101e'), D: hex('#3e2c56'), Y: hex('#ffd76a'), W: hex('#fffbe0'), y: hex('#e8a040') });
  // 灯守の小屋
  p.shape(42, 40, 58, 53, (x, y) => x >= 44 && x <= 56 && y >= 45 && y <= 53, (x, y) => (x > 52 ? hex('#c9b0a8') : hex('#efe0d0')), hex('#22101e'));
  p.shape(41, 38, 59, 46, (x, y) => y >= 38 && y <= 45 && Math.abs(x - 50) <= (y - 38) * 1.3 + 0.5, (x, y) => ((y + x) % 4 === 0 ? hex('#5c2a3c') : hex('#8a3a4a')), hex('#22101e'));
  p.sprite(46, 47, ['ooo', 'oYo', 'ooo'], { o: hex('#22101e'), Y: hex('#ffd76a') });
  p.rect(52, 48, 3, 5, hex('#4a2a2a'));
  p.protect = false;
  // 灯台の光の帯（保護しない）
  for (let x = lx + 6; x < lx + 60; x++) {
    const spread = (x - lx) * 0.18;
    for (let y = Math.floor(lTop - 6 - spread); y <= lTop - 6 + spread; y++)
      if ((x + y) % 3 === 0 && p.mask[y * W + x] === 0) p.set(x, y, hex('#ffe6a0'));
  }

  p.protect = true;
  // 帆船
  const bx = 112, by = 90;
  p.shape(bx - 14, by - 3, bx + 14, by + 3, (x, y) => y >= by - 3 && y <= by + 3 && Math.abs(x - bx) <= 14 - (y - by + 3) * 1.2,
    (x, y) => (y === by - 2 ? hex('#e8b070') : y < by + 1 ? hex('#8a4a32') : hex('#5c2e26')), hex('#1e0e14'));
  p.line(bx, by - 30, bx, by - 3, hex('#3a2020'));
  p.shape(bx + 1, by - 29, bx + 14, by - 6, (x, y) => x > bx && y >= by - 29 && y <= by - 6 && x - bx <= (y - (by - 29)) * 0.55 + 1,
    (x, y) => dither(x, y, (x - bx) / 14, pal('#fff6e4', '#f4d6b0', '#d8a888'), 3), hex('#3a2020'));
  p.shape(bx - 12, by - 26, bx - 1, by - 6, (x, y) => x < bx && y >= by - 26 && y <= by - 6 && bx - x <= (y - (by - 26)) * 0.5 + 1,
    (x, y) => dither(x, y, (bx - x) / 12, pal('#ffe8c8', '#e8b890', '#c08070'), 3), hex('#3a2020'));
  p.sprite(bx, by - 33, ['RRR.', 'RRRR', 'RR..'], { R: hex('#ff5a5a') });
  p.protect = false;
  // 船の影（映り込み）
  for (let y = by + 4; y < by + 10; y++)
    for (let x = bx - 12 + (y - by); x < bx + 12 - (y - by); x++) if ((x + y) % 2 === 0) p.set(x, y, hex('#1c1630'));

  // 右側の港町
  const land = (x) => 92 - Math.max(0, x - 200) * 0.05;
  p.shape(196, 80, W - 1, H - 1, (x, y) => x >= 196 && y >= land(x) + (x < 204 ? (204 - x) * 1.5 : 0) && y < H,
    (x, y) => dither(x, y, (y - 92) / 36, pal('#7a4260', '#58304e', '#3a2240'), 2), hex('#1a0e1e'));
  // 桟橋
  p.rect(166, 95, 32, 2, hex('#6a3a2a'));
  p.rect(166, 95, 32, 1, hex('#9a5a3a'));
  for (let x = 168; x < 198; x += 6) p.rect(x, 97, 1, 9, hex('#3a2020'));

  p.protect = true;
  const house = (hx, w, h, wall, wallShade, roof) => {
    const top = 92 - h;
    p.shape(hx, top, hx + w, 92, (x, y) => x >= hx && x <= hx + w && y >= top && y <= 92, (x) => (x > hx + w - 3 ? hex(wallShade) : hex(wall)), hex('#22101e'));
    p.shape(hx - 2, top - 7, hx + w + 2, top + 1, (x, y) => y >= top - 7 && y <= top && Math.abs(x - (hx + w / 2)) <= (y - (top - 7)) * (w / 2 + 2) / 7 + 0.5,
      (x, y) => ((y - top) % 2 === 0 ? hex(roof[1]) : hex(roof[0])), hex('#22101e'));
    for (let wy = top + 3; wy < 88; wy += 6)
      for (let wx = hx + 2; wx < hx + w - 2; wx += 5) p.sprite(wx, wy, ['YY', 'yy'], { y: hex('#e8a040'), Y: hex('#ffd76a') });
  };
  house(206, 12, 16, '#f0c27a', '#c8965a', ['#a83a3a', '#7a2a30']);
  house(222, 10, 22, '#88b4c8', '#5f8aa0', ['#4a4f7a', '#33365a']);
  house(236, 14, 13, '#e8806a', '#b85a50', ['#5a3a6a', '#40284e']);
  p.protect = false;

  // カモメ（白）
  for (const [x, y] of [[150, 40], [160, 44], [70, 30]]) {
    const c = hex('#fff6f0');
    p.set(x, y, c); p.set(x - 1, y - 1, c); p.set(x + 1, y - 1, c);
  }
  return p.toImage();
}

// -------------------------------------------------------------
//  3. 砂漠のオアシス — 砂丘、台地、ヤシ、隊商、遺跡
// -------------------------------------------------------------
function desertOasis() {
  const p = new Painter(W, H, 99);
  const sky = pal('#2a64c8', '#3f7fdc', '#5f9ce8', '#88bdf0', '#b8daf2', '#e6ecdc', '#f6e2b4');
  p.rect(0, 0, W, 90, (x, y) => dither(x, y, y / 84, sky, 3));

  // 太陽と光輪
  const sx = 44, sy = 22;
  p.shape(sx - 20, sy - 20, sx + 20, sy + 20, (x, y) => {
    const d = Math.hypot(x - sx, y - sy);
    return d > 9 && d < 18;
  }, (x, y) => {
    const d = Math.hypot(x - sx, y - sy);
    const t = (d - 9) / 9;
    return dither(x, y, t, [hex('#fff4c0'), hex('#d8ecf4'), null], 2) || null;
  });
  p.shape(sx - 9, sy - 9, sx + 9, sy + 9, (x, y) => Math.hypot(x - sx, y - sy) <= 8.5, (x, y) => (Math.hypot(x - sx + 2, y - sy + 2) < 5 ? hex('#ffffff') : hex('#fff6c8')));

  // すじ雲
  for (const [cx, cy, len] of [[130, 18, 30], [200, 30, 24], [96, 40, 16]]) {
    for (let x = cx - len; x < cx + len; x++) {
      const y = Math.round(cy + Math.sin(x * 0.08) * 2);
      const t = 1 - Math.abs(x - cx) / len;
      if (t > 0.15) p.set(x, y, hex('#f4f8ff'));
      if (t > 0.45) p.set(x + 3, y + 1, hex('#d6e6f6'));
      if (t > 0.6) p.set(x - 2, y - 1, hex('#ffffff'));
    }
  }

  // 遠くの台地（メサ）と地層
  const mesa = (x0, x1, top, base) => {
    p.shape(x0 - 6, top, x1 + 6, base, (x, y) => {
      if (y < top || y > base) return false;
      const slope = (y - top) * 0.6;
      return x >= x0 - slope && x <= x1 + slope;
    }, (x, y) => {
      if ((y - top) % 5 === 2) return hex('#b8735a');
      return x > (x0 + x1) / 2 + (y - top) * 0.3 ? hex('#a5634e') : hex('#d4946e');
    }, hex('#7a4636'));
  };
  mesa(150, 196, 62, 86);
  mesa(218, 240, 68, 86);
  mesa(4, 24, 70, 86);

  // 砂丘（3 層）
  const dune = (base, amp, f, ph, colors, highlight) => {
    const top = (x) => base + amp * Math.sin(x * f + ph) + amp * 0.4 * Math.sin(x * f * 2.3 + ph * 2);
    for (let x = 0; x < W; x++) {
      const r = Math.round(top(x));
      const slope = top(x + 1) - top(x - 1);
      for (let y = r; y < H; y++) {
        const t = Math.min(1, (y - r) / 30) * 0.5 + Math.max(0, Math.min(1, 0.5 + slope * 1.2)) * 0.45;
        let c = dither(x, y, t, colors, 2);
        if (y === r) c = hex(highlight);
        else if (((x * 7 + y * 13) % 41 === 0) && y > r + 2) c = colors[colors.length - 1];
        p.set(x, y, c);
      }
    }
  };
  dune(84, 3, 0.03, 1, pal('#f0c98a', '#ddaa68', '#c58a4c'), '#fbe2ad');
  dune(96, 4, 0.025, 3, pal('#f6d394', '#e4b26c', '#cb9050', '#a8703a'), '#fdeabb');
  dune(110, 3, 0.04, 0.2, pal('#fadc9e', '#ecbe78', '#d49a58', '#b47a40'), '#fff0c4');

  // 小さなサボテン（保護しない）
  const cactus = (x, y) => p.sprite(x, y, ['..g..', '..G.g', 'g.G.G', 'GgGgG', '..Gg.', '..G..', '..G..'], { G: hex('#3f8a3a'), g: hex('#6cbf54') });
  cactus(140, 92);
  cactus(10, 108);
  cactus(246, 104);

  // ---- 主役（保護対象） ----
  p.protect = true;
  // 遺跡の柱とアーチ
  const pillar = (x, top, base, broken) => {
    p.shape(x, top, x + 5, base, (xx, y) => xx >= x && xx <= x + 5 && y >= top && y <= base && !(broken && y < top + 3 && xx > x + 2 + (y - top)),
      (xx, y) => ((y - top) % 6 === 0 ? hex('#b88a5a') : xx > x + 3 ? hex('#c49a6a') : hex('#ecd0a0')), hex('#5a3a22'));
  };
  pillar(26, 70, 96, true);
  pillar(44, 76, 96, false);
  p.shape(24, 66, 52, 72, (x, y) => x >= 24 && x <= 52 && y >= 66 && y <= 71 && !(x > 40 && y < 68), (x, y) => (y === 66 ? hex('#f6e0b4') : hex('#d8b080')), hex('#5a3a22'));
  pillar(60, 84, 98, true);

  // オアシス
  const ox = 98, oy = 104;
  p.shape(ox - 30, oy - 8, ox + 30, oy + 8, (x, y) => ((x - ox) / 29) ** 2 + ((y - oy) / 7) ** 2 <= 1,
    (x, y) => {
      if (((x - ox) / 23) ** 2 + ((y - oy) / 4.6) ** 2 <= 1) {
        if ((x * 5 + y * 11) % 19 === 0) return hex('#d8f6fa');
        return dither(x, y, (y - oy + 5) / 10, pal('#6fd0e2', '#3fa6c8', '#2a7aa8'), 3);
      }
      return dither(x, y, (x - ox + 29) / 58, pal('#7fcc4a', '#4f9a36', '#357028'), 3);
    }, hex('#24501e'));

  // ヤシの木
  const palm = (bx, by, height, lean) => {
    let x = bx;
    for (let i = 0; i < height; i++) {
      const y = by - i;
      x = bx + lean * (i / height) ** 2 * height * 0.35;
      const c = i % 3 === 0 ? hex('#5c3a20') : hex('#9a6a3a');
      p.set(x - 1, y, hex('#3a2414'));
      p.set(x, y, c);
      p.set(x + 1, y, i % 3 === 0 ? hex('#3a2414') : hex('#7a5030'));
      p.set(x + 2, y, hex('#3a2414'));
    }
    const top = by - height;
    const fronds = [[-1, -0.3], [-0.8, 0.5], [-0.3, 0.9], [0.3, 0.9], [0.8, 0.5], [1, -0.3], [0, -0.9]];
    for (const [dx, dy] of fronds) {
      for (let s = 0; s < 14; s++) {
        const fx = x + dx * s;
        const fy = top + dy * s * 0.5 + (s * s) / 22 - (dy < -0.5 ? s * 0.5 : 0);
        p.set(fx, fy, hex('#3e8a34'));
        p.set(fx, fy - 1, s % 2 ? hex('#6cc048') : hex('#4ea23a'));
        if (s > 3) p.set(fx, fy + 1, hex('#255a24'));
      }
    }
    p.sprite(x - 1, top, ['oC', 'Co'], { o: hex('#5a3a1a'), C: hex('#8a5a28') });
  };
  palm(80, 100, 30, -1);
  palm(116, 101, 26, 1);
  palm(126, 103, 18, 1.5);

  // 隊商（ラクダ＋人）
  const camel = [
    '..............oo....',
    '.............oHHo...',
    '.............oHeHo..',
    '.............oHHHHo.',
    '.....ooo.....oHHoo..',
    '...ooCCCoo..oHHo....',
    '..oCcCcCcCooHHo.....',
    '.oHCCCCCCCHHHHo.....',
    'oHHHHHHHHHHHHHo.....',
    'oHhhhhhhhhhhHo......',
    '.ohhhhhhhhhhho......',
    '..oHo.oo..oHo.......',
    '..oHo.....oHo.......',
    '..oHo.....oHo.......',
    '..oho.....oho.......',
    '..oo......oo........',
  ];
  const cmap = (cloth) => ({ o: hex('#4a2a14'), H: hex('#d09a58'), h: hex('#a8743c'), e: hex('#2a1a10'), C: hex(cloth[0]), c: hex(cloth[1]) });
  p.sprite(168, 84, camel, cmap(['#d23a44', '#ffd76a']));
  p.sprite(192, 85, camel, cmap(['#2f6fb5', '#f4e6cf']));
  p.sprite(216, 86, camel, cmap(['#3f9a5a', '#ff9a4a']));
  // 先導する人
  p.sprite(238, 88, [
    '..ooo..', '.oWWWo.', '.oWffo.', '.oWfeo.', 'ooWWWoo', 'oBWWWBo', 'oBWWWBo', '.oWWWo.', '.oWWWo.', '.oWoWo.', '.oBoBo.', '.oo.oo.',
  ], { o: hex('#3a2414'), W: hex('#f4ecd8'), f: hex('#c88a5a'), e: hex('#2a1a10'), B: hex('#2f6fb5') }, true);
  p.line(186, 90, 194, 92, hex('#5a3a1a'));
  p.line(210, 91, 218, 93, hex('#5a3a1a'));
  p.protect = false;

  // 隊商の影と足跡
  for (let x = 166; x < 246; x++) if (x % 2 === 0 && p.mask[100 * W + x] === 0) p.set(x, 100, hex('#c58a4c'));
  for (let i = 0; i < 18; i++) p.set(150 - i * 6, 104 + Math.round(i * 0.4), hex('#c58a4c'));

  return p.toImage();
}

export const SCENES = [
  { id: 'frozen', name: { ja: '氷雪の塔', en: 'Frozen Spire' }, make: frozenSpire },
  { id: 'harbor', name: { ja: '夕暮れの港', en: 'Sunset Harbor' }, make: sunsetHarbor },
  { id: 'desert', name: { ja: '砂漠のオアシス', en: 'Desert Oasis' }, make: desertOasis },
];
