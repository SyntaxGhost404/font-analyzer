import { describe, expect, it } from 'vitest';
import { caches } from '@/lib/server/cache';
import type { AnalysisResult } from '@/lib/shared/types';

describe('server caches', () => {
  it('stores an analysis result with an odd byte count', () => {
    const result: AnalysisResult = {
      id: 'test',
      url: 'https://example.com/',
      page: { url: 'https://example.com/', finalUrl: 'https://example.com/', kind: 'html' },
      families: [],
      systemFamilies: [],
      stats: { stylesheets: 1, stylesheetsFailed: 0, faces: 0, families: 0, bytes: 12_345 },
      warnings: [],
      analyzedAt: 0,
      durationMs: 10,
    };
    expect(() => caches.analyses.set('https://example.com/', result)).not.toThrow();
    expect(caches.analyses.get('https://example.com/')?.id).toBe('test');
  });
});
