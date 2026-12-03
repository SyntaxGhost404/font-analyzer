import raw from '@/data/font-features.json';
import { familyKey } from '@/lib/shared/font-names';
import { FEATURE_KEYS, FEATURE_VERSION, type FeatureKey } from '@/lib/server/fonts/features';

export interface DatabaseFont {
  family: string;
  category: string;
  stroke?: string;
  /** Primary script when it is not Latin. */
  script?: string;
  popularity: number;
  vector: number[];
}

interface RawEntry {
  f: string;
  c: string;
  s?: string;
  ps?: string;
  p: number;
  v: number[];
}

interface RawDatabase {
  version: number;
  keys: string[];
  fonts: RawEntry[];
}

const BINARY: ReadonlySet<FeatureKey> = new Set(['doubleStoryA', 'doubleStoryG', 'monospace']);
// Mostly zero features where a median based scale would collapse to nothing.
const FIXED_SCALE: Partial<Record<FeatureKey, number>> = { serif: 0.25, slant: 0.25 };

export interface FeatureDatabase {
  fonts: DatabaseFont[];
  byName: Map<string, DatabaseFont>;
  /** Spread of each feature across the database, used to compare features in equal units. */
  scales: number[];
}

let cached: FeatureDatabase | null = null;

export function normalizeFamilyKey(name: string): string {
  return familyKey(name);
}

function computeScales(fonts: DatabaseFont[]): number[] {
  // Only Latin-first families shape the scales; the rest borrow their Latin letters.
  const sample = fonts.filter((font) => !font.script);
  return FEATURE_KEYS.map((key, index) => {
    if (BINARY.has(key)) return 1;
    const fixed = FIXED_SCALE[key];
    if (fixed) return fixed;
    const values = sample.map((font) => font.vector[index]!).sort((a, b) => a - b);
    const median = values[values.length >> 1]!;
    const deviations = values.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
    const mad = 1.4826 * deviations[deviations.length >> 1]!;
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
    return Math.max(1e-3, mad, 0.5 * sd);
  });
}

export function getDatabase(): FeatureDatabase {
  if (cached) return cached;
  const data = raw as unknown as RawDatabase;
  if (data.version !== FEATURE_VERSION || data.keys.length !== FEATURE_KEYS.length) {
    throw new Error(`Font database version ${data.version} does not match feature version ${FEATURE_VERSION}. Run npm run build:features.`);
  }
  const fonts: DatabaseFont[] = data.fonts.map((entry) => ({
    family: entry.f,
    category: entry.c,
    stroke: entry.s,
    script: entry.ps,
    popularity: entry.p,
    vector: entry.v,
  }));
  const byName = new Map<string, DatabaseFont>();
  for (const font of fonts) byName.set(normalizeFamilyKey(font.family), font);
  cached = { fonts, byName, scales: computeScales(fonts) };
  return cached;
}

export function findByName(name: string): DatabaseFont | undefined {
  return getDatabase().byName.get(normalizeFamilyKey(name));
}
