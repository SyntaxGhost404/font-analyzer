import { createHash, randomUUID } from 'node:crypto';
import type {
  AnalysisResult,
  AnalysisStage,
  AnalysisWarning,
  ErrorCode,
  FontFaceRecord,
  FontFamilyRecord,
  FontFormat,
  PageInfo,
  StyleGroup,
  SystemFamily,
  UsageRole,
} from '@/lib/shared/types';
import { cleanFamilyName, familyFromFileName, familyKey, nameQuality, slugify } from '@/lib/shared/font-names';
import { errorForStatus, FetchError, safeFetch } from '@/lib/server/net/safe-fetch';
import { fontFromBytes, openFont, sniffFormat } from '@/lib/server/fonts/load';
import { findByName } from '@/lib/server/match/database';
import { buildPropertyMap, familiesFromShorthand, parseCss, resolveVars, rolesForSelector, splitFamilyList, type ParsedCss } from './css';
import {
  coversBasicLatin,
  detectFormat,
  estimateDataUrlBytes,
  isPrivateUseOnly,
  isVariableSource,
  parseSrc,
  parseStyle,
  parseUnicodeRange,
  parseWeight,
  pickBestSource,
} from './font-face';
import { scanHtml, type HtmlScan } from './html';
import { isIconFamilyName, providerFor } from './sources';

export interface ProgressUpdate {
  stage: AnalysisStage;
  done?: number;
  total?: number;
  faces?: number;
}

export interface AnalyzeOptions {
  signal?: AbortSignal;
  onProgress?: (update: ProgressUpdate) => void;
}

const LIMITS = {
  pageBytes: 6 * 1024 * 1024,
  cssBytes: 3 * 1024 * 1024,
  stylesheets: 60,
  importDepth: 4,
  faces: 800,
  families: 80,
  embeddedPerFace: 1_500_000,
  embeddedTotal: 5_000_000,
  concurrency: 6,
};

interface Sheet {
  url?: string;
  base: string;
  origin: 'stylesheet' | 'inline';
  parsed: ParsedCss;
}

const GENERIC = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

// Installed on most devices. A web font listed after one of these is only a fallback.
const COMMON_SYSTEM = new Set([
  'system-ui',
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
  'helvetica neue',
  'helvetica',
  'arial',
  'georgia',
  'times new roman',
  'times',
  'verdana',
  'tahoma',
  'trebuchet ms',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'sfmono-regular',
  'sf mono',
  'menlo',
  'monaco',
  'consolas',
  'courier new',
]);

const SYSTEM_NAMES: Record<string, string> = {
  'system-ui': 'System UI',
  '-apple-system': 'System UI',
  blinkmacsystemfont: 'System UI',
  'ui-sans-serif': 'System UI',
  'ui-serif': 'System serif',
  'ui-monospace': 'System monospace',
  'ui-rounded': 'System rounded',
  'sans-serif': 'Default sans serif',
  serif: 'Default serif',
  monospace: 'Default monospace',
  cursive: 'Default cursive',
};

function hashId(...parts: string[]): string {
  return createHash('sha1').update(parts.join('|')).digest('base64url').slice(0, 12);
}

function resolveUrl(value: string, base: string): string | null {
  try {
    const url = new URL(value.trim(), base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function charsetOf(contentType: string, body: Buffer): string {
  const header = contentType.match(/charset=["']?([\w-]+)/i)?.[1];
  if (header) return header.toLowerCase();
  const head = body.subarray(0, 2048).toString('latin1');
  const meta = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  return meta?.toLowerCase() ?? 'utf-8';
}

function decode(body: Buffer, contentType: string): string {
  const charset = charsetOf(contentType, body);
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

type PageKind = 'html' | 'css' | 'font';

function classify(contentType: string, body: Buffer, url: string): PageKind | null {
  const format = sniffFormat(body);
  if (format && format !== 'svg') return 'font';
  if (/font\/|application\/(?:x-)?font|application\/vnd\.ms-fontobject/.test(contentType)) return 'font';
  if (/text\/css/.test(contentType)) return 'css';
  if (/html|xhtml/.test(contentType)) return 'html';
  const start = body.subarray(0, 1024).toString('utf8').trimStart().toLowerCase();
  if (start.startsWith('<!doctype html') || start.startsWith('<html') || /<head[\s>]/.test(start)) return 'html';
  if (/\.css(?:$|\?)/i.test(new URL(url).pathname) || /@font-face|@import/.test(start)) return 'css';
  return null;
}

async function mapLimit<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index]!;
      index += 1;
      await task(item);
    }
  });
  await Promise.all(workers);
}

interface FamilyBuilder {
  key: string;
  name: string;
  cssNames: Set<string>;
  faces: FontFaceRecord[];
  faceKeys: Set<string>;
  variable: boolean;
  selectors: Set<string>;
  roles: Set<UsageRole>;
  declarations: number;
  fromFileName: boolean;
}

/** Fetches a page and everything it needs to describe its fonts. */
export async function analyzeUrl(inputUrl: string, options: AnalyzeOptions = {}): Promise<AnalysisResult> {
  const started = Date.now();
  const { signal } = options;
  const progress = (update: ProgressUpdate) => options.onProgress?.(update);
  const throwIfAborted = () => {
    if (signal?.aborted) throw new FetchError('ABORTED');
  };

  progress({ stage: 'page' });
  const page = await safeFetch(inputUrl, { signal, maxBytes: LIMITS.pageBytes, timeoutMs: 15_000 });
  if (page.status < 200 || page.status >= 300) throw errorForStatus(page);
  const kind = classify(page.contentType, page.body, page.url);
  if (!kind) {
    throw new FetchError('NOT_HTML', { host: new URL(page.url).host, detail: `Content type ${page.contentType || 'missing'}` });
  }

  const pageInfo: PageInfo = { url: inputUrl, finalUrl: page.url, kind };
  if (kind === 'font') return analyzeFontFile(page.body, page.url, pageInfo, started);

  const warnings: AnalysisWarning[] = [];
  const sheets: Sheet[] = [];
  const failures: Array<{ url: string; code: ErrorCode; status?: number }> = [];
  let bytes = page.body.length;
  let scan: HtmlScan | null = null;
  let depthLimited = false;
  let sheetLimited = false;

  type QueueItem = { url: string; depth: number };
  let queue: QueueItem[] = [];
  let queued = 0;
  const seen = new Set<string>();
  const enqueue = (url: string | null, depth: number) => {
    if (!url || seen.has(url)) return;
    if (depth > LIMITS.importDepth) {
      depthLimited = true;
      return;
    }
    if (seen.size >= LIMITS.stylesheets) {
      sheetLimited = true;
      return;
    }
    seen.add(url);
    queue.push({ url, depth });
    queued += 1;
  };
  const addSheet = (sheet: Sheet, depth: number) => {
    sheets.push(sheet);
    for (const entry of sheet.parsed.imports) enqueue(resolveUrl(entry.url, sheet.base), depth + 1);
  };

  if (kind === 'html') {
    scan = scanHtml(decode(page.body, page.contentType), page.url);
    pageInfo.title = scan.title;
    pageInfo.description = scan.description;
    pageInfo.headline = scan.headline;
    pageInfo.lang = scan.lang;
    for (const css of scan.inlineStyles) addSheet({ base: scan.baseUrl, origin: 'inline', parsed: parseCss(css) }, 0);
    if (scan.styleAttributes.length > 0) {
      const usages = scan.styleAttributes.flatMap(({ tag, value }) => declarationsFromStyleAttribute(tag, value));
      sheets.push({ base: scan.baseUrl, origin: 'inline', parsed: { imports: [], fontFaces: [], usages, customProperties: [] } });
    }
    for (const sheet of scan.stylesheets) enqueue(sheet.url, 0);
    for (const sheet of scan.scriptStylesheets) enqueue(sheet.url, 0);
  } else {
    seen.add(page.url);
    addSheet({ url: page.url, base: page.url, origin: 'stylesheet', parsed: parseCss(decode(page.body, page.contentType)) }, 0);
  }

  let done = 0;
  progress({ stage: 'styles', done, total: queued });
  while (queue.length > 0) {
    throwIfAborted();
    const wave = queue;
    queue = [];
    await mapLimit(wave, LIMITS.concurrency, async (item) => {
      try {
        const response = await safeFetch(item.url, {
          accept: 'text/css,*/*;q=0.1',
          referer: page.url,
          signal,
          maxBytes: LIMITS.cssBytes,
          timeoutMs: 10_000,
        });
        if (response.status < 200 || response.status >= 300) throw errorForStatus(response);
        const text = decode(response.body, response.contentType);
        if (/text\/html/.test(response.contentType) && /^\s*<(?:!doctype|html)/i.test(text)) {
          throw new FetchError('NOT_HTML', { detail: 'Returned a web page instead of CSS' });
        }
        bytes += response.body.length;
        addSheet({ url: response.url, base: response.url, origin: 'stylesheet', parsed: parseCss(text) }, item.depth);
      } catch (error) {
        if (signal?.aborted) throw new FetchError('ABORTED');
        const fetchError = error instanceof FetchError ? error : new FetchError('INTERNAL', { detail: String(error) });
        failures.push({ url: item.url, code: fetchError.code, status: fetchError.status });
      } finally {
        done += 1;
        progress({ stage: 'styles', done, total: queued });
      }
    });
  }
  throwIfAborted();

  // Faces
  const families = new Map<string, FamilyBuilder>();
  const byCssName = new Map<string, FamilyBuilder>();
  let faceCount = 0;
  let embeddedTotal = 0;
  let embeddedDropped = 0;
  let faceLimited = false;
  const preloadUrls = new Set((scan?.preloads ?? []).map((p) => p.url));

  const familyFor = (cssFamily: string, fromFileName = false): FamilyBuilder => {
    const display = fromFileName ? cssFamily : cleanFamilyName(cssFamily);
    const key = familyKey(display);
    let family = families.get(key);
    if (!family) {
      family = {
        key,
        name: display,
        cssNames: new Set(),
        faces: [],
        faceKeys: new Set(),
        variable: false,
        selectors: new Set(),
        roles: new Set(),
        declarations: 0,
        fromFileName,
      };
      families.set(key, family);
    }
    family.cssNames.add(cssFamily);
    byCssName.set(familyKey(cssFamily), family);
    return family;
  };

  for (const sheet of sheets) {
    for (const raw of sheet.parsed.fontFaces) {
      if (faceCount >= LIMITS.faces) {
        faceLimited = true;
        break;
      }
      const entries = parseSrc(raw.src);
      const best = pickBestSource(entries);
      if (!best) continue;
      let src = best.entry.value;
      let embeddedBytes: number | undefined;
      if (src.startsWith('data:')) {
        embeddedBytes = estimateDataUrlBytes(src);
        if (embeddedBytes > LIMITS.embeddedPerFace || embeddedTotal + embeddedBytes > LIMITS.embeddedTotal) {
          embeddedDropped += 1;
          continue;
        }
        embeddedTotal += embeddedBytes;
      } else {
        const absolute = resolveUrl(src, sheet.base);
        if (!absolute) continue;
        src = absolute;
      }
      const weight = parseWeight(raw.weight);
      const style = parseStyle(raw.style);
      const ranges = parseUnicodeRange(raw.unicodeRange);
      const family = familyFor(raw.family);
      const faceKey = `${src}|${weight.min}-${weight.max}|${style}|${raw.unicodeRange ?? ''}`;
      if (family.faceKeys.has(faceKey)) continue;
      family.faceKeys.add(faceKey);
      if (weight.min !== weight.max || entries.some(isVariableSource)) family.variable = true;
      faceCount += 1;
      family.faces.push({
        id: hashId(raw.family, faceKey),
        cssFamily: raw.family,
        weightMin: weight.min,
        weightMax: weight.max,
        style,
        styleRaw: raw.style?.trim() || 'normal',
        stretch: raw.stretch && raw.stretch.trim() !== 'normal' ? raw.stretch.trim() : undefined,
        unicodeRange: raw.unicodeRange?.trim() || undefined,
        coversLatin: coversBasicLatin(ranges),
        display: raw.display?.trim() || undefined,
        format: best.format,
        src,
        referer: page.url,
        origin: sheet.origin,
        cssUrl: sheet.url,
        embeddedBytes,
      });
    }
  }

  // Preloaded font files that no stylesheet declares, usually loaded by scripts.
  const declared = new Set([...families.values()].flatMap((f) => f.faces.map((face) => face.src)));
  for (const preload of scan?.preloads ?? []) {
    if (declared.has(preload.url) || faceCount >= LIMITS.faces) continue;
    const format = detectFormat({ value: preload.url, format: preload.type?.replace(/^font\//, '') });
    if (format === 'svg' || format === 'embedded-opentype') continue;
    const name = familyFromFileName(new URL(preload.url).pathname);
    if (!name || name.length < 2) continue;
    const family = familyFor(name, true);
    faceCount += 1;
    family.faces.push({
      id: hashId(name, preload.url),
      cssFamily: name,
      weightMin: 400,
      weightMax: 400,
      style: 'normal',
      styleRaw: 'normal',
      coversLatin: true,
      format,
      src: preload.url,
      referer: page.url,
      origin: 'preload',
    });
  }
  progress({ stage: 'fonts', faces: faceCount });

  // Usage
  const properties = buildPropertyMap(sheets.flatMap((s) => s.parsed.customProperties));
  const system = new Map<string, SystemFamily & { roleSet: Set<UsageRole> }>();
  for (const sheet of sheets) {
    for (const usage of sheet.parsed.usages) {
      const roles = rolesForSelector(usage.selector);
      for (const value of resolveVars(usage.value, properties)) {
        const names = splitFamilyList(value);
        if (names.length === 0) continue;
        let fallbackOnly = false;
        let matched = false;
        for (const name of names) {
          const lower = name.toLowerCase();
          const family = byCssName.get(familyKey(name));
          if (family) {
            if (!fallbackOnly) {
              family.declarations += 1;
              if (family.selectors.size < 16) family.selectors.add(usage.selector.slice(0, 120));
              for (const role of roles) family.roles.add(role);
            }
            matched = true;
            break;
          }
          if (COMMON_SYSTEM.has(lower)) fallbackOnly = true;
        }
        const first = names[0]!;
        const firstLower = first.toLowerCase();
        if (!byCssName.has(familyKey(first)) && (!matched || fallbackOnly) && !/^var\(/.test(first)) {
          const display = SYSTEM_NAMES[firstLower] ?? (GENERIC.has(firstLower) ? first : cleanFamilyName(first));
          const entry = system.get(display) ?? { name: display, stack: names.join(', '), roles: [], declarations: 0, roleSet: new Set<UsageRole>() };
          entry.declarations += 1;
          for (const role of roles) entry.roleSet.add(role);
          system.set(display, entry);
        }
      }
    }
  }

  // Families
  const records: FontFamilyRecord[] = [];
  for (const builder of families.values()) {
    if (builder.faces.length === 0) continue;
    const styles = groupStyles(builder.faces);
    const primary = builder.faces.find((f) => f.id === styles[0]?.primaryFaceId) ?? builder.faces[0]!;
    const provider = providerFor(primary.src, page.url, primary.cssUrl);
    const allPrivateUse = builder.faces.every((face) => face.unicodeRange && isPrivateUseOnly(parseUnicodeRange(face.unicodeRange)));
    const iconSelectors = [...builder.selectors].filter((s) => /icon|::?before|::?after|\[class[*^]=|\.fa[-\s.]|\.fa$/i.test(s)).length;
    const isIcon =
      isIconFamilyName(builder.name) ||
      [...builder.cssNames].some(isIconFamilyName) ||
      provider.id === 'fontawesome' ||
      allPrivateUse ||
      (builder.selectors.size >= 2 && iconSelectors / builder.selectors.size > 0.6);
    const quality = builder.fromFileName ? 'filename' : nameQuality([...builder.cssNames][0] ?? builder.name);
    const google = quality === 'clean' ? findByName(builder.name) : undefined;
    records.push({
      id: slugify(builder.name) + '-' + hashId(builder.key).slice(0, 6),
      name: builder.name,
      nameQuality: quality,
      cssNames: [...builder.cssNames],
      provider,
      kind: isIcon ? 'icon' : 'text',
      faces: builder.faces,
      styles,
      isVariable: builder.variable,
      formats: [...new Set(builder.faces.map((f) => f.format))] as FontFormat[],
      usage: { roles: sortRoles([...builder.roles]), selectors: [...builder.selectors], declarations: builder.declarations },
      googleFont: google ? { family: google.family, category: google.category } : undefined,
      preloaded: builder.faces.some((face) => preloadUrls.has(face.src)),
    });
  }

  records.sort((a, b) => familyScore(b) - familyScore(a) || a.name.localeCompare(b.name));
  const familyLimited = records.length > LIMITS.families;
  const finalFamilies = records.slice(0, LIMITS.families);

  const systemFamilies: SystemFamily[] = [...system.values()]
    .filter((entry) => entry.roleSet.size > 0)
    .sort((a, b) => b.declarations - a.declarations)
    .slice(0, 6)
    .map(({ roleSet, ...entry }) => ({ ...entry, roles: sortRoles([...roleSet]) }));

  // Warnings
  if (failures.length > 0) {
    warnings.push({
      code: 'STYLESHEET_FAILED',
      message:
        failures.length === 1
          ? 'One stylesheet couldn’t be loaded, so some fonts may be missing.'
          : `${failures.length} stylesheets couldn’t be loaded, so some fonts may be missing.`,
      detail: failures
        .slice(0, 10)
        .map((f) => `${f.url} (${f.code}${f.status ? ` ${f.status}` : ''})`)
        .join('\n'),
    });
  }
  const textFamilies = finalFamilies.filter((f) => f.kind === 'text').length;
  if (scan && scan.scriptFontHints.length > 0) {
    warnings.push({
      code: 'JS_LOADED_FONTS',
      message:
        textFamilies === 0
          ? 'This page loads its fonts with JavaScript, which this scan doesn’t run.'
          : 'Some fonts on this page load with JavaScript and may not be listed.',
      detail: [...new Set(scan.scriptFontHints)].join(', '),
    });
  } else if (scan && textFamilies === 0 && scan.bodyTextLength < 400 && scan.scriptCount >= 3) {
    warnings.push({
      code: 'JS_LOADED_FONTS',
      message: 'This page builds its content with JavaScript, so fonts added later won’t show up here.',
    });
  }
  if (sheetLimited || faceLimited || familyLimited) {
    warnings.push({ code: 'LIMIT_REACHED', message: 'This page has more fonts than one scan covers. The most used ones are listed.' });
  }
  if (depthLimited) {
    warnings.push({ code: 'IMPORT_DEPTH', message: 'Some stylesheets are nested too deeply to follow.' });
  }
  if (embeddedDropped > 0) {
    warnings.push({ code: 'EMBEDDED_TOO_LARGE', message: 'Some fonts embedded in the CSS were too large to include.' });
  }

  return {
    id: randomUUID(),
    url: inputUrl,
    page: pageInfo,
    families: finalFamilies,
    systemFamilies,
    stats: {
      stylesheets: seen.size + sheets.filter((s) => s.origin === 'inline').length,
      stylesheetsFailed: failures.length,
      faces: faceCount,
      families: finalFamilies.length,
      bytes,
    },
    warnings,
    analyzedAt: Date.now(),
    durationMs: Date.now() - started,
  };
}

function declarationsFromStyleAttribute(tag: string, style: string) {
  const usages: ParsedCss['usages'] = [];
  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (property === 'font-family') usages.push({ selector: tag, value });
    else if (property === 'font') {
      const families = familiesFromShorthand(value);
      if (families) usages.push({ selector: tag, value: families });
    }
  }
  return usages;
}

const ROLE_ORDER: UsageRole[] = ['body', 'headings', 'ui', 'code'];

function sortRoles(roles: UsageRole[]): UsageRole[] {
  return ROLE_ORDER.filter((role) => roles.includes(role));
}

function familyScore(family: FontFamilyRecord): number {
  if (family.kind === 'icon') return -1000 + family.usage.declarations;
  const roleWeight: Record<UsageRole, number> = { body: 8, headings: 6, ui: 3, code: 2 };
  const roles = family.usage.roles.reduce((total, role) => total + roleWeight[role], 0);
  const used = family.usage.declarations > 0 ? 20 : 0;
  return used + roles + Math.log2(1 + family.usage.declarations) * 2 + (family.preloaded ? 2 : 0) + Math.min(4, family.styles.length) * 0.25;
}

function groupStyles(faces: FontFaceRecord[]): StyleGroup[] {
  const groups = new Map<string, FontFaceRecord[]>();
  for (const face of faces) {
    const key = `${face.weightMin}-${face.weightMax}|${face.style}|${face.stretch ?? ''}`;
    const list = groups.get(key) ?? [];
    list.push(face);
    groups.set(key, list);
  }
  const styles: StyleGroup[] = [];
  for (const [key, list] of groups) {
    const primary = list.find((f) => f.coversLatin && !f.unicodeRange?.includes('U+0100')) ?? list.find((f) => f.coversLatin) ?? list[0]!;
    styles.push({
      key,
      weightMin: list[0]!.weightMin,
      weightMax: list[0]!.weightMax,
      style: list[0]!.style,
      stretch: list[0]!.stretch,
      faceIds: list.map((f) => f.id),
      primaryFaceId: primary.id,
    });
  }
  // Regular first, then by weight, uprights before italics.
  const distanceFromRegular = (s: StyleGroup) => (s.weightMin <= 400 && s.weightMax >= 400 ? 0 : Math.min(Math.abs(s.weightMin - 400), Math.abs(s.weightMax - 400)));
  styles.sort((a, b) => {
    const italic = (s: StyleGroup) => (s.style === 'normal' ? 0 : 1);
    return a.weightMin - b.weightMin || italic(a) - italic(b) || distanceFromRegular(a) - distanceFromRegular(b);
  });
  return styles;
}

/** The submitted URL was a font file. Describe that single font. */
function analyzeFontFile(body: Buffer, url: string, pageInfo: PageInfo, started: number): AnalysisResult {
  const loaded = fontFromBytes(body, url);
  const font = openFont(loaded);
  const fileName = new URL(url).pathname.split('/').pop() ?? 'font';
  const name = font.familyName?.trim() || familyFromFileName(fileName);
  const os2 = font['OS/2'];
  const weight = os2?.usWeightClass && os2.usWeightClass >= 1 && os2.usWeightClass <= 1000 ? os2.usWeightClass : 400;
  const wght = font.variationAxes?.wght;
  const italic = Boolean(os2?.fsSelection?.italic) || (font.italicAngle ?? 0) !== 0;
  const face: FontFaceRecord = {
    id: hashId(name, url),
    cssFamily: name,
    weightMin: wght ? Math.round(wght.min) : weight,
    weightMax: wght ? Math.round(wght.max) : weight,
    style: italic ? 'italic' : 'normal',
    styleRaw: italic ? 'italic' : 'normal',
    coversLatin: true,
    format: loaded.format === 'collection' ? 'collection' : loaded.format,
    src: url,
    referer: url,
    origin: 'direct',
  };
  const google = findByName(name);
  const record: FontFamilyRecord = {
    id: slugify(name) + '-' + hashId(url).slice(0, 6),
    name,
    nameQuality: 'clean',
    cssNames: [name],
    provider: providerFor(url, url),
    kind: isIconFamilyName(name) ? 'icon' : 'text',
    faces: [face],
    styles: groupStyles([face]),
    isVariable: Boolean(wght),
    formats: [face.format],
    usage: { roles: [], selectors: [], declarations: 0 },
    googleFont: google ? { family: google.family, category: google.category } : undefined,
    preloaded: false,
  };
  return {
    id: randomUUID(),
    url: pageInfo.url,
    page: { ...pageInfo, title: font.fullName ?? name },
    families: [record],
    systemFamilies: [],
    stats: { stylesheets: 0, stylesheetsFailed: 0, faces: 1, families: 1, bytes: body.length },
    warnings: [],
    analyzedAt: Date.now(),
    durationMs: Date.now() - started,
  };
}
