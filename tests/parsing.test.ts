import { describe, expect, it } from 'vitest';
import { cleanFamilyName, familyFromFileName, familyKey, nameQuality, styleLabel } from '@/lib/shared/font-names';
import { extractUrlFromText, normalizeInputUrl } from '@/lib/shared/url';
import { buildPropertyMap, familiesFromShorthand, parseCss, resolveVars, rolesForSelector, splitFamilyList } from '@/lib/server/extract/css';
import {
  coversBasicLatin,
  detectFormat,
  parseSrc,
  parseStyle,
  parseUnicodeRange,
  parseWeight,
  pickBestSource,
  splitTopLevel,
} from '@/lib/server/extract/font-face';
import { scanHtml } from '@/lib/server/extract/html';
import { isIconFamilyName, providerFor, siteOf } from '@/lib/server/extract/sources';

describe('normalizeInputUrl', () => {
  it('adds https and keeps paths', () => {
    expect(normalizeInputUrl('example.com/pricing')).toEqual({ ok: true, url: 'https://example.com/pricing', host: 'example.com' });
  });
  it('handles host and port without a scheme', () => {
    expect(normalizeInputUrl('example.com:8080')).toMatchObject({ ok: true, url: 'https://example.com:8080/' });
  });
  it('pulls the link out of shared text', () => {
    expect(extractUrlFromText('Look at this https://example.com/a, nice')).toBe('https://example.com/a');
    expect(normalizeInputUrl('Check out stripe.com today')).toMatchObject({ ok: true, host: 'stripe.com' });
  });
  it('rejects what is not a web address', () => {
    expect(normalizeInputUrl('hello')).toEqual({ ok: false, code: 'INVALID_URL' });
    expect(normalizeInputUrl('ftp://example.com')).toEqual({ ok: false, code: 'UNSUPPORTED_SCHEME' });
    expect(normalizeInputUrl('javascript:alert(1)')).toEqual({ ok: false, code: 'UNSUPPORTED_SCHEME' });
    expect(normalizeInputUrl('localhost')).toEqual({ ok: false, code: 'BLOCKED_ADDRESS' });
    expect(normalizeInputUrl('https://a:b@example.com')).toEqual({ ok: false, code: 'INVALID_URL' });
  });
  it('drops the fragment', () => {
    expect(normalizeInputUrl('https://example.com/#top')).toMatchObject({ url: 'https://example.com/' });
  });
});

describe('font names', () => {
  it.each([
    ['__Inter_d65c78', 'Inter'],
    ['__Space_Grotesk_Fallback_a1b2c3', 'Space Grotesk'],
    ['"Open Sans"', 'Open Sans'],
    ['proxima-nova', 'Proxima Nova'],
    ['Inter-280267e3536fdc11', 'Inter'],
    ['SourceCodePro', 'Source Code Pro'],
    ['IBMPlexSans', 'IBM Plex Sans'],
    ['Inter Variable', 'Inter'],
    ['sohne-var', 'Sohne'],
  ])('cleans %s', (raw, expected) => {
    expect(cleanFamilyName(raw)).toBe(expected);
  });

  it('compares names loosely', () => {
    expect(familyKey('Inter Variable')).toBe(familyKey('inter'));
    expect(familyKey('Source Code Pro')).toBe(familyKey('SourceCodePro'));
  });

  it('spots obfuscated names', () => {
    expect(nameQuality('wf_6ea13a29d4')).toBe('obfuscated');
    expect(nameQuality('f12')).toBe('obfuscated');
    expect(nameQuality('Graphik')).toBe('clean');
  });

  it('guesses families from file names', () => {
    expect(familyFromFileName('/fonts/Inter-Bold.3f2a1c9d.woff2')).toBe('Inter');
    expect(familyFromFileName('GT-Walsheim-Regular.woff2')).toBe('GT Walsheim');
  });

  it('labels styles', () => {
    expect(styleLabel(400, 400, 'normal')).toBe('Regular');
    expect(styleLabel(700, 700, 'italic')).toBe('Bold Italic');
    expect(styleLabel(400, 400, 'italic')).toBe('Italic');
    expect(styleLabel(100, 900, 'normal')).toBe('100 to 900');
  });
});

describe('@font-face descriptors', () => {
  it('splits only at the top level', () => {
    expect(splitTopLevel('url("a,b.woff2") format("woff2"), local(X)')).toEqual(['url("a,b.woff2") format("woff2")', 'local(X)']);
  });

  it('parses src lists and picks the best format', () => {
    const entries = parseSrc(`local("Inter"), url(/f.eot?#iefix) format("embedded-opentype"), url('/f.woff') format('woff'), url(/f.woff2) format("woff2-variations")`);
    expect(entries.map((e) => e.kind)).toEqual(['local', 'url', 'url', 'url']);
    const best = pickBestSource(entries);
    expect(best?.entry.value).toBe('/f.woff2');
    expect(best?.format).toBe('woff2');
  });

  it('ignores sources browsers no longer load', () => {
    expect(pickBestSource(parseSrc('url(a.eot), url(a.svg#x) format("svg")'))).toBeNull();
  });

  it('detects formats from data URLs and extensions', () => {
    expect(detectFormat({ value: 'data:font/woff2;base64,AAAA' })).toBe('woff2');
    expect(detectFormat({ value: 'data:application/x-font-ttf;base64,AAAA' })).toBe('truetype');
    expect(detectFormat({ value: 'https://x.com/a.otf?v=2' })).toBe('opentype');
  });

  it('parses weights, styles and ranges', () => {
    expect(parseWeight('bold')).toEqual({ min: 700, max: 700 });
    expect(parseWeight('100 900')).toEqual({ min: 100, max: 900 });
    expect(parseWeight(undefined)).toEqual({ min: 400, max: 400 });
    expect(parseStyle('oblique 0deg 10deg')).toBe('oblique');
    expect(parseStyle('oblique 0deg')).toBe('normal');
    expect(parseStyle('italic')).toBe('italic');
    const latin = parseUnicodeRange('U+0000-00FF, U+0131, U+0152-0153');
    expect(coversBasicLatin(latin)).toBe(true);
    expect(coversBasicLatin(parseUnicodeRange('U+0100-02BA, U+1E00-1EFF'))).toBe(false);
    expect(parseUnicodeRange('U+4??')).toEqual([[0x400, 0x4ff]]);
  });
});

describe('parseCss', () => {
  const css = `
    @import url("base.css") screen;
    @import 'theme.css' layer(theme);
    :root { --font-sans: "Inter", system-ui, sans-serif; --font-display: var(--font-serif, Georgia); --font-serif: "Lora"; }
    @font-face { font-family: "Inter"; src: url(/inter.woff2) format("woff2"); font-weight: 100 900; font-display: swap; }
    body { font-family: var(--font-sans); }
    h1, .title { font: italic 700 clamp(2rem, 5vw, 4rem)/1.1 var(--font-display); }
    code { font-family: "JetBrains Mono", monospace !important; }
    @media (min-width: 40rem) { nav a { font-family: Inter; } }
    .card { color: red; .card-title & { font-family: Lora; } }
  `;
  const parsed = parseCss(css);

  it('collects imports', () => {
    expect(parsed.imports).toEqual([
      { url: 'base.css', media: 'screen' },
      { url: 'theme.css', media: undefined },
    ]);
  });

  it('collects font faces', () => {
    expect(parsed.fontFaces).toHaveLength(1);
    expect(parsed.fontFaces[0]).toMatchObject({ family: 'Inter', weight: '100 900', display: 'swap' });
  });

  it('collects usages, including shorthands and nested rules', () => {
    const selectors = parsed.usages.map((u) => u.selector);
    expect(selectors).toContain('body');
    expect(selectors).toContain('h1, .title');
    expect(selectors).toContain('nav a');
    expect(parsed.usages.find((u) => u.selector === 'h1, .title')?.value).toBe('var(--font-display)');
    expect(parsed.usages.some((u) => u.value.includes('Lora'))).toBe(true);
  });

  it('resolves custom properties, including nested fallbacks', () => {
    const map = buildPropertyMap(parsed.customProperties);
    expect(resolveVars('var(--font-sans)', map)).toEqual(['"Inter", system-ui, sans-serif']);
    expect(resolveVars('var(--font-display)', map)).toEqual(['"Lora"']);
    expect(resolveVars('var(--missing, Arial)', map)).toEqual(['Arial']);
  });

  it('survives broken CSS', () => {
    expect(() => parseCss('@font-face { font-family: X; src: url(') ).not.toThrow();
    expect(parseCss('}}}{{{').fontFaces).toEqual([]);
  });
});

describe('font shorthand and roles', () => {
  it('extracts family lists from font shorthands', () => {
    expect(familiesFromShorthand('italic small-caps 700 16px/2 "Helvetica Neue", Arial')).toBe('"Helvetica Neue", Arial');
    expect(familiesFromShorthand('1rem system-ui')).toBe('system-ui');
    expect(familiesFromShorthand('menu')).toBeNull();
    expect(splitFamilyList('"Open Sans", Arial, sans-serif !important')).toEqual(['Open Sans', 'Arial', 'sans-serif']);
  });

  it('guesses what a selector styles', () => {
    expect(rolesForSelector('body')).toEqual(['body']);
    expect(rolesForSelector('.prose h2')).toEqual(['headings']);
    expect(rolesForSelector('pre code, kbd')).toEqual(['code']);
    expect(rolesForSelector('.btn-primary')).toEqual(['ui']);
    expect(rolesForSelector('.font-serif')).toEqual([]);
  });
});

describe('scanHtml', () => {
  const html = `<!doctype html><html lang="en"><head>
    <base href="https://cdn.example.com/site/">
    <title> Example  Store </title>
    <meta name="description" content="Things for sale">
    <link rel="stylesheet" href="main.css">
    <link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Inter" onload="this.rel='stylesheet'">
    <link rel="preload" as="font" href="/fonts/brand.woff2" type="font/woff2" crossorigin>
    <link rel="alternate stylesheet" href="contrast.css">
    <script src="https://use.typekit.net/abc1234.js"></script>
    <script>WebFont.load({ google: { families: ['Droid Sans', 'Droid Serif:bold'] } });</script>
    <style>@font-face { font-family: X; src: url(x.woff2); }</style>
    </head><body><h1>Big <br>sale</h1><p style="font-family: Georgia">Hello</p>
    <noscript><link rel="stylesheet" href="noscript.css"></noscript></body></html>`;
  const scan = scanHtml(html, 'https://example.com/shop');

  it('reads page details', () => {
    expect(scan.title).toBe('Example Store');
    expect(scan.description).toBe('Things for sale');
    expect(scan.lang).toBe('en');
    expect(scan.headline).toBe('Big sale');
  });

  it('resolves stylesheets against the base element', () => {
    expect(scan.stylesheets.map((s) => s.url)).toEqual([
      'https://cdn.example.com/site/main.css',
      'https://fonts.googleapis.com/css2?family=Inter',
      'https://cdn.example.com/site/noscript.css',
    ]);
  });

  it('finds preloads, inline styles, style attributes and font loaders', () => {
    expect(scan.preloads).toEqual([{ url: 'https://cdn.example.com/fonts/brand.woff2', type: 'font/woff2' }]);
    expect(scan.inlineStyles).toHaveLength(1);
    expect(scan.styleAttributes).toEqual([{ tag: 'p', value: 'font-family: Georgia' }]);
    expect(scan.scriptStylesheets.map((s) => s.url)).toEqual([
      'https://use.typekit.net/abc1234.css',
      'https://fonts.googleapis.com/css?family=Droid+Sans|Droid+Serif:bold',
    ]);
  });
});

describe('providers', () => {
  it('identifies hosts', () => {
    expect(providerFor('https://fonts.gstatic.com/s/inter/v1/a.woff2', 'https://a.com').id).toBe('google');
    expect(providerFor('https://use.typekit.net/af/abc/1.woff2', 'https://a.com').id).toBe('adobe');
    expect(providerFor('https://cdn.jsdelivr.net/npm/@fontsource/inter/files/a.woff2', 'https://a.com').id).toBe('fontsource');
    expect(providerFor('https://cdn.prod.website-files.com/x/font.woff2', 'https://a.com').label).toBe('Webflow');
    expect(providerFor('https://static.example.com/f.woff2', 'https://www.example.com').id).toBe('self');
    expect(providerFor('data:font/woff2;base64,AA', 'https://a.com').id).toBe('embedded');
    expect(providerFor('https://cdn.other.net/f.woff2', 'https://a.com')).toMatchObject({ id: 'other', label: 'cdn.other.net' });
  });

  it('groups subdomains by site', () => {
    expect(siteOf('static.example.co.uk')).toBe('example.co.uk');
    expect(siteOf('www.example.com')).toBe('example.com');
  });

  it('recognizes icon fonts', () => {
    expect(isIconFamilyName('Font Awesome 6 Free')).toBe(true);
    expect(isIconFamilyName('Material Symbols Outlined')).toBe(true);
    expect(isIconFamilyName('icomoon')).toBe(true);
    expect(isIconFamilyName('Inter')).toBe(false);
  });
});
