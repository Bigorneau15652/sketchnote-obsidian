// Tests of the rounded points of a free shape: reading, the path, the edition of the points.
import test from "node:test";
import assert from "node:assert/strict";
import { readElements } from "../src/elements";
import type { Point, RectElement } from "../src/elements";
import { insertVertex, removeVertex, restoreShape, setRounded, vertexPoints } from "../src/deform";
import { freeShapeElement } from "../src/free-shape";
import { readSmooth, smoothPath } from "../src/shape-poly";

const look = { stroke: `#000000`, strokeWidth: 2, roughness: 1, seed: 3 };
const square = (): RectElement => freeShapeElement([[0, 0], [100, 0], [100, 100], [0, 100]], look, `a`) as RectElement;

test(`la liste des points arrondis est lue avec des controles`, () => {
  assert.deepEqual(readSmooth([2, 0, 1], 4), [0, 1, 2]);
  assert.equal(readSmooth(undefined, 4), undefined);
  assert.equal(readSmooth([], 4), undefined);
  for (const bad of [[4], [-1], [0, 0], [1.5], [`a`], `x`, [0, 1, 2, 3, 3]]) assert.equal(readSmooth(bad, 4), null, JSON.stringify(bad));
  assert.equal(readSmooth([0], undefined), null);
});

test(`une forme arrondie est lue et relue, un point arrondi hors du contour est refuse`, () => {
  const el = setRounded(square(), [1, 3], true);
  assert.deepEqual(el.smooth, [1, 3]);
  const back = readElements(JSON.parse(JSON.stringify([el])));
  assert.equal(back.ok, true);
  assert.deepEqual((back.ok ? (back.elements[0] as RectElement).smooth : []), [1, 3]);
  assert.equal(readElements([{ ...el, smooth: [9] }]).ok, false);
  assert.equal(readElements([{ ...el, poly: undefined, smooth: [1] }]).ok, false);
});

test(`le trace est droit sans point arrondi et courbe autour d'un point arrondi`, () => {
  const pts: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
  const straight = smoothPath(pts, []);
  assert.equal((straight.match(/C/g) ?? []).length, 4);
  assert.ok(straight.endsWith(`Z`));
  // A side between two corners is a straight line: its control points are on the side.
  assert.ok(straight.includes(`C33.33,0 66.67,0 100,0`));
  const round = smoothPath(pts, [1]);
  assert.notEqual(round, straight);
  assert.ok(!round.includes(`C33.33,0 66.67,0 100,0`), `le cote qui touche le point arrondi n'est plus droit`);
  assert.ok(round.includes(`C33.33,100 66.67,100 0,100`) || round.includes(`66.67,100`), `le cote loin du point arrondi reste droit`);
  assert.equal(smoothPath([[0, 0], [1, 1]], []), ``);
});

test(`arrondir tout, arrondir quelques points et rendre angulaire`, () => {
  const el = square();
  assert.deepEqual(setRounded(el, null, true).smooth, [0, 1, 2, 3]);
  assert.deepEqual(setRounded(setRounded(el, null, true), [1], false).smooth, [0, 2, 3]);
  assert.equal(setRounded(setRounded(el, null, true), null, false).smooth, undefined);
});

test(`ajouter ou retirer un point decale les points arrondis`, () => {
  const el = setRounded(square(), [1, 2], true);
  const mids = vertexPoints(el);
  // A point after the point 0: the rounded points 1 and 2 become 2 and 3, the new one (between a corner and a rounded point) is a corner.
  const added = insertVertex(el, 0, [(mids[0][0] + mids[1][0]) / 2, -20]);
  assert.deepEqual(added.shape.smooth, [2, 3]);
  // A point between two rounded points is rounded.
  const between = insertVertex(el, 1, [120, 50]);
  assert.deepEqual(between.shape.smooth, [1, 2, 3]);
  // The first point removed: the rounded points move down.
  const less = removeVertex(el, 0);
  assert.deepEqual(less.smooth, [0, 1]);
  // Back to the usual shape: no outline and no rounded point.
  const plain = restoreShape(el);
  assert.equal(plain.poly, undefined);
  assert.equal(plain.smooth, undefined);
});
