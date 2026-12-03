// Contracts shared by the API routes and the client.

export type ErrorCode =
  | 'INVALID_URL'
  | 'UNSUPPORTED_SCHEME'
  | 'BLOCKED_ADDRESS'
  | 'DNS_FAILED'
  | 'CONNECTION_FAILED'
  | 'TIMEOUT'
  | 'TLS_FAILED'
  | 'TOO_MANY_REDIRECTS'
  | 'HTTP_ERROR'
  | 'BLOCKED_BY_SITE'
  | 'NOT_HTML'
  | 'TOO_LARGE'
  | 'NOT_A_FONT'
  | 'FONT_PARSE_FAILED'
  | 'RATE_LIMITED'
  | 'BAD_REQUEST'
  | 'ABORTED'
  | 'OFFLINE'
  | 'INTERNAL';

export interface ApiErrorPayload {
  code: ErrorCode;
  /** One sentence a person can act on. */
  message: string;
  /** What to try next. */
  hint?: string;
  /** Technical detail for diagnosis, shown behind a toggle. */
  detail?: string;
  status?: number;
  host?: string;
  retryAfter?: number;
  requestId?: string;
}

export type FontFormat =
  | 'woff2'
  | 'woff'
  | 'truetype'
  | 'opentype'
  | 'collection'
  | 'embedded-opentype'
  | 'svg'
  | 'unknown';

export type ProviderId =
  | 'google'
  | 'bunny'
  | 'adobe'
  | 'fontshare'
  | 'fontsource'
  | 'monotype'
  | 'hoefler'
  | 'typotheque'
  | 'fontawesome'
  | 'builder'
  | 'cdn'
  | 'self'
  | 'embedded'
  | 'other';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Short licensing note. Never legal advice. */
  licenseNote: string;
  /** True when the provider's fonts are known to be free to reuse. */
  openLicense: boolean;
}

export type FontStyleKind = 'normal' | 'italic' | 'oblique';

export interface FontFaceRecord {
  id: string;
  /** Family name exactly as declared in CSS. */
  cssFamily: string;
  weightMin: number;
  weightMax: number;
  style: FontStyleKind;
  /** Raw font-style value, e.g. "oblique 0deg 10deg". */
  styleRaw: string;
  stretch?: string;
  unicodeRange?: string;
  /** True when the unicode-range includes basic Latin capitals, or there is no range. */
  coversLatin: boolean;
  display?: string;
  format: FontFormat;
  /** Absolute http(s) URL or a data: URL. */
  src: string;
  /** Page or stylesheet URL to send as Referer when fetching the file. */
  referer: string;
  /** Where the face was found. */
  origin: 'stylesheet' | 'inline' | 'preload' | 'direct';
  /** Stylesheet that declared it, when known. */
  cssUrl?: string;
  /** Approximate size of embedded data URL fonts, in bytes. */
  embeddedBytes?: number;
}

export interface StyleGroup {
  key: string;
  weightMin: number;
  weightMax: number;
  style: FontStyleKind;
  stretch?: string;
  /** Faces for this style, one per unicode-range subset. */
  faceIds: string[];
  /** Face to use for previews, metadata and matching. */
  primaryFaceId: string;
}

export type UsageRole = 'body' | 'headings' | 'code' | 'ui';

export type NameQuality = 'clean' | 'obfuscated' | 'filename';

export interface FontFamilyRecord {
  id: string;
  /** Display name, cleaned of build hashes. */
  name: string;
  nameQuality: NameQuality;
  cssNames: string[];
  provider: ProviderInfo;
  kind: 'text' | 'icon';
  faces: FontFaceRecord[];
  styles: StyleGroup[];
  isVariable: boolean;
  formats: FontFormat[];
  usage: {
    roles: UsageRole[];
    selectors: string[];
    declarations: number;
  };
  /** Set when a Google Fonts family has the same name. */
  googleFont?: { family: string; category: string };
  preloaded: boolean;
}

export interface PageInfo {
  url: string;
  finalUrl: string;
  title?: string;
  description?: string;
  headline?: string;
  lang?: string;
  /** What the submitted URL turned out to be. */
  kind: 'html' | 'css' | 'font';
}

export interface AnalysisWarning {
  code:
    | 'STYLESHEET_FAILED'
    | 'JS_LOADED_FONTS'
    | 'LIMIT_REACHED'
    | 'EMBEDDED_TOO_LARGE'
    | 'LOCAL_ONLY'
    | 'IMPORT_DEPTH';
  message: string;
  detail?: string;
}

export interface SystemFamily {
  /** Display name, e.g. "System UI" or "Helvetica Neue". */
  name: string;
  /** The family list as written in CSS. */
  stack: string;
  roles: UsageRole[];
  declarations: number;
}

export interface AnalysisResult {
  id: string;
  url: string;
  page: PageInfo;
  families: FontFamilyRecord[];
  /** Fonts the page asks for without loading them, so each device uses its own copy. */
  systemFamilies: SystemFamily[];
  stats: {
    stylesheets: number;
    stylesheetsFailed: number;
    faces: number;
    families: number;
    bytes: number;
  };
  warnings: AnalysisWarning[];
  analyzedAt: number;
  durationMs: number;
}

export type AnalysisStage = 'page' | 'styles' | 'fonts' | 'done';

export type AnalyzeEvent =
  | { type: 'start'; url: string; requestId: string }
  | {
      type: 'progress';
      stage: AnalysisStage;
      done?: number;
      total?: number;
      faces?: number;
    }
  | { type: 'result'; result: AnalysisResult }
  | { type: 'error'; error: ApiErrorPayload };

export interface VariationAxisInfo {
  tag: string;
  name: string;
  min: number;
  default: number;
  max: number;
}

export interface FeatureInfo {
  tag: string;
  name: string;
  /** Features a person can switch on or off in a preview. */
  toggleable: boolean;
}

export interface CoverageGroup {
  id: string;
  name: string;
  count: number;
  total?: number;
}

export interface EmbeddingInfo {
  level: 'installable' | 'editable' | 'preview' | 'restricted';
  noSubsetting: boolean;
  bitmapOnly: boolean;
}

export interface FontDetails {
  names: {
    family?: string;
    subfamily?: string;
    fullName?: string;
    postscriptName?: string;
    version?: string;
    copyright?: string;
    trademark?: string;
    manufacturer?: string;
    designer?: string;
    description?: string;
    vendorUrl?: string;
    designerUrl?: string;
    license?: string;
    licenseUrl?: string;
    sampleText?: string;
  };
  file: {
    container: string;
    outlines: 'TrueType' | 'CFF' | 'CFF2' | 'Unknown';
    bytes: number;
    color: boolean;
    created?: string;
    modified?: string;
  };
  metrics: {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    lineGap: number;
    capHeight: number;
    xHeight: number;
    italicAngle: number;
  };
  classification: {
    weightClass?: number;
    widthClass?: number;
    vendorId?: string;
    monospace: boolean;
    italic: boolean;
  };
  embedding?: EmbeddingInfo;
  axes: VariationAxisInfo[];
  instances: Array<{ name: string; coordinates: Record<string, number> }>;
  features: FeatureInfo[];
  glyphCount: number;
  characterCount: number;
  coverage: CoverageGroup[];
  /** Supported code points as inclusive [start, end] ranges. */
  codepoints: Array<[number, number]>;
}

export type MatchLabel = 'Same font' | 'Very close' | 'Close match' | 'Similar' | 'Rough match';

export interface Alternative {
  family: string;
  category: string;
  /** 0 to 100, higher is closer. */
  score: number;
  label: MatchLabel;
  reason: string;
  source: 'name' | 'curated' | 'visual';
  url: string;
}

export interface AlternativesResponse {
  family: string;
  /** How the original was compared. */
  method: 'visual' | 'name';
  alternatives: Alternative[];
  /** Category the original most resembles, from its nearest neighbors. */
  looksLike?: string;
  note?: string;
}
