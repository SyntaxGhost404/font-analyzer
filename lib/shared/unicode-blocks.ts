export interface UnicodeBlock {
  id: string;
  name: string;
  start: number;
  end: number;
  /** Assigned characters in the block, when it is small enough to list. */
  total?: number;
}

/** Blocks used to summarize which writing systems a font covers. */
export const UNICODE_BLOCKS: UnicodeBlock[] = [
  { id: 'latin', name: 'Basic Latin', start: 0x20, end: 0x7e, total: 95 },
  { id: 'latin-1', name: 'Latin-1 Supplement', start: 0xa0, end: 0xff, total: 96 },
  { id: 'latin-ext-a', name: 'Latin Extended-A', start: 0x100, end: 0x17f, total: 128 },
  { id: 'latin-ext-b', name: 'Latin Extended-B', start: 0x180, end: 0x24f, total: 208 },
  { id: 'ipa', name: 'IPA', start: 0x250, end: 0x2af, total: 96 },
  { id: 'vietnamese', name: 'Vietnamese', start: 0x1ea0, end: 0x1ef9, total: 90 },
  { id: 'greek', name: 'Greek', start: 0x370, end: 0x3ff },
  { id: 'cyrillic', name: 'Cyrillic', start: 0x400, end: 0x4ff, total: 256 },
  { id: 'armenian', name: 'Armenian', start: 0x530, end: 0x58f },
  { id: 'hebrew', name: 'Hebrew', start: 0x590, end: 0x5ff },
  { id: 'arabic', name: 'Arabic', start: 0x600, end: 0x6ff },
  { id: 'devanagari', name: 'Devanagari', start: 0x900, end: 0x97f },
  { id: 'bengali', name: 'Bengali', start: 0x980, end: 0x9ff },
  { id: 'tamil', name: 'Tamil', start: 0xb80, end: 0xbff },
  { id: 'thai', name: 'Thai', start: 0xe00, end: 0xe7f },
  { id: 'georgian', name: 'Georgian', start: 0x10a0, end: 0x10ff },
  { id: 'punctuation', name: 'Punctuation', start: 0x2000, end: 0x206f },
  { id: 'currency', name: 'Currency symbols', start: 0x20a0, end: 0x20cf },
  { id: 'letterlike', name: 'Letterlike symbols', start: 0x2100, end: 0x214f },
  { id: 'numbers', name: 'Number forms', start: 0x2150, end: 0x218f },
  { id: 'arrows', name: 'Arrows', start: 0x2190, end: 0x21ff },
  { id: 'math', name: 'Math operators', start: 0x2200, end: 0x22ff },
  { id: 'box', name: 'Box drawing', start: 0x2500, end: 0x257f, total: 128 },
  { id: 'shapes', name: 'Geometric shapes', start: 0x25a0, end: 0x25ff, total: 96 },
  { id: 'kana', name: 'Japanese kana', start: 0x3040, end: 0x30ff },
  { id: 'cjk', name: 'CJK ideographs', start: 0x4e00, end: 0x9fff },
  { id: 'hangul', name: 'Hangul', start: 0xac00, end: 0xd7a3, total: 11172 },
  { id: 'pua', name: 'Private use (icons)', start: 0xe000, end: 0xf8ff },
  { id: 'emoji', name: 'Pictographs', start: 0x1f300, end: 0x1faff },
];
