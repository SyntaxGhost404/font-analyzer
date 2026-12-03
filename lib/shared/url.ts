import type { ErrorCode } from './types';

export type NormalizeResult = { ok: true; url: string; host: string } | { ok: false; code: ErrorCode };

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"'`]+/i;
const DOMAIN_IN_TEXT = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{2,5})?(?:\/[^\s<>"'`]*)?/i;

/**
 * Pulls the first link out of free text, such as a shared message like
 * "Look at this https://example.com/page". Returns the input when nothing matches.
 */
export function extractUrlFromText(text: string): string {
  const trimmed = text.trim();
  const full = trimmed.match(URL_IN_TEXT);
  if (full) return stripTrailingPunctuation(full[0]);
  if (/\s/.test(trimmed)) {
    const domain = trimmed.match(DOMAIN_IN_TEXT);
    if (domain) return stripTrailingPunctuation(domain[0]);
  }
  return trimmed;
}

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[),.;:!?\]]+$/, '');
}

/** Normalizes what a person typed into an absolute http(s) URL. */
export function normalizeInputUrl(input: string): NormalizeResult {
  let value = extractUrlFromText(input).replace(/^[<"'(]+|[>"')]+$/g, '').trim();
  if (!value) return { ok: false, code: 'INVALID_URL' };

  const scheme = value.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme) {
    const name = scheme[1]!.toLowerCase();
    // "example.com:8080" parses as a scheme, so only treat it as one when followed by "//" or known schemes.
    const looksLikeHostPort = /^[a-z0-9.-]+:\d+(\/|$)/i.test(value);
    if (!looksLikeHostPort) {
      if (name !== 'http' && name !== 'https') return { ok: false, code: 'UNSUPPORTED_SCHEME' };
    } else {
      value = `https://${value}`;
    }
  } else if (value.startsWith('//')) {
    value = `https:${value}`;
  } else {
    value = `https://${value}`;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, code: 'INVALID_URL' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, code: 'UNSUPPORTED_SCHEME' };
  // Credentials in URLs are a classic way to confuse parsers. Refuse them.
  if (url.username || url.password) return { ok: false, code: 'INVALID_URL' };

  const host = url.hostname.toLowerCase();
  if (!host) return { ok: false, code: 'INVALID_URL' };
  const isIpv6 = host.startsWith('[');
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (!isIpv6 && !isIpv4 && !host.includes('.')) {
    return host === 'localhost' ? { ok: false, code: 'BLOCKED_ADDRESS' } : { ok: false, code: 'INVALID_URL' };
  }
  if (host.endsWith('.') && host.length === 1) return { ok: false, code: 'INVALID_URL' };

  url.hash = '';
  return { ok: true, url: url.href, host: url.host };
}

/** Short label for a URL: host plus path, without protocol or trailing slash. */
export function displayUrl(href: string): string {
  try {
    const url = new URL(href);
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
    return `${url.host.replace(/^www\./, '')}${path}${url.search}`;
  } catch {
    return href;
  }
}

export function hostOf(href: string): string | undefined {
  try {
    return new URL(href).host;
  } catch {
    return undefined;
  }
}
