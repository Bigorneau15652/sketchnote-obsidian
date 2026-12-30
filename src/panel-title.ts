// The title of the window of the properties: what the user is working on. A tool that draws gives its own name; with the Select tool (or the Hand) the title is the kind of the
// selected element, or the number of the elements when there are several. No dependency on Obsidian: tested without the application.
import type { SketchElement } from "./elements";
import { isBubbleForm } from "./shape-forms";

// The kinds that the window can name: the tools, and the elements that can be selected.
export type PanelKind = `rect` | `diamond` | `ellipse` | `triangle` | `freeform` | `bubble` | `festoon` | `solid` | `arrow` | `line` | `pen` | `highlighter` | `point` | `eraser` | `text` | `picto` | `image` | `figure` | `portrait` | `element` | `several` | `none`;

export interface PanelTitle {
  kind: PanelKind;
  // The number of selected elements (used when there are several).
  count: number;
}

const TOOL_KINDS: Record<string, PanelKind> = { rect: `rect`, diamond: `diamond`, ellipse: `ellipse`, triangle: `triangle`, freeform: `freeform`, bubble: `bubble`, festoon: `festoon`, solid: `solid`, arrow: `arrow`, line: `line`, pen: `pen`, highlighter: `highlighter`, point: `point`, eraser: `eraser`, text: `text`, figure: `figure` };

// Returns the kind of one selected element.
function kindOfElement(e: SketchElement): PanelKind {
  if (e.type === `rect`) {
    if (e.form !== undefined) return isBubbleForm(e.form) ? `bubble` : `festoon`;
    return e.poly !== undefined ? `freeform` : `rect`;
  }
  if (e.type === `freedraw`) return `pen`;
  if (e.type === `icon`) return e.portrait ? `portrait` : e.figure ? `figure` : e.solid ? `solid` : `picto`;
  if (e.type === `image`) return `image`;
  if (e.type === `diamond` || e.type === `ellipse` || e.type === `triangle` || e.type === `line` || e.type === `arrow` || e.type === `text`) return e.type;
  return `element`;
}

// Returns the title of the window for the tool that is active and the elements that are selected. `none` means that there is nothing to name.
export function panelTitle(tool: string, selected: SketchElement[]): PanelTitle {
  const count = selected.length;
  if (tool !== `select` && tool !== `hand`) return { kind: TOOL_KINDS[tool] ?? `element`, count };
  if (count === 0) return { kind: `none`, count };
  if (count > 1) return { kind: `several`, count };
  return { kind: kindOfElement(selected[0]), count };
}
