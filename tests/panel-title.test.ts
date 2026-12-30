// Tests of the title of the window of the properties, and of the place of the window kept in the settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { panelTitle } from "../src/panel-title";
import { readSettings } from "../src/settings";
import type { SketchElement } from "../src/elements";

const base = { stroke: `#000000`, strokeWidth: 3 };
const rect = { id: `r`, type: `rect`, x: 0, y: 0, width: 10, height: 10, ...base } as SketchElement;
const text = { id: `t`, type: `text`, x: 0, y: 0, width: 10, height: 10, text: `a`, font: `caveat`, size: 20, stroke: `#000000` } as SketchElement;

test(`un outil qui dessine donne son nom, meme avec une selection`, () => {
  assert.equal(panelTitle(`pen`, []).kind, `pen`);
  assert.equal(panelTitle(`rect`, [text]).kind, `rect`);
  assert.equal(panelTitle(`text`, []).kind, `text`);
  assert.equal(panelTitle(`eraser`, []).kind, `eraser`);
});

test(`avec l outil Selectionner, le titre est la nature de l objet ou le nombre d objets`, () => {
  assert.equal(panelTitle(`select`, []).kind, `none`);
  assert.equal(panelTitle(`select`, [rect]).kind, `rect`);
  assert.equal(panelTitle(`hand`, [text]).kind, `text`);
  assert.deepEqual(panelTitle(`select`, [rect, text]), { kind: `several`, count: 2 });
});

test(`une forme libre, une bulle et un feston sont nommes`, () => {
  assert.equal(panelTitle(`select`, [{ ...rect, poly: [[0, 0], [1, 0], [1, 1]] } as SketchElement]).kind, `freeform`);
  assert.equal(panelTitle(`select`, [{ ...rect, form: `oval` } as SketchElement]).kind, `bubble`);
  assert.equal(panelTitle(`select`, [{ ...rect, form: `ribbon` } as SketchElement]).kind, `festoon`);
});

test(`la place de la fenetre est lue avec prudence`, () => {
  const none = readSettings({});
  assert.deepEqual([none.panelLeft, none.panelTop, none.panelClosed, none.panelFolded], [-1, -1, false, false]);
  const good = readSettings({ panelLeft: 120.4, panelTop: 0, panelClosed: true, panelFolded: true });
  assert.deepEqual([good.panelLeft, good.panelTop, good.panelClosed, good.panelFolded], [120, 0, true, true]);
  const bad = readSettings({ panelLeft: -5, panelTop: `12`, panelClosed: `yes`, panelFolded: 1 });
  assert.deepEqual([bad.panelLeft, bad.panelTop, bad.panelClosed, bad.panelFolded], [-1, -1, false, false]);
  assert.equal(readSettings({ panelLeft: 1e9 }).panelLeft, -1);
});
