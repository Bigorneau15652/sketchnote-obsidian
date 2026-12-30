// Tests of the page without limits: its format, its structure and its canvas.
import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyDoc, parseSketchnote, serializeSketchnote } from "../src/file-format";
import { applySettings } from "../src/doc-ops";
import { changePreset, detectPreset } from "../src/page-settings";
import { canvasAround, canvasHolds, homeView } from "../src/unlimited";
import { defaultLayout } from "../src/layout";

test(`le format sans limite se lit, se choisit et se quitte`, () => {
  const doc = createEmptyDoc();
  const free = changePreset(doc.page, `unlimited`);
  assert.equal(detectPreset(free), `unlimited`);
  const read = parseSketchnote(serializeSketchnote({ ...doc, page: free }));
  assert.ok(read.ok && read.doc.page.unlimited === true);
  assert.equal(changePreset(free, `a4`).unlimited, undefined);
});

test(`passer en sans limite retire la structure et garde le dessin`, () => {
  const doc = createEmptyDoc();
  const structured = applySettings(doc, doc.page, defaultLayout(`linear`));
  const mine = { id: `mine`, type: `rect`, x: 10, y: 20, width: 30, height: 40, angle: 0, stroke: `#000000`, fill: null, strokeWidth: 2, roughness: 1, seed: 1, slot: 0 } as never;
  const done = applySettings({ ...structured, elements: [...structured.elements, mine] }, changePreset(doc.page, `unlimited`), structured.layout);
  assert.equal(done.layout, null);
  assert.deepEqual(done.elements.map((e) => e.id), [`mine`]);
  assert.equal(done.elements[0].slot, undefined);
});

test(`la surface s agrandit quand le dessin approche du bord et la vue suit le dessin`, () => {
  const page = { width: 1000, height: 800 };
  const first = canvasAround(page, null, null);
  assert.ok(first.x < 0 && first.w > 1000);
  assert.equal(canvasAround(page, { x: 10, y: 10, w: 50, h: 50 }, first), first);
  const far = { x: -2900, y: 0, w: 50, h: 50 };
  assert.equal(canvasHolds(first, far), false);
  const next = canvasAround(page, far, first);
  assert.ok(canvasHolds(next, far));
  assert.ok(next.x + next.w >= first.x + first.w);
  assert.deepEqual(homeView(page, null), { x: 0, y: 0, w: 1000, h: 800 });
  assert.deepEqual(homeView(page, { x: -500, y: 0, w: 100, h: 100 }), { x: -950, y: -350, w: 1000, h: 800 });
});
