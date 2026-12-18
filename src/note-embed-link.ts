// The link of a sketchnote in a note, as the display of the note reads it and writes it: ![[page.sketchnote|Name|400]] alone on its line, where the last part, when it is a
// number, is the width in pixels (the way Obsidian writes the width of an image). Pure functions: nothing here touches the application.

export interface EmbedLink {
  // The path or the name of the page as written in the link, without any #heading.
  target: string;
  // The name of the figure (what is between the bars, without the width). An empty string when there is none.
  caption: string;
  // The width in pixels, or null when the link has none.
  width: number | null;
  // The text before the link on its line (only spaces).
  indent: string;
}

// The smallest and the largest width that the display accepts.
export const MIN_EMBED_WIDTH = 80;
export const MAX_EMBED_WIDTH = 4000;

// Tells whether a link target is a sketchnote page (the extension .sketchnote).
export function isSketchnotePage(target: string): boolean {
  return /\.sketchnote$/i.test(target.trim());
}

// Splits the text after the first bar of a link (Name|400, or only 400, or only Name) into the name and the width.
export function parseAlias(alias: string): { caption: string; width: number | null } {
  const parts = alias.split(`|`);
  const last = parts[parts.length - 1].trim();
  const size = /^(\d{1,5})(?:x\d{1,5})?$/.exec(last);
  if (size) {
    const width = Number(size[1]);
    return { caption: parts.slice(0, -1).join(`|`).trim(), width: width >= 1 ? width : null };
  }
  return { caption: alias.trim(), width: null };
}

// Reads a line that holds only a link to a sketchnote page, or returns null (a line that holds other text, another kind of link or a link that is not a sketchnote).
export function parseEmbedLine(line: string): EmbedLink | null {
  const match = /^([ \t]*)!\[\[([^\]|]+?)(?:\|([^\]]*))?\]\][ \t]*$/.exec(line);
  if (!match) return null;
  const target = match[2].split(`#`)[0].trim();
  if (!isSketchnotePage(target)) return null;
  const alias = parseAlias(match[3] ?? ``);
  return { target, caption: alias.caption, width: alias.width, indent: match[1] };
}

// Keeps a width inside the accepted limits, as a whole number.
export function clampEmbedWidth(width: number): number {
  if (!Number.isFinite(width)) return MIN_EMBED_WIDTH;
  return Math.min(MAX_EMBED_WIDTH, Math.max(MIN_EMBED_WIDTH, Math.round(width)));
}

// The line of a link with a new width (the name is kept). A link that was written with a width and a height keeps only the width. Returns null when the line is not a link to a sketchnote.
export function withEmbedWidth(line: string, width: number): string | null {
  const match = /^([ \t]*)!\[\[([^\]|]+?)(?:\|([^\]]*))?\]\][ \t]*$/.exec(line);
  if (!match || !isSketchnotePage(match[2].split(`#`)[0])) return null;
  const alias = parseAlias(match[3] ?? ``);
  const parts = [match[2]];
  if (alias.caption !== ``) parts.push(alias.caption);
  parts.push(String(clampEmbedWidth(width)));
  return `${match[1]}![[${parts.join(`|`)}]]`;
}

// The lines of a note that hold a link to a sketchnote page alone on their line, except the lines inside a fenced block of code. `index` is the number of the line from 0.
export function findEmbedLines(lines: string[]): { index: number; link: EmbedLink }[] {
  const found: { index: number; link: EmbedLink }[] = [];
  let fence: string | null = null;
  for (let index = 0; index < lines.length; index++) {
    const text = lines[index];
    const fenceMark = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(text);
    if (fenceMark) {
      const mark = fenceMark[1][0];
      if (fence === null) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence !== null || !text.includes(`.sketchnote`)) continue;
    const link = parseEmbedLine(text);
    if (link) found.push({ index, link });
  }
  return found;
}
