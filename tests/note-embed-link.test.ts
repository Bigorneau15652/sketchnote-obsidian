import { test } from "node:test";
import assert from "node:assert/strict";
import { clampEmbedWidth, findEmbedLines, isSketchnotePage, parseAlias, parseEmbedLine, withEmbedWidth } from "../src/note-embed-link";

test(`a link to a sketchnote alone on its line is read`, () => {
  const link = parseEmbedLine(`![[Sketchnote pages/Plan.sketchnote|Plan du site]]`);
  assert.deepEqual(link, { target: `Sketchnote pages/Plan.sketchnote`, caption: `Plan du site`, width: null, indent: `` });
});

test(`the last number is the width and the rest is the name`, () => {
  assert.deepEqual(parseAlias(`Plan du site|400`), { caption: `Plan du site`, width: 400 });
  assert.deepEqual(parseAlias(`400`), { caption: ``, width: 400 });
  assert.deepEqual(parseAlias(`400x300`), { caption: ``, width: 400 });
  assert.deepEqual(parseAlias(`Plan 2024`), { caption: `Plan 2024`, width: null });
  assert.deepEqual(parseAlias(``), { caption: ``, width: null });
});

test(`lines that are not a sketchnote link alone are left out`, () => {
  assert.equal(parseEmbedLine(`texte ![[Plan.sketchnote]]`), null);
  assert.equal(parseEmbedLine(`![[Plan.sketchnote]] suite`), null);
  assert.equal(parseEmbedLine(`![[image.png|300]]`), null);
  assert.equal(parseEmbedLine(`[[Plan.sketchnote]]`), null);
  assert.equal(parseEmbedLine(`![[Plan.sketchnote.svg]]`), null);
});

test(`a heading in the target and an indent are handled`, () => {
  const link = parseEmbedLine(`  ![[Plan.sketchnote#bloc|300]]`);
  assert.equal(link?.target, `Plan.sketchnote`);
  assert.equal(link?.width, 300);
  assert.equal(link?.indent, `  `);
});

test(`the width is written as the last part and the name is kept`, () => {
  assert.equal(withEmbedWidth(`![[Plan.sketchnote|Plan du site]]`, 420), `![[Plan.sketchnote|Plan du site|420]]`);
  assert.equal(withEmbedWidth(`![[Plan.sketchnote|Plan du site|420]]`, 500), `![[Plan.sketchnote|Plan du site|500]]`);
  assert.equal(withEmbedWidth(`![[Plan.sketchnote]]`, 300), `![[Plan.sketchnote|300]]`);
  assert.equal(withEmbedWidth(`![[Plan.sketchnote|Plan|400x300]]`, 350), `![[Plan.sketchnote|Plan|350]]`);
  assert.equal(withEmbedWidth(`  ![[Plan.sketchnote|Plan]]`, 350), `  ![[Plan.sketchnote|Plan|350]]`);
  assert.equal(withEmbedWidth(`![[image.png]]`, 350), null);
});

test(`the width stays inside the limits`, () => {
  assert.equal(clampEmbedWidth(10), 80);
  assert.equal(clampEmbedWidth(99999), 4000);
  assert.equal(clampEmbedWidth(250.6), 251);
  assert.equal(clampEmbedWidth(Number.NaN), 80);
  assert.equal(withEmbedWidth(`![[Plan.sketchnote]]`, 5), `![[Plan.sketchnote|80]]`);
});

test(`a name that contains a number word keeps it`, () => {
  assert.equal(withEmbedWidth(`![[Plan.sketchnote|Plan 2024]]`, 300), `![[Plan.sketchnote|Plan 2024|300]]`);
});

test(`the page extension is checked`, () => {
  assert.equal(isSketchnotePage(`a/b.sketchnote`), true);
  assert.equal(isSketchnotePage(`a/b.SKETCHNOTE`), true);
  assert.equal(isSketchnotePage(`a/b.sketchnote.svg`), false);
  assert.equal(isSketchnotePage(`a/b.md`), false);
});

test(`links inside a block of code are not found`, () => {
  const lines = [`Titre`, `![[A.sketchnote|Un]]`, "```", `![[B.sketchnote]]`, "```", `![[C.sketchnote|Trois|300]]`, `~~~`, `![[D.sketchnote]]`, `~~~`];
  const found = findEmbedLines(lines);
  assert.deepEqual(found.map((f) => f.index), [1, 5]);
  assert.equal(found[1].link.width, 300);
});
