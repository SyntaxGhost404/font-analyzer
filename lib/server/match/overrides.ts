// Hand-picked free alternatives for well known commercial and system fonts.
// Each pairing is documented by the font's own description on Google Fonts
// or by repeated independent recommendations:
//   Metric compatible: Arimo (Arial), Tinos (Times New Roman), Cousine
//   (Courier New), Carlito (Calibri), Caladea (Cambria), Gelasio (Georgia).
//   Arial shares its character widths with Helvetica.
//   Based on: Jost (Futura homage), Libre Franklin (Franklin Gothic),
//   Libre Baskerville (1941 ATF Baskerville), Oswald and League Gothic
//   (Alternate Gothic), Fira Sans (built on FF Meta), EB Garamond and
//   Cormorant Garamond (Garamond), Bodoni Moda and Libre Bodoni (Bodoni),
//   Libre Caslon Text (Caslon), Courier Prime (Courier).
//   Common stand-ins: Inter (SF Pro, Helvetica Neue), Montserrat (Gotham),
//   Figtree (Proxima Nova), Manrope (Avenir), Plus Jakarta Sans and DM Sans
//   (Circular), Open Sans (same designer as Segoe UI).

export type OverrideKind = 'metric' | 'based' | 'common';

export interface Override {
  family: string;
  kind: OverrideKind;
  reason: string;
}

const metric = (family: string, original: string): Override => ({
  family,
  kind: 'metric',
  reason: `Same letter widths as ${original}, so text keeps its layout.`,
});
const based = (family: string, original: string): Override => ({ family, kind: 'based', reason: `Free font based on ${original}.` });
const common = (family: string, original: string): Override => ({
  family,
  kind: 'common',
  reason: `Often used as a free stand-in for ${original}.`,
});

const TABLE: Array<[string[], Override[]]> = [
  [['arial', 'arial mt', 'liberation sans'], [metric('Arimo', 'Arial')]],
  [['helvetica', 'helvetica neue', 'neue helvetica', 'neue haas grotesk', 'neue haas unica', 'nimbus sans'], [metric('Arimo', 'Arial and Helvetica'), common('Inter', 'Helvetica')]],
  [['times', 'times new roman', 'liberation serif', 'nimbus roman'], [metric('Tinos', 'Times New Roman')]],
  [['courier', 'courier new', 'liberation mono'], [metric('Cousine', 'Courier New'), based('Courier Prime', 'Courier')]],
  [['calibri'], [metric('Carlito', 'Calibri')]],
  [['cambria'], [metric('Caladea', 'Cambria')]],
  [['georgia'], [metric('Gelasio', 'Georgia')]],
  [['futura', 'futura pt', 'futura std', 'futura now'], [based('Jost', 'Futura')]],
  [['franklin gothic', 'itc franklin gothic', 'franklin gothic urw'], [based('Libre Franklin', 'Franklin Gothic')]],
  [['baskerville', 'itc new baskerville', 'baskerville urw', 'mrs eaves'], [based('Libre Baskerville', 'Baskerville')]],
  [['alternate gothic', 'alternate gothic atf', 'news gothic condensed'], [based('Oswald', 'Alternate Gothic'), based('League Gothic', 'Alternate Gothic')]],
  [['ff meta', 'meta', 'meta pro', 'ff meta pro', 'meta serif'], [based('Fira Sans', 'FF Meta')]],
  [['garamond', 'adobe garamond', 'adobe garamond pro', 'garamond premier pro', 'itc garamond', 'stempel garamond', 'eb garamond 12', 'monotype garamond'], [based('EB Garamond', 'Garamond'), based('Cormorant Garamond', 'Garamond')]],
  [['bodoni', 'bodoni std', 'itc bodoni', 'bauer bodoni', 'bodoni urw'], [based('Bodoni Moda', 'Bodoni'), based('Libre Bodoni', 'Bodoni')]],
  [['caslon', 'adobe caslon', 'adobe caslon pro', 'big caslon', 'caslon 540', 'itc caslon'], [based('Libre Caslon Text', 'Caslon')]],
  [['sf pro', 'sf pro text', 'sf pro display', 'san francisco', 'sf ui text', 'sf ui display', '-apple-system', 'blinkmacsystemfont', 'system-ui'], [common('Inter', 'Apple’s system font')]],
  [['segoe ui', 'segoe ui variable', 'segoe'], [common('Open Sans', 'Segoe UI')]],
  [['gotham', 'gotham ssm', 'gotham rounded', 'gotham narrow'], [common('Montserrat', 'Gotham')]],
  [['proxima nova', 'proxima nova soft'], [common('Figtree', 'Proxima Nova'), common('Montserrat', 'Proxima Nova')]],
  [['avenir', 'avenir next', 'avenir next lt pro', 'avenir lt std'], [common('Manrope', 'Avenir'), common('Montserrat', 'Avenir')]],
  [['circular', 'circular std', 'circular xx', 'circular pro', 'lineto circular'], [common('Plus Jakarta Sans', 'Circular'), common('DM Sans', 'Circular')]],
];

const INDEX = new Map<string, Override[]>();
for (const [names, overrides] of TABLE) for (const name of names) INDEX.set(name, overrides);

export function overridesFor(family: string): Override[] {
  const key = family
    .toLowerCase()
    .replace(/[_]+/g, ' ')
    .replace(/\s+(?:regular|book|roman|web|webfont|text|pro|std|lt|mt)$/g, '')
    .trim();
  return INDEX.get(key) ?? INDEX.get(family.toLowerCase().trim()) ?? [];
}
