import type { FontFamilyRecord, FontFormat, StyleGroup, UsageRole } from '@/lib/shared/types';

export const WEIGHT_NAMES: Record<number, string> = {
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

export function styleLabel(style: Pick<StyleGroup, 'weightMin' | 'weightMax' | 'style'>): string {
  const italic = style.style === 'italic' ? 'Italic' : style.style === 'oblique' ? 'Oblique' : '';
  if (style.weightMin !== style.weightMax) {
    return `Variable ${style.weightMin} to ${style.weightMax}${italic ? `, ${italic.toLowerCase()}` : ''}`;
  }
  const weight = weightName(style.weightMin);
  if (!italic) return weight;
  return weight === 'Regular' ? italic : `${weight} ${italic}`;
}

export function shortStyleLabel(style: Pick<StyleGroup, 'weightMin' | 'weightMax' | 'style'>): string {
  const italic = style.style !== 'normal' ? ' italic' : '';
  if (style.weightMin !== style.weightMax) return `${style.weightMin} to ${style.weightMax}${italic}`;
  return `${style.weightMin}${italic}`;
}

export const ROLE_LABELS: Record<UsageRole, string> = {
  body: 'Body text',
  headings: 'Headings',
  ui: 'Interface',
  code: 'Code',
};

export const FORMAT_LABELS: Record<FontFormat, string> = {
  woff2: 'WOFF2',
  woff: 'WOFF',
  truetype: 'TrueType',
  opentype: 'OpenType',
  collection: 'Font collection',
  'embedded-opentype': 'EOT',
  svg: 'SVG font',
  unknown: 'Unknown',
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function formatDate(iso: string | number | undefined): string | undefined {
  if (iso === undefined) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function timeAgo(timestamp: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? 'Yesterday' : `${days} days ago`;
  return formatDate(timestamp) ?? '';
}

/** A CSS font-family value with a sensible generic fallback. */
export function cssFamilyValue(family: Pick<FontFamilyRecord, 'cssNames' | 'name' | 'googleFont'>, fallback?: string): string {
  const name = family.cssNames[0] ?? family.name;
  const quoted = /^[a-z][a-z0-9-]*$/i.test(name) && !/^(serif|sans-serif|monospace|cursive|fantasy|system-ui|inherit|initial)$/i.test(name) ? name : `"${name.replace(/"/g, '\\"')}"`;
  return `${quoted}, ${fallback ?? genericFor(family.googleFont?.category)}`;
}

export function genericFor(category: string | undefined): string {
  switch (category) {
    case 'serif':
      return 'serif';
    case 'monospace':
      return 'monospace';
    case 'handwriting':
      return 'cursive';
    default:
      return 'sans-serif';
  }
}

export const CATEGORY_LABELS: Record<string, string> = {
  'sans-serif': 'Sans serif',
  serif: 'Serif',
  display: 'Display',
  handwriting: 'Handwriting',
  monospace: 'Monospace',
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category.charAt(0).toUpperCase() + category.slice(1);
}

export function codepointLabel(codepoint: number): string {
  return `U+${codepoint.toString(16).toUpperCase().padStart(4, '0')}`;
}
