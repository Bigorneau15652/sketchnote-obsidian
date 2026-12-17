// Tests of the steps of the Escape key.
import test from "node:test";
import assert from "node:assert/strict";
import { escapeStep } from "../src/escape-step";

const idle = { multi: false, pointEdit: false, gesture: false, tool: `select`, selected: 0, editingGroup: false };

test(`un trait en cours se termine d'un appui et rend l'outil de selection`, () => {
  assert.equal(escapeStep({ ...idle, multi: true, tool: `line` }), `multi`);
});

test(`une forme tracee : un appui rend l'outil de selection, le suivant lache la selection, le dernier ne fait rien`, () => {
  assert.equal(escapeStep({ ...idle, tool: `triangle`, selected: 1 }), `tool`);
  assert.equal(escapeStep({ ...idle, selected: 1 }), `selection`);
  assert.equal(escapeStep(idle), `nothing`);
});

test(`un glissement en cours est annule et l'outil de selection revient`, () => {
  assert.equal(escapeStep({ ...idle, gesture: true, tool: `rect` }), `tool`);
  assert.equal(escapeStep({ ...idle, gesture: true }), `tool`);
});

test(`l'edition des points se termine avant le reste`, () => {
  assert.equal(escapeStep({ ...idle, pointEdit: true, selected: 1 }), `point-edit`);
});

test(`un groupe en edition est quitte comme une selection`, () => {
  assert.equal(escapeStep({ ...idle, editingGroup: true }), `selection`);
});
