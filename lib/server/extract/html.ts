import { Parser } from 'htmlparser2';

export interface HtmlScan {
  baseUrl: string;
  title?: string;
  description?: string;
  headline?: string;
  lang?: string;
  generator?: string;
  stylesheets: Array<{ url: string; media?: string }>;
  inlineStyles: string[];
  /** font-family values from style attributes. */
  styleAttributes: Array<{ tag: string; value: string }>;
  preloads: Array<{ url: string; type?: string }>;
  /** Stylesheets inferred from font loader scripts (Adobe kits, Google WebFont Loader). */
  scriptStylesheets: Array<{ url: string; reason: string }>;
  /** Hints that fonts load through JavaScript in ways this scan can't follow. */
  scriptFontHints: string[];
  bodyTextLength: number;
  scriptCount: number;
}

const MAX_INLINE_SCRIPT = 200_000;
const MAX_STYLE_ATTRIBUTES = 400;

function resolve(href: string, base: string): string | null {
  const value = href.trim();
  if (!value || value.startsWith('javascript:') || value.startsWith('#')) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function clean(text: string, max = 300): string | undefined {
  const value = text.replace(/\s+/g, ' ').trim();
  if (!value) return undefined;
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

/** Collects everything font related from an HTML document in one pass. */
export function scanHtml(html: string, pageUrl: string): HtmlScan {
  const scan: HtmlScan = {
    baseUrl: pageUrl,
    stylesheets: [],
    inlineStyles: [],
    styleAttributes: [],
    preloads: [],
    scriptStylesheets: [],
    scriptFontHints: [],
    bodyTextLength: 0,
    scriptCount: 0,
  };

  // The base element changes how every relative URL resolves, so read it first.
  const baseMatch = html.match(/<base\s[^>]*href\s*=\s*["']?([^"'\s>]+)/i);
  if (baseMatch?.[1]) scan.baseUrl = resolve(baseMatch[1], pageUrl) ?? pageUrl;

  let inTitle = false;
  let titleText = '';
  let inStyle = false;
  let styleText = '';
  let inScript = false;
  let scriptText = '';
  let scriptIsData = false;
  let inBody = false;
  let h1Depth = 0;
  let h1Text = '';
  let ogTitle: string | undefined;
  let ogDescription: string | undefined;
  const seenSheets = new Set<string>();

  const addSheet = (url: string | null, media?: string) => {
    if (!url || seenSheets.has(url)) return;
    seenSheets.add(url);
    scan.stylesheets.push({ url, media });
  };

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        switch (name) {
          case 'html':
            if (attrs.lang) scan.lang = attrs.lang.slice(0, 20);
            break;
          case 'body':
            inBody = true;
            break;
          case 'title':
            if (!scan.title) inTitle = true;
            break;
          case 'style':
            inStyle = true;
            styleText = '';
            break;
          case 'script':
            inScript = true;
            scriptText = '';
            scriptIsData = Boolean(attrs.type && !/javascript|module|^text\/babel/i.test(attrs.type));
            scan.scriptCount += 1;
            if (attrs.src) inspectScriptSrc(attrs.src, scan);
            break;
          case 'br':
            if (h1Depth > 0) h1Text += ' ';
            break;
          case 'h1':
            if (!scan.headline) {
              h1Depth += 1;
              h1Text = h1Depth === 1 ? '' : h1Text;
            }
            break;
          case 'meta': {
            const key = (attrs.name ?? attrs.property ?? '').toLowerCase();
            const content = attrs.content ?? '';
            if (key === 'description') scan.description = clean(content);
            else if (key === 'og:description') ogDescription = clean(content);
            else if (key === 'og:title') ogTitle = clean(content, 160);
            else if (key === 'generator') scan.generator = clean(content, 80);
            break;
          }
          case 'link': {
            const rel = (attrs.rel ?? '').toLowerCase().split(/\s+/);
            const href = attrs.href ? resolve(attrs.href, scan.baseUrl) : null;
            if (!href) break;
            if (rel.includes('stylesheet') && !rel.includes('alternate')) {
              addSheet(href, attrs.media);
            } else if (rel.includes('preload') || rel.includes('prefetch')) {
              const as = (attrs.as ?? '').toLowerCase();
              if (as === 'style') addSheet(href, attrs.media);
              else if (as === 'font') scan.preloads.push({ url: href, type: attrs.type });
            }
            break;
          }
          default:
            break;
        }
        if (attrs.style && scan.styleAttributes.length < MAX_STYLE_ATTRIBUTES && /font(?:-family)?\s*:/i.test(attrs.style)) {
          scan.styleAttributes.push({ tag: name, value: attrs.style });
        }
      },
      ontext(text) {
        if (inTitle) titleText += text;
        else if (inStyle) styleText += text;
        else if (inScript) {
          if (!scriptIsData && scriptText.length < MAX_INLINE_SCRIPT) scriptText += text;
        } else {
          if (h1Depth > 0) h1Text += text;
          if (inBody) scan.bodyTextLength += text.trim().length;
        }
      },
      onclosetag(name) {
        switch (name) {
          case 'title':
            if (inTitle) {
              scan.title = clean(titleText, 160);
              inTitle = false;
            }
            break;
          case 'style':
            if (inStyle && styleText.trim()) scan.inlineStyles.push(styleText);
            inStyle = false;
            break;
          case 'script':
            if (inScript && scriptText) inspectInlineScript(scriptText, scan);
            inScript = false;
            break;
          case 'h1':
            if (h1Depth > 0) {
              h1Depth -= 1;
              if (h1Depth === 0) scan.headline = clean(dedupeRepeats(h1Text), 120);
            }
            break;
          default:
            break;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();

  if (!scan.title && ogTitle) scan.title = ogTitle;
  if (!scan.description && ogDescription) scan.description = ogDescription;
  return scan;
}

function inspectScriptSrc(src: string, scan: HtmlScan) {
  const url = resolve(src, scan.baseUrl);
  if (!url) return;
  // Adobe Fonts JavaScript kits have a CSS version at the same id.
  const kit = url.match(/^https?:\/\/use\.typekit\.(?:net|com)\/([a-z0-9]{5,10})\.js/i);
  if (kit) {
    scan.scriptStylesheets.push({ url: `https://use.typekit.net/${kit[1]}.css`, reason: 'Adobe Fonts kit' });
    return;
  }
  if (/use\.typekit\.net\/ik\//i.test(url)) scan.scriptFontHints.push('Adobe Fonts kit loaded by script');
  else if (/kit\.fontawesome\.com\//i.test(url)) scan.scriptFontHints.push('Font Awesome kit');
  else if (/webfont(?:loader)?(?:\.min)?\.js|ajax\.googleapis\.com\/ajax\/libs\/webfont/i.test(url)) scan.scriptFontHints.push('Web Font Loader');
}

const WEBFONT_GOOGLE = /google\s*:\s*\{[^}]*?families\s*:\s*\[([^\]]*)\]/gi;
const WEBFONT_TYPEKIT = /typekit\s*:\s*\{[^}]*?id\s*:\s*["']([a-z0-9]{5,10})["']/gi;

function inspectInlineScript(code: string, scan: HtmlScan) {
  for (const match of code.matchAll(WEBFONT_GOOGLE)) {
    const families = [...(match[1] ?? '').matchAll(/["']([^"']+)["']/g)].map((m) => m[1]!.trim()).filter(Boolean);
    if (families.length > 0) {
      const query = families.map((f) => encodeURIComponent(f).replace(/%20/g, '+').replace(/%3A/gi, ':').replace(/%2C/gi, ',')).join('|');
      scan.scriptStylesheets.push({ url: `https://fonts.googleapis.com/css?family=${query}`, reason: 'Web Font Loader' });
    }
  }
  for (const match of code.matchAll(WEBFONT_TYPEKIT)) {
    scan.scriptStylesheets.push({ url: `https://use.typekit.net/${match[1]}.css`, reason: 'Adobe Fonts kit' });
  }
  // Stylesheet URLs built in scripts, a common pattern for async font loading.
  for (const match of code.matchAll(/["'](https:\/\/fonts\.googleapis\.com\/css2?\?[^"'\s]+)["']/g)) {
    scan.scriptStylesheets.push({ url: match[1]!.replace(/\\u0026/g, '&').replace(/&amp;/g, '&'), reason: 'Script' });
  }
  if (/new\s+FontFace\s*\(/.test(code)) scan.scriptFontHints.push('FontFace API');
}

/** Responsive pages often repeat a heading for different screen sizes. Keep one copy. */
function dedupeRepeats(text: string): string {
  const value = text.replace(/\s+/g, ' ').trim();
  if (value.length < 40) return value;
  const probe = value.slice(0, 16);
  const again = value.indexOf(probe, 12);
  return again > 0 ? value.slice(0, again).trim() : value;
}
