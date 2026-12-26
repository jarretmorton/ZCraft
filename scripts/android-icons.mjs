// Renders the Android home-screen icons (icon-android-192.png and -512.png)
// from icon.svg. Run from the repo root after icon.svg changes:
//
//   node scripts/android-icons.mjs
//
// Needs Playwright with Chromium. Android masks a home-screen icon to a
// circle or squircle, so the sword has to sit inside the maskable safe circle
// (radius 0.40 of the width). The 32x32 scene is drawn smaller, at a whole
// number of pixels per unit so the pixel art stays crisp, and carried on to
// the edges: its sides mirrored, sky above, dirt below.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const svg = readFileSync('icon.svg', 'utf8');
const UNITS = 32;
const PX_PER_UNIT = { 192: 4, 512: 12 };

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [size, px] of Object.entries(PX_PER_UNIT)) {
  const url = await page.evaluate(async ({ svg, size, px, UNITS }) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const src = document.createElement('canvas');
    src.width = src.height = UNITS;
    const s = src.getContext('2d', { willReadFrequently: true });
    s.drawImage(img, 0, 0, UNITS, UNITS);
    const d = s.getImageData(0, 0, UNITS, UNITS).data;
    const at = (x, y) => { const i = (y * UNITS + x) * 4; return `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`; };
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const off = Math.round((size - UNITS * px) / 2);
    const n = Math.ceil(off / px);
    for (let y = -n; y < UNITS + n; y++) for (let x = -n; x < UNITS + n; x++) {
      const mx = x < 0 ? -1 - x : x >= UNITS ? 2 * UNITS - 1 - x : x;
      g.fillStyle = y < 0 ? at(0, 0) : y >= UNITS ? at(0, UNITS - 1) : at(mx, y);
      g.fillRect(off + x * px, off + y * px, px, px);
    }
    return c.toDataURL('image/png');
  }, { svg, size: Number(size), px, UNITS });
  writeFileSync(`icon-android-${size}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
