'use client';

import type { FontFamilyRecord } from '@/lib/shared/types';
import { libraryIdFor, libraryItemFrom, libraryStore, type LibraryItem } from '@/lib/client/data';
import { haptic } from '@/lib/client/device';
import { toast } from '@/components/ui/Toast';
import { useStore } from '@/lib/client/store';

export function useSavedIds(): Set<string> {
  const items = useStore(libraryStore);
  return new Set(items.map((item) => item.id));
}

function storageWarning() {
  if (!libraryStore.persisted()) {
    toast({ message: 'Your browser isn’t letting this site keep data, so saved fonts will be lost when you reload or close the tab.', tone: 'error', duration: 8000 });
    return true;
  }
  return false;
}

export function removeFromLibrary(item: LibraryItem) {
  libraryStore.set((list) => list.filter((entry) => entry.id !== item.id));
  haptic(6);
  toast({
    message: `Removed ${item.name}`,
    action: {
      label: 'Undo',
      onClick: () => libraryStore.set((list) => (list.some((entry) => entry.id === item.id) ? list : [item, ...list])),
    },
  });
}

export function toggleSaveFamily(family: FontFamilyRecord, page: { url: string; title?: string }) {
  const id = libraryIdFor(family, page.url);
  const existing = libraryStore.get().find((item) => item.id === id);
  if (existing) {
    removeFromLibrary(existing);
    return;
  }
  const item = libraryItemFrom(family, page);
  libraryStore.set((list) => [item, ...list.filter((entry) => entry.id !== id)]);
  haptic(10);
  if (storageWarning()) return;
  toast({
    message: `Saved ${family.name}`,
    tone: 'success',
    action: { label: 'Undo', onClick: () => libraryStore.set((list) => list.filter((entry) => entry.id !== id)) },
  });
}
