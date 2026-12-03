'use client';

import { useSyncExternalStore } from 'react';
import { DEFAULT_PREVIEW, settingsStore } from './data';
import { createMemoryStore, useStore } from './store';

/** Text typed into any preview. Empty means "use the default". */
export const previewTextStore = createMemoryStore('');
export const previewSizeStore = createMemoryStore(40);

/** The family open in the detail view, per analysis. */
export const selectionStore = createMemoryStore<{ analysisId: string; familyId: string } | null>(null);

export function useDefaultPreview(headline?: string): string {
  const settings = useStore(settingsStore);
  if (settings.previewText.trim()) return settings.previewText.trim();
  const clean = headline?.replace(/\s+/g, ' ').trim();
  if (clean && clean.length >= 8 && clean.length <= 90) return clean;
  return DEFAULT_PREVIEW;
}

export function usePreviewText(headline?: string): string {
  const typed = useStore(previewTextStore);
  const fallback = useDefaultPreview(headline);
  return typed.trim() ? typed : fallback;
}

// A clock that ticks only while something on screen needs it.
let now = 0;
const clockListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      for (const l of clockListeners) l();
    }, 1000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Current time in milliseconds, updated every second. Zero during server rendering. */
export function useNow(): number {
  return useSyncExternalStore(
    subscribeClock,
    () => now || Date.now(),
    () => 0,
  );
}
