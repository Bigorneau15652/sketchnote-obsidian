// Tests of the SVG file made from a selection (stamps and pictograms).
import test from "node:test";
import assert from "node:assert/strict";
import { readElements, SketchElement } from "../src/elements";
import { parseIconSvg } from "../src/icon-svg";
import { motifFromElements } from "../src/motif-svg";

const read = (list: object[]): SketchElement[] => {
  const r = readElements(list);
  assert.equal(r.ok, true);
  return (r as { elements: SketchElement[] }).elements;
};
const base = { stroke: `#000000`, strokeWidth: 3, roughness: 1, seed: 4 };
const triangle = { ...base, id: `a`, type: `triangle`, x: 0, y: 0, width: 100, height: 90 };
const made = (list: object[]): { d: string; fill: boolean; stroke: boolean }[] => {
  const result = motifFromElements(read(list));
  assert.ok(`svg` in result);
  return parseIconSvg((result as { svg: string }).svg)!.shapes;
};

test(`deux triangles opposés restent une étoile : la rotation est appliquée`, () => {
  const shapes = made([triangle, { ...triangle, id: `b`, angle: 180 }]);
  assert.equal(shapes.length, 2);
  assert.notEqual(shapes[0].d, shapes[1].d);
  assert.ok(shapes.every((s) => !s.fill && s.stroke));
});

test(`une forme remplie devient pleine, un texte est laissé de côté`, () => {
  assert.equal(made([{ ...triangle, fill: `#ff0000`, fillStyle: `hachure` }])[0].fill, true);
  assert.deepEqual(motifFromElements(read([{ id: `t`, type: `text`, x: 0, y: 0, width: 60, height: 24, text: `Bonjour`, font: `caveat`, size: 20, stroke: `#000000` }])), { problem: `empty` });
});

test(`le motif ne tremble pas : la même forme donne le même fichier quelle que soit son imperfection`, () => {
  assert.deepEqual(motifFromElements(read([triangle])), motifFromElements(read([{ ...triangle, roughness: 4, seed: 99 }])));
});
