import type { ProviderId, ProviderInfo } from '@/lib/shared/types';

interface ProviderRule {
  id: ProviderId;
  label: string;
  hosts: RegExp;
  path?: RegExp;
}

// Ordered from most to least specific.
const RULES: ProviderRule[] = [
  { id: 'google', label: 'Google Fonts', hosts: /(?:^|\.)fonts\.(?:googleapis|gstatic)\.com$/ },
  { id: 'bunny', label: 'Bunny Fonts', hosts: /(?:^|\.)fonts\.bunny\.net$/ },
  { id: 'adobe', label: 'Adobe Fonts', hosts: /(?:^|\.)(?:use|p)\.typekit\.(?:net|com)$/ },
  { id: 'fontshare', label: 'Fontshare', hosts: /(?:^|\.)(?:api|cdn)\.fontshare\.com$/ },
  { id: 'fontsource', label: 'Fontsource', hosts: /(?:^|\.)(?:cdn\.jsdelivr\.net|unpkg\.com|esm\.sh)$/, path: /(?:@fontsource|\/fontsource\/)/i },
  { id: 'fontawesome', label: 'Font Awesome', hosts: /(?:^|\.)(?:use|kit|ka-f|ka-p|site-assets)\.fontawesome\.com$/ },
  { id: 'fontawesome', label: 'Font Awesome', hosts: /(?:^|\.)(?:cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|maxcdn\.bootstrapcdn\.com|stackpath\.bootstrapcdn\.com)$/, path: /font-?awesome/i },
  { id: 'monotype', label: 'Monotype Fonts', hosts: /(?:^|\.)(?:fast\.fonts\.net|fonts\.net|cdn\.fonts\.net|fonts\.monotype\.com|mtfonts\.com|fonts\.com)$/ },
  { id: 'hoefler', label: 'Hoefler&Co.', hosts: /(?:^|\.)(?:cloud\.typography\.com|typography\.com)$/ },
  { id: 'typotheque', label: 'Typotheque', hosts: /(?:^|\.)typotheque\.com$/ },
  { id: 'builder', label: 'Webflow', hosts: /(?:^|\.)(?:uploads-ssl\.webflow\.com|assets\.website-files\.com|cdn\.prod\.website-files\.com|assets-global\.website-files\.com)$/ },
  { id: 'builder', label: 'Framer', hosts: /(?:^|\.)(?:framerusercontent\.com|fonts\.framer\.com|framer\.com)$/ },
  { id: 'builder', label: 'Wix', hosts: /(?:^|\.)(?:static\.parastorage\.com|static\.wixstatic\.com)$/ },
  { id: 'builder', label: 'Squarespace', hosts: /(?:^|\.)(?:static1\.squarespace\.com|images\.squarespace-cdn\.com|assets\.squarespace\.com|definitions\.sqspcdn\.com)$/ },
  { id: 'builder', label: 'Shopify', hosts: /(?:^|\.)(?:cdn\.shopify\.com|fonts\.shopifycdn\.com)$/ },
  { id: 'cdn', label: 'Public CDN', hosts: /(?:^|\.)(?:cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|esm\.sh)$/ },
];

const NOTES: Record<ProviderId, (label: string) => Pick<ProviderInfo, 'licenseNote' | 'openLicense'>> = {
  google: () => ({ licenseNote: 'Open source. Free to use, including commercially.', openLicense: true }),
  bunny: () => ({ licenseNote: 'Mirror of Google Fonts. Same open source licenses.', openLicense: true }),
  adobe: () => ({ licenseNote: 'Licensed through Adobe Fonts. Needs an Adobe plan to use.', openLicense: false }),
  fontshare: () => ({ licenseNote: 'Free for personal and commercial use under the ITF Free Font License.', openLicense: true }),
  fontsource: () => ({ licenseNote: 'Packaged by Fontsource, mostly open source fonts. Check the font’s own license.', openLicense: false }),
  monotype: () => ({ licenseNote: 'Commercial font from Monotype. Needs a license.', openLicense: false }),
  hoefler: () => ({ licenseNote: 'Commercial font from Hoefler&Co. Needs a license.', openLicense: false }),
  typotheque: () => ({ licenseNote: 'Commercial font from Typotheque. Needs a license.', openLicense: false }),
  fontawesome: () => ({ licenseNote: 'Icon font. The free and Pro versions have different licenses.', openLicense: false }),
  builder: (label) => ({ licenseNote: `Uploaded to ${label} by the site owner. License unknown.`, openLicense: false }),
  cdn: () => ({ licenseNote: 'Served from a public CDN. Check the font’s own license.', openLicense: false }),
  self: () => ({ licenseNote: 'Hosted by the site itself. License unknown.', openLicense: false }),
  embedded: () => ({ licenseNote: 'Embedded in the site’s CSS. License unknown.', openLicense: false }),
  other: (label) => ({ licenseNote: `Served from ${label}. License unknown.`, openLicense: false }),
};

/** Registrable domain approximation, good enough to tell first-party hosts apart. */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const secondLevel = parts[parts.length - 2]!;
  // co.uk, com.au, co.jp and similar.
  if (secondLevel.length <= 3 && parts[parts.length - 1]!.length === 2) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

function hostLabel(host: string): string {
  return host.replace(/^www\./, '');
}

export function providerFor(src: string, pageUrl: string, cssUrl?: string): ProviderInfo {
  if (src.startsWith('data:')) return info('embedded', 'Embedded');
  let fontUrl: URL | null = null;
  try {
    fontUrl = new URL(src);
  } catch {
    fontUrl = null;
  }
  const candidates = [fontUrl, cssUrl ? safeUrl(cssUrl) : null].filter((u): u is URL => u !== null);
  for (const url of candidates) {
    const host = url.hostname.toLowerCase();
    for (const rule of RULES) {
      if (rule.hosts.test(host) && (!rule.path || rule.path.test(url.pathname))) return info(rule.id, rule.label);
    }
  }
  const page = safeUrl(pageUrl);
  if (fontUrl && page && siteOf(fontUrl.hostname) === siteOf(page.hostname)) return info('self', 'Self-hosted');
  if (fontUrl) return info('other', hostLabel(fontUrl.hostname));
  return info('other', 'Unknown');
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function info(id: ProviderId, label: string): ProviderInfo {
  return { id, label, ...NOTES[id](label) };
}

const ICON_FAMILY =
  /(?:font ?awesome|^fa[-\s]?(?:solid|regular|brands|light|thin|duotone|sharp)|^fa[0-9]?$|material ?(?:icons|symbols)|glyphicons|icomoon|ionicons|bootstrap-icons|remixicon|^feather|dashicons|fontello|phosphor|tabler-icons|lucide|boxicons|^eicons|swiper-icons|^slick$|revicons|flaticon|themify|linearicons|simple-line-icons|etmodules|et-?line|woocommerce|^star$|elementskit|^icon|icons?$|icofont|la-(?:solid|regular|brands)|line ?awesome|socicon|entypo|typicons|genericons|foundation-icons|octicons|codicon|gicons|uicons|iconfont|^ico$|premium-icons|^jet-?icons|unicons)/i;

export function isIconFamilyName(name: string): boolean {
  return ICON_FAMILY.test(name.trim());
}
