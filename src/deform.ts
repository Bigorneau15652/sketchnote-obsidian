// Deforming a shape with Ctrl: pulling one vertex of a rectangle, a diamond or a triangle alone, or one corner of the box of an ellipse. The shape keeps its type, its box and its look; it
// only gets the points of its outline (see shape-poly.ts), so that the usual handles go on working: they stretch the whole shape, and Shift keeps its proportions. Pure module.
import type { DiamondElement, EllipseElement, Point, RectElement, SketchElement, TriangleElement } from "./elements";
import { boxOf, rotatePoint } from "./geometry";
import type { Box } from "./geometry";
import { absolutePoints, basePoly, DEFORMABLE_TYPES, DeformableType, MAX_POLY_POINTS } from "./shape-poly";

export type DeformableShape = RectElement | DiamondElement | TriangleElement | EllipseElement;

const r4 = (n: number): number => Math.round(n * 1000000) / 1000000;
const r2 = (n: number): number => Math.round(n * 100) / 100;

// Tells whether a shape can be deformed: a rectangle, a diamond, a triangle or an ellipse that is not locked and has nothing that a free outline would lose (a comic form, rounded corners,
// a special border, erased parts). A text written in it is kept: it stays in the middle of the box.
export function canDeform(el: SketchElement): el is DeformableShape {
  if (!(DEFORMABLE_TYPES as string[]).includes(el.type)) return false;
  const shape = el as DeformableShape;
  if (shape.locked === true || shape.border !== undefined || (shape.erase !== undefined && shape.erase.length > 0)) return false;
  if (shape.type === `rect` && (shape.form !== undefined || (shape.radius !== undefined && shape.radius > 0))) return false;
  return true;
}

// Tells whether a shape has been deformed.
export function isDeformed(el: SketchElement): boolean {
  return (DEFORMABLE_TYPES as string[]).includes(el.type) && (el as DeformableShape).poly !== undefined;
}

// Returns the points of the outline of a shape as parts of its box.
export function polyOf(el: DeformableShape): Point[] {
  return el.poly ?? basePoly(el.type as DeformableType);
}

// Returns a shape with a new box (the fields that hold the box depend on the type).
function withBox(el: DeformableShape, box: Box): DeformableShape {
  if (el.type === `ellipse`) return { ...el, cx: r2(box.x + box.w / 2), cy: r2(box.y + box.h / 2), rx: r2(box.w / 2), ry: r2(box.h / 2) };
  return { ...el, x: r2(box.x), y: r2(box.y), width: r2(box.w), height: r2(box.h) } as DeformableShape;
}

// The turn of a shape: from its own frame (before its mirror and its rotation) to the page, and back.
function frame(el: DeformableShape): { toPage: (p: Point) => Point; toLocal: (p: Point) => Point; centre: Point; box: Box } {
  const { box, angle } = boxOf(el);
  const centre: Point = [box.x + box.w / 2, box.y + box.h / 2];
  const fx = el.flipX === true;
  const fy = el.flipY === true;
  return {
    box,
    centre,
    toPage: (p) => {
      const q: Point = [fx ? 2 * centre[0] - p[0] : p[0], fy ? 2 * centre[1] - p[1] : p[1]];
      return angle === 0 ? q : rotatePoint(q, centre, angle);
    },
    toLocal: (p) => {
      const q = angle === 0 ? p : rotatePoint(p, centre, -angle);
      return [fx ? 2 * centre[0] - q[0] : q[0], fy ? 2 * centre[1] - q[1] : q[1]];
    },
  };
}

// Returns the vertices of a shape on the page (turned and mirrored as the shape is).
export function vertexPoints(el: DeformableShape): Point[] {
  const f = frame(el);
  return absolutePoints(polyOf(el), f.box).map((p) => f.toPage(p));
}

// Returns the number of the vertex of a rectangle, a diamond or a triangle that is within a radius of a point of the page, or null. An ellipse has no vertex.
export function vertexAt(el: DeformableShape, p: Point, radius: number): number | null {
  if (el.type === `ellipse`) return null;
  let best: number | null = null;
  let bestDistance = radius;
  vertexPoints(el).forEach((v, i) => {
    const d = Math.hypot(v[0] - p[0], v[1] - p[1]);
    if (d <= bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}

// Gives a shape the outline made of absolute points (before its mirror and rotation): the box becomes the box of the points, the points become parts of it, and the box is moved so that the
// points that did not move stay where they were on the page whatever the rotation and the mirror.
function withOutline(el: DeformableShape, points: Point[]): DeformableShape {
  const f = frame(el);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const min: Point = [Math.min(...xs), Math.min(...ys)];
  const w = Math.max(1, Math.max(...xs) - min[0]);
  const h = Math.max(1, Math.max(...ys) - min[1]);
  const newCentre: Point = [min[0] + w / 2, min[1] + h / 2];
  // The box is the box of the points, but the shape is mirrored and turned about the middle of its box, which moved by d: the box is shifted by t = M d - d (M is the mirror then the turn) so that
  // the points that did not move stay where they were on the page.
  const d: Point = [newCentre[0] - f.centre[0], newCentre[1] - f.centre[1]];
  const origin = f.toPage(f.centre);
  const moved = f.toPage([f.centre[0] + d[0], f.centre[1] + d[1]]);
  const t: Point = [moved[0] - origin[0] - d[0], moved[1] - origin[1] - d[1]];
  const poly = points.map((p): Point => [r4((p[0] - min[0]) / w), r4((p[1] - min[1]) / h)]);
  return withBox({ ...el, poly }, { x: min[0] + t[0], y: min[1] + t[1], w, h });
}

// Pulls one vertex of a rectangle, a diamond or a triangle to a point of the page; the other vertices stay where they are.
export function pullVertex(el: DeformableShape, index: number, target: Point): DeformableShape {
  if (el.type === `ellipse`) return el;
  const f = frame(el);
  const points = absolutePoints(polyOf(el), f.box);
  if (index < 0 || index >= points.length) return el;
  points[index] = f.toLocal(target);
  return withOutline(el, points);
}

// The weight of a corner of the box (0 top left, 1 top right, 2 bottom right, 3 bottom left) at a point given as parts of the box: 1 at the corner, 0 at the three others.
function cornerWeight(corner: number, u: number, v: number): number {
  return corner === 0 ? (1 - u) * (1 - v) : corner === 1 ? u * (1 - v) : corner === 2 ? u * v : (1 - u) * v;
}

// Pulls one corner of the box of a shape by the distance that the pointer went from `from` to `to` (points of the page): every point of the outline follows by its closeness to that corner,
// so that an ellipse becomes an egg or leans. The corner points of the other shapes could be pulled this way too.
export function pullCorner(el: DeformableShape, corner: number, from: Point, to: Point): DeformableShape {
  const f = frame(el);
  const a = f.toLocal(from);
  const b = f.toLocal(to);
  const delta: Point = [b[0] - a[0], b[1] - a[1]];
  const unit = polyOf(el);
  const points = absolutePoints(unit, f.box).map((p, i): Point => {
    const w = cornerWeight(corner, unit[i][0], unit[i][1]);
    return [p[0] + delta[0] * w, p[1] + delta[1] * w];
  });
  return withOutline(el, points);
}

// Returns the shape as it was before it was deformed: the outline is the usual one of its type, in the same box.
export function restoreShape(el: DeformableShape): DeformableShape {
  const { poly: _p, smooth: _s, ...rest } = el;
  void [_p, _s];
  return rest as DeformableShape;
}

// Returns the middle of each edge of the outline of a shape on the page (the edge i joins the vertex i to the next one). An ellipse has none.
export function edgeMidpoints(el: DeformableShape): Point[] {
  if (el.type === `ellipse`) return [];
  const v = vertexPoints(el);
  return v.map((a, i): Point => {
    const b = v[(i + 1) % v.length];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  });
}

// Returns the shape with a new vertex after the vertex `edge`, at a point of the page, and the number of that vertex. The outline keeps at most MAX_POLY_POINTS points (the shape is
// returned as it was when it is full).
export function insertVertex(el: DeformableShape, edge: number, target: Point): { shape: DeformableShape; index: number } {
  if (el.type === `ellipse`) return { shape: el, index: edge };
  const f = frame(el);
  const points = absolutePoints(polyOf(el), f.box);
  if (points.length >= MAX_POLY_POINTS || edge < 0 || edge >= points.length) return { shape: el, index: edge };
  points.splice(edge + 1, 0, f.toLocal(target));
  // The rounded points after the new one move up by one; the new point is rounded when the two points around it are.
  const smooth = el.smooth ?? [];
  const next = smooth.map((i) => (i > edge ? i + 1 : i));
  if (smooth.includes(edge) && smooth.includes((edge + 1) % (points.length - 1))) next.push(edge + 1);
  return { shape: withSmooth(withOutline(el, points), next), index: edge + 1 };
}

// Returns the shape without one of its vertices, or the shape as it is when it would keep less than three.
export function removeVertex(el: DeformableShape, index: number): DeformableShape {
  if (el.type === `ellipse`) return el;
  const f = frame(el);
  const points = absolutePoints(polyOf(el), f.box);
  if (points.length <= 3 || index < 0 || index >= points.length) return el;
  points.splice(index, 1);
  const smooth = (el.smooth ?? []).filter((i) => i !== index).map((i) => (i > index ? i - 1 : i));
  return withSmooth(withOutline(el, points), smooth);
}


// Returns the shape with the given points rounded (the others are corners). An empty list gives back a shape whose outline is only corners.
export function withSmooth(el: DeformableShape, indices: number[]): DeformableShape {
  const { smooth: _s, ...rest } = el;
  void _s;
  const clean = [...new Set(indices)].filter((i) => Number.isInteger(i) && i >= 0 && i < (el.poly?.length ?? 0)).sort((a, b) => a - b);
  return (clean.length > 0 ? { ...rest, smooth: clean } : rest) as DeformableShape;
}

// Rounds some points of a shape (or makes them corners again), or all of its points when no number is given. A shape that was never deformed has none: it is returned as it is.
export function setRounded(el: DeformableShape, indices: number[] | null, rounded: boolean): DeformableShape {
  if (el.poly === undefined) return el;
  const all = el.poly.map((_, i) => i);
  const target = indices ?? all;
  const current = new Set(el.smooth ?? []);
  for (const i of target) {
    if (rounded) current.add(i);
    else current.delete(i);
  }
  return withSmooth(el, [...current]);
}
