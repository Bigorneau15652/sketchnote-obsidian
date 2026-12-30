// Tests of the transformations of an SVG file.
import test from "node:test";
import assert from "node:assert/strict";
import { parseIconSvg } from "../src/icon-svg";
import { parseTransform, transformPath } from "../src/svg-transform";

const tri = `M50 10L90 80L10 80Z`;

test(`un triangle retourné par une rotation garde sa place : l'étoile reste une étoile`, () => {
  const data = parseIconSvg(`<svg viewBox="0 0 100 100"><path d="${tri}" fill="none" stroke="#000"/><g transform="rotate(180 50 50)"><path d="${tri}" fill="none" stroke="#000"/></g></svg>`);
  assert.deepEqual(data?.shapes.map((s) => s.d), [tri, `M50 90L10 20L90 20Z`]);
  assert.deepEqual(data?.warnings, []);
});

test(`les transformations s'enchaînent, du groupe vers la forme`, () => {
  const data = parseIconSvg(`<svg viewBox="0 0 100 100"><g transform="translate(10, 20)"><line x1="0" y1="0" x2="5" y2="0" stroke="#000" transform="scale(2)"/></g></svg>`);
  assert.equal(data?.shapes[0].d, `M10 20L20 20`);
});

test(`les commandes relatives, les courbes et les arcs suivent la transformation`, () => {
  const move = parseTransform(`translate(1 2)`)!;
  assert.equal(transformPath(`m0 0h10v10z`, move), `M1 2L11 2L11 12Z`);
  assert.equal(transformPath(`M0 0q5 5 10 0t10 0`, move), `M1 2Q6 7 11 2Q16 -3 21 2`);
  const arc = transformPath(`M10 0A10 10 0 0 1 0 10`, parseTransform(`scale(2)`)!);
  assert.equal(arc, `M20 0C20 11.046 11.046 20 0 20`);
});

test(`une transformation inconnue est signalée`, () => {
  assert.equal(parseTransform(`perspective(3)`), null);
  const data = parseIconSvg(`<svg viewBox="0 0 9 9"><path d="M0 0L1 1" stroke="#000" transform="perspective(3)"/></svg>`);
  assert.deepEqual(data?.warnings, [`transform`]);
});
