import type { NameQuality } from './types';

/** Removes quotes, escapes and extra spaces from a CSS family name. */
export function unquoteFamily(raw: string): string {
  let value = raw.trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  // Unescape simple CSS escapes such as "Open\ Sans".
  value = value.replace(/\\([0-9a-f]{1,6}\s?)/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex.trim(), 16)));
  value = value.replace(/\\(.)/g, '$1');
  return value.replace(/\s+/g, ' ').trim();
}

const NEXT_FONT = /^__(.+?)_(?:Fallback_)?[0-9a-f]{5,8}$/i;
const HASH_SUFFIX = /^(.+?)[-_ ](?:[0-9a-f]{6,}|[0-9a-z]{10,})$/i;
const OBFUSCATED_PATTERNS = [
  /^(?:wf|wfont|font|ff)[-_]?[0-9a-f]{5,}/i,
  /^[0-9a-f]{8,}$/i,
  /^[a-z]{0,2}\d{4,}$/i,
  /^f\d+$/i,
  /^font\d*$/i,
];

/**
 * Display name for a CSS family. Strips build hashes added by bundlers
 * (for example "__Inter_d65c78" or "Inter-280267e3536fdc11").
 */
export function cleanFamilyName(raw: string): string {
  let name = unquoteFamily(raw);
  const nextFont = name.match(NEXT_FONT);
  if (nextFont?.[1]) name = nextFont[1].replace(/_/g, ' ');
  const hash = name.match(HASH_SUFFIX);
  if (hash?.[1] && hash[1].length >= 2 && /[a-z]/i.test(hash[1]) && looksHashy(name.slice(hash[1].length + 1))) {
    name = hash[1];
  }
  // Adobe Fonts style ids, e.g. "proxima-nova" or "freight-text-pro".
  if (/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(name) && !/\d{3,}/.test(name)) {
    name = name.split('-').map(titleCase).join(' ');
  }
  if (/^[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+$/.test(name)) name = name.replace(/_/g, ' ');
  // "SourceCodePro" and "IBMPlexSans" read better with spaces.
  if (!/[\s-]/.test(name) && /[a-z][A-Z]|[A-Z]{2}[a-z]/.test(name)) {
    name = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  }
  // The variable version of a family is the same design.
  const withoutVariable = name.replace(/[\s_-]+(?:variable|var|vf)$/i, '');
  if (withoutVariable.length >= 2) name = withoutVariable;
  return name.replace(/\s+/g, ' ').trim() || unquoteFamily(raw);
}

/**
 * Comparison key for family names: case, spacing, punctuation and variable
 * suffixes are ignored, so "Inter Variable", "inter" and "Inter-VF" match.
 */
export function familyKey(name: string): string {
  const base = unquoteFamily(name)
    .toLowerCase()
    .replace(/[\s_-]*(?:variable|var|vf)$/i, '');
  return base.replace(/[^a-z0-9]+/g, '') || name.toLowerCase();
}

function looksHashy(value: string): boolean {
  if (/^[0-9a-f]{6,}$/i.test(value)) return true;
  // Random looking ids mix letters and digits with few vowels.
  if (value.length >= 10 && /\d/.test(value) && /[a-z]/i.test(value)) {
    const vowels = (value.match(/[aeiou]/gi) ?? []).length;
    return vowels / value.length < 0.25;
  }
  return false;
}

function titleCase(word: string): string {
  if (word.length <= 2 && /^[a-z]+$/.test(word)) return word.toUpperCase();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function nameQuality(raw: string): NameQuality {
  const name = unquoteFamily(raw);
  if (OBFUSCATED_PATTERNS.some((pattern) => pattern.test(name))) return 'obfuscated';
  const letters = name.replace(/[^a-z]/gi, '');
  if (letters.length < 2) return 'obfuscated';
  return 'clean';
}

/** Family name guessed from a font file name, e.g. "Inter-Bold.3f2a1c.woff2" gives "Inter". */
export function familyFromFileName(fileName: string): string {
  const base = decodeURIComponent(fileName.split('/').pop() ?? fileName).replace(/\.(woff2?|ttf|otf|eot|svg)$/i, '');
  const withoutHash = base.replace(/[.-][0-9a-f]{6,}$/i, '').replace(/[.-](?:s|p|subset)$/i, '');
  const withoutStyle = withoutHash.replace(
    /[-_ ](?:thin|hairline|extralight|ultralight|light|regular|book|normal|medium|semibold|demibold|bold|extrabold|ultrabold|black|heavy|italic|oblique|variable|vf|var|roman|latin|subset|webfont|web)+$/gi,
    '',
  );
  const name = withoutStyle.replace(/[-_]+/g, ' ').trim();
  return name || base;
}

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'font';
}

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'Extra Light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra Bold',
  900: 'Black',
  950: 'Extra Black',
};

export function weightName(weight: number): string {
  const rounded = Math.round(weight / 100) * 100;
  return WEIGHT_NAMES[weight] ?? WEIGHT_NAMES[rounded] ?? String(weight);
}

/** "Regular", "Bold Italic", "100 to 900" style labels. */
export function styleLabel(weightMin: number, weightMax: number, style: string): string {
  const italic = style === 'italic' ? 'Italic' : style === 'oblique' ? 'Oblique' : '';
  if (weightMin !== weightMax) {
    return `${weightMin} to ${weightMax}${italic ? ` ${italic}` : ''}`;
  }
  const name = weightName(weightMin);
  if (!italic) return name;
  return name === 'Regular' ? italic : `${name} ${italic}`;
}

export function googleFontsUrl(family: string): string {
  return `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, '+')}`;
}
