'use client';

import type {
  AlternativesResponse,
  AnalysisResult,
  AnalyzeEvent,
  ApiErrorPayload,
  FontDetails,
  FontFormat,
  FontStyleKind,
} from '@/lib/shared/types';
import { describeError } from '@/lib/shared/errors';

export class ApiError extends Error {
  payload: ApiErrorPayload;
  constructor(payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiError';
    this.payload = payload;
  }
}

export interface FaceRef {
  id?: string;
  src: string;
  referer: string;
  format: FontFormat;
  weightMin: number;
  weightMax: number;
  style: FontStyleKind;
}

function clientError(code: ApiErrorPayload['code'], detail?: string): ApiError {
  const { message, hint } = describeError(code);
  return new ApiError({ code, message, hint, detail });
}

/** Turns a failed fetch into an error a person can act on. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DOMException && error.name === 'AbortError') return clientError('ABORTED');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return clientError('OFFLINE');
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return new ApiError({
    code: 'CONNECTION_FAILED',
    message: 'Couldn’t reach Analyze Any Font.',
    hint: 'Check your connection, then try again.',
    detail,
  });
}

async function errorFromResponse(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { error?: ApiErrorPayload };
    if (body?.error?.code) return new ApiError(body.error);
  } catch {
    // Not JSON. Fall through to a generic message.
  }
  const code = response.status === 429 ? 'RATE_LIMITED' : response.status >= 500 ? 'INTERNAL' : 'BAD_REQUEST';
  return clientError(code, `HTTP ${response.status}`);
}

export async function getJSON<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.ok) throw await errorFromResponse(response);
  return (await response.json()) as T;
}

async function postBytes<T>(url: string, bytes: ArrayBuffer | Blob, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/octet-stream' }, signal });
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.ok) throw await errorFromResponse(response);
  return (await response.json()) as T;
}

export interface AnalyzeHandlers {
  onEvent?: (event: AnalyzeEvent) => void;
  signal?: AbortSignal;
  fresh?: boolean;
}

/** Runs an analysis and reports streamed progress. Resolves with the result. */
export async function analyze(url: string, handlers: AnalyzeHandlers = {}): Promise<AnalysisResult> {
  let response: Response;
  try {
    response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, fresh: handlers.fresh }),
      signal: handlers.signal,
    });
  } catch (error) {
    throw toApiError(error);
  }
  if (!response.ok || !response.body) throw await errorFromResponse(response);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: AnalysisResult | null = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line) continue;
        const event = JSON.parse(line) as AnalyzeEvent;
        handlers.onEvent?.(event);
        if (event.type === 'error') throw new ApiError(event.error);
        if (event.type === 'result') result = event.result;
      }
    }
  } catch (error) {
    throw toApiError(error);
  }
  if (!result) {
    throw new ApiError({
      code: 'CONNECTION_FAILED',
      message: 'The connection closed before the scan finished.',
      hint: 'Try again.',
    });
  }
  return result;
}

export function fontUrl(face: Pick<FaceRef, 'src' | 'referer'>): string {
  if (face.src.startsWith('data:')) return face.src;
  return `/api/font?u=${encodeURIComponent(face.src)}&r=${encodeURIComponent(face.referer)}`;
}

/** Decodes a data URL without fetch, which the content security policy doesn't allow for data URLs. */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const comma = dataUrl.indexOf(',');
  const meta = dataUrl.slice(5, comma);
  const payload = dataUrl.slice(comma + 1);
  const type = meta.split(';')[0] || 'application/octet-stream';
  if (/;base64$/i.test(meta)) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  return new Blob([decodeURIComponent(payload)], { type });
}

export async function inspectFace(face: Pick<FaceRef, 'src' | 'referer'>, signal?: AbortSignal): Promise<FontDetails> {
  if (face.src.startsWith('data:')) return postBytes('/api/inspect', await dataUrlToBlob(face.src), signal);
  return getJSON(`/api/inspect?u=${encodeURIComponent(face.src)}&r=${encodeURIComponent(face.referer)}`, signal);
}

export async function inspectFile(file: Blob, signal?: AbortSignal): Promise<FontDetails> {
  return postBytes('/api/inspect', file, signal);
}

export async function getAlternatives(
  family: string,
  face: Pick<FaceRef, 'src' | 'referer'> | undefined,
  options: { isIcon?: boolean; signal?: AbortSignal } = {},
): Promise<AlternativesResponse> {
  const icon = options.isIcon ? '&icon=1' : '';
  if (face?.src.startsWith('data:')) {
    return postBytes(`/api/alternatives?family=${encodeURIComponent(family)}${icon}`, await dataUrlToBlob(face.src), options.signal);
  }
  const source = face ? `&u=${encodeURIComponent(face.src)}&r=${encodeURIComponent(face.referer)}` : '';
  return getJSON(`/api/alternatives?family=${encodeURIComponent(family)}${source}${icon}`, options.signal);
}

export async function alternativesForFile(file: Blob, family: string, signal?: AbortSignal): Promise<AlternativesResponse> {
  return postBytes(`/api/alternatives?family=${encodeURIComponent(family)}`, file, signal);
}
