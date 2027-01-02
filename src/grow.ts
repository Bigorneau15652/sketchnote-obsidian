// Shows the drawings that an animation has enlarged. Each drawing is a group of its own in the SVG: it is scaled around its middle and moved away from the middle of the drawings
// enlarged with it, so that a group grows as one.
import type { Grown } from "./presentation";

type Nodes = Map<string, SVGElement>;

const boxOfNode = (node: SVGElement): { x: number; y: number; width: number; height: number } | null => {
  const graphics = node as SVGGraphicsElement;
  return typeof graphics.getBBox === `function` ? graphics.getBBox() : null;
};

// The CSS transform of one drawing at a scale: `ids` are the drawings that grow with it; enlarged, they come to the middle of the view.
export function growTransform(nodes: Nodes, id: string, ids: string[], scale: number, view: { x: number; y: number; w: number; h: number }): string {
  const node = nodes.get(id);
  const own = node ? boxOfNode(node) : null;
  if (!own || scale === 1) return `translate(0px, 0px) scale(1)`;
  const boxes = ids.map((other) => nodes.get(other)).map((n) => (n ? boxOfNode(n) : null)).filter((b) => b !== null);
  const middle = (low: number[], high: number[]): number => (Math.min(...low) + Math.max(...high)) / 2;
  const cx = middle(boxes.map((b) => b.x), boxes.map((b) => b.x + b.width));
  const cy = middle(boxes.map((b) => b.y), boxes.map((b) => b.y + b.height));
  const move = (centre: number, group: number, middleOfView: number): number => middleOfView + (centre - group) * scale - centre;
  return `translate(${move(own.x + own.width / 2, cx, view.x + view.w / 2)}px, ${move(own.y + own.height / 2, cy, view.y + view.h / 2)}px) scale(${scale})`;
}

// The order in which the drawings of each group of the SVG were before one was brought forward.
const orders = new WeakMap<Element, Element[]>();

// Draws the enlarged drawings over the others, or (with none) puts every drawing back at its place.
export function raise(nodes: Nodes, ids: string[]): void {
  const parents = new Set(Array.from(nodes.values(), (node) => node.parentElement).filter((p) => p !== null));
  for (const parent of parents) for (const child of orders.get(parent) ?? []) parent.appendChild(child);
  for (const id of ids) {
    const node = nodes.get(id);
    const parent = node?.parentElement;
    if (!node || !parent) continue;
    if (!orders.has(parent)) orders.set(parent, Array.from(parent.children));
    parent.appendChild(node);
  }
}

// Gives every drawing the size it has once a step is played.
export function showGrown(nodes: Nodes, grown: Record<string, Grown>, view: { x: number; y: number; w: number; h: number }): void {
  raise(nodes, Object.keys(grown));
  for (const [id, node] of nodes) {
    const state = grown[id];
    node.style.transform = state ? growTransform(nodes, id, state.ids, state.scale, view) : ``;
    if (!state) continue;
    node.style.transformBox = `fill-box`;
    node.style.transformOrigin = `center`;
  }
}
