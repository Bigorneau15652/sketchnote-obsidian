// Measures the width of a line of text in a font at a size, with a canvas of the browser. The font must be registered under its CSS family (see font-store.ts).
import { casedText, TextFormat } from "./text-format";
import { cssFamily } from "./fonts";

let context: CanvasRenderingContext2D | null | undefined;

// Returns the width in pixels of a line of text. A line without a letter still has the width of a space.
export function measureLine(line: string, font: string, size: number, format?: TextFormat): number {
  if (context === undefined) context = createEl(`canvas`).getContext(`2d`);
  if (!context) return line.length * size * 0.5;
  context.font = `${format?.italic ? `italic ` : ``}${format?.bold ? `bold ` : ``}${size}px ${cssFamily(font)}, cursive`;
  context.fontVariantCaps = format?.casing === `smallcaps` ? `small-caps` : `normal`;
  return context.measureText(line === `` ? ` ` : casedText(line, format)).width;
}

// Where the baseline of a tight text is, below the middle of its line, as a part of the size. The ink is measured from that baseline and the line is drawn on it: the two cannot
// disagree, whatever the metrics of the font (the `middle` of the canvas and the `central` of the SVG are not the same for every font).
export const TIGHT_BASELINE = 0.3;

// Returns how far the ink of a line goes above and below its middle, in page units.
export function measureInk(line: string, font: string, size: number, format?: TextFormat): { up: number; down: number } {
  measureLine(line, font, size, format);
  if (!context) return { up: size / 2, down: size / 2 };
  context.textBaseline = `alphabetic`;
  const box = context.measureText(casedText(line, format));
  return { up: box.actualBoundingBoxAscent - TIGHT_BASELINE * size, down: box.actualBoundingBoxDescent + TIGHT_BASELINE * size };
}

// Returns how far to the right of its advance a line is drawn (a slanted hand writing leans), in page units: moving the line back by as much centres its ink.
export function measureLean(line: string, font: string, size: number, format?: TextFormat): number {
  const width = measureLine(line, font, size, format);
  if (!context || line.trim() === ``) return 0;
  context.textAlign = `left`;
  const box = context.measureText(casedText(line, format));
  return (box.actualBoundingBoxRight - box.actualBoundingBoxLeft - width) / 2;
}

// Returns the height of the capital letters of a font above the baseline: a text centred on it looks centred, whatever the metrics of the font.
export function capHeight(font: string, size: number, format?: TextFormat): number {
  measureLine(`H`, font, size, format);
  if (!context) return size * 0.7;
  context.textBaseline = `alphabetic`;
  return context.measureText(`H`).actualBoundingBoxAscent;
}
