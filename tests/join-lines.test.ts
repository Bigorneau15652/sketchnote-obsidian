// Tests of the joining of lines into closed outlines (free shapes).
import test from "node:test";
import assert from "node:assert/strict";
import { chainLines, outlinesFromLines } from "../src/join-lines";
import type { LineElement, Point } from "../src/elements";

const line = (id: string, points: Point[], extra: Partial<LineElement> = {}): LineElement => ({ id, type: `line`, points, stroke: `#112233`, strokeWidth: 2, roughness: 1, seed: 4, ...extra });
const ids = (taken: string[]): string => `n${taken.length}`;

test(`des traits qui se touchent par leurs bouts forment une seule chaine, meme retournes`, () => {
  const chains = chainLines([line(`a`, [[0, 0], [100, 0]]), line(`c`, [[100, 100], [0, 100]]), line(`b`, [[100, 100], [100, 0]])], 3);
  assert.equal(chains.length, 1);
  assert.deepEqual([...chains[0].ids].sort(), [`a`, `b`, `c`]);
  assert.equal(chains[0].points.length, 4);
});

test(`des traits eloignes restent des chaines separees`, () => {
  assert.equal(chainLines([line(`a`, [[0, 0], [10, 0]]), line(`b`, [[200, 200], [250, 200]])], 3).length, 2);
});

test(`trois cotes d'un carre deviennent une forme libre fermee qui garde le trait`, () => {
  const lines = [line(`a`, [[0, 0], [100, 0]], { groups: [`g`] }), line(`b`, [[100, 0], [100, 100]]), line(`c`, [[100, 100], [0, 100]])];
  const out = outlinesFromLines(lines, 3, ids);
  assert.deepEqual([...out.removed].sort(), [`a`, `b`, `c`]);
  assert.equal(out.shapes.length, 1);
  const shape = out.shapes[0].shape;
  assert.equal(shape.type, `rect`);
  assert.equal(shape.poly?.length, 4);
  assert.equal(shape.stroke, `#112233`);
  assert.deepEqual(shape.groups, [`g`]);
  assert.equal(out.shapes[0].after, `c`);
});

test(`un trait seul ou de deux points ne fait pas de forme`, () => {
  const out = outlinesFromLines([line(`a`, [[0, 0], [100, 0]])], 3, ids);
  assert.deepEqual(out.removed, []);
  assert.equal(out.shapes.length, 0);
});

test(`une ligne arrondie ouverte est suivie sur sa courbe`, () => {
  const out = outlinesFromLines([line(`a`, [[0, 0], [50, 40], [100, 0]], { rounded: true })], 3, ids);
  assert.equal(out.shapes.length, 1);
  assert.ok((out.shapes[0].shape.poly?.length ?? 0) > 3);
});
