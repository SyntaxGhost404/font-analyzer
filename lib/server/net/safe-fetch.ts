import dns from 'node:dns';
import type { LookupAddress } from 'node:dns';
import { Agent, fetch as undiciFetch } from 'undici';
import type { ErrorCode } from '@/lib/shared/types';
import { checkAddress, isAllowedPort, isBlockedHostname, isIpLiteral } from './ip-policy';

export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

export class FetchError extends Error {
  code: ErrorCode;
  status?: number;
  host?: string;
  detail?: string;
  retryAfter?: number;

  constructor(code: ErrorCode, init: { message?: string; status?: number; host?: string; detail?: string; retryAfter?: number } = {}) {
    super(init.message ?? code);
    this.name = 'FetchError';
    this.code = code;
    this.status = init.status;
    this.host = init.host;
    this.detail = init.detail;
    this.retryAfter = init.retryAfter;
  }
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address?: string | LookupAddress[], family?: number) => void;

/**
 * DNS lookup used for every outbound connection. It validates the resolved
 * addresses at connect time, so a host cannot pass a check and then
 * rebind to a private address for the actual connection.
 */
export function guardedLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: LookupCallback,
  resolver: typeof dns.lookup = dns.lookup,
): void {
  resolver(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
    if (err) {
      callback(err);
      return;
    }
    const list = (Array.isArray(addresses) ? addresses : [{ address: addresses as unknown as string, family: 4 }]) as LookupAddress[];
    if (list.length === 0) {
      const empty: NodeJS.ErrnoException = new Error(`No addresses for ${hostname}`);
      empty.code = 'ENOTFOUND';
      callback(empty);
      return;
    }
    const refused = list.find((entry) => !checkAddress(entry.address).allowed);
    if (refused) {
      const blocked: NodeJS.ErrnoException = new Error(`Refused ${hostname} resolving to ${refused.address} (${checkAddress(refused.address).range})`);
      blocked.code = 'EBLOCKED';
      callback(blocked);
      return;
    }
    if (options.all) callback(null, list);
    else callback(null, list[0]!.address, list[0]!.family);
  });
}

const agent = new Agent({
  connect: {
    lookup: guardedLookup as unknown as never,
    timeout: 10_000,
  },
  headersTimeout: 15_000,
  bodyTimeout: 20_000,
  keepAliveTimeout: 8_000,
  connections: 48,
});

export interface SafeFetchOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: string;
  referer?: string;
  /** Lets local development reach private addresses. Never enable in production. */
  allowPrivate?: boolean;
}

export interface SafeFetchResult {
  url: string;
  status: number;
  headers: Headers;
  contentType: string;
  body: Buffer;
  redirects: number;
}

export function allowPrivateNetworks(): boolean {
  return process.env.ALLOW_PRIVATE_NETWORKS === 'true' && process.env.NODE_ENV !== 'production';
}

/** Validates a URL before any connection is attempted. */
export function assertFetchableUrl(raw: string, allowPrivate = allowPrivateNetworks()): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError('INVALID_URL', { detail: `Could not parse ${raw.slice(0, 200)}` });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FetchError('UNSUPPORTED_SCHEME', { detail: url.protocol });
  }
  if (url.username || url.password) throw new FetchError('INVALID_URL', { detail: 'URLs with credentials are not allowed' });
  const host = url.hostname;
  if (!allowPrivate) {
    if (!isAllowedPort(url.port)) {
      throw new FetchError('BLOCKED_ADDRESS', { host: url.host, detail: `Port ${url.port} is not allowed` });
    }
    if (isIpLiteral(host)) {
      const verdict = checkAddress(host);
      if (!verdict.allowed) throw new FetchError('BLOCKED_ADDRESS', { host: url.host, detail: `${host} is ${verdict.range}` });
    } else if (isBlockedHostname(host)) {
      throw new FetchError('BLOCKED_ADDRESS', { host: url.host, detail: `${host} is a local or internal name` });
    }
  }
  return url;
}

const localAgent = new Agent({ headersTimeout: 15_000, bodyTimeout: 20_000 });

/**
 * Fetches a public URL with SSRF protection, manual redirect validation,
 * timeouts and a hard size cap on the decoded body.
 */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const allowPrivate = options.allowPrivate ?? allowPrivateNetworks();
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  let current = assertFetchableUrl(rawUrl, allowPrivate);
  let redirects = 0;

  for (;;) {
    let response: Awaited<ReturnType<typeof undiciFetch>>;
    try {
      const headers: Record<string, string> = {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: options.accept ?? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      };
      if (options.referer) {
        headers.Referer = options.referer;
        try {
          headers.Origin = new URL(options.referer).origin;
        } catch {
          // Referer was not a URL; send it without an Origin.
        }
      }
      response = await undiciFetch(current.href, {
        dispatcher: allowPrivate ? localAgent : agent,
        redirect: 'manual',
        signal,
        headers,
      });
    } catch (error) {
      throw toFetchError(error, current, options.signal, timeout);
    }

    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      await response.body?.cancel().catch(() => undefined);
      redirects += 1;
      if (redirects > maxRedirects) {
        throw new FetchError('TOO_MANY_REDIRECTS', { host: current.host, detail: `More than ${maxRedirects} redirects` });
      }
      const next = new URL(response.headers.get('location')!, current);
      current = assertFetchableUrl(next.href, allowPrivate);
      continue;
    }

    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new FetchError('TOO_LARGE', { host: current.host, detail: `${contentLength} bytes exceeds the ${maxBytes} byte limit` });
    }

    let body: Buffer;
    try {
      body = await readLimited(response.body as unknown as ReadableStream<Uint8Array> | null, maxBytes, current.host);
    } catch (error) {
      if (error instanceof FetchError) throw error;
      throw toFetchError(error, current, options.signal, timeout);
    }

    return {
      url: current.href,
      status: response.status,
      headers: response.headers as unknown as Headers,
      contentType: (response.headers.get('content-type') ?? '').toLowerCase(),
      body,
      redirects,
    };
  }
}

async function readLimited(stream: ReadableStream<Uint8Array> | null, maxBytes: number, host: string): Promise<Buffer> {
  if (!stream) return Buffer.alloc(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new FetchError('TOO_LARGE', { host, detail: `Response passed the ${maxBytes} byte limit` });
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}

function causeCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

function causeMessage(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    const message = (current as { message?: unknown }).message;
    if (typeof message === 'string' && message && !parts.includes(message)) parts.push(message);
    current = (current as { cause?: unknown }).cause;
  }
  return parts.join(': ');
}

export function toFetchError(error: unknown, url: URL, userSignal?: AbortSignal, timeout?: AbortSignal): FetchError {
  if (error instanceof FetchError) return error;
  const host = url.host;
  if (userSignal?.aborted) return new FetchError('ABORTED', { host });
  const code = causeCode(error);
  const detail = [code, causeMessage(error)].filter(Boolean).join(' ').slice(0, 300) || undefined;
  if (timeout?.aborted || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT' || code === 'ETIMEDOUT' || (error as Error)?.name === 'TimeoutError') {
    return new FetchError('TIMEOUT', { host, detail });
  }
  if (code === 'EBLOCKED') return new FetchError('BLOCKED_ADDRESS', { host, detail });
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EAI_NONAME' || code === 'ENODATA') {
    return new FetchError('DNS_FAILED', { host, detail });
  }
  if (code && (/^CERT_|^ERR_TLS|^ERR_SSL|SELF_SIGNED|UNABLE_TO_VERIFY|DEPTH_ZERO/.test(code))) {
    return new FetchError('TLS_FAILED', { host, detail });
  }
  if (code && ['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CLOSED', 'EPROTO'].includes(code)) {
    return new FetchError('CONNECTION_FAILED', { host, detail });
  }
  return new FetchError('CONNECTION_FAILED', { host, detail });
}

/** Maps a non-2xx response to the most helpful error. */
export function errorForStatus(result: Pick<SafeFetchResult, 'status' | 'headers' | 'body' | 'url'>): FetchError {
  const host = new URL(result.url).host;
  const status = result.status;
  const server = result.headers.get('server') ?? undefined;
  const detail = `HTTP ${status}${server ? ` from ${server}` : ''}`;
  if (status === 429) {
    const retry = Number(result.headers.get('retry-after'));
    return new FetchError('BLOCKED_BY_SITE', { host, status, detail, retryAfter: Number.isFinite(retry) ? retry : undefined });
  }
  const challenge =
    result.headers.get('cf-mitigated') === 'challenge' ||
    /just a moment|attention required|access denied|captcha|bot protection/i.test(result.body.subarray(0, 4000).toString('utf8'));
  if (status === 401 || status === 403 || status === 451 || (status === 503 && challenge)) {
    return new FetchError('BLOCKED_BY_SITE', { host, status, detail: challenge ? `${detail}, bot check page` : detail });
  }
  return new FetchError('HTTP_ERROR', { host, status, detail });
}
