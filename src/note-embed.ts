// The display of a sketchnote inside a note: the link ![[page.sketchnote|Name|400]] alone on its line is replaced by the picture of the page (page.sketchnote.svg, written
// beside the page at each save). A click on the picture selects it (its right corners and its pencil appear), a double click opens the page on the right of the note, and in the
// live preview the right corners change the width, which is written in the link. In the reading view the picture is shown and a double click opens the page. The replacement
// takes the place of the one that Obsidian draws for a file it does not know. Anything that fails leaves the link as it is.
import { App, MarkdownView, TFile, editorInfoField, editorLivePreviewField, setIcon } from "obsidian";
import { EditorState, Extension, Prec, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { besideImagePath } from "./beside-image";
import { t } from "./i18n";
import { clampEmbedWidth, EmbedLink, findEmbedLines, isSketchnotePage, parseAlias, parseEmbedLine, withEmbedWidth } from "./note-embed-link";

// What the display needs from the plugin.
export interface EmbedHost {
  app: App;
  // Opens (or shows) the page on the right of the note.
  openPage(file: TFile): void;
  // Tells whether the display is on (the setting Show the sketchnotes in the notes).
  isEnabled(): boolean;
}

// What one picture shows: the page, the name of the figure, the width asked in the link.
interface EmbedSpec {
  page: TFile;
  caption: string;
  width: number | null;
  // The function that writes a new width in the note (absent in the reading view, where the width is not changed).
  onResize?: (width: number) => void;
  // The function that puts the cursor in the text of the link (absent in the reading view).
  onEditLink?: () => void;
}

// The address of the picture written beside a page, or null when the picture does not exist yet.
function pictureUrl(host: EmbedHost, page: TFile): string | null {
  const file = host.app.vault.getAbstractFileByPath(besideImagePath(page.path));
  return file instanceof TFile ? host.app.vault.getResourcePath(file) : null;
}

// Draws the picture of a page with its frame, its corners and its button. The text of the name is put in as text, never as HTML.
function buildEmbedDom(host: EmbedHost, spec: EmbedSpec): HTMLElement {
  const root = document.createElement(`div`);
  root.className = `sketchnote-embed`;
  root.setAttribute(`contenteditable`, `false`);
  const frame = root.createDiv({ cls: `sketchnote-embed-frame` });
  if (spec.width !== null) frame.style.width = `${clampEmbedWidth(spec.width)}px`;
  const url = pictureUrl(host, spec.page);
  const label = spec.caption !== `` ? spec.caption : spec.page.basename;
  if (url !== null) {
    const img = frame.createEl(`img`, { cls: `sketchnote-embed-image` });
    img.src = url;
    img.alt = label;
    img.draggable = false;
  } else {
    frame.addClass(`sketchnote-embed-empty`);
    frame.createDiv({ cls: `sketchnote-embed-empty-text`, text: t(`Aucune image pour ce sketchnote : ouvrez la page et dessinez, l'image s'écrit à l'enregistrement.`) });
  }
  // A click selects the picture (the frame takes the focus, which shows the corners and the pencil), a double click opens the page.
  frame.setAttribute(`tabindex`, `0`);
  frame.setAttribute(`aria-label`, t(`Double-cliquez pour modifier : {0}`, label));
  frame.addEventListener(`dblclick`, (e) => {
    e.preventDefault();
    e.stopPropagation();
    host.openPage(spec.page);
  });
  if (spec.onEditLink) {
    const edit = frame.createEl(`button`, { cls: `sketchnote-embed-button` });
    edit.setAttribute(`aria-label`, t(`Modifier le texte du lien`));
    setIcon(edit, `pencil`);
    edit.addEventListener(`click`, (e) => {
      e.preventDefault();
      e.stopPropagation();
      spec.onEditLink?.();
    });
  }
  if (spec.onResize) {
    const resize = spec.onResize;
    for (const side of [`ne`, `e`, `se`]) {
      const handle = frame.createDiv({ cls: `sketchnote-embed-handle sketchnote-embed-handle-${side}` });
      handle.addEventListener(`click`, (e) => e.stopPropagation());
      handle.addEventListener(`pointerdown`, (e) => startResize(e, root, frame, handle, resize));
    }
  }
  return root;
}

// Follows the pointer from a corner: the picture changes its width at once, and the new width is written in the note when the button is released.
function startResize(e: PointerEvent, root: HTMLElement, frame: HTMLElement, handle: HTMLElement, onResize: (width: number) => void): void {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const startX = e.clientX;
  const startWidth = frame.getBoundingClientRect().width;
  // The picture cannot be wider than the line of the note.
  const room = Math.max(160, root.clientWidth - 16);
  let current = startWidth;
  root.addClass(`is-resizing`);
  handle.setPointerCapture(e.pointerId);
  const move = (m: PointerEvent): void => {
    current = Math.min(room, clampEmbedWidth(startWidth + (m.clientX - startX)));
    frame.style.width = `${current}px`;
  };
  const stop = (): void => {
    handle.removeEventListener(`pointermove`, move);
    handle.removeEventListener(`pointerup`, stop);
    handle.removeEventListener(`pointercancel`, stop);
    root.removeClass(`is-resizing`);
    if (Math.abs(current - startWidth) >= 1) onResize(clampEmbedWidth(current));
  };
  handle.addEventListener(`pointermove`, move);
  handle.addEventListener(`pointerup`, stop);
  handle.addEventListener(`pointercancel`, stop);
}

// The widget that replaces the link in the editor.
class SketchnoteWidget extends WidgetType {
  constructor(private readonly host: EmbedHost, private readonly page: TFile, private readonly link: EmbedLink, private readonly url: string | null) {
    super();
  }

  // Two widgets that show the same page, name, width and picture are the same, so that the editor does not draw them again.
  eq(other: SketchnoteWidget): boolean {
    return other.page.path === this.page.path && other.link.caption === this.link.caption && other.link.width === this.link.width && other.url === this.url;
  }

  toDOM(view: EditorView): HTMLElement {
    const dom = buildEmbedDom(this.host, {
      page: this.page,
      caption: this.link.caption,
      width: this.link.width,
      onResize: (width) => this.writeWidth(view, dom, width),
      onEditLink: () => this.editLink(view, dom),
    });
    return dom;
  }

  // The editor leaves the events inside the picture to the picture.
  ignoreEvent(): boolean {
    return true;
  }

  // The line of the note that holds the link of this picture, or null when the note changed in the meantime.
  private lineOf(view: EditorView, dom: HTMLElement): { from: number; to: number; text: string } | null {
    try {
      const pos = view.posAtDOM(dom);
      const line = view.state.doc.lineAt(pos);
      return parseEmbedLine(line.text) ? { from: line.from, to: line.to, text: line.text } : null;
    } catch {
      return null;
    }
  }

  // Writes the new width in the link.
  private writeWidth(view: EditorView, dom: HTMLElement, width: number): void {
    const line = this.lineOf(view, dom);
    if (!line) return;
    const next = withEmbedWidth(line.text, width);
    if (next !== null && next !== line.text) view.dispatch({ changes: { from: line.from, to: line.to, insert: next } });
  }

  // Puts the cursor in the link, which shows its text again.
  private editLink(view: EditorView, dom: HTMLElement): void {
    const line = this.lineOf(view, dom);
    if (!line) return;
    const inside = line.text.indexOf(`[[`) + 2;
    view.dispatch({ selection: { anchor: line.from + inside }, scrollIntoView: true });
    view.focus();
  }
}

// The effect that asks the editors to draw the pictures again (a picture was written).
const refreshEffect = StateEffect.define<null>();

// Builds the replacements of a note: one for each link to a sketchnote alone on its line, except the line where the cursor is (its text stays editable).
function buildDecorations(host: EmbedHost, state: EditorState): DecorationSet {
  try {
    if (!host.isEnabled() || !state.field(editorLivePreviewField, false)) return Decoration.none;
    const sourcePath = state.field(editorInfoField, false)?.file?.path ?? ``;
    const lines: string[] = [];
    for (let n = 1; n <= state.doc.lines; n++) lines.push(state.doc.line(n).text);
    const builder = new RangeSetBuilder<Decoration>();
    for (const { index, link } of findEmbedLines(lines)) {
      const line = state.doc.line(index + 1);
      if (state.selection.ranges.some((r) => r.from <= line.to && r.to >= line.from)) continue;
      const page = host.app.metadataCache.getFirstLinkpathDest(link.target, sourcePath);
      if (!page || !isSketchnotePage(page.path)) continue;
      builder.add(line.from, line.to, Decoration.replace({ widget: new SketchnoteWidget(host, page, link, pictureUrl(host, page)), block: true }));
    }
    return builder.finish();
  } catch {
    return Decoration.none;
  }
}

// The extension of the editor that shows the sketchnotes in the live preview.
export function noteEmbedExtension(host: EmbedHost): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => buildDecorations(host, state),
    update: (value, tr) => (tr.docChanged || tr.selection !== undefined || tr.effects.some((e) => e.is(refreshEffect)) ? buildDecorations(host, tr.state) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
  // Obsidian draws its own box for a file that it does not know (the name of the file with an icon) over the same text: the replacement of the plugin has to come first.
  return Prec.highest(field);
}

// Asks every open note to draw its sketchnotes again.
export function refreshNoteEmbeds(app: App): void {
  app.workspace.iterateAllLeaves((leaf) => {
    if (!(leaf.view instanceof MarkdownView)) return;
    try {
      const cm = (leaf.view.editor as unknown as { cm?: EditorView }).cm;
      cm?.dispatch({ effects: refreshEffect.of(null) });
    } catch {
      // A note that is closing cannot be drawn again: nothing to do.
    }
  });
}

// The reading view: the link that Obsidian could not show is replaced by the picture of the page.
export function readingEmbedProcessor(host: EmbedHost): (el: HTMLElement, sourcePath: string) => void {
  return (el, sourcePath) => {
    if (!host.isEnabled()) return;
    el.querySelectorAll(`.internal-embed`).forEach((node) => {
      try {
        const src = (node.getAttribute(`src`) ?? ``).split(`#`)[0];
        if (!isSketchnotePage(src)) return;
        const page = host.app.metadataCache.getFirstLinkpathDest(src, sourcePath);
        if (!page) return;
        const alias = parseAlias(node.getAttribute(`alt`) ?? ``);
        const widthAttr = Number(node.getAttribute(`width`));
        const width = alias.width ?? (Number.isFinite(widthAttr) && widthAttr > 0 ? widthAttr : null);
        node.replaceWith(buildEmbedDom(host, { page, caption: alias.caption, width }));
      } catch {
        // The embed stays as Obsidian drew it.
      }
    });
  };
}
