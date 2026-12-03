import type { ApiErrorPayload, ErrorCode } from './types';

interface ErrorContext {
  host?: string;
  status?: number;
  retryAfter?: number;
}

/** Turns an error code into words a person can act on. */
export function describeError(code: ErrorCode, ctx: ErrorContext = {}): Pick<ApiErrorPayload, 'message' | 'hint'> {
  const host = ctx.host ?? 'The site';
  switch (code) {
    case 'INVALID_URL':
      return { message: 'That doesn’t look like a web address.', hint: 'Try something like example.com.' };
    case 'UNSUPPORTED_SCHEME':
      return { message: 'Only http and https links can be analyzed.' };
    case 'BLOCKED_ADDRESS':
      return {
        message: `${ctx.host ?? 'This address'} points to a private or local network.`,
        hint: 'Only public websites can be analyzed.',
      };
    case 'DNS_FAILED':
      return { message: `Couldn’t find ${ctx.host ?? 'that site'}.`, hint: 'Check the spelling, or try again in a moment.' };
    case 'CONNECTION_FAILED':
      return { message: `Couldn’t connect to ${ctx.host ?? 'the site'}.`, hint: 'The site may be down. Try again later.' };
    case 'TIMEOUT':
      return { message: `${host} took too long to respond.`, hint: 'Try again. Busy sites sometimes need a second try.' };
    case 'TLS_FAILED':
      return { message: `The secure connection to ${ctx.host ?? 'the site'} failed.`, hint: 'Its certificate may be invalid or expired.' };
    case 'TOO_MANY_REDIRECTS':
      return { message: `${host} redirected too many times.`, hint: 'Try the final address of the page directly.' };
    case 'HTTP_ERROR': {
      const status = ctx.status;
      if (status === 404 || status === 410) {
        return { message: `${host} says that page doesn’t exist (${status}).`, hint: 'Check the link and try again.' };
      }
      if (status && status >= 500) {
        return { message: `${host} had a server error (${status}).`, hint: 'The problem is on their side. Try again later.' };
      }
      return { message: `${host} returned an error${status ? ` (${status})` : ''}.`, hint: 'Check the link or try another page.' };
    }
    case 'BLOCKED_BY_SITE':
      return {
        message: `${host} refused the request${ctx.status ? ` (${ctx.status})` : ''}.`,
        hint: 'Some sites only allow regular browsers. Try another page on the same site.',
      };
    case 'NOT_HTML':
      return { message: 'That link isn’t a web page, stylesheet, or font file.', hint: 'Paste the address of a page.' };
    case 'TOO_LARGE':
      return { message: 'That file is too large to analyze.' };
    case 'NOT_A_FONT':
      return { message: 'That file isn’t a font this tool can read.' };
    case 'FONT_PARSE_FAILED':
      return { message: 'This font file couldn’t be read.', hint: 'It may be damaged or use an unusual format.' };
    case 'RATE_LIMITED':
      return {
        message: 'Too many requests in a short time.',
        hint: ctx.retryAfter ? `Wait ${ctx.retryAfter} seconds, then try again.` : 'Wait a moment, then try again.',
      };
    case 'BAD_REQUEST':
      return { message: 'The request was missing something it needs.' };
    case 'ABORTED':
      return { message: 'Stopped.' };
    case 'OFFLINE':
      return { message: 'You’re offline.', hint: 'Reconnect, then try again.' };
    case 'INTERNAL':
    default:
      return { message: 'Something went wrong on our side.', hint: 'Try again. If it keeps happening, try a different page.' };
  }
}

export function makeError(code: ErrorCode, ctx: ErrorContext & { detail?: string; requestId?: string } = {}): ApiErrorPayload {
  const { message, hint } = describeError(code, ctx);
  const payload: ApiErrorPayload = { code, message };
  if (hint) payload.hint = hint;
  if (ctx.detail) payload.detail = ctx.detail;
  if (ctx.status) payload.status = ctx.status;
  if (ctx.host) payload.host = ctx.host;
  if (ctx.retryAfter) payload.retryAfter = ctx.retryAfter;
  if (ctx.requestId) payload.requestId = ctx.requestId;
  return payload;
}

/** Whether trying the same request again could give a different result. */
export function canRetry(code: ErrorCode): boolean {
  switch (code) {
    case 'INVALID_URL':
    case 'UNSUPPORTED_SCHEME':
    case 'BLOCKED_ADDRESS':
    case 'NOT_HTML':
    case 'TOO_LARGE':
    case 'NOT_A_FONT':
    case 'FONT_PARSE_FAILED':
    case 'BAD_REQUEST':
      return false;
    default:
      return true;
  }
}

/** HTTP status that best represents an error code in API responses. */
export function statusForCode(code: ErrorCode): number {
  switch (code) {
    case 'INVALID_URL':
    case 'UNSUPPORTED_SCHEME':
    case 'BAD_REQUEST':
      return 400;
    case 'BLOCKED_ADDRESS':
      return 403;
    case 'NOT_HTML':
    case 'NOT_A_FONT':
    case 'FONT_PARSE_FAILED':
      return 422;
    case 'TOO_LARGE':
      return 413;
    case 'RATE_LIMITED':
      return 429;
    case 'TIMEOUT':
      return 504;
    case 'INTERNAL':
      return 500;
    default:
      return 502;
  }
}
