// Tests of the entries of the menu of the right click.
import test from "node:test";
import assert from "node:assert/strict";
import { contextEntries } from "../src/context-menu";

const base = { selected: 1, allLocked: false, group: null, lock: `lock` as const, extras: [] as string[] };

test(`sur la surface vide : coller et tout selectionner`, () => {
  assert.deepEqual(contextEntries({ ...base, selected: 0, lock: null }), [`paste`, `selectAll`]);
});

test(`sur un element : copier, ordre, verrou et retournement, sans separation en double`, () => {
  const entries = contextEntries(base);
  assert.deepEqual(entries, [`copy`, `copySvg`, `duplicate`, `paste`, `delete`, `sep`, `front`, `up`, `down`, `back`, `sep`, `lock`, `flipX`, `flipY`, `sep`, `selectAll`]);
  for (let i = 1; i < entries.length; i++) assert.ok(!(entries[i] === `sep` && entries[i - 1] === `sep`));
});

test(`les actions de la vue passent en premier et le groupe se propose quand il est possible`, () => {
  const entries = contextEntries({ ...base, selected: 3, group: `group`, extras: [`view:editText`] });
  assert.equal(entries[0], `view:editText`);
  assert.equal(entries[1], `sep`);
  assert.ok(entries.includes(`group`));
  assert.ok(!entries.includes(`ungroup`));
  assert.ok(contextEntries({ ...base, group: `ungroup` }).includes(`ungroup`));
});

test(`un element verrouille ne propose que copier et deverrouiller`, () => {
  const entries = contextEntries({ ...base, allLocked: true, lock: `unlock`, extras: [`view:editText`] });
  assert.ok(entries.includes(`unlock`));
  assert.ok(entries.includes(`copy`));
  for (const forbidden of [`delete`, `duplicate`, `front`, `flipX`, `view:editText`]) assert.ok(!entries.includes(forbidden as never), forbidden);
});
