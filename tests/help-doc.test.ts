// Tests of the explanations shown in the settings and in the drawing.
import test from "node:test";
import assert from "node:assert/strict";
import { drawFunctions } from "../src/draw-functions";
import { helpChapters } from "../src/help-doc";

const chapters = helpChapters();

test(`l'aide a cinq chapitres`, () => {
  assert.deepEqual(chapters.map((c) => c.id), [`start`, `config`, `draw`, `export`, `show`]);
});

test(`chaque outil de dessin a son explication`, () => {
  const titles = chapters[2].sections.map((s) => s.title);
  for (const fn of drawFunctions().filter((f) => f.id !== `display` && f.id !== `export`)) assert.ok(titles.some((title) => title === fn.name()), fn.id);
  assert.ok(chapters.every((c) => c.sections.every((s) => s.paragraphs.length > 0 || (s.rows?.length ?? 0) > 0)));
});
