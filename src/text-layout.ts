// The layout of a text: its lines and the size of its box. The width of a line comes from a function given by the caller (the browser measures it), so that this
// module does not need the page and can be tested.
import type { TextFormat } from "./text-format";
import type { TextElement } from "./elements";
import { DEFAULT_WARP_AMOUNT, layoutWarp } from "./text-warp";

// Height of a line, as a multiple of the font size.
export const LINE_HEIGHT = 1.25;
// Smallest width of the box of a text, as a multiple of the font size (an empty line still has a box).
const MIN_WIDTH_EM = 0.5;

// The width of a tab character (the Tab key of the writing), in spaces.
export const TAB_WIDTH = 3;

// Splits a text into its lines. A final line break gives a final empty line, which is kept. Every tab character is turned into TAB_WIDTH spaces, so that the lines are measured, cut
// and drawn the same way everywhere (the text itself keeps its tab characters: one key press deletes one tab).
export function textLines(text: string): string[] {
  return text.replace(/\r\n?/g, `\n`).replace(/\t/g, ` `.repeat(TAB_WIDTH)).split(`\n`);
}

// Returns a line ready to be drawn in an SVG text: the spaces at its start and the ones that follow another space become non-breaking spaces, which no engine ever collapses (the
// property that keeps spaces is not honoured by every version of the engine of the application), so that an indentation stays what was typed.
export function keepSpaces(line: string): string {
  let out = ``;
  let before = ` `;
  for (const ch of line) {
    out += ch === ` ` && before === ` ` ? `\u00A0` : ch;
    before = ch;
  }
  return out;
}

// Returns the size of the box that holds a text at a font size.
export function layoutText(text: string, size: number, measure: (line: string) => number): { width: number; height: number } {
  const lines = textLines(text);
  let width = size * MIN_WIDTH_EM;
  for (const line of lines) width = Math.max(width, measure(line));
  return { width: Math.round(width * 100) / 100, height: Math.round(lines.length * size * LINE_HEIGHT * 100) / 100 };
}

// Returns a text with the size of its box measured again (after a change of its text, its font or its size). Its top left corner stays where it is.
export function refitText(el: TextElement, measure: (line: string, font: string, size: number, format?: TextFormat) => number, ink?: InkMeasure): TextElement {
  // A text with a distortion or written vertically has the box of its letters once they are placed.
  if (el.warp !== undefined || el.vertical === true) {
    const layout = layoutWarp(
      { text: el.text, size: el.size, align: el.align ?? `left`, zone: el.zone === true, width: el.width, height: el.height, vertical: el.vertical === true, warp: el.warp ?? null, amount: el.warpAmount ?? DEFAULT_WARP_AMOUNT },
      (ch) => measure(ch, el.font, el.size, el),
    );
    // A zone keeps the side that the user drew (the width, or the height of a vertical zone) and follows the letters on the other one.
    if (el.zone === true) return el.vertical === true ? { ...el, width: Math.round(layout.box.w * 100) / 100 } : { ...el, height: Math.round(layout.box.h * 100) / 100 };
    return { ...el, width: layout.box.w, height: layout.box.h };
  }
  // A text zone keeps its width: the text wraps to it, and the height of the zone follows the lines (it grows when the text wraps to one more line).
  if (el.zone === true) {
    const rows = wrapLines(el.text, el.width, (line) => measure(line, el.font, el.size, el)).length;
    return { ...el, height: Math.round(Math.max(1, rows) * el.size * LINE_HEIGHT * 100) / 100 };
  }
  const box = layoutText(el.text, el.size, (line) => measure(line, el.font, el.size, el));
  if (el.tight === true && ink) {
    const range = inkRange(el, ink);
    return { ...el, width: box.width, height: round(range.bottom - range.top) };
  }
  return { ...el, width: box.width, height: box.height };
}

// Returns the vertical position of the middle of a line of a text, from the top of its box.
export function lineMiddle(index: number, size: number): number {
  return (index + 0.5) * size * LINE_HEIGHT;
}

// Cuts a text into lines no wider than a width: the lines of the text are kept, a line that is too long is cut at its spaces, and a word that is wider than the width on its own
// is cut between its letters. `measure` gives the width of a piece of text.
export function wrapLines(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  const out: string[] = [];
  const room = Math.max(1, maxWidth);
  for (const paragraph of textLines(text)) {
    let line = ``;
    // The spaces at the start of a line (an indentation) belong to its first word, so that they are kept.
    const lead = /^ */.exec(paragraph)?.[0] ?? ``;
    const words = paragraph.slice(lead.length).split(` `);
    words[0] = lead + words[0];
    for (const word of words) {
      const candidate = line === `` ? word : `${line} ${word}`;
      if (measure(candidate) <= room) {
        line = candidate;
        continue;
      }
      if (line !== ``) out.push(line);
      // The word starts a new line; when it is wider than the room it is cut between its letters.
      let piece = ``;
      for (const ch of Array.from(word)) {
        if (piece !== `` && measure(piece + ch) > room) {
          out.push(piece);
          piece = ch;
        } else piece += ch;
      }
      line = piece;
    }
    out.push(line);
  }
  return out;
}

// A text zone whose lines are all shorter than its width becomes an ordinary text as wide as its letters, so that its frame stays close to them. The letters do not move. A zone
// whose text wraps stays a zone, as does a distorted or vertical one.
export function fitZone(el: TextElement, measure: (line: string, font: string, size: number, format?: TextFormat) => number): TextElement {
  if (el.zone !== true || el.warp !== undefined || el.vertical === true) return el;
  const line = (s: string): number => measure(s, el.font, el.size, el);
  if (wrapLines(el.text, el.width, line).length !== textLines(el.text).length) return el;
  const { width } = layoutText(el.text, el.size, line);
  if (width >= el.width) return el;
  const offset = el.align === `center` ? (el.width - width) / 2 : el.align === `right` ? el.width - width : 0;
  // A turned text turns about the middle of its box: the new box is moved so that the letters stay where they were.
  const slide = offset + width / 2 - el.width / 2;
  const turn = ((el.angle ?? 0) * Math.PI) / 180;
  const { zone: _zone, ...rest } = el;
  void _zone;
  return { ...rest, x: round(el.x + offset + slide * (Math.cos(turn) - 1)), y: round(el.y + slide * Math.sin(turn)), width };
}

// How far the ink of a line goes above and below the middle of the line.
export type InkMeasure = (line: string, font: string, size: number, format?: TextFormat) => { up: number; down: number };

// A little room left around the letters, as a part of their size.
const INK_PAD = 0.03;

// Returns where the ink of a text starts and ends, from the top of its first line box.
export function inkRange(el: TextElement, ink: InkMeasure): { top: number; bottom: number } {
  let top = Infinity;
  let bottom = -Infinity;
  textLines(el.text).forEach((line, i) => {
    if (line.trim() === ``) return;
    const { up, down } = ink(line, el.font, el.size, el);
    top = Math.min(top, lineMiddle(i, el.size) - up);
    bottom = Math.max(bottom, lineMiddle(i, el.size) + down);
  });
  if (top > bottom) return { top: 0, bottom: textLines(el.text).length * el.size * LINE_HEIGHT };
  return { top: top - el.size * INK_PAD, bottom: bottom + el.size * INK_PAD };
}

// Gives a text of its own a box that follows its letters, which do not move. Zones, distorted and vertical texts keep their box.
export function tighten(el: TextElement, ink: InkMeasure): TextElement {
  if (el.zone === true || el.warp !== undefined || el.vertical === true) return el;
  const range = inkRange(el, ink);
  const height = round(range.bottom - range.top);
  // A text that is tight already keeps its place: only its height may have to follow its letters.
  if (el.tight === true && Math.abs(height - el.height) < 0.5) return el;
  const top = el.tight === true ? 0 : range.top;
  // A turned text turns about the middle of its box: the new box is moved so that the letters stay where they were.
  const slide = top + height / 2 - el.height / 2;
  const turn = ((el.angle ?? 0) * Math.PI) / 180;
  return { ...el, tight: true, x: round(el.x - slide * Math.sin(turn)), y: round(el.y + top + slide * (Math.cos(turn) - 1)), height };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
