// The small chain drawn on the corner of an object that carries a link.
import { svgEl } from "./svg";

export function drawBadge(parent: Element, box: { x: number; y: number; width: number; height: number } | undefined, size: number): void {
  if (!box) return;
  const group = svgEl(`g`, { class: `sketchnote-link-badge`, transform: `translate(${box.x + box.width} ${box.y}) scale(${size / 10})` }, parent);
  svgEl(`circle`, { r: 9, "stroke-width": 1.2 }, group);
  svgEl(`path`, { d: `M -1 -2.5 L 1 -4.5 C 3 -6.5 6.5 -3 4.5 -1 L 2.5 1 M 1 2.5 L -1 4.5 C -3 6.5 -6.5 3 -4.5 1 L -2.5 -1 M -2 2 L 2 -2`, "stroke-width": 1.4 }, group);
}
