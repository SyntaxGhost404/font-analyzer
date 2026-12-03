import { LRUCache } from 'lru-cache';
import type { AlternativesResponse, AnalysisResult, FontDetails } from '@/lib/shared/types';
import type { LoadedFont } from '@/lib/server/fonts/load';

// Caches live on globalThis so development reloads don't drop them.
interface Caches {
  fonts: LRUCache<string, LoadedFont>;
  analyses: LRUCache<string, AnalysisResult>;
  details: LRUCache<string, FontDetails>;
  vectors: LRUCache<string, { vector: number[] | null }>;
  alternatives: LRUCache<string, AlternativesResponse>;
  pending: Map<string, Promise<unknown>>;
}

const globalCaches = globalThis as typeof globalThis & { __fontAnalyzerCaches?: Caches };

export const caches: Caches = (globalCaches.__fontAnalyzerCaches ??= {
  fonts: new LRUCache<string, LoadedFont>({
    maxSize: 96 * 1024 * 1024,
    sizeCalculation: (font) => Math.max(1, font.bytes.length),
    ttl: 30 * 60_000,
  }),
  analyses: new LRUCache<string, AnalysisResult>({
    maxSize: 48 * 1024 * 1024,
    // lru-cache needs a positive integer. JSON length is a fair estimate of the memory held.
    sizeCalculation: (result) => Math.max(1, Math.ceil(JSON.stringify(result).length)),
    ttl: 10 * 60_000,
  }),
  details: new LRUCache<string, FontDetails>({ max: 400, ttl: 60 * 60_000 }),
  vectors: new LRUCache<string, { vector: number[] | null }>({ max: 2000, ttl: 6 * 60 * 60_000 }),
  alternatives: new LRUCache<string, AlternativesResponse>({ max: 1000, ttl: 60 * 60_000 }),
  pending: new Map(),
});

/** Runs work once per key at a time; concurrent callers share the same promise. */
export function dedupe<T>(key: string, work: () => Promise<T>): Promise<T> {
  const existing = caches.pending.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = work().finally(() => caches.pending.delete(key));
  caches.pending.set(key, promise);
  return promise;
}
