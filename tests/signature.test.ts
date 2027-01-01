// Tests of the logo, author and date added to an export.
import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyDoc, parseSketchnote, serializeSketchnote } from "../src/file-format";
import { isDay, longDate, placeMarks } from "../src/signature";

const box = { x: 0, y: 0, w: 800, h: 600 };
const marks = { logo: { width: 100, ratio: 0.5, corner: `top-right` as const }, lines: [`Camille Exemple`, `1er janvier 2027`], linesCorner: `bottom-right` as const, margin: 10 };

test(`une date du calendrier est reconnue`, () => {
  assert.ok(isDay(`2027-01-31`));
  assert.ok(!isDay(`2027-02-30`));
  assert.ok(!isDay(`31/01/2027`));
});

test(`la date est écrite en toutes lettres`, () => {
  assert.equal(longDate(`2027-01-01`, true), `1er janvier 2027`);
  assert.equal(longDate(`2027-03-15`, false), `15 March 2027`);
});

test(`dans des coins libres, les marques ne changent pas le cadre`, () => {
  const placed = placeMarks(box, [], marks);
  assert.deepEqual(placed.box, box);
  assert.deepEqual(placed.logo, { x: 690, y: 10, w: 100, h: 50 });
  assert.equal(placed.texts[1].anchor, `end`);
  assert.equal(placed.texts[1].x, 790);
});

test(`un coin occupé ajoute une bande en haut ou en bas`, () => {
  const placed = placeMarks(box, [{ x: 700, y: 0, w: 100, h: 100 }], marks);
  assert.equal(placed.box.y, -70);
  assert.equal(placed.box.h, 670);
  const below = placeMarks(box, [{ x: 700, y: 550, w: 100, h: 50 }], marks);
  assert.equal(below.box.y, 0);
  assert.equal(below.box.h, 660);
});

test(`logo et nom dans le même coin ne se chevauchent pas`, () => {
  const low = placeMarks(box, [], { ...marks, logo: { ...marks.logo, corner: `bottom-right` } });
  assert.ok(low.logo!.y + low.logo!.h <= low.texts[0].y - 14);
  const high = placeMarks(box, [], { ...marks, linesCorner: `top-right` });
  assert.ok(high.texts[0].y - 14 >= high.logo!.y + high.logo!.h);
});

test(`l'auteur et la date d'une page sont gardés dans le fichier, une date fausse est écartée`, () => {
  const doc = createEmptyDoc();
  const read = parseSketchnote(serializeSketchnote({ ...doc, page: { ...doc.page, author: `Camille`, date: `2027-03-15` } }));
  assert.ok(read.ok);
  assert.equal(read.doc.page.author, `Camille`);
  assert.equal(read.doc.page.date, `2027-03-15`);
  const bad = parseSketchnote(serializeSketchnote({ ...doc, page: { ...doc.page, date: `2027-13-45` } }));
  assert.ok(bad.ok);
  assert.equal(bad.doc.page.date, undefined);
});
