import { describe, expect, it } from 'vitest';
import { FEATURE_INDEX } from '@/lib/server/fonts/features';
import { findAlternatives } from '@/lib/server/match';
import { findByName, getDatabase } from '@/lib/server/match/database';
import { overridesFor } from '@/lib/server/match/overrides';
import { describeDifference, distance, labelFor, nearestFonts } from '@/lib/server/match/similarity';

const vectorOf = (family: string) => {
  const font = findByName(family);
  if (!font) throw new Error(`${family} missing from the database`);
  return font.vector;
};

describe('feature database', () => {
  it('loads and indexes families', () => {
    const db = getDatabase();
    expect(db.fonts.length).toBeGreaterThan(1500);
    expect(db.scales.every((s) => s > 0)).toBe(true);
    expect(findByName('open sans')?.family).toBe('Open Sans');
    expect(findByName('Inter Variable')?.family).toBe('Inter');
  });
});

describe('similarity', () => {
  it('ranks known look-alikes close together', () => {
    const names = (family: string) => nearestFonts(vectorOf(family), { exclude: [family], limit: 10 }).map((n) => n.font.family);
    expect(names('Open Sans')).toContain('Noto Sans');
    expect(names('Tinos')).toContain('Gelasio');
    expect(names('Libre Franklin')).toContain('Public Sans');
    expect(names('Roboto Mono')).toContain('Noto Sans Mono');
  });

  it('keeps monospace and proportional fonts apart', () => {
    const mono = nearestFonts(vectorOf('Roboto Mono'), { limit: 20 });
    expect(mono.every((n) => n.font.vector[FEATURE_INDEX.monospace] === 1)).toBe(true);
  });

  it('separates serif from sans serif', () => {
    expect(distance(vectorOf('Inter'), vectorOf('Onest'))).toBeLessThan(distance(vectorOf('Inter'), vectorOf('Lora')));
  });

  it('labels distances', () => {
    expect(labelFor(0.5)).toBe('Very close');
    expect(labelFor(1.1)).toBe('Close match');
    expect(labelFor(2)).toBe('Similar');
    expect(labelFor(4)).toBe('Rough match');
  });

  it('describes differences in plain words', () => {
    const text = describeDifference(vectorOf('Inter'), vectorOf('Lora'), 'Rough match');
    expect(text).toMatch(/serifs/);
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('alternatives', () => {
  it('puts the same Google font first', () => {
    const result = findAlternatives({ family: 'Inter', vector: vectorOf('Inter') });
    expect(result.alternatives[0]).toMatchObject({ family: 'Inter', label: 'Same font', source: 'name' });
    expect(result.alternatives.length).toBeGreaterThan(3);
    expect(new Set(result.alternatives.map((a) => a.family)).size).toBe(result.alternatives.length);
  });

  it('suggests documented equivalents for commercial fonts', () => {
    expect(overridesFor('Helvetica Neue').map((o) => o.family)).toContain('Arimo');
    expect(overridesFor('Avenir Next LT Pro').map((o) => o.family)).toContain('Manrope');
    const result = findAlternatives({ family: 'Futura PT', vector: null });
    expect(result.alternatives[0]).toMatchObject({ family: 'Jost', source: 'curated' });
    expect(result.method).toBe('name');
  });

  it('explains when nothing can be compared', () => {
    const result = findAlternatives({ family: 'Totally Unknown Face', vector: null });
    expect(result.alternatives).toEqual([]);
    expect(result.note).toBeTruthy();
  });

  it('skips icon fonts', () => {
    expect(findAlternatives({ family: 'Font Awesome 6 Free', isIcon: true }).alternatives).toEqual([]);
  });
});
