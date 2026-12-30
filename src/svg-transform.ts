// The transformations of an SVG file (translate, scale, rotate, skew, matrix): read as a matrix and applied to the data of a path, so that a drawing keeps the place of each shape.
// Pure module.
import { parseCommands } from "./svg-path";

// The matrix [a b c d e f] of SVG: x' = a x + c y + e, y' = b x + d y + f.
export type Matrix = [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

// The matrix that applies `inner` first, then `outer`.
export function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

export function isIdentity(m: Matrix): boolean {
  return m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-9);
}

// Reads the value of a transform attribute. Returns null when something in it is not understood.
export function parseTransform(text: string): Matrix | null {
  if (text.trim() === `` || text.trim() === `none`) return IDENTITY;
  const call = /\s*,?\s*([a-zA-Z]+)\s*\(([^()]*)\)\s*/y;
  let out: Matrix = IDENTITY;
  while (call.lastIndex < text.length) {
    const found = call.exec(text);
    if (!found) return null;
    const args = found[2].trim().split(/[\s,]+/).map(Number);
    if (!args.every(Number.isFinite)) return null;
    const m = oneTransform(found[1], args);
    if (!m) return null;
    out = multiply(out, m);
  }
  return out;
}

function oneTransform(name: string, args: number[]): Matrix | null {
  const n = args.length;
  const rad = (args[0] * Math.PI) / 180;
  if (name === `matrix` && n === 6) return args as Matrix;
  if (name === `translate` && (n === 1 || n === 2)) return [1, 0, 0, 1, args[0], args[1] ?? 0];
  if (name === `scale` && (n === 1 || n === 2)) return [args[0], 0, 0, args[1] ?? args[0], 0, 0];
  if (name === `rotate` && (n === 1 || n === 3)) {
    const turned: Matrix = [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];
    return n === 1 ? turned : multiply(multiply([1, 0, 0, 1, args[1], args[2]], turned), [1, 0, 0, 1, -args[1], -args[2]]);
  }
  if (name === `skewX` && n === 1) return [1, 0, Math.tan(rad), 1, 0, 0];
  if (name === `skewY` && n === 1) return [1, Math.tan(rad), 0, 1, 0, 0];
  return null;
}

type P = [number, number];

// The cubic curves (two control points and the end) that draw an elliptical arc, one for each quarter of a turn or less.
function arcCurves(from: P, rxIn: number, ryIn: number, rotation: number, large: number, sweep: number, to: P): [P, P, P][] {
  let [rx, ry] = [Math.abs(rxIn), Math.abs(ryIn)];
  if (rx === 0 || ry === 0 || (from[0] === to[0] && from[1] === to[1])) return [[from, to, to]];
  const phi = (rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const dx = (from[0] - to[0]) / 2;
  const dy = (from[1] - to[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (den || 1)));
  const cxp = (coef * rx * y1) / ry;
  const cyp = (-coef * ry * x1) / rx;
  const cx = cos * cxp - sin * cyp + (from[0] + to[0]) / 2;
  const cy = sin * cxp + cos * cyp + (from[1] + to[1]) / 2;
  const theta = Math.atan2((y1 - cyp) / ry, (x1 - cxp) / rx);
  let delta = Math.atan2((-y1 - cyp) / ry, (-x1 - cxp) / rx) - theta;
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  else if (sweep && delta < 0) delta += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / parts;
  const k = (4 / 3) * Math.tan(step / 4);
  // The point of the ellipse at an angle, and a point beside it along its tangent.
  const at = (t: number, along: number): P => {
    const px = rx * (Math.cos(t) - along * Math.sin(t));
    const py = ry * (Math.sin(t) + along * Math.cos(t));
    return [cos * px - sin * py + cx, sin * px + cos * py + cy];
  };
  const out: [P, P, P][] = [];
  for (let i = 0; i < parts; i++) {
    const a = theta + step * i;
    out.push([at(a, k), at(a + step, -k), i === parts - 1 ? to : at(a + step, 0)]);
  }
  return out;
}

// Returns the data of a path once transformed: the same shape written with absolute M, L, C, Q and Z commands. Null when the data is not valid.
export function transformPath(d: string, m: Matrix): string | null {
  const commands = parseCommands(d);
  if (!commands) return null;
  const r = (v: number): number => Math.round(v * 1000) / 1000;
  const map = (p: P): string => `${r(m[0] * p[0] + m[2] * p[1] + m[4])} ${r(m[1] * p[0] + m[3] * p[1] + m[5])}`;
  const out: string[] = [];
  let pos: P = [0, 0];
  let start: P = [0, 0];
  // The last control point, to reflect for the smooth commands.
  let cubic: P | null = null;
  let quad: P | null = null;
  const mirror = (c: P | null): P => (c ? [2 * pos[0] - c[0], 2 * pos[1] - c[1]] : pos);
  for (const { cmd, args } of commands) {
    const name = cmd.toUpperCase();
    const base: P = cmd === name ? [0, 0] : pos;
    const point = (i: number): P => [base[0] + args[i], base[1] + args[i + 1]];
    let nextCubic: P | null = null;
    let nextQuad: P | null = null;
    if (name === `M`) {
      pos = point(0);
      start = pos;
      out.push(`M${map(pos)}`);
    } else if (name === `L` || name === `H` || name === `V`) {
      pos = name === `L` ? point(0) : name === `H` ? [base[0] + args[0], pos[1]] : [pos[0], base[1] + args[0]];
      out.push(`L${map(pos)}`);
    } else if (name === `C` || name === `S`) {
      const first = name === `C` ? point(0) : mirror(cubic);
      const second = point(name === `C` ? 2 : 0);
      const end = point(name === `C` ? 4 : 2);
      out.push(`C${map(first)} ${map(second)} ${map(end)}`);
      nextCubic = second;
      pos = end;
    } else if (name === `Q` || name === `T`) {
      const control: P = name === `Q` ? point(0) : mirror(quad);
      const end = point(name === `Q` ? 2 : 0);
      out.push(`Q${map(control)} ${map(end)}`);
      nextQuad = control;
      pos = end;
    } else if (name === `A`) {
      const end = point(5);
      for (const [a, b, c] of arcCurves(pos, args[0], args[1], args[2], args[3], args[4], end)) out.push(`C${map(a)} ${map(b)} ${map(c)}`);
      pos = end;
    } else {
      out.push(`Z`);
      pos = start;
    }
    cubic = nextCubic;
    quad = nextQuad;
  }
  return out.join(``);
}
