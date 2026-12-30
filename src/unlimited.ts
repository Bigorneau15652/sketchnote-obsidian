// The geometry of a page without limits: the canvas that is drawn on the screen and what the view shows at first. Pure module: no page, no application.
import type { Box } from "./geometry";

// The free room around what is drawn, and the least that is left before the canvas grows again.
export const CANVAS_MARGIN = 3000;
export const CANVAS_EDGE = 600;

const around = (b: Box, by: number): Box => ({ x: Math.floor(b.x - by), y: Math.floor(b.y - by), w: Math.ceil(b.w + 2 * by), h: Math.ceil(b.h + 2 * by) });

const join = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

// True when the canvas still leaves enough room around what is drawn.
export function canvasHolds(canvas: Box, drawn: Box | null): boolean {
  if (drawn === null) return true;
  return drawn.x - CANVAS_EDGE >= canvas.x && drawn.y - CANVAS_EDGE >= canvas.y && drawn.x + drawn.w + CANVAS_EDGE <= canvas.x + canvas.w && drawn.y + drawn.h + CANVAS_EDGE <= canvas.y + canvas.h;
}

// The canvas of a page without limits: the previous one while it is large enough, else a larger one around the starting page and what is drawn.
export function canvasAround(page: { width: number; height: number }, drawn: Box | null, previous: Box | null): Box {
  if (previous !== null && canvasHolds(previous, drawn)) return previous;
  const home = { x: 0, y: 0, w: page.width, h: page.height };
  const next = around(drawn ? join(home, drawn) : home, CANVAS_MARGIN);
  return previous ? join(previous, next) : next;
}

// What the view shows when it fits the page: what is drawn with a margin, never closer than the size of the starting page.
export function homeView(page: { width: number; height: number }, drawn: Box | null): Box {
  if (drawn === null) return { x: 0, y: 0, w: page.width, h: page.height };
  const w = Math.max(page.width, drawn.w + 80);
  const h = Math.max(page.height, drawn.h + 80);
  return { x: drawn.x + drawn.w / 2 - w / 2, y: drawn.y + drawn.h / 2 - h / 2, w, h };
}
