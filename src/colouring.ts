// The fill that looks like colouring with a pen: wide strokes that go back and forth inside the outline, none of them like another (each has its own angle, length, curve and place, the
// pen is lifted now and then, the pressure changes from one run to the next, and a few strokes cross the others). With a strong imperfection the strokes leave gaps, the way a hand
// colours; the weaker the imperfection, the closer the strokes and the better the colouring, until the fill is perfectly even. Pure module: no page.
import type { Point } from "./elements";

// The imperfection of the pen (0 to 1) and the width of its stroke. The seed makes the same scribble every time.
export interface ColouringLook {
  level: number;
  width: number;
  seed: number;
  // The distance between two strokes, in units of the drawing: only for the calibration and the tests, the usual one comes from the level.
  spacing?: number;
}

// The imperfection on the scale of the menu (the level times 50): up to this value the fill is flat and perfectly even, nothing is drawn with strokes.
export const COLOURING_FLAT_UNTIL = 3;
export const COLOURING_SCALE = 50;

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

// The distance between two lines of the scribble, as a multiple of the width of the stroke, by the imperfection on the scale of the menu. It was measured (by drawing the scribble on a
// triangle and counting the points of it that no stroke covers) so that the part of white grows evenly: about 3 percent at 4, 7 at 6, 13 at 10, 22 at 18, 34 at 30 and 50 at 50 (the target is
// 50 percent times ((value - 3) / 47) to the power 0.7). Below 4 the strokes touch each other.
const SPACING_BY_VALUE: [number, number][] = [[3, 0.8], [4, 0.92], [8, 0.93], [12, 0.95], [16, 1.06], [20, 1.15], [25, 1.26], [30, 1.34], [35, 1.47], [40, 1.58], [45, 1.72], [50, 1.88]];

// Returns the distance between two lines of the scribble, from the level (the value of the menu divided by 50) and the width of the stroke.
export function colouringSpacing(level: number, width: number): number {
  const v = Math.min(COLOURING_SCALE, Math.max(0, level * COLOURING_SCALE));
  let factor = SPACING_BY_VALUE[0][1];
  for (let i = 1; i < SPACING_BY_VALUE.length; i++) {
    const [v0, f0] = SPACING_BY_VALUE[i - 1];
    const [v1, f1] = SPACING_BY_VALUE[i];
    if (v <= v1) {
      factor = v <= v0 ? f0 : f0 + ((f1 - f0) * (v - v0)) / (v1 - v0);
      break;
    }
    factor = f1;
  }
  return width * factor;
}

// How far the ends of the strokes wander around the edge of the shape: a little with a weak imperfection, more with a strong one, never much.
function wander(level: number, width: number): number {
  return width * (0.1 + 0.5 * Math.min(1, Math.max(0, level)));
}

// One piece of the fill: the data of the strokes and the width that they are drawn with.
export interface ColouringPiece {
  d: string;
  width: number;
}

// How much each run of strokes is wider or narrower than the usual width (the pressure of the hand).
const PRESSURE = [0.88, 1, 1.12];

interface Stroke {
  from: Point;
  to: Point;
  bend: Point;
}

// Returns the strokes of one pass over the outline: parallel lines of about the given angle and spacing, each with its own angle, place, length and curve.
function pass(rings: Point[][], theta: number, spacing: number, w: number, level: number, jitter: number, rnd: () => number, partial: boolean): Stroke[] {
  const flat = rings.flat();
  const xs = flat.map((p) => p[0]);
  const ys = flat.map((p) => p[1]);
  const centre: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const n0: Point = [-Math.sin(theta), Math.cos(theta)];
  const along = flat.map((p) => (p[0] - centre[0]) * n0[0] + (p[1] - centre[1]) * n0[1]);
  const lo = Math.min(...along);
  const hi = Math.max(...along);
  const reach = wander(level, w) * jitter;
  const strokes: Stroke[] = [];
  let offset = lo + w * 0.3 + rnd() * spacing * 0.3;
  for (let k = 0; k < 1500 && offset <= hi + w * 0.2; k++) {
    // This stroke has its own angle (it turns about the middle of the shape), and its own place across.
    const angle = theta + (rnd() - 0.5) * 2 * jitter * 0.045;
    const d: Point = [Math.cos(angle), Math.sin(angle)];
    const n: Point = [-d[1], d[0]];
    const pivot: Point = [centre[0] + n0[0] * offset, centre[1] + n0[1] * offset];
    offset += spacing * (1 + jitter * (rnd() * 0.9 - 0.45));
    // The crossings of this line with the outline, each with the way the outline goes: the inside is where the winding number is not 0, as for the flat fill of the drawing (an outline that
    // goes twice round, as a rough ellipse does, is inside too).
    const crossings: { t: number; way: number }[] = [];
    for (const ring of rings) {
      for (let a = 0; a < ring.length; a++) {
        const p = ring[a];
        const q = ring[(a + 1) % ring.length];
        const sp = (p[0] - pivot[0]) * n[0] + (p[1] - pivot[1]) * n[1];
        const sq = (q[0] - pivot[0]) * n[0] + (q[1] - pivot[1]) * n[1];
        if ((sp <= 0 && sq > 0) || (sq <= 0 && sp > 0)) {
          const u = sp / (sp - sq);
          const point: Point = [p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])];
          crossings.push({ t: (point[0] - pivot[0]) * d[0] + (point[1] - pivot[1]) * d[1], way: sq > sp ? 1 : -1 });
        }
      }
    }
    crossings.sort((a, b) => a.t - b.t);
    let winding = 0;
    let from = 0;
    for (const c of crossings) {
      const before = winding;
      winding += c.way;
      if (before === 0 && winding !== 0) from = c.t;
      else if (before !== 0 && winding === 0) {
        const t0 = from;
        const t1 = c.t;
        // The ends: the round cap of the stroke reaches the edge when the end is half a width inside; the strokes mostly stop a little short of the edge, rarely go a little over it.
        let a = t0 + w * 0.45 - reach * (rnd() * 1.2 - 0.8);
        let b = t1 - w * 0.45 + reach * (rnd() * 1.2 - 0.8);
        if (partial) {
          // The second pass: only some of the strokes, and only a part of their length.
          if (rnd() > 0.45) continue;
          const span = b - a;
          const f0 = rnd() * 0.5;
          const f1 = 0.5 + rnd() * 0.5;
          a += span * f0;
          b = a + span * (f1 - f0);
        }
        if (b < a) {
          const mid = (t0 + t1) / 2;
          a = mid - 0.05;
          b = mid + 0.05;
        }
        const bend = (rnd() - 0.5) * 2 * 0.3 * w * jitter;
        const from3: Point = [pivot[0] + d[0] * a, pivot[1] + d[1] * a];
        const to3: Point = [pivot[0] + d[0] * b, pivot[1] + d[1] * b];
        strokes.push({ from: from3, to: to3, bend: [(from3[0] + to3[0]) / 2 + n[0] * bend, (from3[1] + to3[1]) / 2 + n[1] * bend] });
      }
    }
  }
  return strokes;
}

// Returns the pieces of the scribble that fills some rings (an even-odd fill as the drawing's), or nothing when there is nothing to fill. Each piece is drawn with a stroke of its
// width and round caps.
export function colouringPieces(rings: Point[][], look: ColouringLook): ColouringPiece[] {
  const level = Math.min(1, Math.max(0, look.level));
  const w = look.width;
  if (rings.length === 0 || !(w > 0) || level * COLOURING_SCALE <= COLOURING_FLAT_UNTIL) return [];
  const rnd = random(look.seed * 7919 + 17);
  // How irregular the hand is: not at all just above the flat fill (the strokes are then straight and evenly spaced, so that the first white is small and regular), fully from 11 on the
  // scale of the menu.
  const jitter = Math.min(1, Math.max(0, (level * COLOURING_SCALE - COLOURING_FLAT_UNTIL) / 8));
  // The lines go in a direction that depends on the seed (about 45 degrees).
  const theta = -0.62 + (rnd() - 0.5) * 0.5;
  const spacing = look.spacing ?? colouringSpacing(level, w);
  const strokes = pass(rings, theta, spacing, w, level, jitter, rnd, false);
  // A second pass at another angle, with few and short strokes: the hand goes over some places again.
  strokes.push(...pass(rings, theta + 0.8 + rnd() * 0.5, spacing * 3.2, w, level, jitter, rnd, true));
  const groups: string[][] = PRESSURE.map(() => []);
  let group = 1;
  let previousEnd: Point | null = null;
  let forward = true;
  strokes.forEach((stroke, index) => {
    // Most of the time the hand comes back the other way, sometimes it starts again on the same side.
    forward = index === 0 ? rnd() < 0.5 : rnd() < 0.7 ? !forward : forward;
    const s = forward ? stroke.from : stroke.to;
    const e = forward ? stroke.to : stroke.from;
    // The pen goes on from the end of the last stroke when the next one starts close to it, most of the time; otherwise it is lifted and the pressure changes.
    const close = previousEnd !== null && Math.hypot(previousEnd[0] - s[0], previousEnd[1] - s[1]) < spacing * 2.6;
    if (close && rnd() < 0.6) groups[group].push(`L${r2(s[0])},${r2(s[1])}`);
    else {
      group = Math.min(PRESSURE.length - 1, Math.floor(rnd() * PRESSURE.length));
      groups[group].push(`M${r2(s[0])},${r2(s[1])}`);
    }
    groups[group].push(`Q${r2(stroke.bend[0])},${r2(stroke.bend[1])} ${r2(e[0])},${r2(e[1])}`);
    previousEnd = e;
  });
  return groups.map((parts, i) => ({ d: parts.join(` `), width: r2(w * PRESSURE[i]) })).filter((piece) => piece.d !== ``);
}

// The data of all the pieces of the scribble in one text (for the tests and the checks).
export function colouringPath(rings: Point[][], look: ColouringLook): string {
  return colouringPieces(rings, look).map((piece) => piece.d).join(` `);
}
