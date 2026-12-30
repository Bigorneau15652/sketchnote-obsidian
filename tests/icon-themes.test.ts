import { test } from "node:test";
import assert from "node:assert/strict";
import { IconEntry, listIcons, matchesSearch, OWN_THEME, plain } from "../src/icon-themes";
import { packName, packNames } from "../src/icon-pack";

const entry = (label: string, pack = OWN_THEME): IconEntry => ({ name: `${pack}/${label}.svg`, label, pack });
const entries = [entry(`house`, `Zeta`), entry(`flame`, `Alpha`), entry(`picto 10`), entry(`picto 2`), entry(`Éclair`, `Alpha`)];
const labels = (pack: string | null, q: string, sort?: `name` | `pack`): string[] => listIcons(entries, pack, q, 50, sort).shown.map((e) => e.label);

test(`les accents et les majuscules ne comptent pas, cœur et coeur sont le meme mot`, () => {
  assert.equal(plain(`Cœur ÉCLAIR`), `coeur eclair`);
});

test(`la recherche lit le nom et le paquet, et comprend les mots francais courants`, () => {
  assert.deepEqual(labels(null, `maison`), [`house`]);
  assert.deepEqual(labels(null, `eclair`), [`Éclair`]);
  assert.deepEqual(labels(null, `alpha flamme`), [`flame`]);
  assert.equal(matchesSearch(`house`, `Zeta`, `voiture`), false);
});

test(`la liste se trie par nom ou par paquet, se limite et dit combien il y en a`, () => {
  assert.deepEqual(labels(null, ``), [`Éclair`, `flame`, `house`, `picto 2`, `picto 10`]);
  assert.deepEqual(labels(null, ``, `pack`), [`Éclair`, `flame`, `picto 2`, `picto 10`, `house`]);
  assert.deepEqual(labels(`Alpha`, ``), [`Éclair`, `flame`]);
  assert.equal(listIcons(entries, null, ``, 2).total, 5);
  assert.equal(listIcons(entries, null, ``, 2).shown.length, 2);
});

test(`une archive devient un paquet a son nom, sans perdre les fichiers de meme nom`, () => {
  assert.equal(packName(`Mes pictos.zip`), `Mes pictos`);
  assert.equal(packName(`..zip`), `Pack`);
  const data = new Uint8Array();
  const names = packNames([{ name: `a.svg`, path: `outline/a.svg`, data }, { name: `a.svg`, path: `filled/a.svg`, data }, { name: `a.svg`, path: `a.svg`, data }]).map((f) => f.name);
  assert.deepEqual(names, [`a.svg`, `filled-a.svg`, `a 2.svg`]);
});
