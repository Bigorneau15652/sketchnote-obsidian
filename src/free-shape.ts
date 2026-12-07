// The free shape: a closed outline made of the points that the user clicked one after the other. It is a rectangle that has the points of its outline (see shape-poly.ts), so that it
// has the settings of a shape (fill, line, effects) and the gestures of a deformed shape (stretch with the corners, Shift for the proportions, Ctrl for one vertex alone). Pure module.
import type { Point, RectElement } from "./elements";
import { MAX_POLY_POINTS } from "./shape-poly";

const r2 = (n: number): number => Math.round(n * 100) / 100;
const r4 = (n: number): number => Math.round(n * 1000000) / 1000000;

// The look that a free shape takes from the style of the tool (the fields of a shape, but no special border and no rounded corners: they cannot go with a free outline).
export type FreeShapeLook = Omit<RectElement, `id` | `type` | `x` | `y` | `width` | `height` | `poly` | `border` | `radius` | `form`>;

// Returns the points that make the outline: the points one after the other that are not on the previous one, at most MAX_POLY_POINTS, and without the last one when it came back to the
// first one (the outline closes by itself).
export function outlinePoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.5) continue;
    out.push([p[0], p[1]]);
  }
  if (out.length > 3) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5) out.pop();
  }
  return reduceOutline(out, MAX_POLY_POINTS);
}

// The area of the triangle that a point makes with its two neighbours: the smaller it is, the less the point matters to the shape.
function cornerArea(a: Point, b: Point, c: Point): number {
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
}

// Returns a closed outline with at most `max` points: the points that matter least (the ones that are almost on the line between their neighbours) go first, so that the shape keeps its
// look. An outline that is short enough is returned as it is.
export function reduceOutline(points: Point[], max: number): Point[] {
  let pts = points.map((p): Point => [p[0], p[1]]);
  // A very long outline is thinned first (every point of a regular step) so that the search stays quick.
  if (pts.length > 2000) {
    const step = Math.ceil(pts.length / 2000);
    pts = pts.filter((_, i) => i % step === 0);
  }
  while (pts.length > Math.max(3, max)) {
    let worst = 0;
    let least = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const area = cornerArea(pts[(i + pts.length - 1) % pts.length], pts[i], pts[(i + 1) % pts.length]);
      if (area < least) {
        least = area;
        worst = i;
      }
    }
    pts.splice(worst, 1);
  }
  return pts;
}

// Builds the free shape of some points of the page, or null when there are less than three different points or when they are on one line.
export function freeShapeElement(points: Point[], look: FreeShapeLook, id: string): RectElement | null {
  const pts = outlinePoints(points);
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const width = Math.max(...xs) - x;
  const height = Math.max(...ys) - y;
  if (width < 1 || height < 1) return null;
  const poly = pts.map((p): Point => [r4((p[0] - x) / width), r4((p[1] - y) / height)]);
  return { ...look, id, type: `rect`, x: r2(x), y: r2(y), width: r2(width), height: r2(height), poly };
}
