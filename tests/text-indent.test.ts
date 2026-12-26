// Tests of the Tab key in the writing of a text, and of the spaces at the start of a line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { INDENT, indentText } from "../src/text-indent";
import { textLines, wrapLines } from "../src/text-layout";

test(`Tab sur un curseur ajoute une tabulation et place le curseur apres`, () => {
  assert.deepEqual(indentText(`abc`, 1, 1, false), { value: `a\tbc`, start: 2, end: 2 });
  assert.deepEqual(indentText(``, 0, 0, false), { value: `\t`, start: 1, end: 1 });
  assert.equal(INDENT, `\t`);
});

test(`Tab sur une selection dans une ligne la remplace par la tabulation`, () => {
  assert.deepEqual(indentText(`abcdef`, 1, 4, false), { value: `a\tef`, start: 2, end: 2 });
});

test(`Tab sur plusieurs lignes decale chaque ligne`, () => {
  const r = indentText(`un\ndeux\ntrois`, 0, 13, false);
  assert.equal(r.value, `\tun\n\tdeux\n\ttrois`);
  assert.equal(r.start, 1);
  assert.equal(r.end, 13 + 3);
});

test(`la derniere ligne n est pas decalee quand la selection finit a son debut`, () => {
  const r = indentText(`un\ndeux\ntrois`, 0, 8, false);
  assert.equal(r.value, `\tun\n\tdeux\ntrois`);
});

test(`Maj+Tab retire une tabulation, ou jusqu a trois espaces, de la ligne du curseur`, () => {
  assert.deepEqual(indentText(`\t\tabc`, 3, 3, true), { value: `\tabc`, start: 2, end: 2 });
  assert.deepEqual(indentText(`      abc`, 8, 8, true), { value: `   abc`, start: 5, end: 5 });
  assert.deepEqual(indentText(`  abc`, 3, 3, true), { value: `abc`, start: 1, end: 1 });
  assert.deepEqual(indentText(`abc`, 2, 2, true), { value: `abc`, start: 2, end: 2 });
});

test(`Maj+Tab sur plusieurs lignes retire la tabulation de chacune`, () => {
  const r = indentText(`\tun\n\t\tdeux\ntrois`, 0, 13, true);
  assert.equal(r.value, `un\n\tdeux\ntrois`);
  assert.equal(r.start, 0);
});

test(`le curseur ne passe jamais avant le debut de sa ligne`, () => {
  const r = indentText(`ab\n\tcd`, 4, 4, true);
  assert.equal(r.value, `ab\ncd`);
  assert.equal(r.start, 3);
});

test(`une tabulation est une seule touche d'effacement et vaut trois espaces dans les lignes dessinees`, () => {
  assert.equal(`\tabc`.length, 4);
  assert.deepEqual(textLines(`\tun\n\t\tdeux`), [`   un`, `      deux`]);
  assert.deepEqual(wrapLines(`\tun deux`, 400, (line) => line.length * 10), [`   un deux`]);
});

test(`les espaces du debut d une ligne sont gardes quand le texte est coupe a la largeur`, () => {
  const measure = (line: string): number => line.length * 10;
  assert.deepEqual(wrapLines(`un\n    deux\n        trois`, 400, measure), [`un`, `    deux`, `        trois`]);
  assert.deepEqual(wrapLines(`    `, 400, measure), [`    `]);
  assert.deepEqual(wrapLines(`a  b`, 400, measure), [`a  b`]);
  assert.deepEqual(wrapLines(`  un deux trois`, 80, measure), [`  un`, `deux`, `trois`]);
});

test(`les espaces du debut et les espaces doubles deviennent insecables pour le dessin`, async () => {
  const { keepSpaces } = await import(`../src/text-layout`);
  assert.equal(keepSpaces(`abc`), `abc`);
  assert.equal(keepSpaces(`a b`), `a b`);
  assert.equal(keepSpaces(`    deux`), `\u00A0\u00A0\u00A0\u00A0deux`);
  assert.equal(keepSpaces(`a  b`), `a \u00A0b`);
  assert.equal(keepSpaces(` `), `\u00A0`);
  assert.equal(keepSpaces(``), ``);
});
