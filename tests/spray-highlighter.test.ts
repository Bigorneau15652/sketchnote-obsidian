// Tests of the spray can and of the highlighter.
import test from "node:test";
import assert from "node:assert/strict";
import { BRUSH_DEFS, brushMake, canPath, paramsOf } from "../src/brushes";
import { HIGHLIGHTER_START } from "../src/tool-memory";

const dots = (d: string): number => d.split(`M`).length - 1;

test(`la bombe de peinture pose plus de points quand on reste appuyé au même endroit`, () => {
  const once = dots(canPath([[10, 10]], 20, 0.5, 3));
  const held = dots(canPath([[10, 10], [10, 10], [10, 10], [10, 10]], 20, 0.5, 3));
  assert.equal(once, 7);
  assert.equal(held, 28);
});

test(`la densité et la diffusion règlent la bombe`, () => {
  assert.ok(dots(canPath([[0, 0], [100, 0]], 20, 1, 3)) > dots(canPath([[0, 0], [100, 0]], 20, 0.2, 3)));
  const spread = (value: number): number => {
    const made = brushMake({ brush: `spraycan`, points: [[0, 0]], width: 4, color: `#000000`, seed: 1, params: paramsOf(`spraycan`, { spread: value }), dynamic: false });
    return Math.max(...[...made.pieces[0].d.matchAll(/M([-\d.]+),/g)].map((m) => Math.abs(Number(m[1]))));
  };
  assert.ok(spread(3) > spread(0.5));
});

test(`le surligneur trace un seul trait large et transparent, jaune au départ`, () => {
  const made = brushMake({ brush: `highlighter`, points: [[0, 0], [50, 0]], width: 5, color: `#ffe600`, seed: 1, params: paramsOf(`highlighter`, {}), dynamic: false });
  assert.equal(made.pieces.length, 1);
  assert.equal(made.pieces[0].d, `M0,0 L50,0`);
  assert.equal(made.pieces[0].strokeWidth, 5 * BRUSH_DEFS.highlighter.size);
  assert.ok(made.pieces[0].opacity < 0.6);
  assert.equal(HIGHLIGHTER_START.brush, `highlighter`);
  assert.equal(HIGHLIGHTER_START.stroke, `#ffe600`);
});

test(`les points déjà posés ne bougent plus quand le trait s'allonge`, () => {
  const points: [number, number][] = Array.from({ length: 600 }, (_, i) => [(i % 40) * 12, Math.floor(i / 40) * 15]);
  const early = canPath(points.slice(0, 300), 11, 0.5, 3);
  assert.ok(canPath(points, 11, 0.5, 3).startsWith(early));
});
