// Draws the app icons and the social preview image.
// Usage: NODE_USE_ENV_PROXY=1 node scripts/gen-icons.mjs
// Needs network access to Google Fonts and a Playwright Chromium.

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const INK = '#171717';
const PAPER = '#f7f7f7';
const WHITE = '#ffffff';

async function fetchFont(family, weight) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}`)).text();
  const url = css.match(/url\((https:[^)]+)\)/)?.[1];
  if (!url) throw new Error(`No font URL for ${family}`);
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

/** Continuous-curvature rounded rectangle (Figma corner smoothing 60%). */
function squircle(w, h, r) {
  const f = (n) => Number(n.toFixed(3));
  const a = 1.6 * r;
  const c1 = 1.039947 * r;
  const c2 = 0.759921 * r;
  const p = 0.54601 * r;
  const q = 0.108993 * r;
  return [
    `M${f(w - a)} 0`,
    `C${f(w - c1)} 0 ${f(w - c2)} 0 ${f(w - p)} ${f(q)}`,
    `A${f(r)} ${f(r)} 0 0 1 ${f(w - q)} ${f(p)}`,
    `C${f(w)} ${f(c2)} ${f(w)} ${f(c1)} ${f(w)} ${f(a)}`,
    `L${f(w)} ${f(h - a)}`,
    `C${f(w)} ${f(h - c1)} ${f(w)} ${f(h - c2)} ${f(w - q)} ${f(h - p)}`,
    `A${f(r)} ${f(r)} 0 0 1 ${f(w - p)} ${f(h - q)}`,
    `C${f(w - c2)} ${f(h)} ${f(w - c1)} ${f(h)} ${f(w - a)} ${f(h)}`,
    `L${f(a)} ${f(h)}`,
    `C${f(c1)} ${f(h)} ${f(c2)} ${f(h)} ${f(p)} ${f(h - q)}`,
    `A${f(r)} ${f(r)} 0 0 1 ${f(q)} ${f(h - p)}`,
    `C0 ${f(h - c2)} 0 ${f(h - c1)} 0 ${f(h - a)}`,
    `L0 ${f(a)}`,
    `C0 ${f(c1)} 0 ${f(c2)} ${f(q)} ${f(p)}`,
    `A${f(r)} ${f(r)} 0 0 1 ${f(p)} ${f(q)}`,
    `C${f(c2)} 0 ${f(c1)} 0 ${f(a)} 0`,
    'Z',
  ].join(' ');
}

/** Outlines of `text`, centered in a box of `size`, with cap height `capFraction` of the box. */
function textPath(font, text, size, capFraction) {
  const run = font.layout(text);
  const scale = (size * capFraction) / font.capHeight;
  let x = 0;
  const parts = [];
  let minX = Infinity;
  let maxX = -Infinity;
  run.glyphs.forEach((glyph, i) => {
    const bbox = glyph.bbox;
    minX = Math.min(minX, x + bbox.minX);
    maxX = Math.max(maxX, x + bbox.maxX);
    parts.push({ glyph, x });
    x += run.positions[i].xAdvance;
  });
  const width = (maxX - minX) * scale;
  const offsetX = (size - width) / 2 - minX * scale;
  // Center the cap height optically, a touch above the middle.
  const baseline = size / 2 + (font.capHeight * scale) / 2 - size * 0.01;
  return parts
    .map(({ glyph, x: gx }) => {
      const path = glyph.path.scale(scale, -scale).translate(offsetX + gx * scale, baseline);
      return path.toSVG();
    })
    .join(' ');
}

function iconSvg(font, size, { shape }) {
  const letters = textPath(font, 'Aa', size, shape === 'maskable' ? 0.3 : 0.4);
  const tile = shape === 'square' || shape === 'maskable' ? `<rect width="${size}" height="${size}" fill="${INK}"/>` : `<path d="${squircle(size, size, size * 0.2237)}" fill="${INK}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${tile}<path d="${letters}" fill="${WHITE}"/></svg>`;
}

async function main() {
  const semibold = fontkit.create(await fetchFont('Schibsted Grotesk', 600));
  const regular = await fetchFont('Schibsted Grotesk', 400);
  const bold = await fetchFont('Schibsted Grotesk', 600);

  writeFileSync(join(root, 'app/icon.svg'), iconSvg(semibold, 64, { shape: 'squircle' }));

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  async function rasterize(svg, size, out) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`)}</body></html>`);
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  }

  await rasterize(iconSvg(semibold, 512, { shape: 'squircle' }), 192, join(root, 'public/icon-192.png'));
  await rasterize(iconSvg(semibold, 512, { shape: 'squircle' }), 512, join(root, 'public/icon-512.png'));
  await rasterize(iconSvg(semibold, 512, { shape: 'maskable' }), 512, join(root, 'public/icon-maskable-512.png'));
  await rasterize(iconSvg(semibold, 512, { shape: 'square' }), 180, join(root, 'app/apple-icon.png'));

  // Social preview, set in the app's own typeface.
  const og = `<!doctype html><html><head><style>
    @font-face { font-family: Schibsted; font-weight: 400; src: url(data:font/woff2;base64,${regular.toString('base64')}); }
    @font-face { font-family: Schibsted; font-weight: 600; src: url(data:font/woff2;base64,${bold.toString('base64')}); }
    body { margin: 0; width: 1200px; height: 630px; background: ${PAPER}; font-family: Schibsted; color: ${INK}; display: flex; flex-direction: column; justify-content: space-between; padding: 72px 80px; box-sizing: border-box; }
    .brand { display: flex; align-items: center; gap: 18px; font-size: 30px; font-weight: 600; letter-spacing: -0.01em; }
    h1 { font-size: 84px; line-height: 1.02; letter-spacing: -0.035em; font-weight: 600; margin: 0; max-width: 900px; }
    p { font-size: 32px; color: #5b5b5b; margin: 22px 0 0; }
    .specimen { display: flex; gap: 14px; }
    .chip { font-size: 22px; font-weight: 600; padding: 12px 18px; background: #ffffff; border: 2px solid #e6e6e6; border-radius: 14px; }
    .chip.free { color: #1d7a4a; background: #e6f4ec; border-color: #e6f4ec; }
  </style></head><body>
    <div class="brand">${iconSvg(semibold, 64, { shape: 'squircle' })}Analyze Any Font</div>
    <div><h1>Find the fonts on any website</h1><p>See each font, where it comes from, and free fonts that look alike.</p></div>
    <div class="specimen"><span class="chip">Body text</span><span class="chip">Headings</span><span class="chip free">Free on Google Fonts</span></div>
  </body></html>`;
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(og);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(root, 'app/opengraph-image.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
  await browser.close();
  console.log('Icons written.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
