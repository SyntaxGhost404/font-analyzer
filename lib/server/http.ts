import { randomUUID } from 'node:crypto';
import type { ApiErrorPayload, ErrorCode } from '@/lib/shared/types';
import { makeError, statusForCode } from '@/lib/shared/errors';
import { FetchError } from '@/lib/server/net/safe-fetch';
import { checkRate, type LIMITS } from '@/lib/server/rate-limit';

export function requestIdFrom(request: Request): string {
  return request.headers.get('x-vercel-id')?.split('::').pop()?.slice(0, 24) ?? randomUUID().slice(0, 8);
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip') || 'local';
}

/** Turns any thrown value into an error payload a person can act on. */
export function toPayload(error: unknown, requestId: string): ApiErrorPayload {
  if (error instanceof FetchError) {
    return makeError(error.code, {
      host: error.host,
      status: error.status,
      detail: error.detail,
      retryAfter: error.retryAfter,
      requestId,
    });
  }
  const detail = error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : undefined;
  if (process.env.NODE_ENV !== 'test') console.error(`[${requestId}]`, error);
  return makeError('INTERNAL', { detail, requestId });
}

export function errorResponse(payload: ApiErrorPayload, init: { headers?: Record<string, string> } = {}): Response {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store', ...init.headers };
  if (payload.retryAfter) headers['Retry-After'] = String(payload.retryAfter);
  return Response.json({ error: payload }, { status: statusForCode(payload.code), headers });
}

export function fail(code: ErrorCode, requestId: string, extra: { detail?: string; host?: string } = {}): Response {
  return errorResponse(makeError(code, { ...extra, requestId }));
}

/** Returns a 429 response when the client is over its limit, otherwise null. */
export function rateLimited(bucket: keyof typeof LIMITS, request: Request, requestId: string): Response | null {
  const result = checkRate(bucket, clientKey(request));
  if (result.ok) return null;
  return errorResponse(makeError('RATE_LIMITED', { retryAfter: result.retryAfter, requestId }));
}

/** Reads a request body up to a size limit. */
export async function readBody(request: Request, maxBytes: number): Promise<Buffer> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new FetchError('TOO_LARGE', { detail: `Upload is ${declared} bytes, the limit is ${maxBytes}` });
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new FetchError('TOO_LARGE', { detail: `Upload passed the ${maxBytes} byte limit` });
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}
