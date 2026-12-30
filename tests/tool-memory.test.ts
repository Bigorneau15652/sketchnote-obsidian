// Tests of what a new object starts from: the settings of the plugin, then what was chosen for each tool since the application started.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TOOL_DEFAULTS, defaultsPatch, readToolDefaults, ToolMemory } from "../src/tool-memory";
import { readSettings } from "../src/settings";

test(`les reglages de depart sont lus avec prudence`, () => {
  assert.deepEqual(readToolDefaults(undefined), DEFAULT_TOOL_DEFAULTS);
  const good = readToolDefaults({ stroke: `#ff0000`, fill: `#00ff00`, strokeWidth: 9, lineStyle: `dashed`, roughness: 2, fillRoughness: 3, brush: `felt`, font: `caveat`, fontSize: 52 });
  assert.deepEqual(good, { stroke: `#ff0000`, fill: `#00ff00`, strokeWidth: 9, lineStyle: `dashed`, roughness: 2, fillRoughness: 3, brush: `felt`, font: `caveat`, fontSize: 52 });
  const bad = readToolDefaults({ stroke: `javascript:1`, strokeWidth: `9`, lineStyle: `zigzag`, roughness: -4, brush: `laser`, fontSize: 10000 });
  assert.equal(bad.stroke, ``);
  assert.equal(bad.strokeWidth, 3);
  assert.equal(bad.lineStyle, `solid`);
  assert.equal(bad.roughness, 0);
  assert.equal(bad.brush, `round`);
  assert.ok(bad.fontSize <= 500);
  assert.deepEqual(readSettings({}).toolDefaults, DEFAULT_TOOL_DEFAULTS);
  assert.equal(readSettings({}).panelDocked, true);
  assert.equal(readSettings({ panelDocked: false }).panelDocked, false);
});

test(`une couleur vide laisse l encre de la page et aucun remplissage`, () => {
  const patch = defaultsPatch(DEFAULT_TOOL_DEFAULTS);
  assert.equal(patch.stroke, undefined);
  assert.equal(patch.fill, undefined);
  assert.equal(patch.strokeWidth, 3);
  assert.equal(defaultsPatch({ ...DEFAULT_TOOL_DEFAULTS, stroke: `#112233` }).stroke, `#112233`);
  assert.equal(defaultsPatch({ ...DEFAULT_TOOL_DEFAULTS, brush: `felt` }).brush, `felt`);
});

test(`chaque outil garde ses propres reglages`, () => {
  const memory = new ToolMemory();
  memory.remember(`rect`, { stroke: `#ff0000` });
  memory.remember(`rect`, { strokeWidth: 9 });
  memory.remember(`ellipse`, { stroke: `#0000ff` });
  assert.deepEqual(memory.get(`rect`), { stroke: `#ff0000`, strokeWidth: 9 });
  assert.deepEqual(memory.get(`ellipse`), { stroke: `#0000ff` });
  assert.deepEqual(memory.get(`pen`), {});
});

test(`la transparence devient celle du remplissage pour une forme et celle de l objet sinon`, () => {
  const memory = new ToolMemory();
  memory.remember(`rect`, { transparency: 0.5 });
  memory.remember(`line`, { transparency: 0.25 });
  assert.equal(memory.get(`rect`).fillOpacity, 0.5);
  assert.equal(memory.get(`rect`).opacity, undefined);
  assert.equal(memory.get(`line`).opacity, 0.75);
  memory.remember(`rect`, { transparency: 1 });
  assert.ok((memory.get(`rect`).fillOpacity ?? 0) > 0);
});
