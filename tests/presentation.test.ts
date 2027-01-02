// Tests of the frames of a presentation and of the movement of the camera.
import { createEmptyDoc, parseSketchnote, serializeSketchnote } from "../src/file-format";
import test from "node:test";
import assert from "node:assert/strict";
import { cameraView, reframe, turnPoint, frameAround, framesFromZones, moveFrame, newFrameId, readFrames, showSteps, readTransition, setAnims, slideSteps, toggleHidden, tracedFrame } from "../src/presentation";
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

const page = { x: 0, y: 0, w: 1000, h: 500 };
const all = { x: -50, y: 0, w: 1100, h: 600 };
const small = { x: 0, y: 0, w: 100, h: 50 };

test(`la page entiere revient entre deux diapos quand on le demande, sauf apres une vue d'ensemble`, () => {
  assert.deepEqual(showSteps([all, small, small], page, { between: true }).map((s) => [s.view === page, s.slide]), [[false, 0], [false, 1], [true, 1], [false, 2]]);
  assert.equal(showSteps([all, small, small], page).length, 3);
});

test(`la vue globale ouvre et ferme la presentation, sans doubler une diapo qui montre deja tout`, () => {
  assert.deepEqual(showSteps([small], page, { first: true, last: true }).map((s) => s.slide), [-1, 0, -1]);
  assert.deepEqual(showSteps([all], page, { first: true, last: true }).map((s) => s.slide), [0]);
});

const anim = (ids: string[], more: Record<string, unknown> = {}) => ({ ids, effect: `fade` as const, start: `click` as const, duration: 1, delay: 0, ...more });

test(`un element qui entre est cache avant son clic, un element qui sort reste visible jusque-la`, () => {
  const steps = slideSteps({ hidden: [`x`], anims: [anim([`a`]), anim([`b`, `c`]), anim([`d`], { exit: true })] });
  assert.deepEqual(steps.map((s) => s.hidden.sort()), [[`a`, `b`, `c`, `x`], [`b`, `c`, `x`], [`x`], [`d`, `x`]]);
});

test(`avec et apres le precedent s'enchainent sans clic, avec leur delai`, () => {
  const steps = slideSteps({ anims: [anim([`a`], { start: `after` }), anim([`b`]), anim([`c`], { start: `with`, delay: 0.5 }), anim([`d`], { start: `after`, delay: 1 })] });
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].play.map((p) => p.at), [0]);
  assert.deepEqual(steps[1].play.map((p) => p.at), [0, 0.5, 2.5]);
});

test(`les anciennes apparitions une a une deviennent des fondus au clic`, () => {
  const frames = readFrames([{ id: `f1`, ...small, steps: [[`a`]] }]);
  assert.deepEqual(frames?.[0].anims, [{ ids: [`a`], effect: `fade`, start: `click`, duration: 0.4, delay: 0 }]);
  assert.equal(readFrames([{ id: `f1`, ...small, anims: [{ ids: [`a`], effect: `boom`, start: `click` }] }]), null);
});

test(`retirer et animer un element s'excluent`, () => {
  const animated = setAnims({ id: `f1`, ...small, hidden: [`a`] }, [anim([`a`]), anim([`b`])]);
  assert.equal(animated.hidden, undefined);
  const out = toggleHidden(animated, [`a`]);
  assert.deepEqual([out.hidden, out.anims?.map((a) => a.ids)], [[`a`], [[`b`]]]);
  assert.equal(toggleHidden(out, [`a`]).hidden, undefined);
});

test(`chaque diapo garde sa transition, les autres suivent celle de la presentation`, () => {
  const fade = { effect: `fade` as const, duration: 2 };
  const glide = { effect: `glide` as const, duration: 1 };
  const steps = showSteps([{ ...small, transition: fade }, small], page, { transition: glide, last: true });
  assert.deepEqual(steps.map((s) => s.transition), [fade, glide, glide]);
  assert.deepEqual(readTransition({ effect: `zoom`, duration: 99 }), { effect: `zoom`, duration: 3 });
  assert.equal(readTransition({ effect: `spin`, duration: 1 }), null);
});

test(`les notes d'introduction et de conclusion sont gardées dans le fichier`, () => {
  const doc = { ...createEmptyDoc(), introNotes: `Bienvenue`, outroNotes: `Merci` };
  const read = parseSketchnote(serializeSketchnote(doc));
  assert.ok(read.ok);
  assert.equal(read.doc.introNotes, `Bienvenue`);
  assert.equal(read.doc.outroNotes, `Merci`);
});

test(`un dessin agrandi reste visible et garde sa taille aux étapes suivantes`, () => {
  const steps = slideSteps({ anims: [anim([`a`], { effect: `grow`, scale: 2 }), anim([`b`])] });
  assert.deepEqual(steps[0], { hidden: [`b`], play: [] });
  assert.deepEqual(steps[1].grown, { a: { scale: 2, ids: [`a`] } });
  assert.deepEqual([steps[1].play[0].from, steps[1].play[0].scale], [1, 2]);
  assert.deepEqual(steps[2].grown, steps[1].grown);
});

test(`un agrandissement qui revient ne change pas la taille après l'animation`, () => {
  const steps = slideSteps({ anims: [anim([`a`], { effect: `grow`, scale: 2, back: true })] });
  assert.equal(steps[1].grown, undefined);
  assert.equal(steps[1].play[0].back, true);
});

test(`l'agrandissement est relu du fichier dans ses limites`, () => {
  const frames = readFrames([{ id: `f1`, x: 0, y: 0, w: 160, h: 90, anims: [{ ids: [`a`], effect: `grow`, scale: 9, start: `click` }] }]);
  assert.equal(frames?.[0].anims?.[0].scale, 3);
});

test(`une diapo tournée garde son angle, ramené entre -180 et 180`, () => {
  const frames = readFrames([{ id: `f1`, x: 0, y: 0, w: 160, h: 90, angle: 270 }]);
  assert.equal(frames?.[0].angle, -90);
  assert.equal(showSteps(frames!, { x: 0, y: 0, w: 1000, h: 800 })[0].view.angle, -90);
});

test(`la caméra tourne par le chemin le plus court`, () => {
  const from = { x: 0, y: 0, w: 100, h: 100, angle: 170 };
  const middle = cameraView(from, { ...from, angle: -170 }, 0.5);
  assert.equal(Math.abs(middle.angle!), 180);
});

test(`un coin tiré sur une diapo tournée laisse le coin opposé en place`, () => {
  const frame = { x: 0, y: 0, w: 200, h: 100, angle: 90 };
  const corner = (f: { x: number; y: number; w: number; h: number }) => turnPoint([f.x, f.y], [f.x + f.w / 2, f.y + f.h / 2], 90);
  const next = reframe(frame, { x: 0, y: 0, w: 400, h: 200 });
  const [before, after] = [corner(frame), corner(next)];
  assert.ok(Math.abs(before[0] - after[0]) < 0.1 && Math.abs(before[1] - after[1]) < 0.1);
});
