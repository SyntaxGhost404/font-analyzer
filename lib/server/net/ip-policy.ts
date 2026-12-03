import ipaddr from 'ipaddr.js';

// Destinations must be ordinary public unicast addresses. Everything else
// (loopback, private, link-local, metadata, multicast, reserved, NAT64,
// 6to4, Teredo and IPv4-mapped forms of any of those) is refused.
// Reference: OWASP SSRF Prevention Cheat Sheet, IANA special-purpose registries.

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.localdomain', '.lan', '.intranet', '.corp'];
const BLOCKED_HOSTS = new Set(['localhost', 'metadata.google.internal', 'metadata', 'instance-data', 'kubernetes.default']);

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (BLOCKED_HOSTS.has(host)) return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  // Single label names resolve through local search domains.
  if (!host.includes('.') && !host.includes(':')) return true;
  return false;
}

export interface AddressVerdict {
  allowed: boolean;
  range: string;
}

export function checkAddress(address: string): AddressVerdict {
  let parsed: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    parsed = ipaddr.parse(address.replace(/^\[|\]$/g, ''));
  } catch {
    return { allowed: false, range: 'invalid' };
  }

  if (parsed.kind() === 'ipv6') {
    const v6 = parsed as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) {
      return checkAddress(v6.toIPv4Address().toString());
    }
    const parts = v6.parts;
    // Deprecated IPv4-compatible addresses (::a.b.c.d) report as unicast. Refuse them.
    if (parts.slice(0, 6).every((part) => part === 0)) return { allowed: false, range: 'ipv4Compatible' };
    const range = v6.range();
    return { allowed: range === 'unicast', range };
  }

  const range = (parsed as ipaddr.IPv4).range();
  return { allowed: range === 'unicast', range };
}

export function isPublicAddress(address: string): boolean {
  return checkAddress(address).allowed;
}

/** True when the host is an IP literal (v4 or bracketed v6). */
export function isIpLiteral(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '');
  return ipaddr.isValid(host) && (host.includes(':') || /^[0-9.]+$/.test(host) || /^0x/i.test(host));
}

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

export function isAllowedPort(port: string): boolean {
  return ALLOWED_PORTS.has(port);
}
