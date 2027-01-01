// Tests of the frames of a presentation and of the movement of the camera.
import test from "node:test";
import assert from "node:assert/strict";
import { cameraView, frameAround, framesFromZones, moveFrame, newFrameId, readFrames, tracedFrame } from "../src/presentation";
import { createEmptyDoc, parseSketchnote, serializeSketchnote } from "../src/file-format";

const frame = { id: `f1`, x: 0, y: 0, w: 160, h: 90 };

test(`un cadre trace garde son format, dans les quatre sens`, () => {
  assert.deepEqual(tracedFrame([0, 0], [160, 10], 16 / 9), { x: 0, y: 0, w: 160, h: 90 });
  assert.deepEqual(tracedFrame([160, 90], [0, 80], 16 / 9), { x: 0, y: 0, w: 160, h: 90 });
  assert.equal(tracedFrame([0, 0], [5, 5], 16 / 9), null);
});

test(`un cadre par zone, precede de la page entiere`, () => {
  const frames = framesFromZones({ x: 0, y: 0, w: 1123, h: 794 }, [{ x: 0, y: 0, w: 100, h: 100 }, { x: 200, y: 200, w: 300, h: 100 }], 4 / 3);
  assert.equal(frames.length, 3);
  assert.deepEqual(frames.map((f) => f.id), [`f1`, `f2`, `f3`]);
  for (const f of frames) assert.ok(Math.abs(f.w / f.h - 4 / 3) < 0.01);
  const around = frameAround({ x: 0, y: 0, w: 100, h: 100 }, 16 / 9);
  assert.ok(around.x < 0 && around.y < 0 && around.y + around.h > 100);
});

test(`ordre et identifiants des cadres`, () => {
  const list = [frame, { ...frame, id: `f2` }, { ...frame, id: `f3` }];
  assert.deepEqual(moveFrame(list, 2, 0).map((f) => f.id), [`f3`, `f1`, `f2`]);
  assert.deepEqual(moveFrame(list, 0, 9).map((f) => f.id), [`f2`, `f3`, `f1`]);
  assert.equal(newFrameId(list), `f4`);
});

test(`la camera part d'une vue, arrive a l'autre et recule quand elles sont eloignees`, () => {
  const to = { x: 2000, y: 0, w: 160, h: 90 };
  assert.deepEqual(cameraView(frame, to, 0), frame);
  assert.deepEqual(cameraView(frame, to, 1), to);
  assert.ok(cameraView(frame, to, 0.5).w > 300);
  assert.ok(Math.abs(cameraView(frame, { ...frame, x: 10 }, 0.5).w - 160) < 0.01);
});

test(`les cadres sont enregistres avec la page, et un cadre faux est refuse`, () => {
  const doc = { ...createEmptyDoc(), frames: [{ ...frame, title: `Titre` }] };
  const read = parseSketchnote(serializeSketchnote(doc));
  assert.deepEqual(read.ok && read.doc.frames, doc.frames);
  assert.equal(readFrames([{ ...frame, w: -1 }]), null);
  assert.equal(parseSketchnote(serializeSketchnote({ ...doc, frames: [frame, frame] })).ok, false);
});
