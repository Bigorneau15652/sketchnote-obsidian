// Tests of the picture written beside a page and of the link written in a note.
import assert from "node:assert/strict";
import { test } from "node:test";
import { besideImagePath, cleanPageName, embedLineIndex, embedMarkup, isBesideImagePath, placeEmbed } from "../src/beside-image";
import { DEFAULT_SETTINGS, readSettings } from "../src/settings";

test(`the picture of a page is the path of the page with .svg`, () => {
  assert.equal(besideImagePath(`Dossier/Plan.sketchnote`), `Dossier/Plan.sketchnote.svg`);
  assert.equal(isBesideImagePath(`Dossier/Plan.sketchnote.svg`), true);
  assert.equal(isBesideImagePath(`Dossier/logo.svg`), false);
});

test(`a name is cleaned for a file name and for a link`, () => {
  assert.equal(cleanPageName(`  Plan | du / site: [A] #1 `), `Plan du site A 1`);
  assert.equal(cleanPageName(`...cache`), `cache`);
  assert.equal(cleanPageName(`   `), ``);
  assert.equal(cleanPageName(`x`.repeat(200)).length, 80);
});

test(`the link has the name after a vertical bar, or no name`, () => {
  assert.equal(embedMarkup(`Plan.sketchnote`, `Mon plan`), `![[Plan.sketchnote|Mon plan]]`);
  assert.equal(embedMarkup(`Plan.sketchnote`, ``), `![[Plan.sketchnote]]`);
  assert.equal(embedMarkup(`Plan.sketchnote`, `a|b`), `![[Plan.sketchnote|a b]]`);
});

test(`the link is alone on its line`, () => {
  assert.deepEqual(placeEmbed(``, `![[a.sketchnote]]`), { atLineEnd: false, insert: `![[a.sketchnote]]` });
  assert.deepEqual(placeEmbed(`   `, `![[a.sketchnote]]`), { atLineEnd: false, insert: `![[a.sketchnote]]` });
  assert.deepEqual(placeEmbed(`du texte`, `![[a.sketchnote]]`), { atLineEnd: true, insert: `\n\n![[a.sketchnote]]` });
});

test(`the settings of the picture and of the folder of the pages`, () => {
  assert.equal(DEFAULT_SETTINGS.writeBesideImage, true);
  assert.equal(DEFAULT_SETTINGS.pagesFolder, `Sketchnote pages`);
  assert.equal(readSettings({}).writeBesideImage, true);
  assert.equal(readSettings({ writeBesideImage: false }).writeBesideImage, false);
  assert.equal(readSettings({ writeBesideImage: `non` }).writeBesideImage, true);
  assert.equal(readSettings({ pagesFolder: `Mes pages/été` }).pagesFolder, `Mes pages/été`);
  assert.equal(readSettings({ pagesFolder: `../dehors` }).pagesFolder, `Sketchnote pages`);
  assert.equal(readSettings({ pagesFolder: 12 }).pagesFolder, `Sketchnote pages`);
});

test(`the line of the link is found after it is placed`, () => {
  const onEmpty = placeEmbed(``, `![[a.sketchnote]]`);
  assert.equal(embedLineIndex(onEmpty.atLineEnd, 4), 4);
  const afterText = placeEmbed(`du texte`, `![[a.sketchnote]]`);
  assert.equal(embedLineIndex(afterText.atLineEnd, 4), 6);
});
