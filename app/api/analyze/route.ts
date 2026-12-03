import { z } from 'zod';
import type { AnalyzeEvent } from '@/lib/shared/types';
import { normalizeInputUrl } from '@/lib/shared/url';
import { caches } from '@/lib/server/cache';
import { analyzeUrl } from '@/lib/server/extract/pipeline';
import { fail, rateLimited, requestIdFrom, toPayload } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const Body = z.object({
  url: z.string().min(1).max(4096),
  fresh: z.boolean().optional(),
});

/** Analyzes a page and streams progress as newline-delimited JSON events. */
export async function POST(request: Request) {
  const requestId = requestIdFrom(request);
  const limited = rateLimited('analyze', request, requestId);
  if (limited) return limited;

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await request.json());
  } catch {
    return fail('BAD_REQUEST', requestId, { detail: 'Expected JSON like {"url": "example.com"}' });
  }

  const normalized = normalizeInputUrl(body.url);
  if (!normalized.ok) return fail(normalized.code, requestId);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: AnalyzeEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };

      send({ type: 'start', url: normalized.url, requestId });
      try {
        const cached = body.fresh ? undefined : caches.analyses.get(normalized.url);
        const result =
          cached ??
          (await analyzeUrl(normalized.url, {
            signal: request.signal,
            onProgress: (update) => send({ type: 'progress', ...update }),
          }));
        if (!cached) caches.analyses.set(normalized.url, result);
        send({ type: 'progress', stage: 'done' });
        send({ type: 'result', result });
      } catch (error) {
        send({ type: 'error', error: toPayload(error, requestId) });
      } finally {
        open = false;
        try {
          controller.close();
        } catch {
          // The client already went away.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
      'X-Request-Id': requestId,
    },
  });
}
