'use client';

import { isLibraryItem, libraryStore, type LibraryItem } from './data';
import { downloadFile } from './device';

const APP_ID = 'analyze-any-font';

export function exportLibrary(): number {
  const items = libraryStore.get();
  const date = new Date().toISOString().slice(0, 10);
  downloadFile(`font-library-${date}.json`, JSON.stringify({ app: APP_ID, version: 2, exportedAt: new Date().toISOString(), items }, null, 2));
  return items.length;
}

export class ImportError extends Error {}

/** Merges an exported library into this one. Newer copies of the same font win. */
export async function importLibrary(file: File): Promise<{ added: number; updated: number }> {
  if (file.size > 5 * 1024 * 1024) throw new ImportError('That file is too large to be a library export.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new ImportError('That file isn’t valid JSON.');
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { items?: unknown })?.items;
  if (!Array.isArray(list)) throw new ImportError('That file isn’t a library export from this app.');
  const incoming = list.filter(isLibraryItem).map((item) => ({ ...item, note: typeof item.note === 'string' ? item.note : '' }));
  if (incoming.length === 0) throw new ImportError('No fonts found in that file.');

  let added = 0;
  let updated = 0;
  libraryStore.set((current) => {
    const byId = new Map<string, LibraryItem>(current.map((item) => [item.id, item]));
    for (const item of incoming) {
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
        added += 1;
      } else if ((item.updatedAt ?? 0) > (existing.updatedAt ?? 0)) {
        byId.set(item.id, item);
        updated += 1;
      }
    }
    return [...byId.values()].sort((a, b) => b.savedAt - a.savedAt);
  });
  return { added, updated };
}
