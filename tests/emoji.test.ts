// Tests of the emojis: what counts as emojis in a text, and the name of the file of each one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { emojiClusters, emojiFileName, MAX_EMOJIS } from "../src/emoji";
import { DEFAULT_ORDER, drawFunctions, readOrder } from "../src/draw-functions";

test(`un texte fait d emojis donne un emoji par unite`, () => {
  assert.deepEqual(emojiClusters(`😀`), [`😀`]);
  assert.deepEqual(emojiClusters(`😀 👍`), [`😀`, `👍`]);
  assert.deepEqual(emojiClusters(`\u2764\uFE0F`), [`\u2764\uFE0F`]);
});

test(`les emojis composes restent une seule unite`, () => {
  const family = `\u{1F468}\u200D\u{1F469}\u200D\u{1F467}`;
  assert.deepEqual(emojiClusters(family), [family]);
  const tone = `\u{1F44D}\u{1F3FD}`;
  assert.deepEqual(emojiClusters(tone), [tone]);
  const flag = `\u{1F1EB}\u{1F1F7}`;
  assert.deepEqual(emojiClusters(flag), [flag]);
  const key = `1\uFE0F\u20E3`;
  assert.deepEqual(emojiClusters(key), [key]);
});

test(`un texte qui n est pas fait d emojis seuls est refuse`, () => {
  assert.equal(emojiClusters(``), null);
  assert.equal(emojiClusters(`bonjour`), null);
  assert.equal(emojiClusters(`bonjour 😀`), null);
  assert.equal(emojiClusters(`1`), null);
  assert.equal(emojiClusters(`#`), null);
  assert.equal(emojiClusters(`\u00A9`), null);
  assert.equal(emojiClusters(`\u2122`), null);
  assert.equal(emojiClusters(`😀x`), null);
});

test(`le nombre d emojis est limite`, () => {
  assert.equal(emojiClusters(`😀`.repeat(MAX_EMOJIS))?.length, MAX_EMOJIS);
  assert.equal(emojiClusters(`😀`.repeat(MAX_EMOJIS + 1)), null);
  assert.equal(emojiClusters(`😀`.repeat(300)), null);
});

test(`le fichier d un emoji est nomme par ses caracteres`, () => {
  assert.equal(emojiFileName(`😀`), `emoji-1f600.png`);
  assert.equal(emojiFileName(`\u2764\uFE0F`), `emoji-2764-fe0f.png`);
  assert.equal(emojiFileName(`\u{1F468}\u200D\u{1F469}`), `emoji-1f468-200d-1f469.png`);
  assert.match(emojiFileName(`👍`), /^[a-z0-9-]+\.png$/);
});

test(`le bouton des emojis ouvre une fenetre, suit les images et une ancienne barre le recoit`, () => {
  const fn = drawFunctions().find((f) => f.id === `emoji`);
  assert.ok(fn && fn.opens === `emoji` && fn.tools.length === 0);
  assert.equal(DEFAULT_ORDER[DEFAULT_ORDER.indexOf(`images`) + 1], `emoji`);
  const old = DEFAULT_ORDER.filter((id) => id !== `emoji` && id !== `highlighter`);
  assert.deepEqual(readOrder(old, drawFunctions().map((f) => f.id as string)), DEFAULT_ORDER);
});
