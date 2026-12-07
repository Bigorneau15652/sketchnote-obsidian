// Tests of the free shape (a closed outline of clicked points) and of the edition of the vertices of a deformed shape.
import test from "node:test";
import assert from "node:assert/strict";
import { freeShapeElement, outlinePoints, reduceOutline } from "../src/free-shape";
import { edgeMidpoints, insertVertex, pullVertex, removeVertex, vertexPoints } from "../src/deform";
import type { Point } from "../src/elements";

const look = { stroke: `#000000`, strokeWidth: 2, roughness: 1, seed: 3 };
const triangle: Point[] = [[10, 10], [110, 20], [60, 90]];

test(`trois points font une forme libre dont les points sont des parts de la boite`, () => {
  const el = freeShapeElement(triangle, look, `a`);
  assert.ok(el);
  assert.equal(el.x, 10);
  assert.equal(el.width, 100);
  assert.equal(el.height, 80);
  assert.deepEqual(el.poly, [[0, 0], [1, 0.125], [0.5, 1]]);
  assert.equal(el.border, undefined);
});

test(`moins de trois points ou des points alignes ne font pas de forme`, () => {
  assert.equal(freeShapeElement([[0, 0], [5, 5]], look, `a`), null);
  assert.equal(freeShapeElement([[0, 0], [5, 0], [9, 0]], look, `a`), null);
  assert.equal(freeShapeElement([[0, 0], [0.1, 0.1], [0.2, 0.2]], look, `a`), null);
});

test(`le dernier point qui revient au premier est retire et les doublons sont ignores`, () => {
  assert.deepEqual(outlinePoints([[0, 0], [10, 0], [10, 0], [10, 10], [0, 0]]), [[0, 0], [10, 0], [10, 10]]);
});

test(`le contour est limite a 64 points et garde les angles qui comptent`, () => {
  const many: Point[] = Array.from({ length: 200 }, (_, i) => [i * 3, (i % 2) * 40] as Point);
  assert.equal(outlinePoints(many).length, 64);
  // A square with many points along its sides keeps its four corners.
  const side: Point[] = [];
  for (let i = 0; i < 40; i++) side.push([i * 5, 0]);
  for (let i = 0; i < 40; i++) side.push([200, i * 5]);
  for (let i = 0; i < 40; i++) side.push([200 - i * 5, 200]);
  for (let i = 0; i < 40; i++) side.push([0, 200 - i * 5]);
  const reduced = reduceOutline(side, 8);
  assert.equal(reduced.length, 8);
  for (const corner of [[0, 0], [200, 0], [200, 200], [0, 200]]) assert.ok(reduced.some((p) => p[0] === corner[0] && p[1] === corner[1]), String(corner));
  assert.equal(reduceOutline(triangle, 64).length, 3);
});

test(`un point ajoute au milieu d'un cote laisse les autres points en place`, () => {
  const el = freeShapeElement(triangle, look, `a`)!;
  const before = vertexPoints(el);
  const mids = edgeMidpoints(el);
  assert.equal(mids.length, 3);
  const { shape, index } = insertVertex(el, 0, [mids[0][0], mids[0][1] - 30]);
  assert.equal(index, 1);
  const after = vertexPoints(shape);
  assert.equal(after.length, 4);
  assert.deepEqual([after[0], after[2], after[3]].map((p) => p.map(Math.round)), [before[0], before[1], before[2]].map((p) => p.map(Math.round)));
  assert.ok(Math.abs(after[1][1] - (mids[0][1] - 30)) < 0.01);
});

test(`un sommet se deplace seul et un sommet se retire tant qu'il en reste trois`, () => {
  const el = freeShapeElement([[0, 0], [100, 0], [100, 100], [0, 100]], look, `a`)!;
  const pulled = pullVertex(el, 2, [160, 140]);
  assert.deepEqual(vertexPoints(pulled)[2].map(Math.round), [160, 140]);
  assert.deepEqual(vertexPoints(pulled)[0].map(Math.round), [0, 0]);
  const fewer = removeVertex(el, 1);
  assert.equal(vertexPoints(fewer).length, 3);
  assert.equal(removeVertex(fewer, 0), fewer);
});
