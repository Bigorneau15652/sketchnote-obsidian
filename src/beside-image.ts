// The picture that is written beside a sketchnote page at each save, and the link that the command Create a sketchnote in the note writes. The picture lets other tools
// (the export of Bigorneau, a preview, a synchronised vault) show the page without opening it. Pure functions: nothing here touches the application.

// The path of the picture that goes with a page: the path of the page and the extension .svg (page.sketchnote gives page.sketchnote.svg).
export function besideImagePath(pagePath: string): string {
  return `${pagePath}.svg`;
}

// Tells whether a path is the picture of a page (it is never an image of the user, so the views are not drawn again when it is written).
export function isBesideImagePath(path: string): boolean {
  return /\.sketchnote\.svg$/i.test(path);
}

// Cleans a name typed by the user so that it is good in a file name and in the text of a link: no character that a file name or a link refuses, no line break,
// a single space between words, at most 80 characters. An empty result means that there is no name.
export function cleanPageName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|#^[\]\r\n\t]/g, ` `)
    .replace(/\s+/g, ` `)
    .trim()
    .slice(0, 80)
    .trim();
  return cleaned.replace(/^\.+/, ``).trim();
}

// The link that goes in the note: ![[page.sketchnote|Name]], or ![[page.sketchnote]] when the name is empty.
export function embedMarkup(linkText: string, name: string): string {
  const clean = cleanPageName(name);
  return `![[${linkText}${clean === `` ? `` : `|${clean}`}]]`;
}

// The line (from 0) where the link ends up after placeEmbed: the cursor line itself, or two lines under it when the link was added after the text of that line.
export function embedLineIndex(atLineEnd: boolean, cursorLine: number): number {
  return atLineEnd ? cursorLine + 2 : cursorLine;
}

// Where a link is written in a note so that it is alone on its line (the figures of an export are only read when they are alone on their line): on the line of the cursor
// when that line is empty, else after that line with an empty line between.
export function placeEmbed(lineText: string, markup: string): { atLineEnd: boolean; insert: string } {
  if (lineText.trim() === ``) return { atLineEnd: false, insert: markup };
  return { atLineEnd: true, insert: `\n\n${markup}` };
}
