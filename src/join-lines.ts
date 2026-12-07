// Closing outlines: some separate lines that touch at their ends (the strokes of a picture turned into lines) are joined into one outline, and the outline is closed by a straight piece
// when its two ends do not meet. The result is a free shape (see free-shape.ts), which can be filled. Pure module.
import { drawnPoints } from "./curves";
import { freeShapeElement } from "./free-shape";
import type { FreeShapeLook } from "./free-shape";
import type { LineElement, Point, RectElement } from "./elements";

const close = (a: Point, b: Point, tolerance: number): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance;

// A chain of lines: the identifiers of the lines in the order they are joined and the points of the outline.
export interface Chain {
  ids: string[];
  points: Point[];
}

// Joins lines end to end: a line whose first or last point is within the tolerance of an end of the chain goes on the chain (turned round when it has to). Every line is in one chain.
export function chainLines(lines: LineElement[], tolerance: number): Chain[] {
  const rest = lines.map((l) => ({ id: l.id, points: drawnPoints(l).map((p): Point => [p[0], p[1]]) })).filter((l) => l.points.length >= 2);
  const chains: Chain[] = [];
  while (rest.length > 0) {
    const first = rest.shift();
    if (!first) break;
    const chain: Chain = { ids: [first.id], points: first.points };
    let grown = true;
    while (grown) {
      grown = false;
      for (let i = 0; i < rest.length; i++) {
        const line = rest[i];
        const start = chain.points[0];
        const end = chain.points[chain.points.length - 1];
        const a = line.points[0];
        const b = line.points[line.points.length - 1];
        let next: Point[] | null = null;
        if (close(end, a, tolerance)) next = [...chain.points, ...line.points.slice(1)];
        else if (close(end, b, tolerance)) next = [...chain.points, ...[...line.points].reverse().slice(1)];
        else if (close(start, b, tolerance)) next = [...line.points, ...chain.points.slice(1)];
        else if (close(start, a, tolerance)) next = [...[...line.points].reverse(), ...chain.points.slice(1)];
        if (next) {
          chain.points = next;
          chain.ids.push(line.id);
          rest.splice(i, 1);
          grown = true;
          break;
        }
      }
    }
    chains.push(chain);
  }
  return chains;
}

// Returns the look that a free shape takes from a line: everything but what only a line has.
function lookOf(line: LineElement): FreeShapeLook {
  const { id: _i, type: _t, points: _p, rounded: _r, label: _l, taper: _a, ...rest } = line;
  void [_i, _t, _p, _r, _l, _a];
  return rest as FreeShapeLook;
}

// Turns lines into free shapes: the lines that touch are joined, each outline of three points or more is closed. Returns the identifiers of the lines that are replaced and the new shapes
// (in the place of the first line of each outline). The lines that cannot make a shape stay as they are.
export function outlinesFromLines(lines: LineElement[], tolerance: number, newId: (taken: string[]) => string): { removed: string[]; shapes: { after: string; shape: RectElement }[] } {
  const removed: string[] = [];
  const shapes: { after: string; shape: RectElement }[] = [];
  const taken: string[] = lines.map((l) => l.id);
  const byId = new Map(lines.map((l) => [l.id, l]));
  for (const chain of chainLines(lines, tolerance)) {
    const head = byId.get(chain.ids[0]);
    if (!head) continue;
    const id = newId(taken);
    const shape = freeShapeElement(chain.points, lookOf(head), id);
    if (!shape) continue;
    taken.push(id);
    removed.push(...chain.ids);
    shapes.push({ after: chain.ids[chain.ids.length - 1], shape });
  }
  return { removed, shapes };
}
