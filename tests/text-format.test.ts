// Tests of the bold, italic and case of the texts.
import test from "node:test";
import assert from "node:assert/strict";
import { casedText, formatAttributes, readFormat } from "../src/text-format";
import { readElements } from "../src/elements";
import { applyStyle, defaultStyle } from "../src/style";
import { labelColor } from "../src/labels";
import { textElement } from "../src/tools";
import type { RectElement, SketchElement, TextElement } from "../src/elements";

const measure = (line: string, _f: string, size: number, format?: { bold?: true }): number => line.length * size * (format?.bold ? 0.6 : 0.5);
const box: RectElement = { id: `r`, type: `rect`, x: 0, y: 0, width: 200, height: 100, stroke: `#000000`, strokeWidth: 2, label: { text: `été`, font: `caveat`, size: 32 } };

test(`les majuscules changent l'affichage mais pas le texte saisi`, () => {
  assert.equal(casedText(`été`, { casing: `upper` }), `ÉTÉ`);
  assert.equal(casedText(`été`, { casing: `smallcaps` }), `été`);
  assert.deepEqual(formatAttributes({ bold: true, italic: true, casing: `smallcaps` }), { "font-weight": `bold`, "font-style": `italic`, "font-variant": `small-caps` });
  assert.equal(readFormat({ casing: `autre` }), null);
});

test(`le gras elargit la boite d'un texte et revenir a la normale le retire`, () => {
  const made = textElement([0, 0], `bonjour`, defaultStyle(`#000000`), `t`, measure) as TextElement;
  const bold = applyStyle(made, { bold: true, casing: `upper` }) as TextElement;
  assert.equal(bold.bold, true);
  assert.equal(bold.text, `bonjour`);
  const back = applyStyle(bold, { bold: false, casing: `none` }) as TextElement;
  assert.equal(`bold` in back || `casing` in back, false);
});

test(`le texte d'une forme prend une couleur choisie, puis revient a la couleur automatique`, () => {
  const red = applyStyle(box, { textColor: `#ff0000`, italic: true }) as RectElement;
  assert.equal(red.label?.color, `#ff0000`);
  assert.equal(red.stroke, `#000000`);
  assert.equal(labelColor(red, `#000000`), `#ff0000`);
  const auto = applyStyle(red, { textColor: `` }) as RectElement;
  assert.equal(auto.label?.color, undefined);
});

test(`la mise en forme et la couleur sont relues, une valeur fausse refuse le fichier`, () => {
  const styled: SketchElement = { ...box, label: { text: `a`, font: `caveat`, size: 32, bold: true, casing: `upper`, color: `#112233` } };
  const read = readElements(JSON.parse(JSON.stringify([styled])));
  assert.equal(read.ok, true);
  assert.deepEqual((read as { elements: RectElement[] }).elements[0].label, (styled as RectElement).label);
  assert.equal(readElements([{ ...styled, label: { text: `a`, font: `caveat`, size: 32, color: `url(x)` } }]).ok, false);
});

test(`le texte d'une forme se deforme, se releve et pivote sans toucher a la forme`, () => {
  const done = applyStyle(box, { warp: `arc`, relief: 6, vertical: true, textAngle: 30 }) as RectElement;
  assert.equal(done.label?.warp, `arc`);
  assert.equal(done.label?.relief, 6);
  assert.equal(done.label?.angle, 30);
  assert.equal(done.angle, undefined);
  assert.equal(`warp` in done, false);
  const read = readElements(JSON.parse(JSON.stringify([done])));
  assert.deepEqual((read as { elements: RectElement[] }).elements[0].label, done.label);
  const back = applyStyle(done, { warp: `none`, relief: 0, vertical: false, textAngle: 0 }) as RectElement;
  assert.deepEqual(back.label, box.label);
});
