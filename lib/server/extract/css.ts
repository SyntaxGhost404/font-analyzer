import * as csstree from 'css-tree';
import type { UsageRole } from '@/lib/shared/types';
import { unquoteFamily } from '@/lib/shared/font-names';
import { splitTopLevel } from './font-face';

export interface RawFontFace {
  family: string;
  src: string;
  weight?: string;
  style?: string;
  stretch?: string;
  unicodeRange?: string;
  display?: string;
}

export interface FamilyUsage {
  selector: string;
  /** A font-family list, already extracted from font shorthands. */
  value: string;
}

export interface ParsedCss {
  imports: Array<{ url: string; media?: string }>;
  fontFaces: RawFontFace[];
  usages: FamilyUsage[];
  customProperties: Array<{ name: string; value: string }>;
}

const MAX_USAGES = 6000;
const MAX_PROPERTIES = 8000;

const SYSTEM_FONT_KEYWORDS = new Set(['caption', 'icon', 'menu', 'message-box', 'small-caption', 'status-bar']);
const CSS_WIDE = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);

/** Extracts the family list from a font shorthand, e.g. "italic 700 16px/1.4 Inter, sans-serif". */
export function familiesFromShorthand(value: string): string | null {
  const v = value.trim();
  if (!v || SYSTEM_FONT_KEYWORDS.has(v.toLowerCase()) || CSS_WIDE.has(v.toLowerCase())) return null;
  const size =
    /(?:^|\s)(?:(?:\d*\.?\d+)(?:px|pt|pc|em|rem|ex|ch|cap|ic|lh|rlh|vw|vh|vi|vb|vmin|vmax|svh|lvh|dvh|cqw|cqh|q|mm|cm|in|%)|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|larger|smaller|(?:calc|clamp|min|max|var)\((?:[^()]|\([^()]*\))*\))(?:\s*\/\s*(?:[^\s,]+|(?:calc|clamp|min|max|var)\((?:[^()]|\([^()]*\))*\)))?\s+(.+)$/i;
  const match = v.match(size);
  return match?.[1]?.trim() ?? null;
}

/** Splits a font-family list into names, without quotes. */
export function splitFamilyList(value: string): string[] {
  return splitTopLevel(value.replace(/!important\s*$/i, ''))
    .map((part) => unquoteFamily(part))
    .filter((name) => name.length > 0 && name.length < 120);
}

function preludeText(node: csstree.CssNode | null | undefined): string {
  if (!node) return '';
  if (node.type === 'Raw') return node.value.trim();
  return csstree.generate(node).trim();
}

function valueText(node: csstree.CssNode): string {
  if (node.type === 'Raw') return node.value.trim();
  return csstree.generate(node).trim();
}

function parseImportPrelude(prelude: string): { url: string; media?: string } | null {
  const match = prelude.match(/^(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)|"([^"]*)"|'([^']*)')\s*(.*)$/i);
  if (!match) return null;
  const url = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5] ?? '').trim();
  if (!url) return null;
  const rest = (match[6] ?? '').replace(/layer(?:\([^)]*\))?/i, '').replace(/supports\((?:[^()]|\([^()]*\))*\)/i, '').trim();
  return { url, media: rest || undefined };
}

/** Parses a stylesheet and returns what matters for fonts. Tolerates broken CSS. */
export function parseCss(css: string): ParsedCss {
  const result: ParsedCss = { imports: [], fontFaces: [], usages: [], customProperties: [] };
  collect(css, result, '', 0);
  return result;
}

function collect(css: string, result: ParsedCss, parentSelector: string, depth: number) {
  let ast: csstree.CssNode;
  try {
    ast = csstree.parse(css, {
      parseValue: false,
      parseRulePrelude: false,
      parseAtrulePrelude: false,
      parseCustomProperty: false,
      onParseError: () => undefined,
    });
  } catch {
    return;
  }

  csstree.walk(ast, {
    enter(node: csstree.CssNode) {
      if (node.type === 'Atrule') {
        const name = node.name.toLowerCase();
        if (name === 'import') {
          const parsed = parseImportPrelude(preludeText(node.prelude));
          if (parsed) result.imports.push(parsed);
        } else if (name === 'font-face' && node.block) {
          const face: Partial<RawFontFace> = {};
          node.block.children.forEach((child) => {
            if (child.type !== 'Declaration') return;
            const value = valueText(child.value);
            switch (child.property.toLowerCase()) {
              case 'font-family':
                face.family = unquoteFamily(value);
                break;
              case 'src':
                face.src = value;
                break;
              case 'font-weight':
                face.weight = value;
                break;
              case 'font-style':
                face.style = value;
                break;
              case 'font-stretch':
              case 'font-width':
                face.stretch = value;
                break;
              case 'unicode-range':
                face.unicodeRange = value;
                break;
              case 'font-display':
                face.display = value;
                break;
              default:
                break;
            }
          });
          if (face.family && face.src) result.fontFaces.push(face as RawFontFace);
          return csstree.walk.skip;
        }
        return undefined;
      }

      if (node.type === 'Declaration') {
        const context = this as unknown as { rule?: csstree.Rule | null; atrule?: csstree.Atrule | null };
        const property = node.property.toLowerCase();
        if (property.startsWith('--')) {
          if (result.customProperties.length < MAX_PROPERTIES) {
            result.customProperties.push({ name: node.property, value: valueText(node.value) });
          }
          return undefined;
        }
        if (property !== 'font-family' && property !== 'font') return undefined;
        if (result.usages.length >= MAX_USAGES) return undefined;
        const selector = joinSelector(parentSelector, context.rule ? preludeText(context.rule.prelude) : '');
        const raw = valueText(node.value);
        const value = property === 'font' ? familiesFromShorthand(raw) : raw;
        if (value && !CSS_WIDE.has(value.toLowerCase())) result.usages.push({ selector: selector || ':root', value });
        return undefined;
      }

      // css-tree keeps some nested rules as raw text. Parse those again with the parent selector.
      if (node.type === 'Raw' && depth < 3 && node.value.includes('{')) {
        const context = this as unknown as { rule?: csstree.Rule | null };
        if (context.rule) collect(node.value, result, joinSelector(parentSelector, preludeText(context.rule.prelude)), depth + 1);
      }
      return undefined;
    },
  });
}

function joinSelector(parent: string, child: string): string {
  if (!parent) return child;
  if (!child) return parent;
  return child.includes('&') ? child.replace(/&/g, parent) : `${parent} ${child}`;
}

// Custom properties

export type PropertyMap = Map<string, string[]>;

export function buildPropertyMap(entries: Array<{ name: string; value: string }>): PropertyMap {
  const map: PropertyMap = new Map();
  for (const { name, value } of entries) {
    const list = map.get(name) ?? [];
    if (!list.includes(value) && list.length < 8) list.push(value);
    map.set(name, list);
  }
  return map;
}

const VAR = /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\((?:[^()]|\([^()]*\))*\))*))?\)/;

/**
 * Expands var() references in a value. A property can have several values
 * (themes, media queries), so this returns each combination, up to a limit.
 */
export function resolveVars(value: string, properties: PropertyMap, depth = 0): string[] {
  if (depth > 6 || !value.includes('var(')) return [value];
  const match = value.match(VAR);
  if (!match) return [value];
  const [whole, name, fallback] = match;
  const candidates = properties.get(name!) ?? (fallback !== undefined ? [fallback] : []);
  if (candidates.length === 0) {
    return resolveVars(value.replace(whole, ''), properties, depth + 1);
  }
  const out: string[] = [];
  for (const candidate of candidates) {
    for (const expanded of resolveVars(value.replace(whole, candidate), properties, depth + 1)) {
      if (!out.includes(expanded)) out.push(expanded);
      if (out.length >= 6) return out;
    }
  }
  return out;
}

// Roles
const ROLE_PATTERNS: Array<[UsageRole, RegExp]> = [
  ['code', /(?:^|[\s>+~(,])(?:code|pre|kbd|samp|tt|var)\b|\.(?:[\w-]*mono[\w-]*|code|hljs|highlight|shiki|prism)\b|\[class\*=["']?(?:mono|code)/i],
  ['headings', /(?:^|[\s>+~(,])h[1-6]\b|\.(?:h[1-6]|[\w-]*(?:heading|headline|title|display|hero|masthead)[\w-]*)\b|\[class\*=["']?(?:heading|title|display)/i],
  ['ui', /(?:^|[\s>+~(,])(?:button|input|select|textarea|label|nav|menu|option|legend|figcaption|caption|th|small|sup|sub)\b|\.(?:[\w-]*(?:btn|button|nav|menu|tab|badge|tag|chip|label|caption|eyebrow|kicker|overline|meta|footer|header)[\w-]*)\b/i],
  ['body', /(?:^|[\s>+~(,])(?:html|body|p|article|main|section|li|dd|blockquote|td)\b|:root|^\*$|\.(?:[\w-]*(?:body|text|copy|prose|content|article|paragraph|lead|rich|entry|post)[\w-]*)\b/i],
];

/** Guesses what a selector styles: body text, headings, code or interface elements. */
export function rolesForSelector(selector: string): UsageRole[] {
  const roles = new Set<UsageRole>();
  for (const part of splitTopLevel(selector).slice(0, 12)) {
    // The rightmost compound selector is what the rule styles.
    const compounds = part.trim().split(/\s*[\s>+~]\s*/).filter(Boolean);
    const subject = compounds[compounds.length - 1] ?? part;
    for (const [role, pattern] of ROLE_PATTERNS) {
      if (pattern.test(` ${subject}`)) {
        roles.add(role);
        break;
      }
    }
  }
  return [...roles];
}
