// Tests of the picture behind the drawing of a page.
import test from "node:test";
import assert from "node:assert/strict";
import { newPagePicture, pictureBox, readPagePicture } from "../src/page-picture";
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

test(`une seule image remplit la feuille, se montre entière ou se pose au centre d une page sans limite`, () => {
  const page = { width: 1000, height: 500 };
  const picture = newPagePicture(`image`, `a.png`, 400, 400);
  assert.deepEqual(pictureBox(page, picture), { x: 0, y: 0, w: 1000, h: 500 });
  assert.deepEqual(pictureBox(page, { ...picture, fit: `contain` }), { x: 250, y: 0, w: 500, h: 500 });
  assert.deepEqual(pictureBox({ ...page, unlimited: true }, picture), { x: 300, y: 50, w: 400, h: 400 });
  assert.equal(pictureBox(page, newPagePicture(`wallpaper`, `a.png`, 400, 400)), null);
});
