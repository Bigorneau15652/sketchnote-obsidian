// What a new object looks like. Each tool keeps the settings chosen for it while the application runs (they are lost when it is closed), and starts from the settings that the user
// chose in the settings of the plugin. No dependency on Obsidian: tested without the application.
import { BrushKind, isBrush } from "./brushes";
import { isSafeColor } from "./color";
import { isFontId, LineStyle, MAX_FONT_SIZE, MAX_ROUGHNESS, MIN_FILL_OPACITY, MIN_FONT_SIZE } from "./elements";
import { brushDefaultsPatch, MAX_WIDTH, MIN_WIDTH, StylePatch } from "./style";

// The settings that a new object starts from, as the user chose them in the settings of the plugin. An empty colour of the line means the ink of the page; an empty colour of the
// fill means no fill; an empty font means the usual font.
export interface ToolDefaults {
  stroke: string;
  fill: string;
  strokeWidth: number;
  lineStyle: LineStyle;
  roughness: number;
  fillRoughness: number;
  brush: BrushKind;
  font: string;
  // 0 for the usual size.
  fontSize: number;
}

export const DEFAULT_TOOL_DEFAULTS: ToolDefaults = { stroke: ``, fill: ``, strokeWidth: 3, lineStyle: `solid`, roughness: 1, fillRoughness: 1, brush: `round`, font: ``, fontSize: 0 };

const LINE_STYLES: LineStyle[] = [`solid`, `dashed`, `dotted`];

// Reads a number within a range, the usual value for anything else.
function within(value: unknown, min: number, max: number, usual: number): number {
  return typeof value === `number` && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : usual;
}

// Reads the saved settings of the tools, keeping the usual value of anything that is missing or not acceptable.
export function readToolDefaults(raw: unknown): ToolDefaults {
  const r = typeof raw === `object` && raw !== null ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_TOOL_DEFAULTS;
  return {
    stroke: isSafeColor(r.stroke) ? r.stroke : d.stroke,
    fill: isSafeColor(r.fill) ? r.fill : d.fill,
    strokeWidth: within(r.strokeWidth, MIN_WIDTH, MAX_WIDTH, d.strokeWidth),
    lineStyle: LINE_STYLES.includes(r.lineStyle as LineStyle) ? (r.lineStyle as LineStyle) : d.lineStyle,
    roughness: within(r.roughness, 0, MAX_ROUGHNESS, d.roughness),
    fillRoughness: within(r.fillRoughness, 0, MAX_ROUGHNESS, d.fillRoughness),
    brush: isBrush(r.brush) ? r.brush : d.brush,
    font: isFontId(r.font) ? r.font : d.font,
    fontSize: r.fontSize === 0 ? 0 : within(r.fontSize, MIN_FONT_SIZE, MAX_FONT_SIZE, d.fontSize),
  };
}

// Returns the style changes that the settings of the tools make to the usual style of a new object.
export function defaultsPatch(d: ToolDefaults): StylePatch {
  return {
    ...(d.stroke !== `` ? { stroke: d.stroke } : {}),
    ...(d.fill !== `` ? { fill: d.fill } : {}),
    strokeWidth: d.strokeWidth,
    lineStyle: d.lineStyle,
    roughness: d.roughness,
    fillRoughness: d.fillRoughness,
    ...(d.brush !== `round` ? { brush: d.brush, ...brushDefaultsPatch(d.brush) } : {}),
    ...(d.font !== `` ? { font: d.font } : {}),
    ...(d.fontSize !== 0 ? { fontSize: d.fontSize } : {}),
  };
}

// What the highlighter starts from: a fluorescent yellow, not too broad, with its own tip.
export const HIGHLIGHTER_START: StylePatch = { stroke: `#ffe600`, strokeWidth: 5, brush: `highlighter`, regularity: 0 };

// The tools that make a shape with an inside: their transparency is the one of the fill.
const SHAPE_TOOLS = [`rect`, `diamond`, `ellipse`, `triangle`, `bubble`, `festoon`, `freeform`, `solid`];

// The memory of the settings chosen for each tool.
export class ToolMemory {
  private readonly kept = new Map<string, StylePatch>();

  // Returns what was chosen for a tool (nothing for a tool that was not set).
  get(tool: string): StylePatch {
    return this.kept.get(tool) ?? {};
  }

  // Keeps a change made with a tool. The transparency of the window becomes the opacity of the fill for a shape and the opacity of the whole object otherwise.
  remember(tool: string, patch: StylePatch): void {
    const next: StylePatch = { ...this.get(tool), ...patch };
    if (patch.transparency !== undefined) {
      const opacity = 1 - patch.transparency;
      if (SHAPE_TOOLS.includes(tool)) next.fillOpacity = Math.max(MIN_FILL_OPACITY, opacity);
      else next.opacity = Math.max(MIN_FILL_OPACITY, opacity);
    }
    this.kept.set(tool, next);
  }

  clear(): void {
    this.kept.clear();
  }
}
