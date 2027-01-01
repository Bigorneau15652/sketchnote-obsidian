// Numbers that mark the drawings of a page (1, 2, 3 - a, b, c - A, B, C - I, II, III) in a small shape. A number is an ordinary shape with a text, so it is moved, coloured and
// exported like any other; its field `num` keeps its series and its value, so that it can be given another look or numbered again. Pure module: no page, no application.
import type { SketchElement } from "./elements";

export const NUMBER_SERIES = [`digits`, `lower`, `upper`, `roman`] as const;
export type NumberSeries = (typeof NUMBER_SERIES)[number];

export const NUMBER_SHAPES = [`round`, `square`, `hexagon`, `octagon`, `triangle`, `marker`, `bare`] as const;
export type NumberShape = (typeof NUMBER_SHAPES)[number];

export interface NumberMark {
  series: NumberSeries;
  value: number;
}

export interface NumberSpec {
  series: NumberSeries;
  shape: NumberShape;
  // The width of the shape, in page units.
  size: number;
  // One colour for all the numbers, or one per number taken in turn from the palette.
  varied: boolean;
  colour: string;
  // The value of the first number.
  start: number;
}

export const MIN_NUMBER_SIZE = 20;
export const MAX_NUMBER_SIZE = 200;
export const MAX_NUMBER_VALUE = 999;
export const DEFAULT_NUMBER_SPEC: NumberSpec = { series: `digits`, shape: `round`, size: 56, varied: false, colour: `#90abd0`, start: 1 };

const CLEAR = `#00000000`;

export function clampValue(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(MAX_NUMBER_VALUE, Math.round(value))) : 1;
}

export function clampSize(size: number): number {
  return Number.isFinite(size) ? Math.max(MIN_NUMBER_SIZE, Math.min(MAX_NUMBER_SIZE, Math.round(size))) : DEFAULT_NUMBER_SPEC.size;
}

// Returns the mark read from a file, or null when it is not valid.
export function readNumberMark(value: unknown): NumberMark | null {
  if (typeof value !== `object` || value === null) return null;
  const { series, value: n } = value as { series?: unknown; value?: unknown };
  if (!(NUMBER_SERIES as readonly unknown[]).includes(series) || typeof n !== `number` || !Number.isInteger(n) || n < 1 || n > MAX_NUMBER_VALUE) return null;
  return { series: series as NumberSeries, value: n };
}

// The letters of a value: a to z, then aa, ab and so on.
function letters(value: number): string {
  let out = ``;
  for (let n = value; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
  return out;
}

function roman(value: number): string {
  const table: [number, string][] = [[900, `CM`], [500, `D`], [400, `CD`], [100, `C`], [90, `XC`], [50, `L`], [40, `XL`], [10, `X`], [9, `IX`], [5, `V`], [4, `IV`], [1, `I`]];
  let out = ``;
  let rest = value;
  for (const [n, sign] of table) {
    while (rest >= n) {
      out += sign;
      rest -= n;
    }
  }
  return out;
}

export function numberText(series: NumberSeries, value: number): string {
  const n = clampValue(value);
  if (series === `lower`) return letters(n);
  if (series === `upper`) return letters(n).toUpperCase();
  return series === `roman` ? roman(n) : String(n);
}

// The size of the letters of a number, so that it fills its shape, whatever the number of its letters. The triangle and the marker have less room.
export function numberTextSize(width: number, height: number, length: number, narrow: boolean): number {
  const side = Math.min(width, height);
  const size = Math.min(side * 0.62, (side * 0.95) / (0.55 * Math.max(1, length)));
  return Math.max(6, Math.round(size * (narrow ? 0.75 : 1) * 10) / 10);
}

// The colour of the number of a rank: the chosen one, or the colours of the palette in turn (without the first one, which is the ink).
function colourOf(spec: NumberSpec, palette: string[], value: number): string {
  if (!spec.varied) return spec.colour;
  const colours = palette.length > 1 ? palette.slice(1) : palette;
  return colours[(value - 1) % colours.length] ?? spec.colour;
}

// Makes the number of a value, centred on a point.
export function numberElement(spec: NumberSpec, value: number, centre: [number, number], id: string, font: string, ink: string, palette: string[]): SketchElement {
  const size = clampSize(spec.size);
  const n = clampValue(value);
  const colour = colourOf(spec, palette, n);
  const bare = spec.shape === `bare`;
  const height = spec.shape === `marker` ? Math.round(size * 1.25) : size;
  const x = Math.round((centre[0] - size / 2) * 100) / 100;
  const y = Math.round((centre[1] - height / 2) * 100) / 100;
  const num: NumberMark = { series: spec.series, value: n };
  const look = {
    id,
    stroke: bare ? CLEAR : ink,
    strokeWidth: 2,
    roughness: 0.6,
    ...(bare ? {} : { fill: colour, fillStyle: `solid` as const, fillRoughness: 0 }),
    label: { text: numberText(spec.series, n), font, size: numberTextSize(size, size, numberText(spec.series, n).length, false), ...(bare ? { color: colour } : {}) },
    num,
  };
  if (spec.shape === `round` || bare) return { ...look, type: `ellipse`, cx: x + size / 2, cy: y + height / 2, rx: size / 2, ry: height / 2 };
  if (spec.shape === `triangle`) return { ...look, type: `triangle`, x, y, width: size, height };
  const box = { ...look, type: `rect` as const, x, y, width: size, height };
  if (spec.shape === `hexagon`) return { ...box, form: `regular` };
  if (spec.shape === `octagon`) return { ...box, form: `octagon` };
  return spec.shape === `marker` ? { ...box, form: `marker` } : box;
}

// The numbers of a list of elements, in the order they are read: line by line from the top, each line from the left.
export function readingOrder(items: { id: string; x: number; y: number; h: number }[]): string[] {
  const rows: { y: number; h: number; items: { id: string; x: number }[] }[] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows[rows.length - 1];
    if (row && item.y - row.y < Math.max(row.h, item.h) * 0.75) row.items.push(item);
    else rows.push({ y: item.y, h: item.h, items: [item] });
  }
  return rows.flatMap((row) => row.items.sort((a, b) => a.x - b.x).map((i) => i.id));
}

// The value that follows the ones already on the page.
export function nextValue(elements: SketchElement[], start: number): number {
  const values = elements.flatMap((e) => (`num` in e && e.num ? [e.num.value] : []));
  return clampValue(values.length === 0 ? start : Math.max(...values) + 1);
}

// Returns an element that is a number with another value.
export function withValue(el: SketchElement, value: number): SketchElement {
  if (!(`num` in el) || !el.num || !el.label) return el;
  const n = clampValue(value);
  return { ...el, num: { series: el.num.series, value: n }, label: { ...el.label, text: numberText(el.num.series, n) } } as SketchElement;
}
