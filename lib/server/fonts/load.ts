import { createHash } from 'node:crypto';
import * as fontkit from 'fontkit';
import type { Font } from 'fontkit';
import { caches, dedupe } from '@/lib/server/cache';
import { errorForStatus, FetchError, safeFetch } from '@/lib/server/net/safe-fetch';

export type SfntFormat = 'woff2' | 'woff' | 'truetype' | 'opentype' | 'collection';

export interface LoadedFont {
  /** Cache key: the URL, or a hash of the bytes. */
  key: string;
  bytes: Buffer;
  format: SfntFormat;
}

export const MAX_FONT_BYTES = 12 * 1024 * 1024;

const CONTENT_TYPES: Record<SfntFormat, string> = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  truetype: 'font/ttf',
  opentype: 'font/otf',
  collection: 'font/collection',
};

export function contentTypeFor(format: SfntFormat): string {
  return CONTENT_TYPES[format];
}

/** Identifies a font container from its first bytes. */
export function sniffFormat(bytes: Uint8Array): SfntFormat | 'eot' | 'svg' | null {
  if (bytes.length < 12) return null;
  const tag = String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!);
  if (tag === 'wOF2') return 'woff2';
  if (tag === 'wOFF') return 'woff';
  if (tag === 'OTTO') return 'opentype';
  if (tag === 'true' || tag === 'typ1') return 'truetype';
  if (bytes[0] === 0x00 && bytes[1] === 0x01 && bytes[2] === 0x00 && bytes[3] === 0x00) return 'truetype';
  if (tag === 'ttcf') return 'collection';
  if (bytes.length > 36 && bytes[34] === 0x4c && bytes[35] === 0x50) return 'eot';
  const head = Buffer.from(bytes.subarray(0, 256)).toString('utf8').trimStart();
  if (head.startsWith('<?xml') || head.startsWith('<svg')) return 'svg';
  return null;
}

export function fontFromBytes(bytes: Buffer, key?: string): LoadedFont {
  if (bytes.length > MAX_FONT_BYTES) {
    throw new FetchError('TOO_LARGE', { detail: `${bytes.length} bytes exceeds the ${MAX_FONT_BYTES} byte limit for fonts` });
  }
  const format = sniffFormat(bytes);
  if (format === 'eot' || format === 'svg') {
    throw new FetchError('NOT_A_FONT', { detail: `${format.toUpperCase()} fonts are an old format this tool doesn't read` });
  }
  if (!format) throw new FetchError('NOT_A_FONT', { detail: `Unrecognized file signature ${bytes.subarray(0, 4).toString('hex')}` });
  return { key: key ?? `sha1:${createHash('sha1').update(bytes).digest('hex')}`, bytes, format };
}

export function decodeDataUrl(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || comma < 0) throw new FetchError('NOT_A_FONT', { detail: 'Malformed data URL' });
  const header = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  return header.includes(';base64') ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'binary');
}

/** Downloads a font file, validating that it really is a font. Cached and deduplicated. */
export async function fetchFont(url: string, referer?: string, signal?: AbortSignal): Promise<LoadedFont> {
  if (url.startsWith('data:')) return fontFromBytes(decodeDataUrl(url));
  const cached = caches.fonts.get(url);
  if (cached) return cached;
  return dedupe(`font:${url}`, async () => {
    const response = await safeFetch(url, {
      accept: 'font/woff2,font/woff,font/ttf,font/otf,application/font-woff2,application/font-woff,*/*;q=0.5',
      referer,
      maxBytes: MAX_FONT_BYTES,
      timeoutMs: 20_000,
      signal,
    });
    if (response.status < 200 || response.status >= 300) throw errorForStatus(response);
    const font = fontFromBytes(response.body, url);
    caches.fonts.set(url, font);
    return font;
  });
}

/** Parses a loaded font with fontkit. Collections open their first font. */
export function openFont(loaded: LoadedFont): Font {
  try {
    const parsed = fontkit.create(loaded.bytes);
    if ('fonts' in parsed) {
      const first = parsed.fonts[0];
      if (!first) throw new Error('Empty font collection');
      return first;
    }
    return parsed;
  } catch (error) {
    throw new FetchError('FONT_PARSE_FAILED', { detail: error instanceof Error ? error.message.slice(0, 200) : String(error) });
  }
}
