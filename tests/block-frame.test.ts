// Tests of the frame of several elements turned together.
import test from "node:test";
import assert from "node:assert/strict";
import { blockFrameOf, makeBlockFrame, turnedBox, turnedCorners } from "../src/block-frame";
import { rotateAbout, translate } from "../src/transform";
import type { SketchElement } from "../src/elements";

const rect = (id: string, x: number): SketchElement => ({ id, type: `rect`, x, y: 0, width: 100, height: 40, stroke: `#000000`, strokeWidth: 1 }) as SketchElement;

const turned = [rect(`a`, 0), rect(`b`, 200)].map((el) => rotateAbout(el, [150, 20], 30));
const frame = makeBlockFrame(turned, { x: 0, y: 0, w: 300, h: 40 }, 30);

test(`le cadre d'éléments tournés ensemble garde sa taille et son angle`, () => {
  const got = blockFrameOf(frame, turned, 1);
  assert.deepEqual(got, { box: { x: -6, y: -6, w: 312, h: 52 }, angle: 30 });
});

test(`le cadre tourné suit un déplacement de tous les éléments`, () => {
  const got = turnedBox(frame, turned.map((el) => translate(el, 10, 5)));
  assert.equal(got?.angle, 30);
  assert.ok(Math.abs(got!.box.x - 10) < 0.5 && Math.abs(got!.box.y - 5) < 0.5);
});

test(`le cadre tourné est abandonné quand un seul élément bouge ou que la sélection change`, () => {
  assert.equal(turnedBox(frame, [translate(turned[0], 10, 0), turned[1]]), null);
  assert.equal(turnedBox(frame, [turned[0]]), null);
  assert.equal(blockFrameOf(frame, [turned[0], rect(`c`, 0)], 1)?.angle, 0);
});

test(`le contour d'un trait tourné avec les autres tourne avec le cadre`, () => {
  const line = { id: `l`, type: `line`, points: [[0, 0], [100, 0]], stroke: `#000000`, strokeWidth: 1 } as unknown as SketchElement;
  const corners = turnedCorners(rotateAbout(line, [50, 0], 90), [50, 0], 90, 0);
  assert.ok(corners.every(([x]) => Math.abs(x - 50) < 0.1));
  assert.ok(Math.abs(Math.max(...corners.map((c) => c[1])) - 50) < 0.1);
});
