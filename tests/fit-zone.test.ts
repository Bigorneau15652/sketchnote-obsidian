// Tests of the frame of a short text written in a large zone.
import test from "node:test";
import assert from "node:assert/strict";
import { fitZone, inkRange, refitText, tighten } from "../src/text-layout";
import type { TextElement } from "../src/elements";

const measure = (line: string, _f: string, size: number): number => line.length * size * 0.5;
const zone: TextElement = { id: `t`, type: `text`, x: 100, y: 0, width: 400, height: 50, text: `X`, font: `caveat`, size: 40, stroke: `#000000`, zone: true, align: `center` };

test(`un texte court dans une grande zone prend un cadre a sa taille sans bouger`, () => {
  const fitted = fitZone(zone, measure);
  assert.equal(fitted.zone, undefined);
  assert.equal(fitted.width, 20);
  assert.equal(fitted.x + fitted.width / 2, 300);
});

test(`un texte qui revient a la ligne reste une zone`, () => {
  const long = { ...zone, text: `un texte bien trop long pour tenir sur une seule ligne` };
  assert.equal(fitZone(long, measure), long);
});

test(`le cadre d'un texte suit l'encre des lettres sans les deplacer`, () => {
  const ink = (): { up: number; down: number } => ({ up: 14, down: 14 });
  const loose: TextElement = { ...zone, zone: undefined, width: 20 };
  const made = tighten(loose, ink);
  assert.equal(made.tight, true);
  assert.equal(made.height, 30.4);
  assert.equal(made.y - inkRange(made, ink).top, loose.y);
  assert.equal(tighten(made, ink), made);
  const bigger = refitText({ ...made, size: 80 }, measure, (_l, _f, size) => ({ up: size * 0.35, down: size * 0.35 }));
  assert.equal(bigger.height, 60.8);
  const old = tighten({ ...made, height: 50 }, ink);
  assert.equal(old.height, 30.4);
  assert.equal(old.y, made.y);
});
