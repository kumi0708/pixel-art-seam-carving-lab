// =============================================================
//  app.js — ラボの UI
// =============================================================
import {
  computeSeamOrder, resizeWidth, transpose, transposeMask, colorSet, onlyOriginalColors,
  cropCenter, scaleNearest, detectPixelScale, downscale, createImage,
} from './seam.js';
import { energyImage, costImage, heatImage, seamsImage, maskImage } from './viz.js';
import { SCENES } from './scenes.js';
import { TEXT } from './i18n.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const params = new URLSearchParams(location.search);
const state = {
  lang: params.get('lang') || localStorage.getItem('psc-lang') || 'ja',
  sceneId: 'frozen',
  base: null, // { img, mask }
  defaultMask: null,
  pixelScale: 1,
  mode: 'forward',
  useMask: true,
  orderH: null,
  cutH: null,
  timeH: 0,
  vCache: null,
  targetW: 0,
  targetH: 0,
  view: 'result',
  brush: 'paint',
  brushSize: 3,
  playing: false,
  result: null,
};

const t = (k) => TEXT[state.lang][k] ?? TEXT.ja[k] ?? k;

// -------------------------------------------------------------
//  描画ヘルパー
// -------------------------------------------------------------
function draw(canvas, img, scale) {
  canvas.width = img.w;
  canvas.height = img.h;
  const ctx = canvas.getContext('2d');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  if (scale) {
    canvas.style.width = `${img.w * scale}px`;
    canvas.style.height = `${img.h * scale}px`;
  }
}

/** ステージの表示倍率（整数倍にしてドットを均一に保つ） */
function stageScale() {
  const avail = $('#stageWrap').clientWidth - 40;
  return Math.max(1, Math.min(5, Math.floor(avail / state.base.img.w)));
}

// -------------------------------------------------------------
//  計算
// -------------------------------------------------------------
function recomputeOrder() {
  const { img, mask } = state.base;
  const t0 = performance.now();
  const r = computeSeamOrder(img, state.useMask ? mask : null, { mode: state.mode });
  state.timeH = performance.now() - t0;
  state.orderH = r.order;
  state.cutH = r.cutProtected;
  state.vCache = null;
}

function computeResult() {
  const { img, mask } = state.base;
  const { targetW, targetH } = state;
  const r1 = resizeWidth(img, state.orderH, targetW, mask);
  let cut = targetW < img.w && state.useMask ? state.cutH[img.w - targetW - 1] : 0;
  if (targetH === img.h) return { img: r1.img, mask: r1.mask, cut };

  // 高さ: 幅を変えた結果を転置して、同じ横方向の処理をかける
  if (!state.vCache || state.vCache.key !== targetW) {
    const ti = transpose(r1.img);
    const tm = transposeMask(r1.mask, r1.img.w, r1.img.h);
    const rv = computeSeamOrder(ti, state.useMask ? tm : null, { mode: state.mode });
    state.vCache = { key: targetW, ti, tm, order: rv.order, cut: rv.cutProtected };
  }
  const v = state.vCache;
  const r2 = resizeWidth(v.ti, v.order, targetH, v.tm);
  if (targetH < img.h && state.useMask) cut += v.cut[img.h - targetH - 1];
  return { img: transpose(r2.img), mask: transposeMask(r2.mask, r2.img.w, r2.img.h), cut };
}

// -------------------------------------------------------------
//  レンダリング
// -------------------------------------------------------------
function render() {
  const { img } = state.base;
  state.result = computeResult();
  const res = state.result;
  const scale = stageScale();
  const stage = $('#stage');
  stage.classList.toggle('paintable', state.view === 'mask');

  let shown;
  switch (state.view) {
    case 'seams': {
      const n = Math.abs(img.w - state.targetW);
      shown = seamsImage(img, state.orderH, n);
      break;
    }
    case 'heat': {
      // 全部描くと画面が埋まるので、幅の 55% ぶん（または現在の削除本数）まで
      const n = Math.max(Math.round(img.w * 0.55), img.w - state.targetW);
      shown = heatImage(img, state.orderH, n);
      break;
    }
    case 'energy': shown = energyImage(img, state.mode); break;
    case 'cost': shown = costImage(img, state.mode); break;
    case 'mask': shown = maskImage(img, state.base.mask); break;
    default: shown = res.img;
  }
  draw(stage, shown, scale);
  $('#viewNote').textContent = t(`note_${state.view}`);

  // 比較
  // 3 枚を同じ倍率で並べる（小さい画面では小数倍も許す）
  const cs = Math.max(0.5, ($('.cmp-grid figure').clientWidth - 30) / Math.max(res.img.w, img.w));
  draw($('#cmpCrop'), cropCenter(img, res.img.w, res.img.h), cs);
  draw($('#cmpScale'), scaleNearest(img, res.img.w, res.img.h), cs);
  draw($('#cmpSeam'), res.img, cs);

  // 警告
  const warn = $('#warn');
  warn.hidden = !(res.cut > 0);
  if (res.cut > 0) warn.textContent = TEXT[state.lang].warnCut(res.cut);

  renderStats();
}

function renderStats() {
  const { img } = state.base;
  const res = state.result;
  const c0 = colorSet(img).size;
  const c1 = colorSet(res.img).size;
  const pure = onlyOriginalColors(img, res.img);
  $('#stats').innerHTML = `<dl>
    <dt>${t('stOrig')}</dt><dd>${img.w} × ${img.h}</dd>
    <dt>${t('stOut')}</dt><dd>${res.img.w} × ${res.img.h}</dd>
    <dt>${t('stColors')}</dt><dd>${c0} / ${c1}</dd>
    <dt>${t('stNew')}</dt><dd class="${pure ? 'ok' : 'ng'}">${pure ? t('stNone') : '!'}</dd>
    <dt>${t('stTime')}</dt><dd>${state.timeH.toFixed(0)} ms</dd>
    <dt>${t('stScale')}</dt><dd>×${state.pixelScale}</dd>
  </dl>`;
}

let rafPending = false;
function scheduleRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    if (state.orderH) render();
  });
}

// -------------------------------------------------------------
//  画像の読み込み
// -------------------------------------------------------------
function setBase(img, mask, pixelScale = 1) {
  state.base = { img, mask: new Uint8Array(mask) };
  state.orderH = null;
  state.defaultMask = new Uint8Array(mask);
  state.pixelScale = pixelScale;
  state.targetW = img.w;
  state.targetH = img.h;
  const ws = $('#wSlider');
  ws.min = Math.max(4, Math.round(img.w * 0.3));
  ws.max = img.w * 2 - 1;
  ws.value = img.w;
  const hs = $('#hSlider');
  hs.min = Math.max(4, Math.round(img.h * 0.4));
  hs.max = img.h * 2 - 1;
  hs.value = img.h;
  updateOutputs();
  withBusy(() => {
    recomputeOrder();
    render();
  });
}

function withBusy(fn) {
  $('#busy').hidden = false;
  requestAnimationFrame(() => setTimeout(() => {
    try {
      fn();
    } finally {
      $('#busy').hidden = true;
    }
  }, 0));
}

function loadScene(id) {
  state.sceneId = id;
  $$('#sceneList button').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
  const s = SCENES.find((x) => x.id === id);
  const { img, mask } = s.make();
  setBase(img, mask, 1);
}

function loadFile(file) {
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(im, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    let img = createImage(c.width, c.height, d.data);
    // 拡大済みドット絵を 1 倍に戻す
    const s = detectPixelScale(img);
    img = downscale(img, s);
    // 大きすぎる画像は処理時間のため縮める
    const maxW = 400, maxH = 300;
    if (img.w > maxW || img.h > maxH) {
      const k = Math.min(maxW / img.w, maxH / img.h);
      img = scaleNearest(img, Math.round(img.w * k), Math.round(img.h * k));
    }
    state.sceneId = null;
    $$('#sceneList button').forEach((b) => b.classList.remove('active'));
    setBase(img, new Uint8Array(img.w * img.h), s);
    URL.revokeObjectURL(url);
  };
  im.src = url;
}

// -------------------------------------------------------------
//  UI
// -------------------------------------------------------------
function updateOutputs() {
  $('#wOut').textContent = `${state.targetW}px`;
  $('#hOut').textContent = `${state.targetH}px`;
}

function applyLang() {
  document.documentElement.lang = state.lang;
  $$('[data-i18n]').forEach((el) => {
    const v = TEXT[state.lang][el.dataset.i18n];
    if (typeof v === 'string') el.textContent = v;
  });
  $$('.lang button').forEach((b) => b.classList.toggle('active', b.dataset.lang === state.lang));
  $$('#sceneList span').forEach((sp) => (sp.textContent = SCENES.find((s) => s.id === sp.dataset.id).name[state.lang]));
  $('#play').textContent = state.playing ? t('stop') : t('play');
  if (state.base && state.result) {
    $('#viewNote').textContent = t(`note_${state.view}`);
    renderStats();
    if (state.result.cut > 0) $('#warn').textContent = TEXT[state.lang].warnCut(state.result.cut);
  }
}

function buildSceneList() {
  const list = $('#sceneList');
  for (const s of SCENES) {
    const b = document.createElement('button');
    b.dataset.id = s.id;
    const c = document.createElement('canvas');
    const { img } = s.make();
    draw(c, img);
    const sp = document.createElement('span');
    sp.dataset.id = s.id;
    b.append(c, sp);
    b.addEventListener('click', () => loadScene(s.id));
    list.append(b);
  }
}

function segmented(sel, attr, onPick) {
  $$(`${sel} button`).forEach((b) =>
    b.addEventListener('click', () => {
      $$(`${sel} button`).forEach((x) => x.classList.toggle('active', x === b));
      onPick(b.dataset[attr]);
    }),
  );
}

// 再生アニメーション: 縮める → 広げる → 元へ
let playRaf = 0;
function togglePlay() {
  state.playing = !state.playing;
  $('#play').textContent = state.playing ? t('stop') : t('play');
  if (!state.playing) return cancelAnimationFrame(playRaf);
  const ws = $('#wSlider');
  const w0 = state.base.img.w;
  const keys = [+ws.min, +ws.max, w0];
  let k = 0;
  const step = () => {
    if (!state.playing) return;
    const target = keys[k];
    const d = target - state.targetW;
    if (d === 0) {
      k = (k + 1) % keys.length;
    } else {
      state.targetW += Math.sign(d) * Math.min(Math.abs(d), 2);
      ws.value = state.targetW;
      updateOutputs();
      render();
    }
    playRaf = requestAnimationFrame(step);
  };
  step();
}

// マスクのペイント
function setupPainting() {
  const stage = $('#stage');
  let painting = false;
  const paintAt = (e) => {
    const r = stage.getBoundingClientRect();
    const { img, mask } = state.base;
    const x = Math.floor(((e.clientX - r.left) / r.width) * img.w);
    const y = Math.floor(((e.clientY - r.top) / r.height) * img.h);
    const rad = state.brushSize / 2;
    for (let j = Math.floor(y - rad); j <= y + rad; j++)
      for (let i = Math.floor(x - rad); i <= x + rad; i++) {
        if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
        if ((i - x) ** 2 + (j - y) ** 2 > rad * rad + 0.5) continue;
        mask[j * img.w + i] = state.brush === 'paint' ? 1 : 0;
      }
    draw(stage, maskImage(img, mask));
  };
  stage.addEventListener('pointerdown', (e) => {
    if (state.view !== 'mask') return;
    painting = true;
    stage.setPointerCapture(e.pointerId);
    paintAt(e);
  });
  stage.addEventListener('pointermove', (e) => painting && paintAt(e));
  const end = () => {
    if (!painting) return;
    painting = false;
    withBusy(() => {
      recomputeOrder();
      render();
    });
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
}

function downloadResult() {
  const img = state.result.img;
  const s = Math.max(1, state.pixelScale, 4);
  const big = scaleNearest(img, img.w * s, img.h * s);
  const c = document.createElement('canvas');
  draw(c, big);
  c.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `seam-carved-${img.w}x${img.h}@${s}x.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

function init() {
  buildSceneList();
  applyLang();

  $$('.lang button').forEach((b) =>
    b.addEventListener('click', () => {
      state.lang = b.dataset.lang;
      localStorage.setItem('psc-lang', state.lang);
      applyLang();
    }),
  );

  segmented('#viewTabs', 'view', (v) => {
    state.view = v;
    render();
  });
  segmented('#energyMode', 'mode', (m) => {
    state.mode = m;
    withBusy(() => {
      recomputeOrder();
      render();
    });
  });
  segmented('#brushMode', 'brush', (b) => (state.brush = b));

  $('#wSlider').addEventListener('input', (e) => {
    state.targetW = +e.target.value;
    updateOutputs();
    scheduleRender();
  });
  $('#hSlider').addEventListener('input', (e) => {
    state.targetH = +e.target.value;
    updateOutputs();
    scheduleRender();
  });
  $('#useMask').addEventListener('change', (e) => {
    state.useMask = e.target.checked;
    withBusy(() => {
      recomputeOrder();
      render();
    });
  });
  $('#brushSize').addEventListener('input', (e) => {
    state.brushSize = +e.target.value;
    $('#brushOut').textContent = e.target.value;
  });
  $('#maskClear').addEventListener('click', () => {
    state.base.mask.fill(0);
    withBusy(() => { recomputeOrder(); render(); });
  });
  $('#maskDefault').addEventListener('click', () => {
    state.base.mask.set(state.defaultMask);
    withBusy(() => { recomputeOrder(); render(); });
  });
  $('#reset').addEventListener('click', () => {
    if (state.playing) togglePlay();
    state.targetW = state.base.img.w;
    state.targetH = state.base.img.h;
    $('#wSlider').value = state.targetW;
    $('#hSlider').value = state.targetH;
    updateOutputs();
    render();
  });
  $('#play').addEventListener('click', togglePlay);
  $('#download').addEventListener('click', downloadResult);
  $('#upload').addEventListener('change', (e) => e.target.files[0] && loadFile(e.target.files[0]));
  // ドラッグ＆ドロップでも読み込める
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) loadFile(f);
  });
  window.addEventListener('resize', () => state.base && scheduleRender());

  setupPainting();
  loadScene('frozen');
}

init();
