// Turns an element into the path data that draws it: clean lines or a hand drawn look (roughjs), and freehand lines (perfect-freehand).
// Pure module (no DOM): it returns plain data, so the result is tested without a browser and the view writes it into the page as attributes.
import { iconData } from "./icon-registry";
import getStroke from "perfect-freehand";
import { RoughGenerator } from "roughjs/bin/generator";
import { drawnPoints } from "./curves";
import { ArrowElement, Border, MAX_ROUGHNESS, DiamondElement, EllipseElement, FreedrawElement, HeadLook, headOf, IconElement, isClosedLine, LineElement, LineStyle, FillStyle, NEW_FILL_ANGLE, Point, RectElement, StrokedElement, TriangleElement } from "./elements";
import { arrowHeadShapes, HeadShape } from "./linear";
import { BRUSH_DEFS, brushMake as makeBrush, paramsFromFields, paramsOf } from "./brushes";
import { formPath } from "./shape-forms";
import { isClosedStroke, tidyStroke } from "./tidy";
import { absolutePoints, smoothPath } from "./shape-poly";
import { closedPath, handFill, handRings, HAND_SCALE, wobbleOutline } from "./hand-fill";
import type { HandStroke } from "./hand-fill";
import { DEFAULT_SOLID_COLOR, ROUND_SOLIDS, solidGeometry } from "./solids";
import { colouringPieces, flattenPath } from "./colouring";
import type { ColouringLook } from "./colouring";

// One path to draw: its data, its line colour and width and its fill colour (`none` for no fill).
export interface PathPiece {
  d: string;
  stroke: string;
  strokeWidth: number;
  fill: string;
  // Opacity of the piece, from 0 to 1. Only the pieces of a fill (the colour and the hatching) are made transparent.
  opacity: number;
  // The dash pattern of an outline (stroke-dasharray), for a dashed or dotted line. Absent for a continuous line.
  dash?: string;
  // Whether the piece is the outline of a shape (as opposed to its fill), so that a shape without a border can keep its fill only.
  outline?: boolean;
  // A blur of the piece (a standard deviation in page units): the soft edge of a brush.
  blur?: number;
  // Whether the gaps of the stroke (where there is no paint left on the brush) cut this piece.
  masked?: boolean;
}

// What it takes to draw an element: the paths, and an SVG transform (a rotation) when the element is turned.
export interface ElementPaths {
  pieces: PathPiece[];
  // For a stroke whose brush has gaps (little paint on it) or soft edges: the data of the gaps (empty for none) and the box that holds the stroke with room for them.
  holes?: { d: string; box: { x: number; y: number; w: number; h: number } };
  transform: string | null;
  // For an icon: the transform that puts its view box in its box. It is applied inside the mirror of the element, which is written in page units.
  inner?: string;
}

// Path commands and numbers only. Anything else in a generated path is refused, so that nothing but a drawing can come out of the libraries.
const SAFE_PATH = /^[MLCQTZmlcqtz0-9eE.,\s+-]*$/;

const generator = new RoughGenerator();
const cache = new WeakMap<StrokedElement, ElementPaths>();

// Rounds to two decimals for short path data.
const r2 = (n: number): number => Math.round(n * 100) / 100;

// Returns the options of the hand drawn look for an element.
function roughOptions(el: StrokedElement): Record<string, unknown> {
  const roughness = el.roughness ?? 0;
  const opts: Record<string, unknown> = {
    stroke: el.stroke,
    strokeWidth: el.strokeWidth,
    roughness,
    seed: el.seed ?? 1,
    disableMultiStroke: roughness === 0,
    hachureGap: Math.max(6, el.strokeWidth * 3.5),
    fillWeight: Math.max(1, el.strokeWidth / 2),
  };
  if (`fill` in el && el.fill !== undefined) {
    opts.fill = el.fill;
    // The grid is the crossed hatching of roughjs.
    opts.fillStyle = el.fillStyle === `grid` ? `cross-hatch` : el.fillStyle === `hachure-wide` ? `hachure` : el.fillStyle ?? `solid`;
  }
  return opts;
}

// Returns the dash pattern of a line style at a line width: long dashes, or dots (tiny dashes with the round line caps of the drawing).
function dashOf(style: LineStyle, width: number): { dash?: string } {
  if (style === `dashed`) return { dash: `${r2(Math.max(8, width * 3.5))} ${r2(Math.max(6, width * 2.5))}` };
  if (style === `dotted`) return { dash: `0.1 ${r2(Math.max(6, width * 2.2))}` };
  return {};
}

// Turns a drawable of roughjs into pieces, one per set of operations: the outline (the colour and width of the line), the solid fill, or the hatching of a fill. The
// fill pieces take the opacity of the fill; the outline stays opaque. (The same cases as roughjs does in its own toPaths, which does not tell them apart.)
function piecesOf(drawable: ReturnType<RoughGenerator[`line`]>, fillOpacity = 1, style: LineStyle = `solid`, colour?: ColouringLook): PathPiece[] {
  const out: PathPiece[] = [];
  const o = drawable.options;
  for (const set of drawable.sets) {
    const d = generator.opsToPath(set);
    if (d === `` || !SAFE_PATH.test(d)) continue;
    if (set.type === `path`) out.push({ d, stroke: o.stroke, strokeWidth: o.strokeWidth, fill: `none`, opacity: 1, outline: true, ...dashOf(style, o.strokeWidth) });
    else if (set.type === `fillPath`) {
      const flat: PathPiece = { d, stroke: `none`, strokeWidth: 0, fill: o.fill || `none`, opacity: fillOpacity };
      // The fill like colouring with a pen (see colouring.ts): the inside is covered with back and forth strokes that leave gaps and go over the edge when the imperfection is strong.
      const scribble = colour && colour.level > 0 && o.fill ? colouringPieces(flattenPath(d), colour) : [];
      // Up to 3 on the scale of the menu there are no strokes (the fill is flat and perfectly even); above, only the strokes, with the white that the imperfection asks for.
      if (scribble.length === 0) out.push(flat);
      else for (const piece of scribble) out.push({ d: piece.d, stroke: o.fill || `none`, strokeWidth: piece.width, fill: `none`, opacity: fillOpacity });
    }
    else if (set.type === `fillSketch`) out.push({ d, stroke: o.fill || `none`, strokeWidth: o.fillWeight < 0 ? o.strokeWidth / 2 : o.fillWeight, fill: `none`, opacity: fillOpacity });
  }
  return out;
}

// Returns how the solid fill of a shape is coloured: the imperfection of the fill (the one of the shape for the older drawings) gives the level, the width of its line the width of the strokes. Nothing for another style of fill.
function colouringOf(el: { roughness?: number; fillRoughness?: number; strokeWidth: number; seed?: number; fillStyle?: string }): ColouringLook | undefined {
  if (el.fillStyle !== undefined && el.fillStyle !== `solid`) return undefined;
  const level = Math.min(1, Math.max(0, (el.fillRoughness ?? el.roughness ?? 0) / MAX_ROUGHNESS));
  return level > 0 ? { level, width: Math.max(5, el.strokeWidth * 2.2), seed: el.seed ?? 1 } : undefined;
}

// Returns the options of the fill of a shape that has its own imperfection: the fill is drawn apart from the line, with this imperfection, so that neither setting changes the other.
// The options given are those of the line; a shape without its own imperfection of the fill (an older drawing) gets null, and is drawn in one go as before.
function fillOptionsOf(el: { fillRoughness?: number }, opts: Record<string, unknown>): Record<string, unknown> | null {
  if (opts.fill === undefined || el.fillRoughness === undefined) return null;
  return { ...opts, stroke: `none`, roughness: el.fillRoughness, disableMultiStroke: el.fillRoughness === 0 };
}

// Returns the options of the line alone, without the fill.
function lineOptionsOf(opts: Record<string, unknown>): Record<string, unknown> {
  const { fill: _f, fillStyle: _s, ...rest } = opts;
  void _f;
  void _s;
  return rest;
}

// Turns the outline given by perfect-freehand into the data of a smooth closed path.
function pathFromOutline(points: number[][]): string {
  const len = points.length;
  if (len < 4) return ``;
  const avg = (a: number, b: number): number => (a + b) / 2;
  let a = points[0];
  let b = points[1];
  const c = points[2];
  let d = `M${r2(a[0])},${r2(a[1])} Q${r2(b[0])},${r2(b[1])} ${r2(avg(b[0], c[0]))},${r2(avg(b[1], c[1]))} T`;
  for (let i = 2; i < len - 1; i++) {
    a = points[i];
    b = points[i + 1];
    d += `${r2(avg(a[0], b[0]))},${r2(avg(a[1], b[1]))} `;
  }
  return `${d}Z`;
}

// Returns the rotation of an element as an SVG transform, or null when it is not turned.
function turn(angle: number | undefined, cx: number, cy: number): string | null {
  return angle ? `rotate(${r2(angle)} ${r2(cx)} ${r2(cy)})` : null;
}

// Turns the shape of an arrow head into pieces: its open lines, and its filled polygons and discs (filled with the colour of the line).
function headPieces(shape: HeadShape, opts: Record<string, unknown>, salt: number, look: HeadLook = `bordered`, fill?: string): PathPiece[] {
  const out: PathPiece[] = [];
  const base = (opts.seed as number) + salt;
  shape.lines.forEach((l, i) => out.push(...piecesOf(generator.linearPath(l, { ...opts, seed: base + i }))));
  // The heads that have an inside: only the outline, filled with no border (the line has the colour of the fill), or filled with a border in the colour of the line (the usual look).
  const inside = fill ?? (opts.stroke as string);
  const style: Record<string, unknown> = look === `outline` ? { fill: undefined } : look === `solid` ? { fill: inside, fillStyle: `solid`, stroke: inside } : { fill: inside, fillStyle: `solid` };
  shape.polygons.forEach((poly, i) => out.push(...piecesOf(generator.polygon(poly, { ...opts, seed: base + 10 + i, ...style }))));
  shape.circles.forEach((c, i) => out.push(...piecesOf(generator.ellipse(c.c[0], c.c[1], 2 * c.r, 2 * c.r, { ...opts, seed: base + 20 + i, ...style }))));
  return out;
}

// Returns the pieces that a brush leaves along the points of a line or of the outline of a head, and the gaps of the stroke.
function brushAlong(el: LineElement | ArrowElement, pts: Point[], color: string, seed: number, roughness: number): { pieces: PathPiece[]; holes: string } {
  const brush = el.brush ?? `round`;
  const dense = wobble(resample(pts, 3), roughness, seed);
  if (dense.length < 2) return { pieces: [], holes: `` };
  const made = makeBrush({ brush, points: dense, width: el.strokeWidth, color, seed, params: paramsOf(brush, paramsFromFields(el)), dynamic: false });
  const holes = SAFE_PATH.test(made.holes) ? made.holes : ``;
  const pieces = made.pieces.filter((p) => SAFE_PATH.test(p.d)).map((p): PathPiece => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth, fill: p.fill, opacity: p.opacity, ...(p.blur ? { blur: p.blur } : {}), ...(holes !== `` ? { masked: true } : {}) }));
  return { pieces, holes };
}

// The points of a disc drawn as a closed line.
function ringPoints(c: Point, r: number): Point[] {
  return Array.from({ length: 25 }, (_, i): Point => [c[0] + r * Math.cos((i / 24) * 2 * Math.PI), c[1] + r * Math.sin((i / 24) * 2 * Math.PI)]);
}

// A line or an arrow drawn with a brush: the line, then the heads with the same brush. A head that has an inside is filled first. The dashes and the tapering do not apply.
function brushedLine(el: LineElement | ArrowElement): ElementPaths {
  const pieces: PathPiece[] = [];
  let holes = ``;
  const seed = el.seed ?? 1;
  const every: Point[] = [...drawnPoints(el)];
  if (el.type === `line` && el.fill !== undefined && isClosedLine(el.points)) {
    pieces.push(...handFillPieces([el.rounded === true ? drawnPoints(el) : el.points], el));
  }
  const draw = (pts: Point[], color: string, salt: number, roughness: number): void => {
    const made = brushAlong(el, pts, color, seed + salt, roughness);
    pieces.push(...made.pieces);
    holes += made.holes;
  };
  draw(drawnPoints(el), el.stroke, 0, el.roughness ?? 0);
  if (el.type === `arrow`) {
    const look = el.headLook ?? `bordered`;
    const inside = el.fill ?? el.stroke;
    // A broad brush gets larger heads, so that they are not lost in the line.
    const grow = Math.min(2.5, Math.max(1, BRUSH_DEFS[el.brush ?? `round`].size * 0.75));
    const heads = arrowHeadShapes({ ...el, strokeWidth: el.strokeWidth * grow });
    const shapes = heads ? [heads.start, heads.end] : [];
    shapes.forEach((shape, k) => {
      const salt = 40 * (k + 1);
      shape.lines.forEach((l, i) => {
        every.push(...l);
        draw(l, el.stroke, salt + i, 0);
      });
      const closed = [...shape.polygons.map((poly): Point[] => [...poly, poly[0]]), ...shape.circles.map((c) => ringPoints(c.c, c.r))];
      closed.forEach((ring, i) => {
        every.push(...ring);
        if (look !== `outline`) pieces.push({ d: `M${ring.map((p) => `${r2(p[0])},${r2(p[1])}`).join(` L`)}Z`, stroke: `none`, strokeWidth: 0, fill: inside, opacity: 1 });
        draw(ring, look === `solid` ? inside : el.stroke, salt + 10 + i, 0);
      });
    });
    // The dots of the arrow stay plain discs.
    (el.dots ?? []).forEach((n) => {
      const at = el.points[n];
      if (at) pieces.push({ d: `M${ringPoints(at, el.dotRadius ?? 4).map((p) => `${r2(p[0])},${r2(p[1])}`).join(` L`)}Z`, stroke: `none`, strokeWidth: 0, fill: el.stroke, opacity: 1 });
    });
  }
  if (holes === `` && !pieces.some((p) => p.blur)) return { pieces, transform: null };
  const margin = el.strokeWidth * 8 + 20;
  const xs = every.map((p) => p[0]);
  const ys = every.map((p) => p[1]);
  const box = { x: Math.min(...xs) - margin, y: Math.min(...ys) - margin, w: Math.max(...xs) - Math.min(...xs) + 2 * margin, h: Math.max(...ys) - Math.min(...ys) + 2 * margin };
  return { pieces, holes: { d: holes, box }, transform: null };
}

// A line of the border of a shape: how far it is from the edge of the shape (positive outwards, negative inwards), how wide it is, and whether it is the one that
// goes with the fill.
export interface Ring {
  grow: number;
  width: number;
  main: boolean;
}

// Returns the lines of the border of a shape. The thin line is half the width of the line of the shape and the thick one is 1.6 times that width, and a gap separates the lines.
export function ringsOf(border: Border | undefined, width: number): Ring[] {
  if (border === undefined) return [{ grow: 0, width, main: true }];
  const thin = Math.max(1.5, width * 0.5);
  const thick = width * 1.6;
  const gap = Math.max(4, width * 1.2);
  switch (border) {
    case `none`:
      return [{ grow: 0, width: 0, main: true }];
    case `double`:
      return [{ grow: 0, width: thick, main: true }, { grow: thick / 2 + gap + thin / 2, width: thin, main: false }];
    case `double-reverse`:
      return [{ grow: 0, width: thin, main: true }, { grow: thin / 2 + gap + thick / 2, width: thick, main: false }];
    case `frame`:
      return [{ grow: 0, width: thick, main: true }, { grow: thick / 2 + gap + thin / 2, width: thin, main: false }, { grow: -(thick / 2 + gap + thin / 2), width: thin, main: false }];
    case `mat`: {
      const band = width * 2.6;
      return [{ grow: 0, width: band, main: true }, { grow: -(band / 2 + gap + thin / 2), width: thin, main: false }];
    }
  }
}

// Returns the data of a rectangle with rounded corners as a path of lines and curves (the radius is limited to half of the shortest side).
function roundedRectPath(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const [x2, y2] = [x + w, y + h];
  return `M${r2(x + r)},${r2(y)} L${r2(x2 - r)},${r2(y)} Q${r2(x2)},${r2(y)} ${r2(x2)},${r2(y + r)} L${r2(x2)},${r2(y2 - r)} Q${r2(x2)},${r2(y2)} ${r2(x2 - r)},${r2(y2)} L${r2(x + r)},${r2(y2)} Q${r2(x)},${r2(y2)} ${r2(x)},${r2(y2 - r)} L${r2(x)},${r2(y + r)} Q${r2(x)},${r2(y)} ${r2(x + r)},${r2(y)} Z`;
}

// Returns the exact outlines of a shape grown (or shrunk) by a distance on every side, as closed lists of points (a form can have several), or null when nothing is left of it.
function exactOutline(el: RectElement | EllipseElement | DiamondElement | TriangleElement, grow: number): Point[][] | null {
  // A shape that was deformed: its outline is its points, grown or shrunk about their middle for the other lines of a border.
  if (el.poly !== undefined) {
    const box = el.type === `ellipse` ? { x: el.cx - el.rx, y: el.cy - el.ry, w: 2 * el.rx, h: 2 * el.ry } : { x: el.x, y: el.y, w: el.width, h: el.height };
    let points = absolutePoints(el.poly, box);
    if (grow !== 0) {
      const mid: Point = [box.x + box.w / 2, box.y + box.h / 2];
      const radius = points.reduce((sum, p) => sum + Math.hypot(p[0] - mid[0], p[1] - mid[1]), 0) / points.length;
      const k = radius > 0 ? (radius + grow) / radius : 0;
      if (k <= 0.05) return null;
      points = points.map((p): Point => [mid[0] + (p[0] - mid[0]) * k, mid[1] + (p[1] - mid[1]) * k]);
    }
    // The rounded points make the outline a path of curves; without any it is a polygon.
    const smooth = el.smooth ?? [];
    return smooth.length > 0 ? flattenPath(smoothPath(points, smooth)) : [points];
  }
  if (el.type === `rect`) {
    const [x, y, w, h] = [el.x - grow, el.y - grow, el.width + 2 * grow, el.height + 2 * grow];
    if (w < 2 || h < 2) return null;
    // A bubble or a festoon: the path of its form (a bubble keeps its tail where it is).
    if (el.form !== undefined) return flattenPath(formPath(el.form, el.x, el.y, el.width, el.height, el.tail, grow));
    const radius = el.radius === undefined ? 0 : Math.max(0, el.radius + grow);
    return radius > 0 ? flattenPath(roundedRectPath(x, y, w, h, radius)) : [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
  }
  if (el.type === `ellipse`) {
    const [rx, ry] = [el.rx + grow, el.ry + grow];
    if (rx < 1 || ry < 1) return null;
    const n = Math.max(48, Math.min(240, Math.round((rx + ry) / 2)));
    return [Array.from({ length: n }, (_, i): Point => [el.cx + rx * Math.cos((i / n) * Math.PI * 2), el.cy + ry * Math.sin((i / n) * Math.PI * 2)])];
  }
  if (el.type === `triangle`) {
    // An isosceles triangle: its sides are moved by the distance along their normal, which scales it about its centre (the middle of its inscribed circle).
    const [apex, left, right]: Point[] = [[el.x + el.width / 2, el.y], [el.x, el.y + el.height], [el.x + el.width, el.y + el.height]];
    const sides = [Math.hypot(left[0] - right[0], left[1] - right[1]), Math.hypot(apex[0] - right[0], apex[1] - right[1]), Math.hypot(apex[0] - left[0], apex[1] - left[1])];
    const perimeter = sides[0] + sides[1] + sides[2];
    const centre: Point = [(sides[0] * apex[0] + sides[1] * left[0] + sides[2] * right[0]) / perimeter, (sides[0] * apex[1] + sides[1] * left[1] + sides[2] * right[1]) / perimeter];
    const radius = (el.width * el.height) / perimeter;
    const k = (radius + grow) / radius;
    if (k <= 0.05) return null;
    const scale = (p: Point): Point => [centre[0] + (p[0] - centre[0]) * k, centre[1] + (p[1] - centre[1]) * k];
    return [[scale(apex), scale(right), scale(left)]];
  }
  // A diamond: its sides are moved by the distance along their normal, which grows both half diagonals by the same factor.
  const a = el.width / 2;
  const b = el.height / 2;
  const k = 1 + grow * Math.sqrt(1 / (a * a) + 1 / (b * b));
  if (k <= 0.05) return null;
  const [cx, cy] = [el.x + a, el.y + b];
  return [[[cx, cy - b * k], [cx + a * k, cy], [cx, cy + b * k], [cx - a * k, cy]]];
}

// The level of the sliders (0 to 50) of an imperfection (0 to MAX_ROUGHNESS).
const handLevel = (roughness: number): number => Math.min(1, Math.max(0, roughness / MAX_ROUGHNESS)) * HAND_SCALE;

// The pieces of the fill of outlines: the strokes of the felt pen that follow them, or the flat colour of a solid fill that is perfect.
function handFillPieces(rings: Point[][], el: { fill?: string; fillStyle?: FillStyle; fillOpacity?: number; fillRoughness?: number; fillSpacing?: number; fillAngle?: number; roughness?: number; seed?: number }): PathPiece[] {
  if (el.fill === undefined) return [];
  const opacity = el.fillOpacity ?? 1;
  // A very small part (the little bubbles of a thought) has no room for strokes: it is filled flat.
  const large = rings.filter((ring) => Math.max(extent(ring, 0), extent(ring, 1)) >= SMALL_RING);
  const small = rings.filter((ring) => !large.includes(ring));
  const flat = (list: Point[][]): PathPiece[] => (list.length === 0 ? [] : [{ d: list.map(closedPath).join(``), stroke: `none`, strokeWidth: 0, fill: el.fill as string, opacity }]);
  const strokes = handFill(large, el.fillStyle ?? `solid`, handLevel(el.fillRoughness ?? el.roughness ?? 0), el.seed ?? 1, el.fillSpacing ?? 1, el.fillAngle);
  if (strokes === null) return flat(rings);
  const stroke = el.fill;
  return [...strokes.map((s) => ({ d: s.d, stroke, strokeWidth: s.width, fill: `none`, opacity: opacity * (s.opacity ?? 1), ...(s.dash === undefined ? {} : { dash: s.dash }) })), ...flat(small)];
}

// Below this size (in page units) a part of a shape is filled flat.
const SMALL_RING = 26;

// The width (axis 0) or the height (axis 1) of a list of points.
function extent(ring: Point[], axis: 0 | 1): number {
  const values = ring.map((p) => p[axis]);
  return Math.max(...values) - Math.min(...values);
}

// The pieces of the line of outlines: it trembles around the true shape; a strong imperfection goes over it a second time, more thinly.
function handLinePieces(rings: Point[][], el: { stroke: string; roughness?: number; seed?: number }, width: number, style: LineStyle): PathPiece[] {
  const level = handLevel(el.roughness ?? 0);
  const seed = el.seed ?? 1;
  const piece = (ring: Point[], w: number, salt: number): PathPiece => ({ d: closedPath(wobbleOutline(ring, level, seed + salt)), stroke: el.stroke, strokeWidth: w, fill: `none`, opacity: 1, outline: true, ...dashOf(style, w) });
  return rings.flatMap((ring, i) => [piece(ring, width, i * 7), ...(level > 15 && style === `solid` ? [piece(ring, width * 0.6, i * 7 + 3)] : [])]);
}

// Computes the pieces of a rectangle, an ellipse or a diamond: the fill with the main line of its border, then the other lines of the border (none for a simple border).
function shapePieces(el: RectElement | EllipseElement | DiamondElement | TriangleElement): PathPiece[] {
  const out: PathPiece[] = [];
  const style = el.lineStyle ?? `solid`;
  for (const ring of ringsOf(el.border, el.strokeWidth)) {
    const outlines = exactOutline(el, ring.grow);
    if (!outlines) continue;
    // The main line carries the fill, which follows the line as it is drawn. Without a border (width 0) only the fill is drawn.
    if (ring.main && el.fill !== undefined) out.push(...handFillPieces(outlines.map((o) => wobbleOutline(o, handLevel(el.roughness ?? 0), el.seed ?? 1)), el));
    if (ring.width > 0) out.push(...handLinePieces(outlines, el, ring.width, style));
  }
  return out;
}

// Returns the points of a polyline again, evenly spaced along it (about `step` apart), the first and the last point kept.
export function resample(points: Point[], step: number): Point[] {
  if (points.length < 2) return points.map((p): Point => [p[0], p[1]]);
  const out: Point[] = [[points[0][0], points[0][1]]];
  let carried = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = step - carried;
    while (at <= length) {
      out.push([a[0] + ((b[0] - a[0]) * at) / length, a[1] + ((b[1] - a[1]) * at) / length]);
      at += step;
    }
    carried = length - (at - step);
  }
  const last = points[points.length - 1];
  const end = out[out.length - 1];
  if (Math.hypot(last[0] - end[0], last[1] - end[1]) > 0.01) out.push([last[0], last[1]]);
  return out;
}

// Moves the points of a polyline a little to the side, smoothly and the same way every time for a seed, so that a tapered line has the hand drawn look too. The amplitude grows with
// the roughness of the element; the two ends stay where they are.
export function wobble(points: Point[], roughness: number, seed: number): Point[] {
  if (roughness <= 0 || points.length < 3) return points;
  const a = (((seed * 9301 + 49297) % 233280) / 233280) * Math.PI * 2;
  const b = (((seed * 4096 + 150889) % 714025) / 714025) * Math.PI * 2;
  const out: Point[] = [];
  let run = 0;
  points.forEach((p, i) => {
    if (i > 0) run += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const edge = Math.min(1, i / 4, (points.length - 1 - i) / 4);
    const shift = (Math.sin(run / 23 + a) + 0.5 * Math.sin(run / 9 + b)) * roughness * 0.9 * edge;
    out.push([p[0] - ((next[1] - prev[1]) / len) * shift, p[1] + ((next[0] - prev[0]) / len) * shift]);
  });
  return out;
}

// Returns the piece that draws a tapered line or arrow: a filled outline (made with perfect-freehand) as wide as the line at its start and ending in a point at its end, or at the
// end that has the head of an arrow, the point being the tip. The taper goes over the last part of the line: all of it for a taper of 1, half of it for 0.5.
function taperedPiece(el: LineElement | ArrowElement): PathPiece[] {
  let pts = drawnPoints(el);
  if (el.type === `arrow` && headOf(el, `end`) === `none` && headOf(el, `start`) !== `none`) pts = [...pts].reverse();
  const dense = wobble(resample(pts, 3), el.roughness ?? 0, el.seed ?? 1);
  let length = 0;
  for (let i = 0; i + 1 < dense.length; i++) length += Math.hypot(dense[i + 1][0] - dense[i][0], dense[i + 1][1] - dense[i][1]);
  if (dense.length < 2 || length <= 0) return [];
  const outline = getStroke(dense, { size: el.strokeWidth, thinning: 0, smoothing: 0.5, streamline: 0, simulatePressure: false, last: true, start: { cap: true }, end: { cap: false, taper: Math.max(1, length * (el.taper ?? 0)) } });
  const d = pathFromOutline(outline);
  return SAFE_PATH.test(d) && d !== `` ? [{ d, stroke: `none`, strokeWidth: 0, fill: el.stroke, opacity: 1 }] : [];
}

// Returns the pieces of the stroke of a pen: what the brush of the stroke leaves along the points, and the gaps of the stroke. The round brush is the pen as it always was (a stroke that
// is thicker where the hand is slower, with the opacity of its flow when one was stored by version 0.19.0); the other brushes are made of tips, dots and bristles (see brushes.ts).
function brushPieces(el: FreedrawElement, pts: Point[]): { pieces: PathPiece[]; holes: string } {
  const brush = el.brush ?? `round`;
  if (brush !== `round`) {
    const made = makeBrush({ brush, points: pts, width: el.strokeWidth, color: el.stroke, seed: el.seed ?? 1, params: paramsOf(brush, paramsFromFields(el)), dynamic: (el.regularity ?? 0) === 0 });
    const holes = SAFE_PATH.test(made.holes) ? made.holes : ``;
    const pieces = made.pieces.filter((p) => SAFE_PATH.test(p.d)).map((p): PathPiece => ({ d: p.d, stroke: p.stroke, strokeWidth: p.strokeWidth, fill: p.fill, opacity: p.opacity, ...(p.blur ? { blur: p.blur } : {}), ...(holes !== `` ? { masked: true } : {}) }));
    return { pieces, holes };
  }
  const closedLook = (el.regularity ?? 0) >= 5;
  const outline = getStroke(pts, { size: el.strokeWidth * 1.6, thinning: closedLook ? 0 : 0.5, smoothing: 0.5, streamline: closedLook ? 0 : 0.5 });
  const d = pathFromOutline(outline);
  return { pieces: SAFE_PATH.test(d) && d !== `` ? [{ d, stroke: `none`, strokeWidth: 0, fill: el.stroke, opacity: el.flow ?? 1 }] : [], holes: `` };
}

// Computes the pieces of an icon: every shape of its drawing in the hand drawn look, in the coordinates of the view box, and the transform that puts the view box in the box of the
// element. The width of the lines and the wobble are divided by the scale, so that they have the width and the size that the element says on the page. A shape that the file had
// filled is filled with the colour of the line; the other closed shapes take the fill of the element, when it has one.
// How much of the imperfection of the element a figure or a character takes.
export const SOFT_ROUGHNESS = 0.3;
export const SOLID_ROUGHNESS = 0.8;
export const SOLID_FACE_ROUGHNESS = 0.2;
export const SOLID_FACE_EDGE = 2.2;

function iconPaths(el: IconElement, opts: Record<string, unknown>): ElementPaths {
  const data = iconData(el);
  const turned = turn(el.angle, el.x + el.width / 2, el.y + el.height / 2);
  if (!data) {
    // An icon that is not known: a dotted square, in the box.
    const pieces = piecesOf(generator.rectangle(el.x, el.y, el.width, el.height, { ...opts, fill: undefined, disableMultiStroke: true }), 1, `dashed`);
    return { pieces, transform: turned };
  }
  const [vx, vy, vw, vh] = data.vb;
  const sx = el.width / vw;
  const sy = el.height / vh;
  const k = Math.max(0.001, (sx + sy) / 2);
  const base: Record<string, unknown> = { ...opts, strokeWidth: el.strokeWidth / k, maxRandomnessOffset: 2 / k, hachureGap: Math.max(6, el.strokeWidth * 3.5) / k, fillWeight: Math.max(1, el.strokeWidth / 2) / k };
  // The figure and the character are drawn on a small grid with many short lines: the imperfection that suits a shape would tear them apart, so it is softened (the usual setting then
  // looks like a light imperfection, and the strongest one keeps the figure recognisable).
  if ((el.figure || el.portrait) && typeof opts.roughness === `number`) {
    const soft = opts.roughness * SOFT_ROUGHNESS;
    base.roughness = soft;
    // A light imperfection draws each line once, so that the line is clean (a double line is only for a strong imperfection).
    if (soft < 0.6) base.disableMultiStroke = true;
  }
  // A solid has many faces that touch: its lines wobble half as much as a shape does, so that the settings are finer, and its faces are filled cleanly (a wobble would leave white gaps between them).
  if (el.solid && typeof opts.roughness === `number`) {
    const soft = opts.roughness * SOLID_ROUGHNESS;
    base.roughness = soft;
    if (soft < 0.6) base.disableMultiStroke = true;
  }
  const seed = (opts.seed as number) ?? 1;
  const pieces: PathPiece[] = [];
  const patterned = el.solid !== undefined && el.fill !== undefined && el.fillStyle !== undefined && el.fillStyle !== `solid`;
  if (patterned) pieces.push(...hatchedSolid(el, sx, sy, k, seed));
  data.shapes.forEach((shape, i) => {
    // The faces of a solid that has a pattern are hatched as a whole, above.
    if (patterned && shape.paint) return;
    const shapeOpts: Record<string, unknown> = { ...base, seed: seed + i };
    let colourFill = false;
    if (shape.paint) {
      // A shape that has its own colour (the skin or the hair of a portrait).
      shapeOpts.fill = shape.paint;
      shapeOpts.fillStyle = `solid`;
    } else if (shape.fill) {
      shapeOpts.fill = el.stroke;
      shapeOpts.fillStyle = `solid`;
    } else if (el.fill !== undefined && shape.closed && !el.solid) {
      colourFill = true;
      shapeOpts.fill = el.fill;
      shapeOpts.fillStyle = el.fillStyle === `grid` ? `cross-hatch` : el.fillStyle === `hachure-wide` ? `hachure` : el.fillStyle ?? `solid`;
    } else {
      delete shapeOpts.fill;
      delete shapeOpts.fillStyle;
    }
    // The small filled dots of a figure or a character (the eyes) stay round: a wobble would turn them into stars.
    if ((el.figure || el.portrait) && shape.fill && !shape.stroke) shapeOpts.roughness = 0;
    // The faces of a solid wobble a little and have a thin edge of their own colour that covers the gaps between them: at a low imperfection no gap shows, and the gaps grow with the setting.
    if (el.solid && shape.paint) {
      shapeOpts.roughness = (el.fillRoughness ?? (typeof opts.roughness === `number` ? opts.roughness : 0)) * SOLID_FACE_ROUGHNESS;
      shapeOpts.disableMultiStroke = true;
      shapeOpts.stroke = shape.paint;
      shapeOpts.strokeWidth = SOLID_FACE_EDGE;
      // The colouring of the faces (its own imperfection, set apart from the one of the lines): only for a solid that has it, the older ones keep their flat faces.
      colourFill = el.fillRoughness !== undefined && el.fillStyle !== `hachure`;
    }
    // The spacing of the pattern of a pictogram.
    if (colourFill && el.fillSpacing !== undefined && typeof shapeOpts.hachureGap === `number`) shapeOpts.hachureGap = shapeOpts.hachureGap * el.fillSpacing;
    // The direction of the pattern of a pictogram, when it is set (the engine counts it from the vertical).
    if (colourFill && !el.solid && el.fillAngle !== undefined) shapeOpts.hachureAngle = el.fillAngle - 90;
    // A shape with no line (a filled shape of a file) has only its fill.
    if (!shape.stroke && !(el.solid && shape.paint)) shapeOpts.stroke = `none`;
    let made: PathPiece[] = [];
    try {
      const look = colourFill ? colouringOf(el) : undefined;
      // The shapes of an icon are drawn in its own box, scaled afterwards: the width of the strokes is given in that box.
      // The fill of a drawn icon has its own imperfection too.
      const fillOpts = !el.solid && colourFill ? fillOptionsOf(el, shapeOpts) : null;
      if (fillOpts) made = [...piecesOf(generator.path(shape.d, fillOpts), el.fillOpacity, `solid`, look), ...piecesOf(generator.path(shape.d, lineOptionsOf(shapeOpts)), el.fillOpacity)];
      else made = piecesOf(generator.path(shape.d, shapeOpts), el.fillOpacity, `solid`, look && el.solid ? { ...look, width: look.width / k } : look);
    } catch {
      made = [];
    }
    pieces.push(...(shape.stroke || (el.solid && shape.paint) ? made : made.filter((p) => p.outline !== true)));
  });
  const place = `translate(${r2(el.x)} ${r2(el.y)}) scale(${Math.round(sx * 10000) / 10000} ${Math.round(sy * 10000) / 10000}) translate(${-vx} ${-vy})`;
  return { pieces, transform: turned, inner: place };
}

// The pieces of a hatched solid: white paper, then the strokes, each face or band in its own shade. The surfaces are in the box of the icon; the strokes are made at the size of the page,
// so that the pen is the one of the other shapes, then brought back into the box. A flat face is hatched at the angle measured on the face from its own horizontal, seen in perspective; a
// round surface is hatched in rings that follow its curve.
function hatchedSolid(el: IconElement, sx: number, sy: number, k: number, seed: number): PathPiece[] {
  if (!el.solid) return [];
  const data = solidGeometry(el.solid, el.fill ?? DEFAULT_SOLID_COLOR).hatch();
  const style = el.fillStyle as FillStyle;
  const level = handLevel(el.fillRoughness ?? el.roughness ?? 0);
  const spacing = el.fillSpacing ?? 1;
  const n = (v: number): number => Math.round(v * 1000) / 1000;
  const sized = (p: Point): Point => [p[0] * sx, p[1] * sy];
  const out: PathPiece[] = [...data.faces.map((f) => f.d), ...data.paper].map((d) => ({ d, stroke: `none`, strokeWidth: 0, fill: `#ffffff`, opacity: el.fillOpacity ?? 1 }));
  const draw = (strokes: HandStroke[], paint: string): void => {
    for (const s of strokes) {
      out.push({
        d: s.d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x: string, y: string) => `${n(Number(x) / sx)},${n(Number(y) / sy)}`),
        stroke: paint,
        strokeWidth: s.width / k,
        fill: `none`,
        opacity: (el.fillOpacity ?? 1) * (s.opacity ?? 1),
        ...(s.dash === undefined ? {} : { dash: s.dash.split(` `).map((v) => n(Number(v) / k)).join(` `) }),
      });
    }
  };
  for (const face of data.faces) {
    const rings = flattenPath(face.d).map((ring) => ring.map(sized));
    const [ux, uy] = sized([face.axes[0], face.axes[1]]);
    const [vx, vy] = sized([face.axes[2], face.axes[3]]);
    // The direction on the page of a line drawn on the face at an angle.
    const seen = (degrees: number): number => {
      const a = (degrees * Math.PI) / 180;
      const angle = (Math.atan2(-(Math.cos(a) * uy + Math.sin(a) * vy), Math.cos(a) * ux + Math.sin(a) * vx) * 180) / Math.PI;
      return ((angle % 180) + 180) % 180;
    };
    // On a round solid the slider inclines the rings, and the flat faces turn with them.
    const tilt = ROUND_SOLIDS.includes(el.solid.kind) ? el.ringAngle ?? 0 : 0;
    const angle = (el.fillAngle ?? NEW_FILL_ANGLE) + tilt;
    const passes: [FillStyle, number][] = style === `grid` ? [[`hachure`, angle], [`hachure`, angle + 90]] : [[style, angle]];
    passes.forEach(([pen, degrees], i) => draw(handFill(rings, pen, level, seed + i, spacing, seen(degrees)) ?? [], face.paint));
  }
  const bands = data.bands.map((b) => ({ ...b, quad: b.quad.map(sized) as typeof b.quad }));
  const unit = (data.unit[0] * sx + data.unit[1] * sy) / 2;
  for (const { paint, strokes } of handRings(bands, style, level, seed, spacing, ROUND_SOLIDS.includes(el.solid.kind) ? el.ringAngle ?? 0 : 0, unit)) draw(strokes, paint);
  return out;
}

// Computes the paths of an element.
function compute(el: StrokedElement): ElementPaths {
  const opts = roughOptions(el);
  // The fill of an arrow is the colour of its heads: the line itself is never filled.
  if (el.type === `arrow`) {
    delete opts.fill;
    delete opts.fillStyle;
  }
  if (el.type === `icon`) return iconPaths(el, opts);
  // A picture: only its border is made here (the picture itself is drawn by the renderer), and only when it has one.
  if (el.type === `image`) {
    const rect: RectElement = { ...el, type: `rect` };
    return { pieces: el.frame === true ? shapePieces(rect) : [], transform: turn(el.angle, el.x + el.width / 2, el.y + el.height / 2) };
  }
  if (el.type === `rect`) return { pieces: shapePieces(el), transform: turn(el.angle, el.x + el.width / 2, el.y + el.height / 2) };
  if (el.type === `ellipse`) return { pieces: shapePieces(el), transform: turn(el.angle, el.cx, el.cy) };
  if (el.type === `diamond` || el.type === `triangle`) return { pieces: shapePieces(el), transform: turn(el.angle, el.x + el.width / 2, el.y + el.height / 2) };
  if (el.type === `freedraw`) {
    // The stroke as tidied by its regularity (as drawn when it is 0). A stroke that comes back to its start can have a fill, drawn under the line.
    const pts = tidyStroke(el.points, el.regularity ?? 0, el.strokeWidth);
    const pieces: PathPiece[] = [];
    if (el.fill !== undefined && isClosedStroke(el.points, el.strokeWidth) && pts.length >= 3) {
      const poly = resample(pts, 4);
      pieces.push(...handFillPieces([poly], el));
    }
    const brush = brushPieces(el, pts);
    pieces.push(...brush.pieces);
    if (brush.holes === `` && !brush.pieces.some((p) => p.blur)) return { pieces, transform: null };
    // The box that holds the stroke (the gaps and the soft edges stay inside it).
    const margin = el.strokeWidth * 8 + 20;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const box = { x: Math.min(...xs) - margin, y: Math.min(...ys) - margin, w: Math.max(...xs) - Math.min(...xs) + 2 * margin, h: Math.max(...ys) - Math.min(...ys) + 2 * margin };
    return { pieces, holes: { d: brush.holes, box }, transform: null };
  }
  if (el.brush !== undefined && el.brush !== `round`) return brushedLine(el);
  // A line or an arrow: straight segments, or a smooth curve through the points when the edges are rounded.
  const drawable = el.rounded === true && el.points.length >= 3 ? generator.curve(el.points, opts) : generator.linearPath(el.points, opts);
  const pieces = (el.taper ?? 0) > 0 ? taperedPiece(el) : piecesOf(drawable, 1, el.lineStyle ?? `solid`);
  // A closed line with a fill: the inside is filled first (with the curve that is drawn when the edges are rounded), then the line is drawn over it.
  if (el.type === `line` && el.fill !== undefined && isClosedLine(el.points)) {
    const inside = el.rounded === true ? drawnPoints(el) : el.points;
    pieces.unshift(...handFillPieces([inside], el));
  }
  if (el.type === `arrow`) {
    const heads = arrowHeadShapes(el);
    if (heads) {
      pieces.push(...headPieces(heads.start, opts, 1, el.headLook, el.fill), ...headPieces(heads.end, opts, 2, el.headLook, el.fill));
    }
    // The dots of the arrow (the steps of the path structure): a filled disc on each of the points that carry one.
    (el.dots ?? []).forEach((n, i) => {
      const at = el.points[n];
      const r = el.dotRadius ?? 4;
      if (at) pieces.push(...piecesOf(generator.ellipse(at[0], at[1], 2 * r, 2 * r, { ...opts, seed: ((opts.seed as number) ?? 1) + 30 + i, fill: opts.stroke as string, fillStyle: `solid` })));
    });
  }
  return { pieces, transform: null };
}

// Returns the paths of an element. The result is kept for as long as the element object lives, so a page is not computed again at every redraw.
export function elementPaths(el: StrokedElement): ElementPaths {
  const known = cache.get(el);
  if (known) return known;
  const made = compute(el);
  cache.set(el, made);
  return made;
}
