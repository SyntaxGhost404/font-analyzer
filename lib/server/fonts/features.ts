import type { Font, Glyph } from 'fontkit';

// Visual feature vector used to compare fonts. Every value is measured from
// glyph outlines rather than taken from metadata, so it does not depend on how
// a font was built (point counts, TrueType or CFF curves, wrong OS/2 values).
// The Google Fonts database in data/font-features.json is built with this
// same code (scripts/build-font-features.ts), so both sides stay comparable.

export const FEATURE_VERSION = 2;

export const FEATURE_KEYS = [
  'xHeight', // 0  x-height relative to cap height
  'ascender', // 1  ascender height relative to cap height
  'descender', // 2  descender depth relative to cap height
  'capSize', // 3  cap height relative to the em
  'lowerWidth', // 4  average lowercase advance relative to cap height
  'upperWidth', // 5  average uppercase advance relative to cap height
  'stem', // 6  vertical stem thickness relative to cap height
  'contrast', // 7  thin to thick stroke difference in "o"
  'serif', // 8  how much stems widen at the baseline
  'squareness', // 9  how square the outer shape of "o" is
  'roundness', // 10 width to height of "o"
  'complexity', // 11 log of outline length per glyph relative to cap height
  'doubleStoryA', // 12 1 when "a" has two stories
  'doubleStoryG', // 13 1 when "g" has two stories
  'monospace', // 14 1 when all letters share one advance width
  'slant', // 15 italic angle, 1 at 20 degrees
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureVector = number[];

export const FEATURE_INDEX = Object.fromEntries(FEATURE_KEYS.map((key, index) => [key, index])) as Record<FeatureKey, number>;

interface Point {
  x: number;
  y: number;
}

interface Segment {
  a: Point;
  b: Point;
}

interface Outline {
  contours: Point[][];
  segments: Segment[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  advance: number;
}

const QUAD_STEPS = 8;
const CUBIC_STEPS = 12;

function flatten(glyph: Glyph): Outline | null {
  const commands = glyph.path?.commands ?? [];
  if (commands.length === 0) return null;
  const contours: Point[][] = [];
  let current: Point[] = [];
  let cursor: Point = { x: 0, y: 0 };
  const closeContour = () => {
    if (current.length > 2) contours.push(current);
    current = [];
  };
  for (const { command, args } of commands) {
    switch (command) {
      case 'moveTo':
        closeContour();
        cursor = { x: args[0]!, y: args[1]! };
        current.push(cursor);
        break;
      case 'lineTo':
        cursor = { x: args[0]!, y: args[1]! };
        current.push(cursor);
        break;
      case 'quadraticCurveTo': {
        const [cx, cy, x, y] = args as [number, number, number, number];
        const start = cursor;
        for (let i = 1; i <= QUAD_STEPS; i += 1) {
          const t = i / QUAD_STEPS;
          const mt = 1 - t;
          current.push({ x: mt * mt * start.x + 2 * mt * t * cx + t * t * x, y: mt * mt * start.y + 2 * mt * t * cy + t * t * y });
        }
        cursor = { x, y };
        break;
      }
      case 'bezierCurveTo': {
        const [c1x, c1y, c2x, c2y, x, y] = args as [number, number, number, number, number, number];
        const start = cursor;
        for (let i = 1; i <= CUBIC_STEPS; i += 1) {
          const t = i / CUBIC_STEPS;
          const mt = 1 - t;
          current.push({
            x: mt * mt * mt * start.x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x,
            y: mt * mt * mt * start.y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y,
          });
        }
        cursor = { x, y };
        break;
      }
      case 'closePath':
        closeContour();
        break;
      default:
        break;
    }
  }
  closeContour();
  if (contours.length === 0) return null;

  const segments: Segment[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const contour of contours) {
    for (let i = 0; i < contour.length; i += 1) {
      const a = contour[i]!;
      const b = contour[(i + 1) % contour.length]!;
      segments.push({ a, b });
      if (a.x < minX) minX = a.x;
      if (a.y < minY) minY = a.y;
      if (a.x > maxX) maxX = a.x;
      if (a.y > maxY) maxY = a.y;
    }
  }
  return { contours, segments, minX, minY, maxX, maxY, advance: glyph.advanceWidth ?? 0 };
}

/**
 * Ink spans along a horizontal line at height y, using the nonzero winding
 * rule so overlapping contours (common in variable fonts) count once.
 */
function spansAtY(outline: Outline, y: number): Array<[number, number]> {
  const crossings: Array<{ x: number; dir: number }> = [];
  for (const { a, b } of outline.segments) {
    if (a.y === b.y) continue;
    const up = a.y < b.y;
    const lo = up ? a : b;
    const hi = up ? b : a;
    if (y < lo.y || y >= hi.y) continue;
    const x = lo.x + ((y - lo.y) * (hi.x - lo.x)) / (hi.y - lo.y);
    crossings.push({ x, dir: up ? 1 : -1 });
  }
  return windingSpans(crossings);
}

function spansAtX(outline: Outline, x: number): Array<[number, number]> {
  const crossings: Array<{ x: number; dir: number }> = [];
  for (const { a, b } of outline.segments) {
    if (a.x === b.x) continue;
    const right = a.x < b.x;
    const lo = right ? a : b;
    const hi = right ? b : a;
    if (x < lo.x || x >= hi.x) continue;
    const y = lo.y + ((x - lo.x) * (hi.y - lo.y)) / (hi.x - lo.x);
    crossings.push({ x: y, dir: right ? 1 : -1 });
  }
  return windingSpans(crossings);
}

function windingSpans(crossings: Array<{ x: number; dir: number }>): Array<[number, number]> {
  crossings.sort((p, q) => p.x - q.x);
  const spans: Array<[number, number]> = [];
  let winding = 0;
  let start = 0;
  for (const crossing of crossings) {
    const before = winding;
    winding += crossing.dir;
    if (before === 0 && winding !== 0) start = crossing.x;
    else if (before !== 0 && winding === 0 && crossing.x - start > 0.5) spans.push([start, crossing.x]);
  }
  return spans;
}

function polygonArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function perimeter(outline: Outline): number {
  let total = 0;
  for (const { a, b } of outline.segments) total += Math.hypot(b.x - a.x, b.y - a.y);
  return total;
}

function median(values: number[]): number | undefined {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return undefined;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function mean(values: number[]): number | undefined {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return undefined;
  return finite.reduce((a, b) => a + b, 0) / finite.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const span = (s: [number, number]) => s[1] - s[0];

class GlyphCache {
  private readonly outlines = new Map<string, Outline | null>();
  constructor(private readonly font: Font) {}

  get(char: string): Outline | null {
    if (this.outlines.has(char)) return this.outlines.get(char)!;
    const code = char.codePointAt(0)!;
    let outline: Outline | null = null;
    try {
      if (this.font.hasGlyphForCodePoint(code)) outline = flatten(this.font.glyphForCodePoint(code));
    } catch {
      outline = null;
    }
    this.outlines.set(char, outline);
    return outline;
  }
}

/** Picks the regular, upright instance of a variable font when it has one. */
export function regularInstance(font: Font): Font {
  const axes = font.variationAxes ?? {};
  const settings: Record<string, number> = {};
  if (axes.wght && axes.wght.min <= 400 && axes.wght.max >= 400) settings.wght = 400;
  if (axes.ital) settings.ital = 0;
  if (axes.slnt) settings.slnt = 0;
  if (axes.wdth && axes.wdth.min <= 100 && axes.wdth.max >= 100) settings.wdth = 100;
  if (Object.keys(settings).length === 0) return font;
  try {
    return font.getVariation(settings);
  } catch {
    return font;
  }
}

/**
 * Measures a font. Returns null when the font lacks the basic Latin letters
 * needed for a fair comparison (icon fonts, non-Latin fonts, subsets).
 */
export function extractFeatures(input: Font): FeatureVector | null {
  const font = regularInstance(input);
  const glyphs = new GlyphCache(font);
  const H = glyphs.get('H');
  const x = glyphs.get('x');
  const o = glyphs.get('o');
  if (!H || !x || !o) return null;

  const capHeight = H.maxY > 0 ? H.maxY : font.capHeight;
  const xHeight = x.maxY > 0 ? x.maxY : font.xHeight;
  if (!(capHeight > 0) || !(xHeight > 0)) return null;
  const upm = font.unitsPerEm || 1000;

  const ascender = median(['b', 'd', 'h', 'k', 'l'].map((c) => glyphs.get(c)?.maxY ?? NaN)) ?? capHeight;
  const descender = median(['p', 'q', 'y'].map((c) => -(glyphs.get(c)?.minY ?? NaN))) ?? capHeight * 0.3;

  const lowercase = 'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => glyphs.get(c)?.advance ?? NaN);
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => glyphs.get(c)?.advance ?? NaN);
  const lowerWidth = mean(lowercase) ?? capHeight * 0.55;
  const upperWidth = mean(uppercase) ?? capHeight * 0.7;

  // Stem thickness: widest ink span through the middle of straight stems.
  const stems: number[] = [];
  const l = glyphs.get('l');
  if (l) {
    const spans = spansAtY(l, xHeight * 0.5);
    if (spans.length > 0) stems.push(Math.max(...spans.map(span)));
  }
  const I = glyphs.get('I');
  if (I) {
    const spans = spansAtY(I, capHeight * 0.5);
    if (spans.length > 0) stems.push(Math.max(...spans.map(span)));
  }
  const n = glyphs.get('n');
  if (n) {
    const spans = spansAtY(n, xHeight * 0.35);
    if (spans.length >= 2) stems.push(span(spans[0]!));
  }
  const H_spans = spansAtY(H, capHeight * 0.25);
  if (H_spans.length >= 2) stems.push(span(H_spans[0]!));
  const stem = median(stems) ?? capHeight * 0.12;

  // Contrast: horizontal strokes of "o" (top and bottom) against its vertical strokes (sides).
  let contrast = 0.2;
  {
    const cx = (o.minX + o.maxX) / 2;
    const cy = (o.minY + o.maxY) / 2;
    const vertical = spansAtX(o, cx);
    const horizontal = spansAtY(o, cy);
    if (vertical.length >= 2 && horizontal.length >= 2) {
      const thin = (span(vertical[0]!) + span(vertical[vertical.length - 1]!)) / 2;
      const thick = (span(horizontal[0]!) + span(horizontal[horizontal.length - 1]!)) / 2;
      if (thick > 0) contrast = clamp(1 - thin / thick, -0.5, 1);
    }
  }

  // Serifs: stems get much wider right above the baseline.
  const serifRatios: number[] = [];
  const widthAt = (outline: Outline, y: number) => {
    const spans = spansAtY(outline, y);
    return spans.length > 0 ? spans.reduce((total, s) => total + span(s), 0) : NaN;
  };
  const extentAt = (outline: Outline, y: number) => {
    const spans = spansAtY(outline, y);
    return spans.length > 0 ? spans[spans.length - 1]![1] - spans[0]![0] : NaN;
  };
  // Hairline serifs (Didone faces) are only a few units thick, so sample several heights.
  const widest = (measure: (y: number) => number, heights: number[]) =>
    Math.max(...heights.map((h) => measure(h)).filter((v) => Number.isFinite(v)), 0);
  if (I) {
    const mid = extentAt(I, capHeight * 0.5);
    const foot = widest((y) => extentAt(I, y), [0.006, 0.015, 0.03].map((f) => capHeight * f));
    const head = widest((y) => extentAt(I, y), [0.994, 0.985, 0.97].map((f) => capHeight * f));
    if (mid > 0) serifRatios.push(Math.max(foot, head) / mid);
  }
  if (l) {
    const mid = extentAt(l, xHeight * 0.5);
    const foot = widest((y) => extentAt(l, y), [0.008, 0.02, 0.04].map((f) => xHeight * f));
    if (mid > 0) serifRatios.push(foot / mid);
  }
  if (n) {
    const mid = widthAt(n, xHeight * 0.35);
    const foot = widest((y) => widthAt(n, y), [0.008, 0.02, 0.04].map((f) => xHeight * f));
    if (mid > 0) serifRatios.push(foot / mid);
  }
  const serifRatio = median(serifRatios) ?? 1;
  const serif = clamp((serifRatio - 1.05) / 1.6, 0, 1);

  // Shape of "o": area of the outer contour against its bounding box.
  let squareness = 0.785;
  {
    let outer: Point[] | null = null;
    let outerArea = 0;
    for (const contour of o.contours) {
      const area = Math.abs(polygonArea(contour));
      if (area > outerArea) {
        outerArea = area;
        outer = contour;
      }
    }
    if (outer) {
      const xs = outer.map((p) => p.x);
      const ys = outer.map((p) => p.y);
      const box = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
      if (box > 0) squareness = clamp(outerArea / box, 0.5, 1);
    }
  }
  const roundness = (o.maxX - o.minX) / Math.max(1, o.maxY - o.minY);

  // Complexity: outline length per glyph, on a log scale because distressed
  // and ornamented faces can run a hundred times longer than plain ones.
  const sample = 'aegnosHRQ'.split('').map((c) => glyphs.get(c)).filter((g): g is Outline => g !== null);
  const complexity = Math.log(median(sample.map((g) => perimeter(g) / capHeight)) ?? 5);

  // Story count of "a" and "g", read from a vertical line through the middle of each letter.
  const stories = (char: string, threshold: number) => {
    const glyph = glyphs.get(char);
    if (!glyph) return 0;
    const spans = spansAtX(glyph, glyph.minX + (glyph.maxX - glyph.minX) * 0.5);
    return spans.length >= threshold ? 1 : 0;
  };
  const doubleStoryA = stories('a', 3);
  const doubleStoryG = stories('g', 4);

  const advances = ['i', 'm', 'W', 'l', 'M', 'period'].map((c) => (c === 'period' ? glyphs.get('.')?.advance : glyphs.get(c)?.advance));
  const known = advances.filter((v): v is number => typeof v === 'number' && v > 0);
  const monospace = known.length >= 4 && Math.max(...known) - Math.min(...known) <= Math.max(2, upm * 0.002) ? 1 : 0;

  const slant = clamp(Math.abs(font.italicAngle || input.italicAngle || 0) / 20, 0, 1);

  const vector = [
    xHeight / capHeight,
    ascender / capHeight,
    descender / capHeight,
    capHeight / upm,
    lowerWidth / capHeight,
    upperWidth / capHeight,
    stem / capHeight,
    contrast,
    serif,
    squareness,
    roundness,
    complexity,
    doubleStoryA,
    doubleStoryG,
    monospace,
    slant,
  ];
  if (vector.some((v) => !Number.isFinite(v))) return null;
  return vector.map((v) => Math.round(v * 10000) / 10000);
}
