import { z } from 'zod';
import { fetchFont, fontFromBytes } from '@/lib/server/fonts/load';
import { detailsFor } from '@/lib/server/fonts/service';
import { errorResponse, fail, rateLimited, readBody, requestIdFrom, toPayload } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD = 4 * 1024 * 1024;

const httpUrl = z
  .string()
  .max(4096)
  .refine((value) => /^https?:\/\//i.test(value), 'Expected an http or https URL');

const Query = z.object({ u: httpUrl, r: httpUrl.optional() });

/** Reads a font file's metadata, features, axes and character coverage. */
export async function GET(request: Request) {
  const requestId = requestIdFrom(request);
  const limited = rateLimited('inspect', request, requestId);
  if (limited) return limited;

  const parsed = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return fail('BAD_REQUEST', requestId, { detail: 'Expected ?u=<font URL>&r=<page URL>' });

  try {
    const loaded = await fetchFont(parsed.data.u, parsed.data.r, request.signal);
    return Response.json(detailsFor(loaded), {
      headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' },
    });
  } catch (error) {
    return errorResponse(toPayload(error, requestId));
  }
}

/** Same as GET, for font bytes sent by the browser (embedded fonts and local files). */
export async function POST(request: Request) {
  const requestId = requestIdFrom(request);
  const limited = rateLimited('inspect', request, requestId);
  if (limited) return limited;

  try {
    const bytes = await readBody(request, MAX_UPLOAD);
    if (bytes.length === 0) return fail('BAD_REQUEST', requestId, { detail: 'Send the font file as the request body' });
    return Response.json(detailsFor(fontFromBytes(bytes)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(toPayload(error, requestId));
  }
}
