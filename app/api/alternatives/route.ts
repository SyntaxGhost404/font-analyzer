import { z } from 'zod';
import { fetchFont, fontFromBytes } from '@/lib/server/fonts/load';
import { alternativesFor } from '@/lib/server/fonts/service';
import { errorResponse, fail, rateLimited, readBody, requestIdFrom, toPayload } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD = 4 * 1024 * 1024;

const httpUrl = z
  .string()
  .max(4096)
  .refine((value) => /^https?:\/\//i.test(value), 'Expected an http or https URL');

const Query = z.object({
  family: z.string().trim().min(1).max(200),
  u: httpUrl.optional(),
  r: httpUrl.optional(),
  icon: z.enum(['0', '1']).optional(),
});

/** Suggests free Google Fonts families that look like the given font. */
export async function GET(request: Request) {
  const requestId = requestIdFrom(request);
  const limited = rateLimited('alternatives', request, requestId);
  if (limited) return limited;

  const parsed = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return fail('BAD_REQUEST', requestId, { detail: 'Expected ?family=<name>&u=<font URL>' });
  const { family, u, r, icon } = parsed.data;

  try {
    const response = await alternativesFor({
      family,
      isIcon: icon === '1',
      cacheKey: u,
      load: u ? () => fetchFont(u, r, request.signal) : undefined,
    });
    return Response.json(response, { headers: { 'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' } });
  } catch (error) {
    return errorResponse(toPayload(error, requestId));
  }
}

/** Same as GET, for font bytes sent by the browser (embedded fonts and local files). */
export async function POST(request: Request) {
  const requestId = requestIdFrom(request);
  const limited = rateLimited('alternatives', request, requestId);
  if (limited) return limited;

  const params = new URL(request.url).searchParams;
  const family = params.get('family')?.trim().slice(0, 200) || 'Uploaded font';
  try {
    const bytes = await readBody(request, MAX_UPLOAD);
    if (bytes.length === 0) return fail('BAD_REQUEST', requestId, { detail: 'Send the font file as the request body' });
    const loaded = fontFromBytes(bytes);
    const response = await alternativesFor({
      family,
      isIcon: params.get('icon') === '1',
      cacheKey: loaded.key,
      load: async () => loaded,
    });
    return Response.json(response, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(toPayload(error, requestId));
  }
}
