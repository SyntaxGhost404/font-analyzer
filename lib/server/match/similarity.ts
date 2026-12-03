import type { MatchLabel } from '@/lib/shared/types';
import { FEATURE_INDEX, FEATURE_KEYS, type FeatureKey, type FeatureVector } from '@/lib/server/fonts/features';
import { getDatabase, normalizeFamilyKey, type DatabaseFont } from './database';

// Importance of each feature, in units of its spread across Google Fonts.
// Tuned so nearest neighbors agree with Google's own categories as often as
// possible while known look-alikes (Open Sans and Noto Sans, Tinos and
// Gelasio, Inter and Onest) land next to each other.
const WEIGHTS: Record<FeatureKey, number> = {
  xHeight: 1.5,
  ascender: 0.5,
  descender: 0.5,
  capSize: 0.3,
  lowerWidth: 1.3,
  upperWidth: 0.6,
  stem: 1.2,
  contrast: 1.1,
  serif: 1.5,
  squareness: 0.7,
  roundness: 0.7,
  complexity: 0.8,
  doubleStoryA: 0.35,
  doubleStoryG: 0.35,
  monospace: 0,
  slant: 0.2,
};

const WEIGHT_LIST = FEATURE_KEYS.map((key) => WEIGHTS[key]);
const MAX_UNITS = 4;

export function distance(a: FeatureVector, b: FeatureVector, scales = getDatabase().scales): number {
  let sum = 0;
  for (let i = 0; i < WEIGHT_LIST.length; i += 1) {
    const units = Math.min(MAX_UNITS, Math.abs((a[i] ?? 0) - (b[i] ?? 0)) / scales[i]!);
    sum += WEIGHT_LIST[i]! * units * units;
  }
  return Math.sqrt(sum);
}

// Thresholds come from nearest neighbor distances inside the database:
// a quarter of families have a neighbor closer than 1.1, half closer than 1.7.
export function labelFor(d: number): MatchLabel {
  if (d <= 0.8) return 'Very close';
  if (d <= 1.3) return 'Close match';
  if (d <= 2.2) return 'Similar';
  return 'Rough match';
}

export function scoreFor(d: number): number {
  return Math.max(1, Math.min(99, Math.round(100 * Math.exp(-d / 3))));
}

const LEAD: Record<MatchLabel, string> = {
  'Same font': 'Same design',
  'Very close': 'Nearly identical proportions',
  'Close match': 'Similar shapes',
  Similar: 'Same general style',
  'Rough match': 'Shares some traits',
};

/** Describes how the alternative differs from the original, in plain words. */
export function describeDifference(original: FeatureVector, candidate: FeatureVector, label: MatchLabel): string {
  const scales = getDatabase().scales;
  const units = (key: FeatureKey) => {
    const i = FEATURE_INDEX[key];
    return ((candidate[i] ?? 0) - (original[i] ?? 0)) / scales[i]!;
  };
  const notes: Array<{ text: string; weight: number }> = [];
  const add = (key: FeatureKey, more: string, less: string, threshold = 0.75) => {
    const u = units(key);
    if (Math.abs(u) >= threshold) notes.push({ text: u > 0 ? more : less, weight: Math.abs(u) * WEIGHTS[key] });
  };
  const serifDelta = (candidate[FEATURE_INDEX.serif] ?? 0) - (original[FEATURE_INDEX.serif] ?? 0);
  if (Math.abs(serifDelta) >= 0.45) {
    notes.push({ text: serifDelta > 0 ? 'has serifs' : 'no serifs', weight: 10 });
  }
  add('lowerWidth', 'wider', 'narrower');
  add('xHeight', 'taller lowercase', 'shorter lowercase');
  add('stem', 'heavier', 'lighter');
  add('contrast', 'more stroke contrast', 'less stroke contrast');
  add('roundness', 'rounder', 'more oval', 1);
  notes.sort((a, b) => b.weight - a.weight);
  const picked = notes.slice(0, 2).map((n) => n.text);
  const lead = LEAD[label];
  if (picked.length === 0) return `${lead}.`;
  const tail = picked.length === 2 ? `${picked[0]} and ${picked[1]}` : picked[0];
  const soft = label === 'Very close' || label === 'Close match' ? 'slightly ' : '';
  // "has serifs" and "no serifs" read badly after "slightly".
  const qualifier = picked[0]!.endsWith('serifs') ? '' : soft;
  return `${lead}, ${qualifier}${tail}.`;
}

export interface Neighbor {
  font: DatabaseFont;
  distance: number;
}

/**
 * Closest Google Fonts families to a feature vector. Skips small caps
 * duplicates, families whose Latin letters are borrowed from another family,
 * and near duplicates of a family already listed (for example "Asap Sharp"
 * after "Asap").
 */
export function nearestFonts(vector: FeatureVector, options: { exclude?: string[]; limit?: number } = {}): Neighbor[] {
  const db = getDatabase();
  const exclude = new Set((options.exclude ?? []).map(normalizeFamilyKey));
  const monospace = vector[FEATURE_INDEX.monospace] ?? 0;
  const ranked: Array<Neighbor & { rank: number }> = [];
  for (const font of db.fonts) {
    if (font.script) continue;
    if (/ SC$/.test(font.family)) continue;
    if ((font.vector[FEATURE_INDEX.monospace] ?? 0) !== monospace) continue;
    if (exclude.has(normalizeFamilyKey(font.family))) continue;
    const d = distance(vector, font.vector, db.scales);
    // A small nudge toward widely used families, which tend to be better made.
    const rank = d + 0.02 * Math.log10(Math.max(1, font.popularity));
    ranked.push({ font, distance: d, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank);

  const limit = options.limit ?? 8;
  const picked: Neighbor[] = [];
  for (const candidate of ranked) {
    const name = candidate.font.family;
    const duplicate = picked.some(({ font }) => name.startsWith(`${font.family} `) || font.family.startsWith(`${name} `));
    if (duplicate) continue;
    picked.push({ font: candidate.font, distance: candidate.distance });
    if (picked.length >= limit) break;
  }
  // Popularity only decides close calls about who makes the list; show the list by closeness.
  return picked.sort((a, b) => a.distance - b.distance);
}

const CATEGORY_NAMES: Record<string, string> = {
  'sans-serif': 'sans serif',
  serif: 'serif',
  display: 'display',
  handwriting: 'handwriting',
  monospace: 'monospace',
};

export function categoryName(category: string): string {
  return CATEGORY_NAMES[category] ?? category;
}

/** The category most of the nearest neighbors share, weighted by closeness. */
export function dominantCategory(neighbors: Neighbor[]): string | undefined {
  const votes = new Map<string, number>();
  for (const { font, distance: d } of neighbors.slice(0, 8)) {
    votes.set(font.category, (votes.get(font.category) ?? 0) + 1 / (0.5 + d));
  }
  let best: string | undefined;
  let bestVotes = 0;
  for (const [category, value] of votes) {
    if (value > bestVotes) {
      best = category;
      bestVotes = value;
    }
  }
  return best;
}
