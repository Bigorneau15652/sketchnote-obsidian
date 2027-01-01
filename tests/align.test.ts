// Tests of the alignment and the spreading of elements.
import test from "node:test";
import assert from "node:assert/strict";
import { alignElements, spreadElements } from "../src/align";
import type { RectElement, SketchElement } from "../src/elements";

const rect = (id: string, x: number, y: number, extra: Partial<RectElement> = {}): RectElement => ({ id, type: `rect`, x, y, width: 10, height: 10, stroke: `#000000`, strokeWidth: 2, ...extra });
const xs = (els: SketchElement[]): number[] => els.map((e) => (e as RectElement).x);
const ys = (els: SketchElement[]): number[] => els.map((e) => (e as RectElement).y);
const all = (els: SketchElement[]): Set<string> => new Set(els.map((e) => e.id));

test(`aligner a gauche, au centre, a droite et en hauteur`, () => {
  const els = [rect(`a`, 0, 0), rect(`b`, 40, 20), rect(`c`, 100, 50)];
  assert.deepEqual(xs(alignElements(els, all(els), `left`, null)), [0, 0, 0]);
  assert.deepEqual(xs(alignElements(els, all(els), `center`, null)), [50, 50, 50]);
  assert.deepEqual(xs(alignElements(els, all(els), `right`, null)), [100, 100, 100]);
  assert.deepEqual(ys(alignElements(els, all(els), `top`, null)), [0, 0, 0]);
  assert.deepEqual(ys(alignElements(els, all(els), `bottom`, null)), [50, 50, 50]);
});

test(`distribuer laisse le meme espace et ne bouge pas les extremites`, () => {
  const els = [rect(`a`, 0, 0), rect(`b`, 15, 0), rect(`c`, 100, 0)];
  assert.deepEqual(xs(spreadElements(els, all(els), `horizontal`, null)), [0, 50, 100]);
  const two = els.slice(0, 2);
  assert.equal(spreadElements(two, all(two), `horizontal`, null), two);
});

test(`un groupe compte pour un bloc et un element verrouille ne bouge pas`, () => {
  const els = [rect(`a`, 0, 0, { groups: [`g`] }), rect(`b`, 20, 0, { groups: [`g`] }), rect(`c`, 100, 40), rect(`d`, 300, 300, { locked: true })];
  assert.deepEqual(xs(alignElements(els, all(els), `left`, null)), [0, 20, 0, 300]);
});
