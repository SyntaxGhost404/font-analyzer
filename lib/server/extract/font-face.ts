import type { FontFormat, FontStyleKind } from '@/lib/shared/types';

export interface SrcEntry {
  kind: 'url' | 'local';
  value: string;
  format?: string;
  tech?: string[];
}

/** Splits a CSS value on a separator that is not inside quotes or parentheses. */
export function splitTopLevel(value: string, separator = ','): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i]!;
    if (quote) {
      current += char;
      if (char === '\\' && i + 1 < value.length) {
        current += value[i + 1];
        i += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === separator && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const URL_FN = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)\s]*))\s*\)/i;
const LOCAL_FN = /local\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)]*))\s*\)/i;
const FORMAT_FN = /format\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))[^)]*\)/i;
const TECH_FN = /tech\(([^)]*)\)/i;

export function parseSrc(value: string): SrcEntry[] {
  const entries: SrcEntry[] = [];
  for (const part of splitTopLevel(value)) {
    const url = part.match(URL_FN);
    if (url) {
      const raw = (url[1] ?? url[2] ?? url[3] ?? '').replace(/\\(.)/g, '$1').trim();
      if (!raw) continue;
      const format = part.match(FORMAT_FN);
      const tech = part.match(TECH_FN);
      entries.push({
        kind: 'url',
        value: raw,
        format: format ? (format[1] ?? format[2] ?? format[3] ?? '').toLowerCase() : undefined,
        tech: tech?.[1]
          ? tech[1]
              .split(',')
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean)
          : undefined,
      });
      continue;
    }
    const local = part.match(LOCAL_FN);
    if (local) {
      entries.push({ kind: 'local', value: (local[1] ?? local[2] ?? local[3] ?? '').trim() });
    }
  }
  return entries;
}

const MIME_FORMATS: Array<[RegExp, FontFormat]> = [
  [/woff2/, 'woff2'],
  [/woff/, 'woff'],
  [/(?:truetype|ttf|sfnt)/, 'truetype'],
  [/(?:opentype|otf)/, 'opentype'],
  [/collection/, 'collection'],
  [/(?:fontobject|eot)/, 'embedded-opentype'],
  [/svg/, 'svg'],
];

/** Detects the format of a source from its format() hint, data URL type or file extension. */
export function detectFormat(entry: Pick<SrcEntry, 'value' | 'format'>): FontFormat {
  const hint = entry.format?.replace(/-variations$/, '');
  if (hint) {
    if (hint === 'woff2') return 'woff2';
    if (hint === 'woff') return 'woff';
    if (hint === 'truetype') return 'truetype';
    if (hint === 'opentype') return 'opentype';
    if (hint === 'collection') return 'collection';
    if (hint === 'embedded-opentype') return 'embedded-opentype';
    if (hint === 'svg') return 'svg';
  }
  const value = entry.value;
  if (value.startsWith('data:')) {
    const mime = value.slice(5, value.indexOf(',') > 0 ? value.indexOf(',') : 60).toLowerCase();
    for (const [pattern, format] of MIME_FORMATS) if (pattern.test(mime)) return format;
    return 'unknown';
  }
  const path = value.split(/[?#]/)[0]!.toLowerCase();
  if (path.endsWith('.woff2')) return 'woff2';
  if (path.endsWith('.woff')) return 'woff';
  if (path.endsWith('.ttf')) return 'truetype';
  if (path.endsWith('.otf')) return 'opentype';
  if (path.endsWith('.ttc') || path.endsWith('.otc')) return 'collection';
  if (path.endsWith('.eot')) return 'embedded-opentype';
  if (path.endsWith('.svg')) return 'svg';
  return 'unknown';
}

const FORMAT_RANK: Record<FontFormat, number> = {
  woff2: 0,
  woff: 1,
  opentype: 2,
  truetype: 2,
  collection: 3,
  unknown: 4,
  'embedded-opentype': 9,
  svg: 9,
};

export function isUsableFormat(format: FontFormat): boolean {
  return FORMAT_RANK[format] < 9;
}

/** Picks the source a modern browser would load: the first supported entry, preferring compact formats. */
export function pickBestSource(entries: SrcEntry[]): { entry: SrcEntry; format: FontFormat } | null {
  let best: { entry: SrcEntry; format: FontFormat; rank: number; index: number } | null = null;
  entries.forEach((entry, index) => {
    if (entry.kind !== 'url') return;
    const format = detectFormat(entry);
    if (!isUsableFormat(format)) return;
    const rank = FORMAT_RANK[format];
    if (!best || rank < best.rank || (rank === best.rank && index < best.index)) {
      best = { entry, format, rank, index };
    }
  });
  if (!best) return null;
  const chosen = best as { entry: SrcEntry; format: FontFormat };
  return { entry: chosen.entry, format: chosen.format };
}

export function isVariableSource(entry: SrcEntry): boolean {
  if (entry.format?.endsWith('-variations')) return true;
  if (entry.tech?.includes('variations')) return true;
  return /(?:variable|[-_.]vf[-_.]|\[wght|wght\]|%5bwght)/i.test(entry.value.split('?')[0] ?? '');
}

const WEIGHT_KEYWORDS: Record<string, number> = { normal: 400, bold: 700, lighter: 300, bolder: 700 };

export function parseWeight(value: string | undefined): { min: number; max: number } {
  if (!value) return { min: 400, max: 400 };
  const tokens = value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const numbers = tokens
    .map((token) => (token in WEIGHT_KEYWORDS ? WEIGHT_KEYWORDS[token]! : Number.parseFloat(token)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 1000);
  if (numbers.length === 0) return { min: 400, max: 400 };
  if (numbers.length === 1) return { min: Math.round(numbers[0]!), max: Math.round(numbers[0]!) };
  const [a, b] = [numbers[0]!, numbers[1]!];
  return { min: Math.round(Math.min(a, b)), max: Math.round(Math.max(a, b)) };
}

export function parseStyle(value: string | undefined): FontStyleKind {
  if (!value) return 'normal';
  const v = value.trim().toLowerCase();
  if (v.startsWith('italic')) return 'italic';
  if (v.startsWith('oblique')) {
    const angles = [...v.matchAll(/(-?\d*\.?\d+)deg/g)].map((m) => Number.parseFloat(m[1]!));
    if (angles.length > 0 && angles.every((angle) => angle === 0)) return 'normal';
    return 'oblique';
  }
  return 'normal';
}

/** Parses a unicode-range descriptor into inclusive code point ranges. */
export function parseUnicodeRange(value: string | undefined): Array<[number, number]> | null {
  if (!value) return null;
  const ranges: Array<[number, number]> = [];
  for (const raw of value.split(',')) {
    const token = raw.trim().toUpperCase().replace(/^U\+/, '');
    if (!token) continue;
    if (token.includes('?')) {
      const start = Number.parseInt(token.replace(/\?/g, '0'), 16);
      const end = Number.parseInt(token.replace(/\?/g, 'F'), 16);
      if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([start, end]);
      continue;
    }
    const [a, b] = token.split('-');
    const start = Number.parseInt(a ?? '', 16);
    const end = b ? Number.parseInt(b, 16) : start;
    if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([Math.min(start, end), Math.max(start, end)]);
  }
  return ranges.length > 0 ? ranges : null;
}

export function rangeIncludes(ranges: Array<[number, number]> | null, codePoint: number): boolean {
  if (!ranges) return true;
  return ranges.some(([start, end]) => codePoint >= start && codePoint <= end);
}

/** True for faces that render basic Latin text, which previews rely on. */
export function coversBasicLatin(ranges: Array<[number, number]> | null): boolean {
  return rangeIncludes(ranges, 0x41) || rangeIncludes(ranges, 0x61);
}

/** True when the range only covers the Private Use Area, which icon fonts use. */
export function isPrivateUseOnly(ranges: Array<[number, number]> | null): boolean {
  if (!ranges) return false;
  return ranges.every(([start, end]) => start >= 0xe000 && end <= 0xf8ff);
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return 0;
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.length - comma - 1;
  return header.includes(';base64') ? Math.floor((payload * 3) / 4) : payload;
}
