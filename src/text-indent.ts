// The Tab key in the writing of a text: it makes a few spaces (it does not leave the text area), and Shift+Tab takes them away. With several lines selected, every one of them is moved.
// Pure module: no page, no application.

// What one press of Tab adds: four spaces (spaces, not a tab character, so that the width of a line is measured and wrapped like any other text).
export const INDENT = `    `;

export interface IndentResult {
  value: string;
  start: number;
  end: number;
}

// Returns the text and the selection after a press of Tab (or Shift+Tab when `back` is true). `start` and `end` are the ends of the selection (the same number for a cursor).
export function indentText(value: string, start: number, end: number, back: boolean): IndentResult {
  const from = Math.max(0, Math.min(start, end, value.length));
  const to = Math.max(from, Math.min(Math.max(start, end), value.length));
  const several = value.slice(from, to).includes(`\n`);
  // Tab on a cursor or on a selection inside one line: the selection is replaced by the spaces.
  if (!back && !several) {
    const next = value.slice(0, from) + INDENT + value.slice(to);
    return { value: next, start: from + INDENT.length, end: from + INDENT.length };
  }
  // Otherwise the lines that the selection touches are moved (the last line is left out when the selection ends at its very beginning).
  const firstStart = value.lastIndexOf(`\n`, from - 1) + 1;
  const lastEnd = to > from && value[to - 1] === `\n` ? to - 1 : to;
  const stop = value.indexOf(`\n`, lastEnd);
  const blockEnd = stop === -1 ? value.length : stop;
  const lines = value.slice(firstStart, blockEnd).split(`\n`);
  // How many spaces each line loses (Shift+Tab) or gains (Tab).
  const change = lines.map((line) => (back ? -Math.min(INDENT.length, /^ */.exec(line)?.[0].length ?? 0) : INDENT.length));
  const moved = lines.map((line, i) => (back ? line.slice(-change[i]) : INDENT + line));
  const total = change.reduce((sum, c) => sum + c, 0);
  // A point of the text goes where its line goes: it keeps its place in the line, and never goes before the start of the line.
  const mapPoint = (p: number): number => {
    if (p < firstStart) return p;
    let oldStart = firstStart;
    let newStart = firstStart;
    for (let i = 0; i < lines.length; i++) {
      if (p <= oldStart + lines[i].length) return newStart + Math.max(0, Math.min(moved[i].length, p - oldStart + change[i]));
      oldStart += lines[i].length + 1;
      newStart += moved[i].length + 1;
    }
    return p + total;
  };
  const next = value.slice(0, firstStart) + moved.join(`\n`) + value.slice(blockEnd);
  return { value: next, start: mapPoint(from), end: mapPoint(to) };
}
