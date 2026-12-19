// Tests of the search of pictures in a clipboard.
import test from "node:test";
import assert from "node:assert/strict";
import { fingerprint, isOwnPicture, picturesOf, setOwnPicture } from "../src/clipboard-images";

const file = (name: string, type: string): File => ({ name, type } as File);

test(`les fichiers image sont gardes et les autres ignores`, () => {
  const out = picturesOf([file(`a.png`, `image/png`), file(`b.txt`, `text/plain`)], []);
  assert.deepEqual(out.map((f) => f.name), [`a.png`]);
});

test(`les elements du presse-papiers servent quand la liste des fichiers est vide`, () => {
  const items = [
    { kind: `string`, type: `text/html`, getAsFile: () => null },
    { kind: `file`, type: `image/png`, getAsFile: () => file(`image.png`, `image/png`) },
    { kind: `file`, type: `application/pdf`, getAsFile: () => file(`x.pdf`, `application/pdf`) },
  ];
  assert.equal(picturesOf([], items).length, 1);
  assert.equal(picturesOf(null, null).length, 0);
});

test(`l'image copiee par le plugin est reconnue au collage, une autre image ne l'est pas`, async () => {
  const mine = await fingerprint(new Uint8Array([1, 2, 3, 4]));
  const other = await fingerprint(new Uint8Array([1, 2, 3, 5]));
  assert.equal(mine.length, 64);
  assert.notEqual(mine, other);
  setOwnPicture(null);
  assert.equal(isOwnPicture(mine), false, `rien n'a ete copie`);
  setOwnPicture(mine);
  assert.equal(isOwnPicture(mine), true);
  assert.equal(isOwnPicture(other), false);
  setOwnPicture(null);
});
