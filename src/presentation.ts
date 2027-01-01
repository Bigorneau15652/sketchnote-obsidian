// The presentation of a page: frames (the views that are shown one after the other) and the movement of the camera from one to the next. Pure module: no page, no application.

export interface Frame {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  title?: string;
}

export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MAX_FRAMES = 200;
export const MIN_FRAME_WIDTH = 40;
export const FRAME_RATIOS = [`16:9`, `4:3`] as const;
export type FrameRatio = (typeof FRAME_RATIOS)[number];
export const ratioValue = (ratio: FrameRatio): number => (ratio === `4:3` ? 4 / 3 : 16 / 9);

const r2 = (n: number): number => Math.round(n * 100) / 100;
const isNumber = (v: unknown): v is number => typeof v === `number` && Number.isFinite(v) && Math.abs(v) <= 1e6;

// Reads the frames of a file: only the known fields, and null when one of them is not valid.
export function readFrames(value: unknown): Frame[] | null {
  if (!Array.isArray(value) || value.length > MAX_FRAMES) return null;
  const seen = new Set<string>();
  const out: Frame[] = [];
  for (const item of value) {
    if (typeof item !== `object` || item === null) return null;
    const { id, x, y, w, h, title } = item as Record<string, unknown>;
    if (typeof id !== `string` || id === `` || id.length > 40 || seen.has(id)) return null;
    if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h) || w <= 0 || h <= 0) return null;
    if (title !== undefined && (typeof title !== `string` || title.length > 120)) return null;
    seen.add(id);
    out.push({ id, x, y, w, h, ...(title ? { title } : {}) });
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

// The list with the frame of a place moved to another place.
export function moveFrame(frames: Frame[], from: number, to: number): Frame[] {
  if (from < 0 || from >= frames.length) return frames;
  const out = [...frames];
  const [frame] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, frame);
  return out;
}

// The view of the camera a part t (0 to 1) of the way from one view to another. The move starts and ends softly; when the two views are far apart compared with their size, the camera
// goes back on the way, so that one sees where one goes.
export function cameraView(from: View, to: View, t: number): View {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  if (k === 0) return from;
  if (k === 1) return to;
  const [ax, ay] = [from.x + from.w / 2, from.y + from.h / 2];
  const [bx, by] = [to.x + to.w / 2, to.y + to.h / 2];
  const far = Math.hypot(bx - ax, by - ay) / Math.max(from.w, to.w);
  const back = 1 + Math.min(1.5, Math.max(0, far - 0.4)) * Math.sin(Math.PI * k);
  const w = Math.exp(Math.log(from.w) * (1 - k) + Math.log(to.w) * k) * back;
  const h = Math.exp(Math.log(from.h) * (1 - k) + Math.log(to.h) * k) * back;
  return { x: ax + (bx - ax) * k - w / 2, y: ay + (by - ay) * k - h / 2, w, h };
}
