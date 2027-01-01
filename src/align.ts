// Aligns and spreads the selected elements. A group counts as one block; a locked element stays where it is and is left out. Pure module.
import { SketchElement } from "./elements";
import { Box, elementBounds, unionBox } from "./geometry";
import { topGroupId } from "./groups";
import { isLocked } from "./lock";
import { translate } from "./transform";

export type AlignMode = `left` | `center` | `right` | `top` | `middle` | `bottom`;
export type SpreadAxis = `horizontal` | `vertical`;

interface Unit {
  ids: Set<string>;
  box: Box;
}

// Returns the blocks of a selection with the box that surrounds each of them.
export function alignUnits(elements: SketchElement[], ids: Set<string>, editing: string | null): Unit[] {
  const groups = new Map<string, SketchElement[]>();
  for (const el of elements) {
    if (!ids.has(el.id) || isLocked(el)) continue;
    const key = topGroupId(el, editing) ?? el.id;
    groups.set(key, [...(groups.get(key) ?? []), el]);
  }
  return [...groups.values()].map((members) => ({ ids: new Set(members.map((m) => m.id)), box: unionBox(members.map((m) => elementBounds(m))) as Box }));
}

// Moves each block by its own distance.
function shift(elements: SketchElement[], moves: { ids: Set<string>; dx: number; dy: number }[]): SketchElement[] {
  return elements.map((el) => {
    const move = moves.find((m) => m.ids.has(el.id));
    return move && (Math.abs(move.dx) > 1e-6 || Math.abs(move.dy) > 1e-6) ? translate(el, move.dx, move.dy) : el;
  });
}

// Puts the blocks on the same side, or the same middle line, of the box that surrounds them all.
export function alignElements(elements: SketchElement[], ids: Set<string>, mode: AlignMode, editing: string | null): SketchElement[] {
  const units = alignUnits(elements, ids, editing);
  const all = unionBox(units.map((u) => u.box));
  if (units.length < 2 || !all) return elements;
  return shift(elements, units.map(({ ids: own, box }) => ({
    ids: own,
    dx: mode === `left` ? all.x - box.x : mode === `right` ? all.x + all.w - box.x - box.w : mode === `center` ? all.x + all.w / 2 - box.x - box.w / 2 : 0,
    dy: mode === `top` ? all.y - box.y : mode === `bottom` ? all.y + all.h - box.y - box.h : mode === `middle` ? all.y + all.h / 2 - box.y - box.h / 2 : 0,
  })));
}

// Leaves the same space between the blocks, from the first to the last one, which do not move. Needs three blocks.
export function spreadElements(elements: SketchElement[], ids: Set<string>, axis: SpreadAxis, editing: string | null): SketchElement[] {
  const flat = axis === `horizontal`;
  const start = (b: Box): number => (flat ? b.x : b.y);
  const length = (b: Box): number => (flat ? b.w : b.h);
  const units = alignUnits(elements, ids, editing).sort((a, b) => start(a.box) + length(a.box) / 2 - start(b.box) - length(b.box) / 2);
  if (units.length < 3) return elements;
  const first = units[0].box;
  const last = units[units.length - 1].box;
  const inner = units.slice(1, -1).reduce((sum, u) => sum + length(u.box), 0);
  const gap = (start(last) - start(first) - length(first) - inner) / (units.length - 1);
  let at = start(first) + length(first) + gap;
  return shift(elements, units.slice(1, -1).map(({ ids: own, box }) => {
    const distance = at - start(box);
    at += length(box) + gap;
    return { ids: own, dx: flat ? distance : 0, dy: flat ? 0 : distance };
  }));
}
