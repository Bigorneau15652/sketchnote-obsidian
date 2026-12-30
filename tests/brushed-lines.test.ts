// Tests of the lines and arrows drawn with a brush.
import test from "node:test";
import assert from "node:assert/strict";
import { readElements } from "../src/elements";
import { elementPaths } from "../src/shape-paths";
import { applyStyle, defaultStyle } from "../src/style";
import { linearElement } from "../src/tools";
import type { ArrowElement, StrokedElement } from "../src/elements";

const style = { ...defaultStyle(`#000000`), strokeWidth: 6, brush: `felt` as const };

test(`une fleche garde son pinceau et ses reglages a la relecture`, () => {
  const made = linearElement(`arrow`, [[0, 0], [200, 0]], { ...style, flow: 0.5 }, `a`, 3) as ArrowElement;
  assert.equal(made.brush, `felt`);
  const read = (readElements(JSON.parse(JSON.stringify([made]))) as { ok: true; elements: ArrowElement[] }).elements[0];
  assert.equal(read.brush, `felt`);
  assert.equal(read.flow, 0.5);
});

test(`le pinceau rond n'est pas enregistre`, () => {
  const made = linearElement(`line`, [[0, 0], [200, 0]], defaultStyle(`#000000`), `l`, 3);
  assert.equal(`brush` in made, false);
});

test(`la fleche au pinceau dessine le trait et la pointe, sans tirets`, () => {
  const plain = linearElement(`arrow`, [[0, 0], [200, 0]], defaultStyle(`#000000`), `a`, 3) as StrokedElement;
  const brushed = linearElement(`arrow`, [[0, 0], [200, 0]], { ...style, lineStyle: `dashed` }, `a`, 3) as StrokedElement;
  const pieces = elementPaths(brushed).pieces;
  assert.notDeepEqual(pieces, elementPaths(plain).pieces);
  assert.ok(pieces.length > 1);
  assert.ok(pieces.every((p) => !p.d.includes(`NaN`)));
});

test(`choisir un pinceau change un trait deja dessine et revenir au rond le retire`, () => {
  const line = linearElement(`line`, [[0, 0], [200, 0]], defaultStyle(`#000000`), `l`, 3);
  const felt = applyStyle(line, { brush: `felt` }) as { brush?: string };
  assert.equal(felt.brush, `felt`);
  const round = applyStyle(felt as typeof line, { brush: `round` }) as { brush?: string };
  assert.equal(round.brush, undefined);
});
