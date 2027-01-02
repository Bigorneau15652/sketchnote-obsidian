// Shows a view of a page that may be turned: the SVG takes the box of the view, and what is drawn turns the other way around its middle, so that the view arrives upright.
import type { View } from "./presentation";

// The group that holds what is drawn, made once: the definitions stay outside.
export function turnGroup(svg: SVGElement): SVGGElement {
  const found = Array.from(svg.children).find((c) => c.hasAttribute(`data-turn`));
  if (found) return found as SVGGElement;
  const group = svg.ownerDocument.createElementNS(`http://www.w3.org/2000/svg`, `g`);
  group.setAttribute(`data-turn`, ``);
  for (const child of Array.from(svg.children)) if (child.localName !== `defs` && child.localName !== `style`) group.appendChild(child);
  svg.appendChild(group);
  return group;
}

export function setView(svg: SVGElement, view: View): void {
  svg.setAttribute(`viewBox`, `${view.x} ${view.y} ${view.w} ${view.h}`);
  const group = turnGroup(svg);
  if (view.angle) group.setAttribute(`transform`, `rotate(${-view.angle} ${view.x + view.w / 2} ${view.y + view.h / 2})`);
  else group.removeAttribute(`transform`);
}
