// Tests of the picture behind the drawing of a page.
import test from "node:test";
import assert from "node:assert/strict";
import { newPagePicture, pictureBox, pictureStretch, readPagePicture } from "../src/page-picture";
import { createEmptyDoc, parseSketchnote, serializeSketchnote } from "../src/file-format";

test(`l image de fond se lit dans le fichier et une valeur fausse est ignorée`, () => {
  const picture = newPagePicture(`wallpaper`, `images/motif.png`, 800, 400);
  assert.equal(picture.scale, 25);
  const doc = createEmptyDoc();
  const read = parseSketchnote(serializeSketchnote({ ...doc, page: { ...doc.page, picture } }));
  assert.ok(read.ok);
  assert.deepEqual(read.ok && read.doc.page.picture, picture);
  assert.equal(readPagePicture({ ...picture, path: `../secret.png` }), null);
  assert.equal(readPagePicture({ ...picture, transparency: 100 }), null);
  assert.equal(readPagePicture(undefined), null);
});

test(`une seule image s ajuste à la feuille, ou sur une page sans limite à la zone donnée, sans déformation`, () => {
  const page = { width: 1000, height: 500 };
  const picture = newPagePicture(`image`, `a.png`, 400, 400);
  assert.deepEqual(pictureBox(page, picture), { x: 0, y: 0, w: 1000, h: 500 });
  assert.deepEqual(pictureBox(page, { ...picture, fit: `contain` }), { x: 250, y: 0, w: 500, h: 500 });
  const area = { x: -100, y: 200, w: 600, h: 300 };
  assert.deepEqual(pictureBox({ ...page, unlimited: true }, picture), { x: 0, y: 0, w: 1000, h: 500 });
  assert.deepEqual(pictureBox({ ...page, unlimited: true }, { ...picture, area }), area);
  assert.deepEqual(pictureBox({ ...page, unlimited: true }, { ...picture, area, fit: `contain` }), { x: 50, y: 200, w: 300, h: 300 });
  assert.deepEqual(pictureBox(page, { ...picture, area }), { x: 0, y: 0, w: 1000, h: 500 });
  assert.deepEqual(readPagePicture({ ...picture, area })?.area, area);
  assert.equal(readPagePicture({ ...picture, area: { x: 0, y: 0, w: 0, h: 5 } })?.area, undefined);
  assert.equal(pictureBox(page, newPagePicture(`wallpaper`, `a.png`, 400, 400)), null);
});

test(`l agrandissement d une image trop petite se mesure, sauf pour un SVG ou un papier peint`, () => {
  const page = { width: 1000, height: 500 };
  assert.equal(pictureStretch(page, newPagePicture(`image`, `a.png`, 400, 400)), 2.5);
  assert.equal(pictureStretch(page, { ...newPagePicture(`image`, `a.png`, 400, 400), fit: `contain` }), 1.25);
  assert.equal(pictureStretch(page, newPagePicture(`image`, `a.svg`, 10, 10)), 0);
  assert.equal(pictureStretch(page, newPagePicture(`wallpaper`, `a.png`, 10, 10)), 0);
});
