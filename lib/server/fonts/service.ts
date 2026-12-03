import type { AlternativesResponse, FontDetails } from '@/lib/shared/types';
import { caches } from '@/lib/server/cache';
import { findAlternatives } from '@/lib/server/match';
import { FetchError } from '@/lib/server/net/safe-fetch';
import { extractFeatures } from './features';
import { inspectFont } from './inspect';
import { openFont, type LoadedFont } from './load';

export function detailsFor(loaded: LoadedFont): FontDetails {
  const cached = caches.details.get(loaded.key);
  if (cached) return cached;
  const details = inspectFont(openFont(loaded), loaded);
  caches.details.set(loaded.key, details);
  return details;
}

interface Measured {
  vector: number[] | null;
  familyName?: string;
}

export function measure(loaded: LoadedFont): Measured {
  const cached = caches.vectors.get(loaded.key);
  if (cached) return cached;
  const font = openFont(loaded);
  let vector: number[] | null = null;
  try {
    vector = extractFeatures(font);
  } catch {
    vector = null;
  }
  const result: Measured = { vector, familyName: font.familyName ?? undefined };
  caches.vectors.set(loaded.key, result);
  return result;
}

export interface AlternativesRequest {
  family: string;
  isIcon?: boolean;
  /** Loads the font file. Absent when only the name is known. */
  load?: () => Promise<LoadedFont>;
  cacheKey?: string;
}

export async function alternativesFor(request: AlternativesRequest): Promise<AlternativesResponse> {
  const key = `${request.family}|${request.cacheKey ?? ''}|${request.isIcon ? 1 : 0}`;
  const cached = caches.alternatives.get(key);
  if (cached) return cached;

  let measured: Measured | null = null;
  let loadError: FetchError | null = null;
  if (request.load) {
    try {
      measured = measure(await request.load());
    } catch (error) {
      if (error instanceof FetchError && error.code === 'ABORTED') throw error;
      loadError = error instanceof FetchError ? error : new FetchError('FONT_PARSE_FAILED', { detail: String(error) });
    }
  }

  const response = findAlternatives({
    family: request.family,
    aliases: measured?.familyName && measured.familyName !== request.family ? [measured.familyName] : [],
    vector: measured?.vector ?? null,
    isIcon: request.isIcon,
  });
  if (request.load && measured && !measured.vector && !request.isIcon && !response.note) {
    response.note = 'This font is missing basic Latin letters, so it couldn’t be measured.';
  }
  if (loadError && !response.note) response.note = 'The font file couldn’t be loaded, so suggestions are based on its name.';
  // Don't cache answers that came from a failed download; the next try may work.
  if (!loadError) caches.alternatives.set(key, response);
  return response;
}
