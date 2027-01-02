// The presentation of a page: frames (the views that are shown one after the other) and the movement of the camera from one to the next. Pure module: no page, no application.

export interface Frame {
  // The slide is turned by this many degrees around its middle.
  angle?: number;
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title?: string;
  // What the speaker reads while the slide is shown.
  notes?: string;
  // The ids of the elements that are not shown while this slide is shown.
  hidden?: string[];
  // The animations of the slide, in their order.
  anims?: Anim[];
  // How the show comes to this slide, when it is not as for the rest of the presentation.
  transition?: Transition;
}

export const TRANSITIONS = [`zoom`, `glide`, `push`, `fade`, `cut`] as const;
export type TransitionEffect = (typeof TRANSITIONS)[number];

export interface Transition {
  effect: TransitionEffect;
  // In seconds.
  duration: number;
}

export const MIN_TRANSITION = 0.3;
export const MAX_TRANSITION = 3;
export const DEFAULT_TRANSITION: Transition = { effect: `zoom`, duration: 1.2 };

// Reads a transition of a file, or null when it is not one.
export function readTransition(value: unknown): Transition | null {
  if (typeof value !== `object` || value === null) return null;
  const { effect, duration } = value as Record<string, unknown>;
  if (!TRANSITIONS.includes(effect as TransitionEffect) || typeof duration !== `number` || !Number.isFinite(duration)) return null;
  return { effect: effect as TransitionEffect, duration: Math.min(MAX_TRANSITION, Math.max(MIN_TRANSITION, duration)) };
}

export const EFFECTS = [`appear`, `fade`, `fly`, `zoom`, `grow`] as const;
export const SIDES = [`left`, `right`, `top`, `bottom`] as const;
export const STARTS = [`click`, `with`, `after`] as const;
export type Effect = (typeof EFFECTS)[number];
export type Side = (typeof SIDES)[number];
export type Start = (typeof STARTS)[number];

export interface Anim {
  // The elements that move together.
  ids: string[];
  effect: Effect;
  // The elements leave instead of arriving.
  exit?: true;
  side?: Side;
  // For an enlargement: how many times the size, and whether the drawing then goes back to its own size.
  scale?: number;
  back?: true;
  start: Start;
  // In seconds.
  duration: number;
  delay: number;
}

export const MIN_DURATION = 0.2;
export const MAX_DURATION = 3;
export const MAX_DELAY = 10;
export const MAX_ANIMS = 500;
export const MIN_SCALE = 1.1;
export const MAX_SCALE = 3;
export const DEFAULT_SCALE = 1.5;

// How many times drawings can be enlarged before they go beyond the slide, once brought to its middle.
export function largestScale(boxes: { x: number; y: number; w: number; h: number }[], view: { w: number; h: number }): number {
  if (boxes.length === 0) return Infinity;
  const w = Math.max(...boxes.map((b) => b.x + b.w)) - Math.min(...boxes.map((b) => b.x));
  const h = Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y));
  return Math.min(view.w / Math.max(w, 1), view.h / Math.max(h, 1));
}

export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
  // The view is turned by this many degrees around its middle.
  angle?: number;
}

// An angle between -180 (excluded) and 180 degrees.
export const normalAngle = (degrees: number): number => 180 - ((((180 - degrees) % 360) + 360) % 360);

// A point turned around a centre (clockwise on the screen).
export function turnPoint(point: [number, number], centre: [number, number], degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;
  const [x, y] = [point[0] - centre[0], point[1] - centre[1]];
  return [centre[0] + x * Math.cos(a) - y * Math.sin(a), centre[1] + x * Math.sin(a) + y * Math.cos(a)];
}

// A turned frame given a new box, described as if it were not turned: it is placed so that what stayed still in that description stays still on the page.
export function reframe<F extends View>(frame: F, local: View): F {
  const old: [number, number] = [frame.x + frame.w / 2, frame.y + frame.h / 2];
  const [cx, cy] = turnPoint([local.x + local.w / 2, local.y + local.h / 2], old, frame.angle ?? 0);
  const round = (n: number): number => Math.round(n * 100) / 100;
  return { ...frame, x: round(cx - local.w / 2), y: round(cy - local.h / 2), w: local.w, h: local.h };
}

export const MAX_FRAMES = 200;
export const MAX_NOTES = 5000;
export const MIN_FRAME_WIDTH = 40;
export const FRAME_RATIOS = [`16:9`, `4:3`] as const;
export type FrameRatio = (typeof FRAME_RATIOS)[number];
export const ratioValue = (ratio: FrameRatio): number => (ratio === `4:3` ? 4 / 3 : 16 / 9);

const r2 = (n: number): number => Math.round(n * 100) / 100;
const isNumber = (v: unknown): v is number => typeof v === `number` && Number.isFinite(v) && Math.abs(v) <= 1e6;

// Reads the frames of a file: only the known fields, and null when one of them is not valid.
const MAX_IDS = 5000;

const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.length <= MAX_IDS && value.every((id) => typeof id === `string` && id.length <= 64);

const within = (value: unknown, min: number, max: number, fallback: number): number => (typeof value === `number` && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

function readAnims(value: unknown): Anim[] | null {
  if (!Array.isArray(value) || value.length > MAX_ANIMS) return null;
  const out: Anim[] = [];
  for (const item of value) {
    if (typeof item !== `object` || item === null) return null;
    const { ids, effect, exit, side, scale, back, start, duration, delay } = item as Record<string, unknown>;
    if (!isIds(ids) || ids.length === 0 || !EFFECTS.includes(effect as Effect) || !STARTS.includes(start as Start)) return null;
    if (side !== undefined && !SIDES.includes(side as Side)) return null;
    out.push({ ids, effect: effect as Effect, ...(exit === true ? { exit: true as const } : {}), ...(side !== undefined ? { side: side as Side } : {}), ...(effect === `grow` ? { scale: within(scale, MIN_SCALE, MAX_SCALE, DEFAULT_SCALE), ...(back === true ? { back: true as const } : {}) } : {}), start: start as Start, duration: within(duration, MIN_DURATION, MAX_DURATION, 0.5), delay: within(delay, 0, MAX_DELAY, 0) });
  }
  return out;
}

export function readFrames(value: unknown): Frame[] | null {
  if (!Array.isArray(value) || value.length > MAX_FRAMES) return null;
  const seen = new Set<string>();
  const out: Frame[] = [];
  for (const item of value) {
    if (typeof item !== `object` || item === null) return null;
    const { id, x, y, w, h, angle, title, notes, hidden, steps, anims, transition } = item as Record<string, unknown>;
    if (typeof id !== `string` || id === `` || id.length > 40 || seen.has(id)) return null;
    if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h) || w <= 0 || h <= 0) return null;
    if (title !== undefined && (typeof title !== `string` || title.length > 120)) return null;
    if (notes !== undefined && (typeof notes !== `string` || notes.length > MAX_NOTES)) return null;
    if (angle !== undefined && !isNumber(angle)) return null;
    seen.add(id);
    const turned = angle === undefined ? 0 : normalAngle(angle);
    const arrival = transition === undefined ? null : readTransition(transition);
    if (transition !== undefined && !arrival) return null;
    if (hidden !== undefined && !isIds(hidden)) return null;
    // The first version of the appearance one by one kept a list of steps: each becomes a fade at a click.
    if (steps !== undefined && (!Array.isArray(steps) || steps.length > MAX_ANIMS || !steps.every(isIds))) return null;
    const list = anims !== undefined ? readAnims(anims) : ((steps ?? []) as string[][]).filter((s) => s.length > 0).map((ids): Anim => ({ ids, effect: `fade`, start: `click`, duration: 0.4, delay: 0 }));
    if (!list) return null;
    out.push({ id, x, y, w, h, ...(turned ? { angle: turned } : {}), ...(title ? { title } : {}), ...(notes ? { notes } : {}), ...(hidden && hidden.length > 0 ? { hidden } : {}), ...(list.length > 0 ? { anims: list } : {}), ...(arrival ? { transition: arrival } : {}) });
  }
  return out;
}

export function newFrameId(frames: Frame[]): string {
  const used = new Set(frames.map((f) => f.id));
  let n = frames.length + 1;
  while (used.has(`f${n}`)) n++;
  return `f${n}`;
}

// The frame traced from a point to another one, with the shape of the ratio: it starts where the drag started and grows towards the pointer. Null when it is too small.
export function tracedFrame(from: [number, number], to: [number, number], ratio: number): View | null {
  const w = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]) * ratio);
  if (w < MIN_FRAME_WIDTH) return null;
  const h = w / ratio;
  return { x: r2(to[0] >= from[0] ? from[0] : from[0] - w), y: r2(to[1] >= from[1] ? from[1] : from[1] - h), w: r2(w), h: r2(h) };
}

// The smallest view of a ratio that holds a box, with a margin (a part of the box) around it.
export function frameAround(box: View, ratio: number, margin = 0.06): View {
  const w = Math.max(box.w * (1 + 2 * margin), box.h * (1 + 2 * margin) * ratio, MIN_FRAME_WIDTH);
  const h = w / ratio;
  return { x: r2(box.x + box.w / 2 - w / 2), y: r2(box.y + box.h / 2 - h / 2), w: r2(w), h: r2(h) };
}

// One frame for the whole page, then one for each zone of its structure.
export function framesFromZones(page: View, zones: View[], ratio: number): Frame[] {
  return [frameAround(page, ratio, 0), ...zones.map((z) => frameAround(z, ratio))].slice(0, MAX_FRAMES).map((v, i) => ({ id: `f${i + 1}`, ...v }));
}

// An animation as it is played: `at` is when it starts, in seconds from the click (or from the arrival on the slide).
export interface Play {
  ids: string[];
  effect: Effect;
  exit: boolean;
  side: Side;
  duration: number;
  at: number;
  // For an enlargement: the size before, the size reached, and whether it goes back.
  from?: number;
  scale?: number;
  back?: boolean;
}

// A drawing that is enlarged, and the drawings that grew with it.
export interface Grown {
  scale: number;
  ids: string[];
}

export interface SlideStep {
  // The elements that are not seen once the step is played.
  hidden: string[];
  play: Play[];
  // The drawings that are enlarged once the step is played, when there are some.
  grown?: Record<string, Grown>;
}

// The steps of one slide: the arrival on it (with the animations that start by themselves), then one step for each click. An element whose first animation makes it arrive is not
// seen before; one whose first animation makes it leave is seen until then.
export function slideSteps(frame: { hidden?: string[]; anims?: Anim[] }): SlideStep[] {
  const out = new Set(frame.hidden ?? []);
  const anims = frame.anims ?? [];
  const hidden = new Set(out);
  const first = new Set<string>();
  for (const anim of anims) {
    // An enlargement shows nothing and hides nothing.
    for (const id of anim.effect === `grow` ? [] : anim.ids) {
      if (first.has(id)) continue;
      first.add(id);
      if (!anim.exit) hidden.add(id);
    }
  }
  const groups: Anim[][] = [[]];
  for (const anim of anims) {
    if (anim.start === `click`) groups.push([anim]);
    else groups[groups.length - 1].push(anim);
  }
  const grown: Record<string, Grown> = {};
  return groups.map((group) => {
    const play: Play[] = [];
    let began = 0;
    let ended = 0;
    for (const anim of group) {
      const at = anim.delay + (anim.start === `after` ? ended : anim.start === `with` ? began : 0);
      began = at;
      ended = Math.max(ended, at + anim.duration);
      const ids = anim.ids.filter((id) => !out.has(id));
      const move: Play = { ids, effect: anim.effect, exit: anim.exit === true, side: anim.side ?? `left`, duration: anim.duration, at };
      if (anim.effect === `grow`) {
        const scale = anim.scale ?? DEFAULT_SCALE;
        const from = grown[ids[0]]?.scale ?? 1;
        if (ids.length > 0) play.push({ ...move, exit: false, from, scale, back: anim.back === true });
        if (!anim.back) for (const id of ids) grown[id] = { scale, ids };
        continue;
      }
      if (ids.length > 0) play.push(move);
      for (const id of ids) {
        if (anim.exit) hidden.add(id);
        else hidden.delete(id);
      }
    }
    return { hidden: [...hidden], play, ...(Object.keys(grown).length > 0 ? { grown: { ...grown } } : {}) };
  });
}

export interface ShowStep extends SlideStep {
  view: View;
  // The number of the slide (0 for the first) that the step belongs to, or -1 for the global view at the start or at the end.
  slide: number;
  // How the show comes to this view.
  transition: Transition;
}

export interface ShowOptions {
  // The transition of the presentation, for the slides that have none of their own.
  transition?: Transition;
  between?: boolean;
  first?: boolean;
  last?: boolean;
}

export type Slide = View & { hidden?: string[]; anims?: Anim[]; transition?: Transition };

// Tells whether a view holds the whole page (showing the page next to it would show nothing new).
const holds = (view: View, page: View): boolean => view.x <= page.x + 1 && view.y <= page.y + 1 && view.x + view.w >= page.x + page.w - 1 && view.y + view.h >= page.y + page.h - 1;

// The steps of a show: the steps of each slide, with the whole page before, between or after the slides when it is asked for.
export function showSteps(frames: Slide[], page: View, options: ShowOptions = {}): ShowStep[] {
  const out: ShowStep[] = [];
  const usual = options.transition ?? DEFAULT_TRANSITION;
  const whole = (slide: number): ShowStep => ({ view: page, slide, hidden: [], play: [], transition: usual });
  // The whole page with everything on it (a slide that hides or animates something does not count).
  const global = (f: Slide): boolean => holds(f, page) && !f.angle && !f.hidden?.length && !f.anims?.length;
  if (options.first && frames.length > 0 && !global(frames[0])) out.push(whole(-1));
  frames.forEach((frame, slide) => {
    if (options.between && slide > 0 && !global(frame) && !global(frames[slide - 1])) out.push(whole(slide - 1));
    for (const step of slideSteps(frame)) out.push({ view: { x: frame.x, y: frame.y, w: frame.w, h: frame.h, ...(frame.angle ? { angle: frame.angle } : {}) }, slide, ...step, transition: frame.transition ?? usual });
  });
  if (options.last && frames.length > 0 && !global(frames[frames.length - 1])) out.push(whole(-1));
  return out;
}

// The slide with some elements (one element or a group) taken out of it, or put back when they were all out. An element that is taken out is not animated any more.
export function toggleHidden(frame: Frame, ids: string[]): Frame {
  const out = new Set(frame.hidden ?? []);
  const back = ids.every((id) => out.has(id));
  for (const id of ids) {
    if (back) out.delete(id);
    else out.add(id);
  }
  const anims = back ? frame.anims ?? [] : (frame.anims ?? []).map((a) => ({ ...a, ids: a.ids.filter((id) => !ids.includes(id)) })).filter((a) => a.ids.length > 0);
  return withContent(frame, [...out], anims);
}

// The slide with new animations. An element that is animated is not left out of the slide.
export function setAnims(frame: Frame, anims: Anim[]): Frame {
  const used = new Set(anims.flatMap((a) => a.ids));
  return withContent(frame, (frame.hidden ?? []).filter((id) => !used.has(id)), anims.slice(0, MAX_ANIMS));
}

function withContent(frame: Frame, hidden: string[], anims: Anim[]): Frame {
  const { hidden: _h, anims: _a, ...rest } = frame;
  void _h;
  void _a;
  return { ...rest, ...(hidden.length > 0 ? { hidden } : {}), ...(anims.length > 0 ? { anims } : {}) };
}

// The list with the frame of a place moved to another place.
export function moveFrame<T>(frames: T[], from: number, to: number): T[] {
  if (from < 0 || from >= frames.length) return frames;
  const out = [...frames];
  const [frame] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, frame);
  return out;
}

// The view of the camera a part t (0 to 1) of the way from one view to another. The move starts and ends softly; when the two views are far apart compared with their size, the camera
// goes back on the way, so that one sees where one goes.
export function cameraView(from: View, to: View, t: number, goingBack = true): View {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  if (k === 0) return from;
  if (k === 1) return to;
  const [ax, ay] = [from.x + from.w / 2, from.y + from.h / 2];
  const [bx, by] = [to.x + to.w / 2, to.y + to.h / 2];
  const far = Math.hypot(bx - ax, by - ay) / Math.max(from.w, to.w);
  const back = !goingBack ? 1 : 1 + Math.min(1.5, Math.max(0, far - 0.4)) * Math.sin(Math.PI * k);
  const w = Math.exp(Math.log(from.w) * (1 - k) + Math.log(to.w) * k) * back;
  const h = Math.exp(Math.log(from.h) * (1 - k) + Math.log(to.h) * k) * back;
    // The shortest way round.
  const angle = normalAngle((from.angle ?? 0) + normalAngle((to.angle ?? 0) - (from.angle ?? 0)) * k);
  return { x: ax + (bx - ax) * k - w / 2, y: ay + (by - ay) * k - h / 2, w, h, ...(angle ? { angle } : {}) };
}
