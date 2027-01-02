// Tests of the links carried by objects.
import test from "node:test";
import assert from "node:assert/strict";
import { parseLink } from "../src/links";
import { createEmptyDoc, parseSketchnote, serializeSketchnote } from "../src/file-format";

test(`un fichier avec un chapitre ou une page est reconnu`, () => {
  assert.deepEqual(parseLink(`Dossier/Note|Chapitre 2`), { kind: `file`, path: `Dossier/Note`, heading: `Chapitre 2` });
  assert.deepEqual(parseLink(`[[Note#Bilan]]`), { kind: `file`, path: `Note`, heading: `Bilan` });
  assert.deepEqual(parseLink(`Rapport.pdf|12`), { kind: `file`, path: `Rapport.pdf`, page: 12 });
  assert.deepEqual(parseLink(`Rapport.pdf|Annexes`), { kind: `file`, path: `Rapport.pdf`, heading: `Annexes` });
});

test(`seules les adresses https sans identifiants sont acceptées`, () => {
  assert.deepEqual(parseLink(`https://example.org/a#b`), { kind: `url`, url: `https://example.org/a#b` });
  for (const bad of [`http://example.org`, `https://nom:secret@example.org`, `javascript:alert(1)`, `file:///etc/passwd`, `../secret`, `/racine`, ``]) assert.equal(parseLink(bad), null);
});

test(`le lien d'un objet est gardé dans le fichier, un lien refusé est écarté`, () => {
  const rect = { id: `r`, type: `rect`, x: 0, y: 0, width: 10, height: 10, stroke: `#000`, strokeWidth: 1 };
  const read = (link: string) => parseSketchnote(serializeSketchnote({ ...createEmptyDoc(), elements: [{ ...rect, link } as never] }));
  const good = read(`Note|A`);
  assert.ok(good.ok);
  assert.equal(good.doc.elements[0].link, `Note|A`);
  const bad = read(`javascript:alert(1)`);
  assert.ok(bad.ok);
  assert.equal(bad.doc.elements[0].link, undefined);
});
