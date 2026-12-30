// The hand drawn look of the closed shapes. The line of the outline trembles around the true shape, which keeps its proportions. The fill follows that outline and is drawn with a felt
// pen whose width depends on the kind of fill only. The strokes are apart from each other and all go the same way: with no imperfection they are straight, evenly spaced and stop on the line,
// with a strong one they tremble, bend, are unevenly spaced, miss or pass the line. The whole shape is treated the same way. The same shape gives the same drawing.
// Pure module: no page, no application.
import type { FillStyle, Point } from "./elements";

// The level of the sliders: 0 to 50.
export const HAND_SCALE = 50;
// Up to this level a solid fill is a flat colour.
export const SOLID_FLAT_UNTIL = 3;
export interface HandStroke {
  d: string;
  width: number;
  // The strokes of a pencil are lighter than the colour, and broken by the grain of the paper.
  opacity?: number;
  dash?: string;
}

// The pen of each kind of fill: the distance between two strokes and the width of the stroke, in page units, and the direction of the strokes. A pencil draws each stroke as a bundle of
// thin lines of different darkness.
const PENS: Record<FillStyle, { gap: number; width: number; angle: number; pencil?: boolean }> = {
  solid: { gap: 8.5, width: 10, angle: 0.95 },
  hachure: { gap: 10, width: 0.8, angle: 0.95, pencil: true },
  [`hachure-wide`]: { gap: 11.5, width: 4.6, angle: 0.95 },
  dots: { gap: 10, width: 3.6, angle: 0.95 },
  grid: { gap: 11, width: 0.8, angle: 0.95, pencil: true },
};

const r1 = (n: number): number => Math.round(n * 10) / 10;

// A repeatable random number from a seed, from 0 to 1.
function random(seed: number): () => number {
  let a = Math.imul(seed | 0, 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns the points of a closed outline again, about `step` apart.
function around(outline: Point[], step: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

// Returns a closed outline drawn by hand: it trembles slowly on both sides of the true outline, by more when the level (0 to 50) is higher, and keeps the shape.
export function wobbleOutline(outline: Point[], level: number, seed: number): Point[] {
  if (level <= 0 || outline.length < 3) return outline;
  const points = around(outline, 4);
  const r = random(seed);
  const amplitude = (4.2 * Math.min(HAND_SCALE, level)) / HAND_SCALE + 0.4;
  const waves = [
    [2 + Math.floor(r() * 2), r() * Math.PI * 2, 0.6],
    [5 + Math.floor(r() * 3), r() * Math.PI * 2, 0.3],
    [11 + Math.floor(r() * 5), r() * Math.PI * 2, 0.14],
  ];
  return points.map((p, i): Point => {
    const before = points[(i + points.length - 1) % points.length];
    const after = points[(i + 1) % points.length];
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const length = Math.hypot(dx, dy) || 1;
    const t = (i / points.length) * Math.PI * 2;
    const d = waves.reduce((sum, [f, phase, weight]) => sum + weight * Math.sin(f * t + phase), 0) * amplitude * 1.3;
    return [p[0] + (dy / length) * d, p[1] - (dx / length) * d];
  });
}

// Returns the data of a closed path through points.
export function closedPath(points: Point[]): string {
  return `M${points.map((p) => `${r1(p[0])},${r1(p[1])}`).join(`L`)}Z`;
}

const turn = (p: Point, a: number): Point => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];

// The parts of a horizontal line at a height that are inside the outlines (even-odd rule).
function scan(rings: Point[][], y: number): [number, number][] {
  const xs: number[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
    }
  }
  xs.sort((m, n) => m - n);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}

// Groups strokes of nearly the same width into one path, so that a large shape does not make hundreds of paths.
function grouped(strokes: HandStroke[]): HandStroke[] {
  const byWidth = new Map<number, string>();
  for (const s of strokes) {
    const width = Math.round(s.width * 2) / 2;
    byWidth.set(width, (byWidth.get(width) ?? ``) + s.d);
  }
  return Array.from(byWidth, ([width, d]) => ({ d, width }));
}

// A stroke from one side of the shape to the other, and the chance of its own that it draws.
interface Chord {
  a: Point;
  b: Point;
  r: () => number;
}

// The strokes over the whole shape, all in one direction. `j` is how much the hand is unsteady, from 0 to 1. The strokes lie on lines that are fixed on the page, and each one draws its
// chance from its own number: the trembling of the outline moves their ends only, not the pattern.
function chords(rings: Point[][], gap: number, angle: number, j: number, seed: number, slack: number): Chord[] {
  const turned = rings.map((ring) => ring.map((p) => turn(p, -angle)));
  const ys = turned.flat().map((p) => p[1]);
  const first = Math.floor(Math.min(...ys) / gap);
  const last = Math.min(first + 4000, Math.ceil(Math.max(...ys) / gap));
  const out: Chord[] = [];
  for (let line = first; line <= last; line++) {
    const r = random((seed + 11) * 7919 + line);
    // The spacing is more and more uneven: some strokes nearly touch, others leave a wide white.
    const y = (line + 0.5) * gap + (r() - 0.5) * 1.1 * j * gap;
    for (const [start, end] of scan(turned, y)) {
      // The ends: a little short of the line or a little over it; the round tip of the felt stays inside when the hand is steady.
      const slip = (): number => (r() - 0.45) * 12 * j - slack * (1 - j);
      const x0 = start - slip();
      const x1 = end + slip();
      if (x1 - x0 < 1) continue;
      // The stroke leans a little, not always the same way.
      const lean = (r() - 0.5) * 7 * j;
      out.push({ a: turn([x0, y - lean], angle), b: turn([x1, y + lean], angle), r });
    }
  }
  return out;
}

// The data of the path of a stroke: straight when the hand is steady, otherwise a trembling and slightly bent line.
function strokePath(from: Point, to: Point, j: number, r: () => number): string {
  const start = `M${r1(from[0])},${r1(from[1])}`;
  if (j === 0) return `${start}L${r1(to[0])},${r1(to[1])}`;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const pieces = Math.max(2, Math.round(length / 22));
  const bow = (r() - 0.5) * 6 * j;
  const points: Point[] = [from];
  for (let i = 1; i < pieces; i++) {
    const t = i / pieces;
    const d = (r() - 0.5) * 5 * j + Math.sin(t * Math.PI) * bow;
    points.push([from[0] + (to[0] - from[0]) * t - ((to[1] - from[1]) / length) * d, from[1] + (to[1] - from[1]) * t + ((to[0] - from[0]) / length) * d]);
  }
  points.push(to);
  let path = start;
  for (let i = 1; i < points.length - 1; i++) path += `Q${r1(points[i][0])},${r1(points[i][1])} ${r1((points[i][0] + points[i + 1][0]) / 2)},${r1((points[i][1] + points[i + 1][1]) / 2)}`;
  return `${path}L${r1(to[0])},${r1(to[1])}`;
}

// The strokes of a felt pen in one direction; the pressure changes from one stroke to another.
function felt(rings: Point[][], pen: { gap: number; width: number }, angle: number, j: number, seed: number, slack: number): HandStroke[] {
  return grouped(chords(rings, pen.gap, angle, j, seed, slack).map(({ a, b, r }) => ({ d: strokePath(a, b, j, r), width: pen.width * (1 + (r() - 0.5) * 0.3 * j) })));
}

// The strokes of a pencil in one direction: each stroke is drawn several times, side by side, thin, more or less dark and broken by the grain of the paper.
function pencil(rings: Point[][], pen: { gap: number; width: number }, angle: number, j: number, seed: number): HandStroke[] {
  const lines = chords(rings, pen.gap, angle, j, seed, 0);
  const out: HandStroke[] = [];
  for (let n = 0; n < 6; n++) {
    const r = random((seed + 5) * 15485863 + n);
    const offset = (n - 2.5) * 1.05 + (r() - 0.5);
    const d = lines
      .map(({ a, b }) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        const side: Point = [-along[1] * offset, along[0] * offset];
        const [e, f] = [(r() - 0.5) * 6, (r() - 0.5) * 6];
        return strokePath([a[0] + side[0] + along[0] * e, a[1] + side[1] + along[1] * e], [b[0] + side[0] + along[0] * f, b[1] + side[1] + along[1] * f], j, r);
      })
      .join(``);
    out.push({ d, width: r1(pen.width * (0.6 + r() * 0.9)), opacity: r1(0.3 + r() * 0.6), dash: `${r1(8 + r() * 16)} ${r1(0.6 + r())} ${r1(3 + r() * 7)} ${r1(0.5 + r())}` });
  }
  return out;
}

// Returns the dots of a dotted fill: a regular grid (fixed on the page) that is less and less regular with the level.
function dots(rings: Point[][], pen: { gap: number; width: number }, j: number, seed: number): HandStroke[] {
  const out: HandStroke[] = [];
  const points = rings.flat();
  const first = Math.floor(Math.min(...points.map((p) => p[1])) / pen.gap);
  const last = Math.min(first + 4000, Math.ceil(Math.max(...points.map((p) => p[1])) / pen.gap));
  for (let row = first; row <= last; row++) {
    const y = (row + 0.5) * pen.gap;
    const shift = row % 2 === 0 ? 0.25 : 0.75;
    for (const [start, end] of scan(rings, y)) {
      for (let column = Math.ceil(start / pen.gap - shift); (column + shift) * pen.gap < end - 1 && column < 100000; column++) {
        const r = random((seed + 11) * 7919 + row * 104729 + column);
        const px = (column + shift) * pen.gap + (r() - 0.5) * 8 * j;
        const py = y + (r() - 0.5) * 8 * j;
        out.push({ d: `M${r1(px)},${r1(py)}L${r1(px + 0.1)},${r1(py)}`, width: pen.width * (1 + (r() - 0.5) * 0.8 * j) });
      }
    }
  }
  return out;
}

// Returns the strokes that fill the outlines with a kind of fill at a level (0 to 50), or null for a solid fill that is a flat colour. Several outlines (a shape with a hole) are filled by
// the even-odd rule.
export function handFill(rings: Point[][], style: FillStyle, level: number, seed: number, spacing = 1): HandStroke[] | null {
  const shapes = rings.filter((ring) => ring.length >= 3);
  if (shapes.length === 0) return [];
  const value = Math.min(HAND_SCALE, Math.max(0, level));
  if (style === `solid` && value <= SOLID_FLAT_UNTIL) return null;
  // The spacing moves the strokes of a pattern apart or together; a solid fill has its own.
  const pen = style === `solid` ? PENS[style] : { ...PENS[style], gap: PENS[style].gap * spacing };
  const j = style === `solid` ? (value - SOLID_FLAT_UNTIL) / (HAND_SCALE - SOLID_FLAT_UNTIL) : value / HAND_SCALE;
  if (style === `dots`) return grouped(dots(shapes, pen, j, seed));
  const draw = (angle: number, salt: number): HandStroke[] => {
    if (pen.pencil) return pencil(shapes, pen, angle, j, salt);
    if (style !== `solid`) return felt(shapes, pen, angle, j, salt, 0);
    // The strokes of a solid fill are farther apart for a strong level, so that white shows between them.
    return felt(shapes, { gap: pen.gap + Math.max(0, j - 0.45) * 6, width: pen.width }, angle, j, salt, pen.width * 0.65);
  };
  const strokes = draw(pen.angle, seed);
  if (style === `grid`) strokes.push(...draw(pen.angle - Math.PI / 2, seed + 1));
  return strokes;
}
