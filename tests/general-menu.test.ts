// Tests of the entries of the general menu and of the column without them.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER, MENU_FUNCTIONS, railItems } from "../src/draw-functions";
import { generalEntries } from "../src/general-menu";
import { readSettings } from "../src/settings";

test(`le menu propose les réglages de la page hors du mode dessin, les autres zones en mode dessin`, () => {
  assert.ok(generalEntries(false).includes(`page`));
  assert.ok(!generalEntries(false).includes(`others`));
  assert.ok(!generalEntries(true).includes(`page`));
  assert.ok(generalEntries(true).includes(`others`));
});

test(`Affichage et Exporter quittent la colonne, sans séparation à la fin`, () => {
  const column = railItems(DEFAULT_ORDER, MENU_FUNCTIONS);
  assert.ok(!column.includes(`display`) && !column.includes(`export`));
  assert.equal(column[column.length - 1], `library`);
});

test(`le mode sombre est éteint sauf s'il a été choisi`, () => {
  assert.equal(readSettings({}).darkMode, false);
  assert.equal(readSettings({ darkMode: true }).darkMode, true);
  assert.equal(readSettings({ darkMode: `oui` }).darkMode, false);
});
