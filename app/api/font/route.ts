import { z } from 'zod';
import { contentTypeFor, fetchFont } from '@/lib/server/fonts/load';
import { errorResponse, fail, rateLimited, requestIdFrom, toPayload } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const httpUrl = z
  .string()
  .max(4096)
  .refine((value) => /^https?:\/\//i.test(value), 'Expected an http or https URL');

const Query = z.object({ u: httpUrl, r: httpUrl.optional() });

/**
 * Serves a font file found on a website so this app can preview it.
 * Browsers block most cross-site font requests, so previews go through here.
 * Only real font files pass; anything else is refused.
 */
export async function GET(request: Request) {
  const requestId = requestIdFrom(request);
  const limited = rateLimited('font', request, requestId);
  if (limited) return limited;

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = Query.safeParse(params);
  if (!parsed.success) return fail('BAD_REQUEST', requestId, { detail: 'Expected ?u=<font URL>&r=<page URL>' });

  try {
    const font = await fetchFont(parsed.data.u, parsed.data.r, request.signal);
    return new Response(new Uint8Array(font.bytes), {
      headers: {
        'Content-Type': contentTypeFor(font.format),
        'Content-Length': String(font.bytes.length),
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(toPayload(error, requestId));
  }
}
