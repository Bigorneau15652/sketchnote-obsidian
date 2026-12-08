// The fill that looks like colouring with a pen: a back and forth scribble of wide strokes inside the outline. With a strong imperfection the strokes leave gaps and go over the
// edge, the way a hand colours; the weaker the imperfection, the closer the strokes and the better the colouring, until the fill is perfectly even. Pure module: no page.
import type { Point } from "./elements";

// The imperfection of the pen (0 to 1) and the width of its stroke. The seed makes the same scribble every time.
export interface ColouringLook {
  level: number;
  width: number;
  seed: number;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

// A small random generator that gives the same numbers for the same seed.
function random(seed: number): () => number {
  let a = Math.floor(seed) % 2147483647;
  if (a <= 0) a += 2147483646;
  return () => {
    a = (a * 16807) % 2147483647;
    return (a - 1) / 2147483646;
  };
}

// Returns the rings of a path made of M, L, C, Q and Z commands (the curves are cut into short straight pieces). Anything else ends the reading.
export function flattenPath(d: string): Point[][] {
  const tokens = d.match(/[MLCQZmlcqz]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const rings: Point[][] = [];
  let ring: Point[] = [];
  let pos: Point = [0, 0];
  let i = 0;
  const num = (): number => Number(tokens[i++]);
  const pointNext = (): Point => [num(), num()];
  const flush = (): void => {
    if (ring.length >= 3) rings.push(ring);
    ring = [];
  };
  let command = ``;
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[A-Za-z]$/.test(t)) {
      command = t.toUpperCase();
      i++;
      if (command === `Z`) {
        flush();
        continue;
      }
    } else if (command === ``) {
      return rings;
    }
    if (command === `M`) {
      flush();
      pos = pointNext();
      ring = [pos];
      command = `L`;
    } else if (command === `L`) {
      pos = pointNext();
      ring.push(pos);
    } else if (command === `C`) {
      const a = pointNext();
      const b = pointNext();
      const c = pointNext();
      for (let s = 1; s <= 8; s++) {
        const u = s / 8;
        const v = 1 - u;
        ring.push([v * v * v * pos[0] + 3 * v * v * u * a[0] + 3 * v * u * u * b[0] + u * u * u * c[0], v * v * v * pos[1] + 3 * v * v * u * a[1] + 3 * v * u * u * b[1] + u * u * u * c[1]]);
      }
      pos = c;
    } else if (command === `Q`) {
      const a = pointNext();
      const c = pointNext();
      for (let s = 1; s <= 6; s++) {
        const u = s / 6;
        const v = 1 - u;
        ring.push([v * v * pos[0] + 2 * v * u * a[0] + u * u * c[0], v * v * pos[1] + 2 * v * u * a[1] + u * u * c[1]]);
      }
      pos = c;
    } else {
      return rings;
    }
  }
  flush();
  return rings;
}

// The distance between two lines of the scribble. A weak imperfection (up to about 2.5 on the scale of the menu, which is the level times 50) has the lines closer than the width of the stroke, so
// that the colour is even; the first gaps show at about 5, and they widen quickly then more slowly (about 20 percent of white at 10, 30 percent at 18, 37 percent at the strongest).
export function colouringSpacing(level: number, width: number): number {
  const l = Math.min(1, Math.max(0, level));
  const factor = l < 0.05 ? 0.75 + 0.05 * (l / 0.05) : 0.8 + 0.75 * (1 - Math.exp(-(l - 0.05) / 0.16));
  return width * factor;
}

// How far the ends of the strokes wander around the edge of the shape: a little with a weak imperfection, more with a strong one, never much.
function wander(level: number, width: number): number {
  return width * (0.1 + 0.5 * Math.min(1, Math.max(0, level)));
}

// Returns the data of the scribble that fills some rings (an even-odd fill), or an empty text when there is nothing to fill. The path is drawn with a stroke of `width` and round caps.
export function colouringPath(rings: Point[][], look: ColouringLook): string {
  const level = Math.min(1, Math.max(0, look.level));
  const w = look.width;
  if (rings.length === 0 || !(w > 0)) return ``;
  const rnd = random(look.seed * 7919 + 17);
  // The lines go in a direction that depends on the seed (about 45 degrees), the points are turned so that the lines are horizontal.
  const theta = -0.62 + (rnd() - 0.5) * 0.5;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const to = (p: Point): Point => [p[0] * cos + p[1] * sin, -p[0] * sin + p[1] * cos];
  const back = (p: Point): Point => [p[0] * cos - p[1] * sin, p[0] * sin + p[1] * cos];
  const turned = rings.map((ring) => ring.map(to));
  const ys = turned.flat().map((p) => p[1]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spacing = colouringSpacing(level, w);
  const lines = Math.min(1500, Math.floor((maxY - minY) / spacing) + 1);
  const eps = 0.0137;
  const out: string[] = [];
  let previousEnd: Point | null = null;
  for (let k = 0; k <= lines; k++) {
    const y = Math.min(maxY - w * 0.25, minY + w * 0.3 + k * spacing) + eps;
    if (y > maxY + w) break;
    // The crossings of the line with the outline, each with the way the outline goes (up or down): the inside is where the winding number is not 0, as for the flat fill of the drawing (an
    // outline that goes twice round, as a rough ellipse does, is inside too).
    const crossings: { x: number; way: number }[] = [];
    for (const ring of turned) {
      for (let a = 0; a < ring.length; a++) {
        const p = ring[a];
        const q = ring[(a + 1) % ring.length];
        if ((p[1] <= y && q[1] > y) || (q[1] <= y && p[1] > y)) crossings.push({ x: p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]), way: q[1] > p[1] ? 1 : -1 });
      }
    }
    crossings.sort((a, b) => a.x - b.x);
    const segments: [number, number][] = [];
    let winding = 0;
    let from = 0;
    for (const c of crossings) {
      const before = winding;
      winding += c.way;
      if (before === 0 && winding !== 0) from = c.x;
      else if (before !== 0 && winding === 0) segments.push([from, c.x]);
    }
    // A line goes to the right, the next one to the left: the hand colours back and forth.
    const rightward = k % 2 === 0;
    const ordered = rightward ? segments : [...segments].reverse();
    for (const [x0, x1] of ordered) {
      // The ends: the round cap of the stroke reaches the edge when the end is half a width inside; a strong imperfection goes over the edge or stops short, by a different amount every time.
      const over = (): number => wander(level, w) * (rnd() * 1.5 - 0.35);
      let a = x0 + w * 0.45 - over();
      let b = x1 - w * 0.45 + over();
      if (b < a) {
        const mid = (x0 + x1) / 2;
        a = mid - 0.05;
        b = mid + 0.05;
      }
      const slant = (): number => (rnd() - 0.5) * level * spacing * 0.7;
      const start: Point = rightward ? [a, y + slant()] : [b, y + slant()];
      const end: Point = rightward ? [b, y + slant()] : [a, y + slant()];
      const s = back(start);
      const e = back(end);
      // The stroke goes on from the end of the last line when the next line starts close to it (the turn of the hand), otherwise the pen is lifted.
      if (previousEnd && Math.hypot(previousEnd[0] - s[0], previousEnd[1] - s[1]) < spacing * 2.5) out.push(`L${r2(s[0])},${r2(s[1])}`);
      else out.push(`M${r2(s[0])},${r2(s[1])}`);
      out.push(`L${r2(e[0])},${r2(e[1])}`);
      previousEnd = e;
    }
  }
  return out.join(` `);
}
