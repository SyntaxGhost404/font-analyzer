import { describe, expect, it } from 'vitest';
import { checkAddress, isAllowedPort, isBlockedHostname, isIpLiteral } from '@/lib/server/net/ip-policy';
import { assertFetchableUrl, errorForStatus, FetchError, guardedLookup, toFetchError } from '@/lib/server/net/safe-fetch';

describe('checkAddress', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.8',
    '172.16.4.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::127.0.0.1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
  ])('refuses %s', (address) => {
    expect(checkAddress(address).allowed).toBe(false);
  });

  it.each(['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('allows public %s', (address) => {
    expect(checkAddress(address).allowed).toBe(true);
  });

  it('refuses garbage', () => {
    expect(checkAddress('not-an-ip').allowed).toBe(false);
  });
});

describe('hostname and port policy', () => {
  it.each(['localhost', 'LOCALHOST.', 'printer.local', 'db.internal', 'metadata.google.internal', 'intranet', 'router.home.arpa'])(
    'blocks %s',
    (host) => expect(isBlockedHostname(host)).toBe(true),
  );
  it('allows ordinary names', () => {
    expect(isBlockedHostname('example.com')).toBe(false);
    expect(isBlockedHostname('fonts.googleapis.com')).toBe(false);
  });
  it('recognizes IP literals', () => {
    expect(isIpLiteral('127.0.0.1')).toBe(true);
    expect(isIpLiteral('[::1]')).toBe(true);
    expect(isIpLiteral('example.com')).toBe(false);
  });
  it('allows web ports only', () => {
    expect(isAllowedPort('')).toBe(true);
    expect(isAllowedPort('443')).toBe(true);
    expect(isAllowedPort('8443')).toBe(true);
    expect(isAllowedPort('22')).toBe(false);
    expect(isAllowedPort('6379')).toBe(false);
  });
});

describe('assertFetchableUrl', () => {
  const blocked = (url: string) => {
    try {
      assertFetchableUrl(url, false);
      return null;
    } catch (error) {
      return (error as FetchError).code;
    }
  };

  it('accepts public URLs', () => {
    expect(assertFetchableUrl('https://example.com/a?b=c', false).href).toBe('https://example.com/a?b=c');
  });
  it('rejects other schemes', () => {
    expect(blocked('file:///etc/passwd')).toBe('UNSUPPORTED_SCHEME');
    expect(blocked('gopher://example.com')).toBe('UNSUPPORTED_SCHEME');
  });
  it('rejects credentials', () => {
    expect(blocked('https://user:pass@example.com')).toBe('INVALID_URL');
  });
  it('rejects private targets in every spelling', () => {
    expect(blocked('http://127.0.0.1')).toBe('BLOCKED_ADDRESS');
    expect(blocked('http://2130706433')).toBe('BLOCKED_ADDRESS');
    expect(blocked('http://0x7f.0.0.1')).toBe('BLOCKED_ADDRESS');
    expect(blocked('http://[::1]/')).toBe('BLOCKED_ADDRESS');
    expect(blocked('http://[::ffff:7f00:1]/')).toBe('BLOCKED_ADDRESS');
    expect(blocked('http://localhost:3000')).toBe('BLOCKED_ADDRESS');
    expect(blocked('http://169.254.169.254/latest/meta-data')).toBe('BLOCKED_ADDRESS');
    expect(blocked('https://example.com:22')).toBe('BLOCKED_ADDRESS');
  });
});

describe('guardedLookup', () => {
  type Resolver = Parameters<typeof guardedLookup>[3];
  const resolverFor = (addresses: Array<{ address: string; family: number }>) =>
    ((_host: string, _options: unknown, callback: (err: null, addresses: unknown) => void) => callback(null, addresses)) as unknown as Resolver;

  it('refuses a name that resolves to a private address', async () => {
    const error = await new Promise<NodeJS.ErrnoException | null>((resolve) =>
      guardedLookup('rebind.example', { all: true }, (err) => resolve(err), resolverFor([{ address: '10.0.0.5', family: 4 }])),
    );
    expect(error?.code).toBe('EBLOCKED');
  });

  it('refuses when any of several addresses is private', async () => {
    const error = await new Promise<NodeJS.ErrnoException | null>((resolve) =>
      guardedLookup(
        'mixed.example',
        { all: true },
        (err) => resolve(err),
        resolverFor([
          { address: '93.184.216.34', family: 4 },
          { address: '127.0.0.1', family: 4 },
        ]),
      ),
    );
    expect(error?.code).toBe('EBLOCKED');
  });

  it('answers in the form the caller asked for', async () => {
    const single = await new Promise<unknown[]>((resolve) =>
      guardedLookup('ok.example', {}, (...args) => resolve(args), resolverFor([{ address: '93.184.216.34', family: 4 }])),
    );
    expect(single).toEqual([null, '93.184.216.34', 4]);
    const all = await new Promise<unknown[]>((resolve) =>
      guardedLookup('ok.example', { all: true }, (...args) => resolve(args), resolverFor([{ address: '93.184.216.34', family: 4 }])),
    );
    expect(all).toEqual([null, [{ address: '93.184.216.34', family: 4 }]]);
  });
});

describe('error mapping', () => {
  const url = new URL('https://example.com');
  const withCause = (code: string) => Object.assign(new Error('fetch failed'), { cause: Object.assign(new Error(code), { code }) });

  it('maps network causes', () => {
    expect(toFetchError(withCause('ENOTFOUND'), url).code).toBe('DNS_FAILED');
    expect(toFetchError(withCause('ECONNREFUSED'), url).code).toBe('CONNECTION_FAILED');
    expect(toFetchError(withCause('UND_ERR_CONNECT_TIMEOUT'), url).code).toBe('TIMEOUT');
    expect(toFetchError(withCause('CERT_HAS_EXPIRED'), url).code).toBe('TLS_FAILED');
    expect(toFetchError(withCause('EBLOCKED'), url).code).toBe('BLOCKED_ADDRESS');
  });

  it('reports a user abort as aborted', () => {
    const controller = new AbortController();
    controller.abort();
    expect(toFetchError(new Error('aborted'), url, controller.signal).code).toBe('ABORTED');
  });

  it('tells bot checks apart from missing pages', () => {
    const headers = new Headers({ server: 'cloudflare', 'cf-mitigated': 'challenge' });
    expect(errorForStatus({ status: 403, headers, body: Buffer.from(''), url: 'https://a.com' }).code).toBe('BLOCKED_BY_SITE');
    expect(errorForStatus({ status: 503, headers, body: Buffer.from(''), url: 'https://a.com' }).code).toBe('BLOCKED_BY_SITE');
    expect(errorForStatus({ status: 404, headers: new Headers(), body: Buffer.from(''), url: 'https://a.com' }).code).toBe('HTTP_ERROR');
    const limited = errorForStatus({ status: 429, headers: new Headers({ 'retry-after': '30' }), body: Buffer.from(''), url: 'https://a.com' });
    expect(limited.retryAfter).toBe(30);
  });
});
