// Tests of the Tab key in the writing of a text, and of the spaces at the start of a line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { INDENT, indentText } from "../src/text-indent";
import { wrapLines } from "../src/text-layout";

test(`Tab sur un curseur ajoute quatre espaces et place le curseur apres`, () => {
  assert.deepEqual(indentText(`abc`, 1, 1, false), { value: `a${INDENT}bc`, start: 5, end: 5 });
  assert.deepEqual(indentText(``, 0, 0, false), { value: INDENT, start: 4, end: 4 });
});

test(`Tab sur une selection dans une ligne la remplace par les espaces`, () => {
  assert.deepEqual(indentText(`abcdef`, 1, 4, false), { value: `a${INDENT}ef`, start: 5, end: 5 });
});

test(`Tab sur plusieurs lignes decale chaque ligne`, () => {
  const r = indentText(`un\ndeux\ntrois`, 0, 13, false);
  assert.equal(r.value, `${INDENT}un\n${INDENT}deux\n${INDENT}trois`);
  assert.equal(r.start, 4);
  assert.equal(r.end, 13 + 12);
});

test(`la derniere ligne n est pas decalee quand la selection finit a son debut`, () => {
  const r = indentText(`un\ndeux\ntrois`, 0, 8, false);
  assert.equal(r.value, `${INDENT}un\n${INDENT}deux\ntrois`);
});

test(`Maj+Tab retire jusqu a quatre espaces de la ligne du curseur`, () => {
  assert.deepEqual(indentText(`        abc`, 10, 10, true), { value: `    abc`, start: 6, end: 6 });
  assert.deepEqual(indentText(`  abc`, 3, 3, true), { value: `abc`, start: 1, end: 1 });
  assert.deepEqual(indentText(`abc`, 2, 2, true), { value: `abc`, start: 2, end: 2 });
});

test(`Maj+Tab sur plusieurs lignes retire les espaces de chacune`, () => {
  const r = indentText(`    un\n  deux\ntrois`, 0, 17, true);
  assert.equal(r.value, `un\ndeux\ntrois`);
  assert.equal(r.start, 0);
});

test(`le curseur ne passe jamais avant le debut de sa ligne`, () => {
  const r = indentText(`ab\n  cd`, 4, 4, true);
  assert.equal(r.value, `ab\ncd`);
  assert.equal(r.start, 3);
});

test(`les espaces du debut d une ligne sont gardes quand le texte est coupe a la largeur`, () => {
  const measure = (line: string): number => line.length * 10;
  assert.deepEqual(wrapLines(`un\n    deux\n        trois`, 400, measure), [`un`, `    deux`, `        trois`]);
  assert.deepEqual(wrapLines(`    `, 400, measure), [`    `]);
  assert.deepEqual(wrapLines(`a  b`, 400, measure), [`a  b`]);
  assert.deepEqual(wrapLines(`  un deux trois`, 80, measure), [`  un`, `deux`, `trois`]);
});
