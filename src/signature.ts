// The logo, the name of the author and the date added to what is exported or printed: where they go, and the band made for them when their corner is taken. Pure module.
import type { Box } from "./geometry";

export const CORNERS = [`top-left`, `top-right`, `bottom-left`, `bottom-right`] as const;
export type Corner = (typeof CORNERS)[number];
export const MIN_LOGO = 40;
export const MAX_LOGO = 400;
export const MAX_MARK_MARGIN = 100;
export const MAX_AUTHOR = 80;
export const SIGNATURE_SIZE = 14;
const LINE = 20;
// The space between the logo and the name when they share a corner.
const GAP = 6;

export const readCorner = (value: unknown, usual: Corner): Corner => CORNERS.includes(value as Corner) ? (value as Corner) : usual;

// A date of the calendar written 2027-01-31.
export function isDay(value: unknown): value is string {
  if (typeof value !== `string` || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split(`-`).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// The date in full words: 1er janvier 2027, or 1 January 2027.
export function longDate(day: string, french: boolean): string {
  const [y, m, d] = day.split(`-`).map(Number);
  const month = new Intl.DateTimeFormat(french ? `fr-FR` : `en-GB`, { month: `long`, timeZone: `UTC` }).format(new Date(Date.UTC(y, m - 1, d)));
  return `${french && d === 1 ? `1er` : d} ${month} ${y}`;
}

export interface MarkInput {
  // The picture of the logo: its width, and its height for a width of one.
  logo?: { width: number; ratio: number; corner: Corner };
  // The lines of the name and of the date.
  lines: string[];
  linesCorner: Corner;
  margin: number;
}

export interface Placed {
  box: Box;
  logo: Box | null;
  // Each line of text: where its baseline is, and the side it is written from.
  texts: { x: number; y: number; text: string; anchor: `start` | `end` }[];
}

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Places the marks in the corners of the exported box. When a corner is taken by a drawing, the box grows by a band at the top or at the bottom.
export function placeMarks(box: Box, drawn: Box[], marks: MarkInput): Placed {
  const m = marks.margin;
  const textWidth = marks.lines.reduce((w, l) => Math.max(w, l.length * SIGNATURE_SIZE * 0.6), 0);
  const logo = marks.logo ? { w: marks.logo.width, h: marks.logo.width * marks.logo.ratio, corner: marks.logo.corner } : null;
  const textHeight = marks.lines.length * LINE;
  // What each corner holds.
  const held = (corner: Corner): { w: number; h: number } => {
    const l = logo?.corner === corner ? logo : null;
    const text = marks.lines.length > 0 && marks.linesCorner === corner;
    return { w: Math.max(l?.w ?? 0, text ? textWidth : 0), h: (l?.h ?? 0) + (text ? textHeight : 0) + (l && text ? GAP : 0) };
  };
  let top = 0;
  let bottom = 0;
  for (const corner of CORNERS) {
    const { w, h } = held(corner);
    if (h === 0) continue;
    const upper = corner.startsWith(`top`);
    const area = { x: corner.endsWith(`left`) ? box.x + m : box.x + box.w - m - w, y: upper ? box.y + m : box.y + box.h - m - h, w, h };
    if (!drawn.some((d) => overlaps(area, d))) continue;
    if (upper) top = Math.max(top, h + 2 * m);
    else bottom = Math.max(bottom, h + 2 * m);
  }
  const wide = Math.max(box.w, ...CORNERS.map((c) => held(c).w + 2 * m));
  const out: Box = { x: box.x, y: box.y - top, w: wide, h: box.h + top + bottom };
  const left = (corner: Corner, w: number): number => corner.endsWith(`left`) ? out.x + m : out.x + out.w - m - w;
  // At the top the logo comes first; at the bottom it sits above the name.
  const textsBelow = logo && marks.lines.length > 0 && logo.corner === marks.linesCorner;
  let placedLogo: Box | null = null;
  if (logo) {
    const under = textsBelow && logo.corner.startsWith(`bottom`) ? textHeight + GAP : 0;
    placedLogo = { x: left(logo.corner, logo.w), y: logo.corner.startsWith(`top`) ? out.y + m : out.y + out.h - m - logo.h - under, w: logo.w, h: logo.h };
  }
  const after = textsBelow && logo.corner.startsWith(`top`) ? logo.h + GAP : 0;
  const first = marks.linesCorner.startsWith(`top`) ? out.y + m + after : out.y + out.h - m - textHeight;
  const anchor = marks.linesCorner.endsWith(`left`) ? `start` as const : `end` as const;
  const texts = marks.lines.map((text, i) => ({ x: anchor === `start` ? out.x + m : out.x + out.w - m, y: first + i * LINE + SIGNATURE_SIZE, text, anchor }));
  return { box: out, logo: placedLogo, texts };
}
