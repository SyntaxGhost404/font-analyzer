// Minimal typings for the parts of fontkit 3 this project reads.
declare module 'fontkit' {
  export type LocalizedString = Record<string, string>;

  export interface NameTable {
    records: Record<string, LocalizedString | Record<string, LocalizedString> | undefined>;
  }

  export interface FsTypeFlags {
    noEmbedding: boolean;
    viewOnly: boolean;
    editable: boolean;
    noSubsetting: boolean;
    bitmapOnly: boolean;
  }

  export interface OS2Table {
    version: number;
    xAvgCharWidth: number;
    usWeightClass: number;
    usWidthClass: number;
    fsType: FsTypeFlags;
    panose: number[];
    vendorID: string;
    fsSelection: Record<string, boolean>;
    typoAscender: number;
    typoDescender: number;
    typoLineGap: number;
    winAscent: number;
    winDescent: number;
    xHeight?: number;
    capHeight?: number;
  }

  export interface VariationAxis {
    name: string;
    min: number;
    default: number;
    max: number;
  }

  export interface GlyphPath {
    commands: Array<{ command: string; args: number[] }>;
    toSVG(): string;
  }

  export interface Glyph {
    id: number;
    name?: string;
    advanceWidth: number;
    codePoints: number[];
    path: GlyphPath;
  }

  export interface Font {
    type: string;
    postscriptName: string | null;
    fullName: string | null;
    familyName: string | null;
    subfamilyName: string | null;
    copyright: string | null;
    version: string | null;
    unitsPerEm: number;
    ascent: number;
    descent: number;
    lineGap: number;
    underlinePosition: number;
    underlineThickness: number;
    italicAngle: number;
    capHeight: number;
    xHeight: number;
    numGlyphs: number;
    characterSet: number[];
    availableFeatures: string[];
    variationAxes: Record<string, VariationAxis>;
    namedVariations: Record<string, Record<string, number>>;
    directory: { tables: Record<string, unknown> };
    name?: NameTable;
    'OS/2'?: OS2Table;
    post?: { italicAngle: number; isFixedPitch: number };
    head?: { unitsPerEm: number; created?: number[]; modified?: number[] };
    glyphForCodePoint(codePoint: number): Glyph;
    hasGlyphForCodePoint(codePoint: number): boolean;
    getVariation(settings: Record<string, number> | string): Font;
  }

  export interface FontCollection {
    type: 'TTC' | 'DFont';
    fonts: Font[];
  }

  export function create(buffer: Buffer | Uint8Array, postscriptName?: string | null): Font | FontCollection;
}
