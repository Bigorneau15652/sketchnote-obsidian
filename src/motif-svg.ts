// The SVG file of a selection that is kept as a stamp or a pictogram: the true lines of the elements (without their imperfection and their hatching), in one colour. A filled
// shape becomes solid, an outline stays an outline; texts and pictures are left out. Pure module.
import type { ImageElement, SketchElement, StrokedElement } from "./elements";
import { flipOf } from "./element-render";
import { MAX_ICON_SHAPES, MAX_ICON_TEXT } from "./icon-svg";
import { elementPaths } from "./shape-paths";
import { IDENTITY, Matrix, multiply, parseTransform, transformPath } from "./svg-transform";

const Q = String.fromCharCode(34);

export type MotifResult = { svg: string } | { problem: `empty` | `too-big` };

interface MotifShape {
  d: string;
  fill: boolean;
  stroke: boolean;
}

// The element as it is drawn for a motif: no trembling, no filling (whether it is filled is remembered apart), a full line.
function cleaned(el: Exclude<StrokedElement, ImageElement>): StrokedElement {
  const copy = { ...el, roughness: 0, fillRoughness: 0, strokeWidth: Math.max(1, el.strokeWidth) } as Record<string, unknown>;
  delete copy.lineStyle;
  delete copy.border;
  // A solid keeps its fill: its faces are drawn from it.
  if (!(el.type === `icon` && el.solid)) delete copy.fill;
  return copy as unknown as StrokedElement;
}

function shapesOf(el: SketchElement): MotifShape[] {
  if (el.type === `text` || el.type === `image` || el.type === `drawing`) return [];
  const made = elementPaths(cleaned(el));
  // The mirror is applied inside the rotation, and the view box of an icon inside the mirror.
  let matrix: Matrix = IDENTITY;
  for (const step of [made.transform, flipOf(el), made.inner]) {
    if (step) matrix = multiply(matrix, parseTransform(step) ?? IDENTITY);
  }
  const filled = `fill` in el && el.fill !== undefined;
  const solid = el.type === `icon` && el.solid !== undefined;
  const out: MotifShape[] = [];
  for (const piece of made.pieces) {
    const d = transformPath(piece.d, matrix);
    if (d === null || d === ``) continue;
    const closed = /z\s*$/i.test(piece.d);
    // The faces of a solid would all become one blot: only their edges are kept.
    const fill = !solid && (piece.fill !== `none` || (filled && closed));
    const stroke = solid || piece.stroke !== `none`;
    if (!fill && !stroke) continue;
    if (out.some((s) => s.d === d && s.fill === fill)) continue;
    out.push({ d, fill, stroke });
  }
  return out;
}

function tag(name: string, attrs: Record<string, string | number>): string {
  return `<${name} ${Object.entries(attrs).map(([k, v]) => `${k}=${Q}${v}${Q}`).join(` `)}/>`;
}

export function motifFromElements(elements: SketchElement[]): MotifResult {
  const shapes = elements.flatMap(shapesOf);
  if (shapes.length === 0) return { problem: `empty` };
  if (shapes.length > MAX_ICON_SHAPES) return { problem: `too-big` };
  // The paths are written with absolute commands only: their numbers are pairs of coordinates.
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { d } of shapes) {
    const values = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
    for (let i = 0; i + 1 < values.length; i += 2) {
      left = Math.min(left, values[i]);
      right = Math.max(right, values[i]);
      top = Math.min(top, values[i + 1]);
      bottom = Math.max(bottom, values[i + 1]);
    }
  }
  const size = Math.max(right - left, bottom - top, 1);
  const pad = size / 25;
  const r = (v: number): number => Math.round(v * 100) / 100;
  const box = [r(left - pad), r(top - pad), r(right - left + 2 * pad), r(bottom - top + 2 * pad)].join(` `);
  const paths = shapes.map((s) => tag(`path`, { d: s.d, fill: s.fill ? `currentColor` : `none`, stroke: s.stroke ? `currentColor` : `none`, "stroke-width": r(size / 30), "stroke-linecap": `round`, "stroke-linejoin": `round` }));
  const svg = `<svg xmlns=${Q}http://www.w3.org/2000/svg${Q} viewBox=${Q}${box}${Q}>\n${paths.join(`\n`)}\n</svg>\n`;
  return svg.length > MAX_ICON_TEXT ? { problem: `too-big` } : { svg };
}
