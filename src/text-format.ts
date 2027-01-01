// The look of the letters of a text: bold, italic and the case. The text itself stays as it was typed; only the way it is drawn and measured changes. A font that has no bold
// or italic of its own gets one made by the browser. Pure module.
export type TextCasing = `upper` | `smallcaps`;
export const TEXT_CASINGS: TextCasing[] = [`upper`, `smallcaps`];

export interface TextFormat {
  bold?: true;
  italic?: true;
  casing?: TextCasing;
}

// Reads the format of a text from a file. Returns null when a value is not valid.
export function readFormat(value: Record<string, unknown>): TextFormat | null {
  const { bold, italic, casing } = value;
  if (bold !== undefined && typeof bold !== `boolean`) return null;
  if (italic !== undefined && typeof italic !== `boolean`) return null;
  if (casing !== undefined && !TEXT_CASINGS.includes(casing as TextCasing)) return null;
  return { ...(bold === true ? { bold: true as const } : {}), ...(italic === true ? { italic: true as const } : {}), ...(casing !== undefined ? { casing: casing as TextCasing } : {}) };
}

// Returns the format that choices make: only what differs from the usual writing.
export function formatFrom(bold: boolean, italic: boolean, casing: TextCasing | `none`): TextFormat {
  return { ...(bold ? { bold: true as const } : {}), ...(italic ? { italic: true as const } : {}), ...(casing !== `none` ? { casing } : {}) };
}

// Returns a piece of text as it is shown. Small capitals are made by the font settings, not by changing the letters.
export function casedText(text: string, format?: TextFormat): string {
  return format?.casing === `upper` ? text.toLocaleUpperCase(`fr`) : text;
}

// Returns the attributes that give an SVG text its format.
export function formatAttributes(format?: TextFormat): Record<string, string> {
  return { ...(format?.bold ? { "font-weight": `bold` } : {}), ...(format?.italic ? { "font-style": `italic` } : {}), ...(format?.casing === `smallcaps` ? { "font-variant": `small-caps` } : {}) };
}
