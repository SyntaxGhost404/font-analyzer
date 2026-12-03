'use client';

import type { FontFamilyRecord, FontFormat, FontStyleKind, ProviderInfo } from '@/lib/shared/types';
import { createPersistentStore, storage } from './store';

// Settings
export type ThemeSetting = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemeSetting;
  previewText: string;
  haptics: boolean;
}

export const DEFAULT_PREVIEW = 'The quick brown fox jumps over the lazy dog';

export const settingsStore = createPersistentStore<Settings>('settings-v2', { theme: 'system', previewText: '', haptics: true }, () => {
  const saved = storage.read<Partial<Settings>>('settings-v2', {});
  // The theme key is shared with the script in the document head that applies it before the first paint.
  const theme = storage.readRaw('theme');
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    previewText: typeof saved.previewText === 'string' ? saved.previewText : '',
    haptics: saved.haptics !== false,
  };
});

export function setTheme(theme: ThemeSetting) {
  settingsStore.set((s) => ({ ...s, theme }));
  storage.writeRaw('theme', theme);
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
}

// Recents
export interface RecentEntry {
  url: string;
  host: string;
  title?: string;
  families: number;
  at: number;
}

export const recentsStore = createPersistentStore<RecentEntry[]>('recents-v2', []);

export function addRecent(entry: RecentEntry) {
  recentsStore.set((list) => [entry, ...list.filter((item) => item.url !== entry.url)].slice(0, 8));
}

// Library
export interface LibraryFace {
  src: string;
  referer: string;
  format: FontFormat;
  weightMin: number;
  weightMax: number;
  style: FontStyleKind;
}

export interface LibraryItem {
  id: string;
  name: string;
  provider: ProviderInfo;
  face?: LibraryFace;
  googleFont?: { family: string; category: string };
  source?: { url: string; title?: string };
  styles: number;
  isVariable: boolean;
  kind: 'text' | 'icon';
  note: string;
  savedAt: number;
  updatedAt: number;
}

const MAX_EMBEDDED_IN_LIBRARY = 200_000;

interface LegacySavedFont {
  name?: string;
  family?: string;
  format?: string;
  url?: string;
  weight?: string;
  style?: string;
  referer?: string;
  notes?: string;
  savedAt?: number;
}

const LEGACY_FORMATS: Record<string, FontFormat> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', truetype: 'truetype', otf: 'opentype', opentype: 'opentype' };

function hostOf(url: string | undefined): string {
  try {
    return url ? new URL(url).host.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

/** Converts fonts saved by the previous version of the app. */
function migrateLegacy(): LibraryItem[] {
  const legacy = storage.read<LegacySavedFont[] | null>('saved-fonts', null);
  if (!Array.isArray(legacy)) return [];
  const items: LibraryItem[] = [];
  for (const old of legacy) {
    if (!old?.url) continue;
    const name = old.family || old.name || 'Untitled font';
    const host = hostOf(old.url);
    const weight = Number.parseInt(old.weight ?? '', 10);
    items.push({
      id: `legacy-${simpleHash(old.url)}`,
      name,
      provider: { id: 'other', label: host || 'Unknown', licenseNote: 'License unknown.', openLicense: false },
      face: {
        src: old.url,
        referer: old.referer || old.url,
        format: LEGACY_FORMATS[(old.format ?? '').toLowerCase()] ?? 'unknown',
        weightMin: Number.isFinite(weight) ? weight : 400,
        weightMax: Number.isFinite(weight) ? weight : 400,
        style: old.style === 'italic' ? 'italic' : 'normal',
      },
      source: old.referer ? { url: old.referer } : undefined,
      styles: 1,
      isVariable: false,
      kind: 'text',
      note: old.notes ?? '',
      savedAt: old.savedAt ?? Date.now(),
      updatedAt: old.savedAt ?? Date.now(),
    });
  }
  return items;
}

export function simpleHash(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

export const libraryStore = createPersistentStore<LibraryItem[]>('library-v2', [], () => {
  const current = storage.read<LibraryItem[] | null>('library-v2', null);
  if (Array.isArray(current)) return current;
  const migrated = migrateLegacy();
  if (migrated.length > 0) storage.write('library-v2', migrated);
  return migrated;
});

export function libraryIdFor(family: Pick<FontFamilyRecord, 'name'>, pageUrl: string): string {
  return `${simpleHash(family.name.toLowerCase())}-${simpleHash(hostOf(pageUrl))}`;
}

export function libraryItemFrom(family: FontFamilyRecord, page: { url: string; title?: string }): LibraryItem {
  const style = family.styles.find((s) => s.style === 'normal' && s.weightMin <= 400 && s.weightMax >= 400) ?? family.styles[0];
  const face = family.faces.find((f) => f.id === style?.primaryFaceId) ?? family.faces[0];
  const keepFace = face && (!face.src.startsWith('data:') || (face.embeddedBytes ?? Infinity) <= MAX_EMBEDDED_IN_LIBRARY);
  const now = Date.now();
  return {
    id: libraryIdFor(family, page.url),
    name: family.name,
    provider: family.provider,
    face: keepFace
      ? { src: face.src, referer: face.referer, format: face.format, weightMin: face.weightMin, weightMax: face.weightMax, style: face.style }
      : undefined,
    googleFont: family.googleFont,
    source: { url: page.url, title: page.title },
    styles: family.styles.length,
    isVariable: family.isVariable,
    kind: family.kind,
    note: '',
    savedAt: now,
    updatedAt: now,
  };
}

export function isLibraryItem(value: unknown): value is LibraryItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<LibraryItem>;
  return typeof item.id === 'string' && typeof item.name === 'string' && typeof item.savedAt === 'number' && !!item.provider;
}
