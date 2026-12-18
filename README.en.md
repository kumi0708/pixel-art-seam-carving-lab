<div align="center">

# 🧊 Pixel Art Seam Carving Lab

**Content-aware resizing for pixel art, entirely in your browser.**

[**▶ Play in your browser (GitHub Pages)**](https://kumi0708.github.io/pixel-art-seam-carving-lab/?lang=en) ・ [日本語 README](README.md)

<img src="docs/images/demo.png" alt="Animation: the width changes but the subjects stay intact" width="800">

</div>

---

**Seam carving** resizes an image by removing or duplicating **1-pixel-wide connected paths (seams)** that run through the least important parts of the picture, so the subjects (a tower, a tree, a traveller) keep their shape.

This repository implements the approach described in the spritecook.ai article *Seam Carving for Pixel Art* in **dependency-free JavaScript**, and turns it into an interactive lab. Even the three demo pictures are drawn procedurally by code.

<img src="docs/images/gallery.png" alt="Gallery: three scenes carved, original and widened" width="100%">

- 🎨 **Zero new colors** — no interpolation or resampling, so the output palette is always a subset of the source palette
- 🛡️ **Protection mask** — paint over a subject and seams route around it
- ⚡ **Real time** — the expensive search runs once (~90 ms for 256×128); every slider move is a rebuild that takes milliseconds
- ↔️↕️ **Shrink and widen, horizontally and vertically** — one stored seam order drives both directions; height uses the same code on the transposed image
- 🔬 **See inside** — energy, cumulative cost and seam-order heatmaps live in the page

## Contents

1. [How to use](#how-to-use)
2. [How it works](#how-it-works)
3. [Verification](#verification)
4. [A bug from using the article's constants as is](#a-bug-from-using-the-articles-constants-as-is)
5. [Limitations](#limitations)
6. [Project layout](#project-layout)
7. [Run locally](#run-locally)
8. [References](#references)

---

## How to use

**👉 https://kumi0708.github.io/pixel-art-seam-carving-lab/?lang=en**

<img src="docs/images/ui-en.png" alt="The lab" width="100%">

| Control | What it does |
| --- | --- |
| Scenes | *Frozen Spire*, *Sunset Harbor*, *Desert Oasis* |
| Upload | Your own image (drag & drop works too). Upscaled pixel art is detected and reduced to its native 1× grid |
| Width / Height | From about 30% up to about 2×, updated live |
| ▶ Play | Animates the width back and forth |
| View tabs | **Result / Seams / Order heatmap / Energy / Cumulative cost / Edit mask** |
| Algorithm | Forward energy (2008) vs classic energy (2007), mask on/off |
| Edit mask | Drag on the image to paint / erase protection. The order is recomputed on release |
| ⬇ PNG | Saves the result upscaled 4× |
| Stats | Color count (source / output), **whether any new color appeared**, order computation time, detected pixel scale |

If some row contains more protected pixels than the target width, seams cannot avoid the mask. The lab then shows a warning instead of silently breaking the subject, as the article recommends.

---

## How it works

```text
source ──▶ energy ──▶ DP: cheapest seam ──▶ remove ──┐
  ▲                                                  │ repeat down to width 1
  └──────────────────────────────────────────────────┘
          ↓ store every seam as original column indices (= the seam order)
any width W' ──▶ skip or duplicate the first |W − W'| seams ──▶ output (ms)
```

### 1. Crop vs scale vs seam carving

A 256×128 picture resized to width 150:

<img src="docs/images/compare.png" alt="Crop, nearest-neighbour scale and seam carving" width="100%">

| Method | Result |
| --- | --- |
| **Crop** | The tree and the moon at the edges are gone |
| **Nearest-neighbour scale** | Everything gets thinner, and kept/dropped columns alternate irregularly, so pixel widths become uneven |
| **Seam carving** | Only flat sky, snow and mountains are removed; the tower, tree and traveller keep their exact pixels |

### 2. Forward energy

<img src="docs/images/forward-energy.svg" alt="Forward energy diagram" width="100%">

The color difference is the sum of absolute channel differences:

```text
diff(a, b) = |ΔR| + |ΔG| + |ΔB| + |ΔA|      (each 0..255)
```

Removing pixel `x` makes its neighbours `L` and `R` touch. **Forward energy** (Rubinstein, Shamir & Avidan 2008) charges the color difference of the edge that is *created*:

| Case | Cost |
| --- | --- |
| seam comes from directly above | `cU = diff(L, R)` |
| from up-left | `cL = cU + diff(Up, L)` — the pixel above now also touches L |
| from up-right | `cR = cU + diff(Up, R)` |

At the image border, a missing neighbour is the pixel itself (indices are clamped).

The original Avidan & Shamir (2007) energy uses the gradient *of the removed pixel* (backward energy). It only asks "is this pixel visible?" and can create new jagged edges after the removal; forward energy scores what the image looks like afterwards.

### 3. Dynamic programming

<img src="docs/images/dp.svg" alt="Dynamic programming diagram" width="100%">

A seam has exactly one pixel per row, and consecutive pixels are at most one column apart. Let `M[y][x]` be the cheapest cumulative cost of a seam that ends at `(x, y)`:

```text
M[0][x] = cU + protect[0][x]
M[y][x] = min( M[y-1][x-1] + cL,      ← up-left
               M[y-1][x]   + cU,      ← up
               M[y-1][x+1] + cR )     ← up-right
          + protect[y][x]
back[y][x] = chosen parent (-1 / 0 / +1)
```

Pick the cheapest pixel in the last row and follow `back` upwards. Cost: **O(width × height)** per seam. Ties prefer up-left → up → up-right, and the leftmost end pixel.

<img src="docs/images/pipeline.png" alt="Energy, cumulative cost, first seam and order heatmap" width="100%">

| Panel | What to look for |
| --- | --- |
| 1. Forward energy | Only outlines light up; the aurora and sky dithering cost a little |
| 2. Cumulative cost M | Normalised per row. **Bright fans grow below** expensive objects: a seam that avoided an object above cannot cut back under it cheaply |
| 3. Cheapest seam | The first seam (cyan) runs through the sky and snow at the left edge |
| 4. Seam order | Early = yellow, late = red (every 3rd seam drawn). Seams gather in sky and snow and avoid the subjects |

Seams being removed one after another (red = the next three):

<img src="docs/images/carving.png" alt="Seams removed one by one" width="512">

### 4. Compute the order once

Finding seams is the expensive part, so the lab does it **once, all the way down to width 1**, and stores every seam as "the original column removed in each row" ([`computeSeamOrder`](js/seam.js)):

```js
// the working buffers carry each pixel's original column and are compacted together
const o = new Int32Array(h);
for (let y = 0; y < h; y++) o[y] = orig[y * W + seam[y]];
order.push(o);
removeSeam(state, seam);
```

Any width is then **a rebuild from the source that skips the first n seams** ([`narrow`](js/seam.js)) — no searching, a few milliseconds.

- Order for 256×128 (255 seams): **~80–90 ms** (Node.js 24, Apple Silicon)
- Rebuild: a few ms, O(width × height)
- The row stride stays at the original width while the current width shrinks, so nothing is reallocated

Because seams are stored in source coordinates, **the same order drives both shrinking and widening**.

### 5. Protection mask

Energy only sees edges, not meaning. Protected pixels get **+10,000,000** cost, so seams effectively cannot pass through them.

<img src="docs/images/mask.png" alt="With and without the protection mask" width="100%">

Without a mask (bottom), seams also pass through the flat interior of the tree and the tower, so the tree gets thinner and the tower is cut. With the mask (top), only sky and snow are removed.

The demo scenes write the mask while drawing: every pixel painted while `painter.protect = true` is protected.

### 6. Widening: duplicate simultaneously

To add k columns, **duplicate the first k seams of the order at once** ([`widen`](js/seam.js)). Each row duplicates exactly k *distinct* pixels, so the stretch is spread over all the cheap areas.

<img src="docs/images/widen.png" alt="Simultaneous duplication vs naive one-by-one insertion" width="100%">

For comparison the figure also runs the naive method: find one seam, duplicate it, search again — 110 times (bottom). Right after a duplication the copied area has zero energy, so the next seam picks it again. **One source pixel ended up copied 42 times**, stretching the same spots over and over. With simultaneous duplication no pixel appears more than twice.

### 7. Work on the native pixel grid

Carving an already-upscaled image lets seams split the big "pixels", which makes pixel widths uneven:

<img src="docs/images/native-grid.png" alt="Carving at 3x vs carving at 1x then upscaling" width="100%">

Left: carved at 3× — the ridge and snow dots are broken or thinned. Right: carved at 1×, then upscaled.

Uploaded images are therefore reduced first: the pixel scale is estimated as the **GCD of all same-color run lengths** ([`detectPixelScale`](js/seam.js)). Downloads are written at 4×.

### 8. Height via transposition

To change the height: **transpose → run the same horizontal code → transpose back** (the mask is transposed too).

<img src="docs/images/both-axes.png" alt="Changing both width and height" width="100%">

### 9. Forward vs backward energy

Desert scene carved to width 130 with the mask enabled:

<img src="docs/images/forward-vs-backward.png" alt="Backward vs forward energy" width="70%">

With backward energy the mesas on the right break into steps; forward energy keeps their slopes smooth. In many scenes the difference is small — the article treats forward energy as the safe default. The lab lets you switch.

### 10. Procedural pixel art

The three scenes are not image files: [`js/scenes.js`](js/scenes.js) draws them with seeded randomness.

| | | |
| --- | --- | --- |
| <img src="docs/images/scene-frozen.png" width="260"> | <img src="docs/images/scene-harbor.png" width="260"> | <img src="docs/images/scene-desert.png" width="260"> |
| Frozen Spire | Sunset Harbor | Desert Oasis |

Techniques in [`js/painter.js`](js/painter.js):

- **4×4 Bayer ordered dithering**, applied only near band boundaries (the `sharp` parameter), giving pixel-art style banded gradients
- **Shapes as predicates with automatic outlines**: a pixel inside the shape with any outside 4-neighbour gets the outline color
- **Mountain ranges from a set of peaks**: `y = min(peakY + |x − peakX| × slope)` plus a little noise, lit/shadow sides per nearest peak, snow near the top
- **String sprites** for the traveller, camels, windows, doors…
- **Mask painting while drawing**: `protect = true` around the subjects

All README figures are produced by [`scripts/make-figures.js`](scripts/make-figures.js), with a hand-written PNG / APNG encoder ([`scripts/png.js`](scripts/png.js)) and a 5×7 bitmap font for the labels. There are no dependencies.

---

## Verification

[`scripts/test.js`](scripts/test.js) checks the properties the article lists, on all three scenes:

```bash
npm test
```

| Test | Checks |
| --- | --- |
| Seam shape | One pixel per row, inside the image |
| No double removal | Every source pixel is removed by at most one seam |
| Identity | `narrow(img, order, 0)` and `widen(img, order, 0)` equal the source |
| **No new colors** | Outputs at widths 80–511 contain only source colors |
| Distinct duplication | Duplicating k seams copies exactly k distinct pixels per row |
| Protection | Shrinking to 60% removes no protected pixel (the safe minimum width is printed) |
| Protection | Moderate widening never duplicates a protected pixel |
| Vertical | Height changes via transposition also create no new colors |
| Pixel scale | 1×–4× upscales are detected and reduced back exactly |

```text
[Frozen Spire]  mask is intact down to width 85 (33%)
[Sunset Harbor] mask is intact down to width 86 (34%)
[Desert Oasis]  mask is intact down to width 182 (71%)
28 tests passed.
```

The desert can only shrink to 71% safely because the ruins, the oasis, the palms and the caravan sit side by side and the gaps between them do not connect — exactly the "crowded scene" limitation the article describes.

## A bug from using the article's constants as is

The article uses 1,000,000,000 as the cost of a "missing parent" at the image border and 10,000,000 for protected pixels. A seam that must cross a protected region vertically accumulates **10,000,000 × rows** — 1,280,000,000 for 128 rows — which is **larger** than the border sentinel. The DP then picked a parent outside the image, and the backtracked seam could remove the same pixel twice.

The "no double removal" test caught it; the sentinel is now `Infinity` (`BIG` in [`js/seam.js`](js/seam.js)).

## Limitations

- Energy only sees edges; meaning has to be provided **with a mask**
- In crowded scenes some rows have more protected pixels than the target width, and seams must cut the mask (the lab warns)
- Images with detail from edge to edge have no cheap seams and look squashed at any width
- Seams that pass through dithering or regular patterns (bricks) can shift the pattern's period
- Large uploads are reduced to at most 400×300 to keep things interactive

## Project layout

```text
.
├── index.html            # the lab (runs as-is on GitHub Pages)
├── css/style.css
├── js/
│   ├── seam.js           # ★ core: energy, DP, order, narrow/widen, transpose, scale detection
│   ├── viz.js            # energy / cost / heatmap visualisations
│   ├── painter.js        # pixel-art drawing tools (dithering, outlined shapes, sprites)
│   ├── scenes.js         # the three procedural scenes (with masks)
│   ├── i18n.js           # Japanese / English strings
│   └── app.js            # UI
├── scripts/
│   ├── test.js           # property tests
│   ├── make-figures.js   # generates every README figure
│   └── png.js            # dependency-free PNG / APNG encoder
└── docs/images/          # generated figures
```

## Run locally

The page uses ES modules, so serve it over HTTP rather than `file://`:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Tests and figures need Node.js 18+:

```bash
npm test
```

```bash
npm run figures
```

## References

- spritecook.ai, *Seam Carving for Pixel Art* — https://www.spritecook.ai/blog/seam-carving-pixel-art (the article this project follows)
- S. Avidan, A. Shamir. *Seam Carving for Content-Aware Image Resizing*. SIGGRAPH 2007. https://doi.org/10.1145/1275808.1276390
- M. Rubinstein, A. Shamir, S. Avidan. *Improved Seam Carving for Video Retargeting*. SIGGRAPH 2008 (forward energy). https://doi.org/10.1145/1360612.1360615

## License

[MIT](LICENSE)
