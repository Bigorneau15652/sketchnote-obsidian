// Test of the part of white in the colouring: it grows evenly with the imperfection (0 up to 3 on the scale of the menu, about 3 percent at 4, 13 at 10, 22 at 18, 34 at 30 and 50 at 50),
// measured by counting the points of a triangle that no stroke covers.
import test from "node:test";
import assert from "node:assert/strict";
import { colouringPieces } from "../src/colouring";
import type { Point } from "../src/elements";

const triangle: Point[] = [[100, 0], [200, 140], [0, 140]];
const insidePolygon = (p: Point, poly: Point[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
};
const samples: Point[] = [];
for (let x = 2; x < 200; x += 4) for (let y = 2; y < 140; y += 4) if (insidePolygon([x, y], triangle)) samples.push([x, y]);

// The lines of a piece: the straight pieces that the strokes make (the curves are cut in six).
function lines(d: string): Point[][] {
  const out: Point[][] = [];
  const tokens = d.match(/[MLQ]|-?\d+(?:\.\d+)?/g) ?? [];
  let i = 0;
  let command = ``;
  let pos: Point = [0, 0];
  const num = (): number => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Z]/.test(tokens[i])) command = tokens[i++];
    if (command === `M`) pos = [num(), num()];
    else if (command === `L`) pos = [num(), num()];
    else if (command === `Q`) {
      const c: Point = [num(), num()];
      const e: Point = [num(), num()];
      const line: Point[] = [pos];
      for (let k = 1; k <= 6; k++) {
        const u = k / 6;
        const v = 1 - u;
        line.push([v * v * pos[0] + 2 * v * u * c[0] + u * u * e[0], v * v * pos[1] + 2 * v * u * c[1] + u * u * e[1]]);
      }
      out.push(line);
      pos = e;
    }
  }
  return out;
}

function distance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// The part of the triangle that no stroke covers, for a value of the menu, averaged over some seeds.
function white(value: number): number {
  const seeds = [1, 2, 3];
  let total = 0;
  for (const seed of seeds) {
    const pieces = colouringPieces([triangle], { level: value / 50, width: 6.6, seed });
    if (pieces.length === 0) continue;
    const groups = pieces.map((piece) => ({ list: lines(piece.d), radius: piece.width / 2 }));
    let open = 0;
    for (const p of samples) {
      let covered = false;
      for (const g of groups) {
        for (const line of g.list) {
          for (let k = 0; k + 1 < line.length && !covered; k++) covered = distance(p, line[k], line[k + 1]) <= g.radius;
          if (covered) break;
        }
        if (covered) break;
      }
      if (!covered) open++;
    }
    total += open / samples.length;
  }
  return total / seeds.length;
}

test(`le blanc du coloriage augmente regulierement avec l'imperfection, sans saut`, () => {
  const values = [3, 4, 6, 8, 10, 14, 18, 24, 30, 40, 50];
  const measured = values.map((v) => white(v));
  // Flat and perfect up to 3.
  assert.equal(measured[0], 0);
  // A little white at 4, not much.
  assert.ok(measured[1] > 0 && measured[1] < 0.07, `a 4 : ${measured[1]}`);
  // Never less white when the imperfection grows (a small tolerance for the chance of the strokes).
  for (let i = 1; i < measured.length; i++) assert.ok(measured[i] >= measured[i - 1] - 0.02, `${values[i]} : ${measured[i]} apres ${measured[i - 1]}`);
  // The levels that le propriétaire du projet asked for: the white follows the target in a band.
  const target = (value: number): number => 0.5 * Math.pow((value - 3) / 47, 0.7);
  values.slice(1).forEach((v, i) => assert.ok(Math.abs(measured[i + 1] - target(v)) < 0.06, `a ${v} : ${measured[i + 1].toFixed(3)} au lieu de ${target(v).toFixed(3)}`));
  // And a real range: at the end about a half.
  assert.ok(measured[measured.length - 1] > 0.4 && measured[measured.length - 1] < 0.58);
});

test(`le coloriage lit son imperfection propre et garde celle du trait pour les anciens dessins`, async () => {
  const { readElements } = await import(`../src/elements`);
  const base = { id: `a`, type: `rect`, x: 0, y: 0, width: 40, height: 30, stroke: `#000000`, strokeWidth: 3, roughness: 1, fill: `#abc`, fillStyle: `solid` };
  const read = (value: object) => readElements([value]);
  const good = read({ ...base, fillRoughness: 3 });
  assert.ok(good.ok && (good.elements[0] as { fillRoughness?: number }).fillRoughness === 3);
  const old = read(base);
  assert.ok(old.ok && (old.elements[0] as { fillRoughness?: number }).fillRoughness === undefined);
  assert.equal(read({ ...base, fillRoughness: 9 }).ok, false);
});
