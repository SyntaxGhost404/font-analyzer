import { UNICODE_BLOCKS as BLOCKS } from '@/lib/shared/unicode-blocks';
import type { Font } from 'fontkit';
import type { CoverageGroup, EmbeddingInfo, FeatureInfo, FontDetails } from '@/lib/shared/types';
import type { LoadedFont } from './load';

const FEATURE_NAMES: Record<string, string> = {
  aalt: 'All alternates',
  afrc: 'Vertical fractions',
  c2pc: 'Petite capitals from capitals',
  c2sc: 'Small capitals from capitals',
  calt: 'Contextual alternates',
  case: 'Case sensitive forms',
  ccmp: 'Glyph composition',
  clig: 'Contextual ligatures',
  cpsp: 'Capital spacing',
  cswh: 'Contextual swash',
  curs: 'Cursive positioning',
  dlig: 'Discretionary ligatures',
  dnom: 'Denominators',
  expt: 'Expert forms',
  falt: 'Final glyph on line alternates',
  fina: 'Terminal forms',
  frac: 'Fractions',
  fwid: 'Full widths',
  half: 'Half forms',
  hist: 'Historical forms',
  hlig: 'Historical ligatures',
  hwid: 'Half widths',
  init: 'Initial forms',
  isol: 'Isolated forms',
  ital: 'Italics',
  jalt: 'Justification alternates',
  kern: 'Kerning',
  liga: 'Standard ligatures',
  lnum: 'Lining figures',
  locl: 'Localized forms',
  mark: 'Mark positioning',
  medi: 'Medial forms',
  mgrk: 'Mathematical Greek',
  mkmk: 'Mark to mark positioning',
  nalt: 'Alternate annotation forms',
  numr: 'Numerators',
  onum: 'Oldstyle figures',
  opbd: 'Optical bounds',
  ordn: 'Ordinals',
  ornm: 'Ornaments',
  palt: 'Proportional alternate widths',
  pcap: 'Petite capitals',
  pnum: 'Proportional figures',
  pwid: 'Proportional widths',
  rand: 'Randomize',
  rclt: 'Required contextual alternates',
  rlig: 'Required ligatures',
  rvrn: 'Required variation alternates',
  salt: 'Stylistic alternates',
  sinf: 'Scientific inferiors',
  size: 'Optical size',
  smcp: 'Small capitals',
  smpl: 'Simplified forms',
  subs: 'Subscript',
  sups: 'Superscript',
  swsh: 'Swash',
  titl: 'Titling',
  tnum: 'Tabular figures',
  trad: 'Traditional forms',
  unic: 'Unicase',
  zero: 'Slashed zero',
};

// Features worth switching on and off in a preview. The rest are applied automatically.
const TOGGLEABLE = new Set([
  'liga',
  'dlig',
  'hlig',
  'clig',
  'calt',
  'salt',
  'swsh',
  'cswh',
  'titl',
  'smcp',
  'c2sc',
  'pcap',
  'c2pc',
  'unic',
  'case',
  'cpsp',
  'lnum',
  'onum',
  'pnum',
  'tnum',
  'frac',
  'afrc',
  'ordn',
  'sups',
  'subs',
  'sinf',
  'zero',
  'hist',
  'kern',
  'ornm',
  'rand',
]);

function featureName(tag: string, names: Record<number, string>): string {
  const ss = tag.match(/^ss(\d\d)$/);
  if (ss) return names[Number(ss[1])] ?? `Stylistic set ${Number(ss[1])}`;
  const cv = tag.match(/^cv(\d\d)$/);
  if (cv) return `Character variant ${Number(cv[1])}`;
  return FEATURE_NAMES[tag] ?? tag;
}

function pick(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return typeof value === 'string' ? value : undefined;
  const record = value as Record<string, unknown>;
  const text = record.en ?? record['en-US'] ?? Object.values(record).find((v) => typeof v === 'string');
  return typeof text === 'string' ? text.replace(/\u0000/g, '').trim() || undefined : undefined;
}

function longDateTime(value: unknown): string | undefined {
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const [high, low] = value as [number, number];
  const seconds = high * 2 ** 32 + (low >>> 0);
  // Seconds since 1904-01-01.
  const ms = (seconds - 2_082_844_800) * 1000;
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  if (!Number.isFinite(ms) || year < 1985 || year > new Date().getUTCFullYear() + 1) return undefined;
  return date.toISOString().slice(0, 10);
}

function coverage(codepoints: number[]): CoverageGroup[] {
  const groups: CoverageGroup[] = [];
  for (const block of BLOCKS) {
    let count = 0;
    for (const cp of codepoints) if (cp >= block.start && cp <= block.end) count += 1;
    if (count > 0) groups.push({ id: block.id, name: block.name, count, total: block.total });
  }
  return groups;
}

function ranges(codepoints: number[]): Array<[number, number]> {
  const sorted = [...new Set(codepoints)].filter((cp) => cp >= 0x20).sort((a, b) => a - b);
  const out: Array<[number, number]> = [];
  for (const cp of sorted) {
    const last = out[out.length - 1];
    if (last && cp === last[1] + 1) last[1] = cp;
    else out.push([cp, cp]);
  }
  return out;
}

function embedding(font: Font): EmbeddingInfo | undefined {
  const fsType = font['OS/2']?.fsType;
  if (!fsType) return undefined;
  const level: EmbeddingInfo['level'] = fsType.noEmbedding
    ? 'restricted'
    : fsType.viewOnly
      ? 'preview'
      : fsType.editable
        ? 'editable'
        : 'installable';
  return { level, noSubsetting: Boolean(fsType.noSubsetting), bitmapOnly: Boolean(fsType.bitmapOnly) };
}

const CONTAINERS: Record<string, string> = {
  WOFF2: 'WOFF2',
  WOFF: 'WOFF',
  TTF: 'OpenType',
  TTC: 'Font collection',
  DFont: 'Mac font suitcase',
};

export function inspectFont(font: Font, loaded: LoadedFont): FontDetails {
  const records = (font.name?.records ?? {}) as Record<string, unknown>;
  // Stylistic set names need GSUB feature parameters, which fontkit doesn't expose. Use generic names.
  const featureNames: Record<number, string> = {};

  const tables = font.directory?.tables ?? {};
  const outlines: FontDetails['file']['outlines'] = 'glyf' in tables ? 'TrueType' : 'CFF2' in tables ? 'CFF2' : 'CFF ' in tables ? 'CFF' : 'Unknown';
  const color = ['COLR', 'sbix', 'CBDT', 'SVG '].some((tag) => tag in tables);
  const characterSet = font.characterSet ?? [];
  const os2 = font['OS/2'];

  const axes = Object.entries(font.variationAxes ?? {}).map(([tag, axis]) => ({
    tag,
    name: axis.name || tag,
    min: axis.min,
    default: axis.default,
    max: axis.max,
  }));
  const instances = Object.entries(font.namedVariations ?? {})
    .slice(0, 64)
    .map(([name, coordinates]) => ({ name, coordinates }));

  const features: FeatureInfo[] = [...new Set(font.availableFeatures ?? [])]
    .sort()
    .map((tag) => ({ tag, name: featureName(tag, featureNames), toggleable: TOGGLEABLE.has(tag) || /^(?:ss\d\d|cv\d\d)$/.test(tag) }));

  const head = font.head;
  const italicAngle = font.italicAngle ?? font.post?.italicAngle ?? 0;
  const monospace = font.post?.isFixedPitch ? true : os2?.panose?.[3] === 9;

  return {
    names: {
      family: pick(records.preferredFamily) ?? pick(records.fontFamily) ?? font.familyName ?? undefined,
      subfamily: pick(records.preferredSubfamily) ?? pick(records.fontSubfamily) ?? font.subfamilyName ?? undefined,
      fullName: pick(records.fullName) ?? font.fullName ?? undefined,
      postscriptName: pick(records.postscriptName) ?? font.postscriptName ?? undefined,
      version: pick(records.version) ?? font.version ?? undefined,
      copyright: pick(records.copyright) ?? font.copyright ?? undefined,
      trademark: pick(records.trademark),
      manufacturer: pick(records.manufacturer),
      designer: pick(records.designer),
      description: pick(records.description),
      vendorUrl: pick(records.vendorURL),
      designerUrl: pick(records.designerURL),
      license: pick(records.license),
      licenseUrl: pick(records.licenseURL),
      sampleText: pick(records.sampleText),
    },
    file: {
      container: CONTAINERS[font.type] ?? font.type,
      outlines,
      bytes: loaded.bytes.length,
      color,
      created: longDateTime(head?.created),
      modified: longDateTime(head?.modified),
    },
    metrics: {
      unitsPerEm: font.unitsPerEm,
      ascender: font.ascent,
      descender: font.descent,
      lineGap: font.lineGap,
      capHeight: font.capHeight,
      xHeight: font.xHeight,
      italicAngle: Math.round(italicAngle * 100) / 100,
    },
    classification: {
      weightClass: os2?.usWeightClass,
      widthClass: os2?.usWidthClass,
      vendorId: os2?.vendorID?.replace(/\u0000/g, '').trim() || undefined,
      monospace: Boolean(monospace),
      italic: Boolean(os2?.fsSelection?.italic) || italicAngle !== 0,
    },
    embedding: embedding(font),
    axes,
    instances,
    features,
    glyphCount: font.numGlyphs,
    characterCount: characterSet.length,
    coverage: coverage(characterSet),
    codepoints: ranges(characterSet),
  };
}
