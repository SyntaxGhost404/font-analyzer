/**
 * Builds data/font-features.json, the Google Fonts database used to suggest
 * free alternatives.
 *
 * For every Latin family on Google Fonts it downloads the regular style and
 * measures it with lib/server/fonts/features.ts, the same code that measures
 * fonts found on websites. No API key is needed.
 *
 *   npm run build:features              adds families missing from the database
 *   npm run build:features -- --fresh   measures every family again
 *   npm run build:features -- --limit 50
 *
 * Progress is saved, so an interrupted run continues where it stopped.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as fontkit from 'fontkit';
import { extractFeatures, FEATURE_KEYS, FEATURE_VERSION } from '../lib/server/fonts/features';

const METADATA_URL = 'https://fonts.google.com/metadata/fonts';
const CSS_URL = 'https://fonts.googleapis.com/css2';
const ROOT = path.resolve(__dirname, '..');
const OUTPUT = path.join(ROOT, 'data', 'font-features.json');
const PROGRESS = path.join(ROOT, 'data', '.font-features-progress.json');
const CONCURRENCY = 8;

interface FamilyMetadata {
  family: string;
  category: string;
  stroke: string | null;
  classifications: string[];
  subsets: string[];
  fonts: Record<string, unknown>;
  popularity: number;
  primaryScript: string;
  colorCapabilities: string[];
  isBrandFont: boolean;
}

interface Entry {
  /** Family name. */
  f: string;
  /** Category. */
  c: string;
  /** Stroke class from Google Fonts, e.g. "Slab Serif". */
  s?: string;
  /** Primary script when it is not Latin, e.g. "Jpan". */
  ps?: string;
  /** Popularity rank, 1 is the most used. */
  p: number;
  /** Feature vector, see FEATURE_KEYS. */
  v: number[];
}

const CATEGORY: Record<string, string> = {
  'Sans Serif': 'sans-serif',
  Serif: 'serif',
  Display: 'display',
  Handwriting: 'handwriting',
  Monospace: 'monospace',
};

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function pickStyle(fonts: Record<string, unknown>): { weight: number; italic: boolean } | null {
  const styles = Object.keys(fonts);
  const upright = styles.filter((s) => !s.endsWith('i')).map(Number).filter(Number.isFinite);
  if (upright.length > 0) {
    upright.sort((a, b) => Math.abs(a - 400) - Math.abs(b - 400) || a - b);
    return { weight: upright[0]!, italic: false };
  }
  const italic = styles.filter((s) => s.endsWith('i')).map((s) => Number(s.slice(0, -1))).filter(Number.isFinite);
  if (italic.length > 0) {
    italic.sort((a, b) => Math.abs(a - 400) - Math.abs(b - 400));
    return { weight: italic[0]!, italic: true };
  }
  return null;
}

async function fetchWithRetry(url: string, attempts = 3): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (response.ok) return response;
      if (response.status === 400 || response.status === 404) return response;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function measure(meta: FamilyMetadata): Promise<Entry | string> {
  const style = pickStyle(meta.fonts);
  if (!style) return 'no styles';
  const family = encodeURIComponent(meta.family).replace(/%20/g, '+');
  const spec = style.italic ? `ital,wght@1,${style.weight}` : `wght@${style.weight}`;
  // Without a browser User-Agent the API answers with complete TrueType files.
  const css = await (await fetchWithRetry(`${CSS_URL}?family=${family}:${spec}`)).text();
  const url = css.match(/url\((https:[^)]+)\)/)?.[1];
  if (!url) return 'no file in CSS';
  const buffer = Buffer.from(await (await fetchWithRetry(url)).arrayBuffer());
  const font = fontkit.create(buffer);
  if ('fonts' in font) return 'collection';
  const vector = extractFeatures(font);
  if (!vector) return 'missing Latin letters';
  const entry: Entry = { f: meta.family, c: CATEGORY[meta.category] ?? meta.category.toLowerCase(), p: meta.popularity, v: vector };
  if (meta.stroke) entry.s = meta.stroke;
  if (meta.primaryScript && meta.primaryScript !== 'Latn') entry.ps = meta.primaryScript;
  return entry;
}

async function main() {
  const limit = Number(argValue('--limit') ?? Infinity);
  console.log('Fetching the Google Fonts family list');
  const raw = await (await fetchWithRetry(METADATA_URL)).text();
  const metadata = JSON.parse(raw.replace(/^\)\]\}'\s*/, '')) as { familyMetadataList: FamilyMetadata[] };

  const families = metadata.familyMetadataList
    .filter((f) => f.subsets.includes('latin'))
    .filter((f) => !f.classifications.includes('Symbols'))
    .filter((f) => f.colorCapabilities.length === 0)
    // Brand families are mostly Noto script variants that share Latin letters with Noto Sans and Noto Serif.
    .filter((f) => !f.isBrandFont || /^Noto (?:Sans|Serif)(?: Display| Mono)?$/.test(f.family))
    .sort((a, b) => a.popularity - b.popularity)
    .slice(0, limit);

  const done = new Map<string, Entry>();
  const fresh = process.argv.includes('--fresh');
  if (!fresh && fs.existsSync(PROGRESS)) {
    for (const entry of JSON.parse(fs.readFileSync(PROGRESS, 'utf8')) as Entry[]) done.set(entry.f, entry);
    console.log(`Continuing: ${done.size} families already measured`);
  } else if (!fresh && fs.existsSync(OUTPUT)) {
    // Reuse the existing database when it was built by the same feature code.
    const existing = JSON.parse(fs.readFileSync(OUTPUT, 'utf8')) as { version?: number; fonts?: Entry[] };
    if (existing.version === FEATURE_VERSION && Array.isArray(existing.fonts)) {
      for (const entry of existing.fonts) done.set(entry.f, entry);
      console.log(`Reusing ${done.size} families from the current database. Pass --fresh to measure everything again.`);
    }
  }

  const queue = families.filter((f) => !done.has(f.family));
  const skipped: string[] = [];
  let finished = 0;
  const save = () => fs.writeFileSync(PROGRESS, JSON.stringify([...done.values()]));

  async function worker() {
    for (;;) {
      const meta = queue.shift();
      if (!meta) return;
      try {
        const result = await measure(meta);
        if (typeof result === 'string') skipped.push(`${meta.family}: ${result}`);
        else done.set(meta.family, result);
      } catch (error) {
        skipped.push(`${meta.family}: ${error instanceof Error ? error.message : String(error)}`);
      }
      finished += 1;
      if (finished % 50 === 0) {
        save();
        console.log(`${finished} of ${finished + queue.length} measured`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const order = new Map(families.map((f, i) => [f.family, i]));
  const fonts = [...done.values()].filter((e) => order.has(e.f)).sort((a, b) => order.get(a.f)! - order.get(b.f)!);
  const output = {
    version: FEATURE_VERSION,
    source: 'Google Fonts',
    generatedAt: new Date().toISOString().slice(0, 10),
    keys: FEATURE_KEYS,
    fonts,
  };
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(output));
  if (fs.existsSync(PROGRESS)) fs.unlinkSync(PROGRESS);

  console.log(`Measured ${fonts.length} families, skipped ${skipped.length}`);
  for (const line of skipped) console.log(`  skipped ${line}`);
  console.log(`Wrote ${path.relative(ROOT, OUTPUT)} (${Math.round(fs.statSync(OUTPUT).size / 1024)} KB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
