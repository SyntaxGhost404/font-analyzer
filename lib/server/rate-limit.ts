// Sliding window limits per client. Kept in memory, so each server instance
// counts on its own. That is enough to stop one client from flooding the
// font proxy or the scanner; it is not a quota system.

interface Window {
  hits: number[];
}

const globalStore = globalThis as typeof globalThis & { __fontAnalyzerRate?: Map<string, Window> };
const store: Map<string, Window> = (globalStore.__fontAnalyzerRate ??= new Map());

export interface RateLimit {
  limit: number;
  windowMs: number;
}

export const LIMITS = {
  analyze: { limit: 20, windowMs: 60_000 },
  font: { limit: 600, windowMs: 60_000 },
  inspect: { limit: 90, windowMs: 60_000 },
  alternatives: { limit: 90, windowMs: 60_000 },
} satisfies Record<string, RateLimit>;

export interface RateResult {
  ok: boolean;
  remaining: number;
  retryAfter: number;
}

export function checkRate(bucket: keyof typeof LIMITS, client: string, now = Date.now()): RateResult {
  const { limit, windowMs } = LIMITS[bucket];
  const key = `${bucket}:${client}`;
  const window = store.get(key) ?? { hits: [] };
  window.hits = window.hits.filter((time) => now - time < windowMs);
  if (window.hits.length >= limit) {
    const retryAfter = Math.max(1, Math.ceil((window.hits[0]! + windowMs - now) / 1000));
    store.set(key, window);
    return { ok: false, remaining: 0, retryAfter };
  }
  window.hits.push(now);
  store.set(key, window);
  if (store.size > 20_000) prune(now);
  return { ok: true, remaining: limit - window.hits.length, retryAfter: 0 };
}

function prune(now: number) {
  for (const [key, window] of store) {
    if (window.hits.every((time) => now - time > 120_000)) store.delete(key);
  }
}
