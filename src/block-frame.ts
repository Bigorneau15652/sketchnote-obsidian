// The frame around several selected elements once they were turned together: it turns with them instead of being measured again upright.
import { Box, boxCorners, elementBounds, rotatePoint, unionBox } from "./geometry";
import type { Point, SketchElement } from "./elements";
import { rotateAbout } from "./transform";

// A frame: its box as if it were not turned (around the same centre) and its angle.
export interface TurnedBox {
  box: Box;
  angle: number;
}

type Mark = Box & { angle: number };

// A turned frame, with where its elements were when it was made.
export interface BlockFrame extends TurnedBox {
  marks: Map<string, Mark>;
}

const mark = (el: SketchElement): Mark => ({ ...elementBounds(el), angle: (el as { angle?: number }).angle ?? 0 });

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.5;

export function makeBlockFrame(elements: SketchElement[], box: Box, angle: number): BlockFrame {
  return { box, angle, marks: new Map(elements.map((el): [string, Mark] => [el.id, mark(el)])) };
}

// The turned frame of these elements: kept when they are the same ones, only moved all together. Null when anything else changed (an element resized, turned, added or undone).
export function turnedBox(frame: BlockFrame | null, elements: SketchElement[]): TurnedBox | null {
  if (!frame || frame.marks.size !== elements.length) return null;
  let shift: [number, number] | null = null;
  for (const el of elements) {
    const was = frame.marks.get(el.id);
    if (!was) return null;
    const now = mark(el);
    if (!near(now.w, was.w) || !near(now.h, was.h) || !near(now.angle, was.angle)) return null;
    const moved: [number, number] = [now.x - was.x, now.y - was.y];
    if (shift && (!near(moved[0], shift[0]) || !near(moved[1], shift[1]))) return null;
    shift = moved;
  }
  if (!shift) return null;
  return { box: { ...frame.box, x: frame.box.x + shift[0], y: frame.box.y + shift[1] }, angle: frame.angle };
}

// The frame that is drawn and taken hold of: a little larger than the elements, turned when they were turned together.
export function blockFrameOf(frame: BlockFrame | null, elements: SketchElement[], zoom: number): TurnedBox | null {
  const turned = turnedBox(frame, elements);
  const inner = turned ? turned.box : unionBox(elements.map(elementBounds));
  if (!inner) return null;
  const pad = 6 / zoom;
  return { box: { x: inner.x - pad, y: inner.y - pad, w: inner.w + 2 * pad, h: inner.h + 2 * pad }, angle: turned ? turned.angle : 0 };
}

// The corners of the outline of a stroke or a line inside a turned frame: measured along the sides of the frame, then turned with it.
export function turnedCorners(el: SketchElement, centre: Point, angle: number, pad: number): Point[] {
  const b = elementBounds(rotateAbout(el, centre, -angle));
  return boxCorners({ x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad }, 0).map((p) => rotatePoint(p, centre, angle));
}
