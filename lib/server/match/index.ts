import type { Alternative, AlternativesResponse, MatchLabel } from '@/lib/shared/types';
import { googleFontsUrl } from '@/lib/shared/font-names';
import type { FeatureVector } from '@/lib/server/fonts/features';
import { findByName, normalizeFamilyKey } from './database';
import { overridesFor } from './overrides';
import { categoryName, describeDifference, distance, dominantCategory, labelFor, nearestFonts, scoreFor } from './similarity';

export interface AlternativesInput {
  /** Display name of the original font. */
  family: string;
  /** Other names the font goes by, such as its name table family. */
  aliases?: string[];
  /** Measured features of the original, when its file could be read. */
  vector?: FeatureVector | null;
  isIcon?: boolean;
  limit?: number;
}

const LABEL_FLOOR: Record<'metric' | 'based' | 'common', MatchLabel> = {
  metric: 'Close match',
  based: 'Close match',
  common: 'Similar',
};

const LABEL_ORDER: MatchLabel[] = ['Same font', 'Very close', 'Close match', 'Similar', 'Rough match'];
const better = (a: MatchLabel, b: MatchLabel) => (LABEL_ORDER.indexOf(a) <= LABEL_ORDER.indexOf(b) ? a : b);

export function findAlternatives(input: AlternativesInput): AlternativesResponse {
  const limit = input.limit ?? 8;
  const names = [input.family, ...(input.aliases ?? [])].filter(Boolean);
  const vector = input.vector ?? null;

  if (input.isIcon) {
    return { family: input.family, method: vector ? 'visual' : 'name', alternatives: [], note: 'Icon fonts don’t have text alternatives.' };
  }

  const results: Alternative[] = [];
  const seen = new Set<string>();
  const push = (alternative: Alternative) => {
    const key = normalizeFamilyKey(alternative.family);
    if (seen.has(key)) return;
    seen.add(key);
    results.push(alternative);
  };

  // 1. The font itself is on Google Fonts.
  const sameName = names.map(findByName).find(Boolean);
  if (sameName) {
    push({
      family: sameName.family,
      category: sameName.category,
      score: 100,
      label: 'Same font',
      reason: 'This font is on Google Fonts, free to use.',
      source: 'name',
      url: googleFontsUrl(sameName.family),
    });
  }

  // 2. Documented free equivalents of well known fonts.
  for (const name of names) {
    for (const override of overridesFor(name)) {
      const font = findByName(override.family);
      if (!font) continue;
      const d = vector ? distance(vector, font.vector) : null;
      const measured = d !== null ? labelFor(d) : LABEL_FLOOR[override.kind];
      push({
        family: font.family,
        category: font.category,
        score: d !== null ? scoreFor(d) : override.kind === 'common' ? 70 : 80,
        label: better(measured, LABEL_FLOOR[override.kind]),
        reason: override.reason,
        source: 'curated',
        url: googleFontsUrl(font.family),
      });
    }
  }

  // 3. Closest families by measured shape.
  const reference = vector ?? sameName?.vector ?? null;
  let looksLike: string | undefined;
  if (reference) {
    const neighbors = nearestFonts(reference, { exclude: names, limit: limit + 4 });
    const dominant = dominantCategory(neighbors);
    if (dominant) looksLike = categoryName(dominant);
    for (const { font, distance: d } of neighbors) {
      const label = labelFor(d);
      push({
        family: font.family,
        category: font.category,
        score: scoreFor(d),
        label,
        reason: describeDifference(reference, font.vector, label),
        source: 'visual',
        url: googleFontsUrl(font.family),
      });
      if (results.length >= limit) break;
    }
  }

  const method: AlternativesResponse['method'] = vector ? 'visual' : 'name';
  const response: AlternativesResponse = { family: input.family, method, alternatives: results.slice(0, limit) };
  if (looksLike) response.looksLike = looksLike;
  if (!reference && results.length === 0) {
    response.note = 'This font couldn’t be measured, so there’s nothing to compare it with.';
  } else if (!vector && sameName) {
    response.note = 'Compared using the Google Fonts version of this family.';
  } else if (!vector && results.length > 0) {
    response.note = 'Suggestions are based on the font’s name because its file couldn’t be read.';
  }
  return response;
}
