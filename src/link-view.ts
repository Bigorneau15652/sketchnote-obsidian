// Shows what a link points to on top of the presentation (a note, a PDF, a picture, a video, a page of the internet), with a cross to leave; and opens it in the application outside it.
import { App, Component, loadPdfJs, MarkdownRenderer, setIcon, TFile } from "obsidian";
import { t } from "./i18n";
import { Link, parseLink, sameHeading } from "./links";

const fileOf = (app: App, link: Link, source: string): TFile | null => (link.kind === `file` ? app.metadataCache.getFirstLinkpathDest(link.path, source) : null);

// Opens a link in the application: a new tab for a file of the vault, the browser for an address.
export function openLink(app: App, value: string, source: string): void {
  const link = parseLink(value);
  if (!link) return;
  if (link.kind === `url`) {
    window.open(link.url, `_blank`, `noopener`);
    return;
  }
  const anchor = link.page ? `#page=${link.page}` : link.heading ? `#${link.heading}` : ``;
  void app.workspace.openLinkText(`${link.path}${anchor}`, source, `tab`);
}

interface PdfOutline {
  title: string;
  dest: string | unknown[] | null;
  items: PdfOutline[];
}

interface PdfPage {
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
}

interface PdfDocument {
  numPages: number;
  getPage(page: number): Promise<PdfPage>;
  getOutline(): Promise<PdfOutline[] | null>;
  getDestination(name: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
  destroy(): Promise<void>;
}

const readPdf = async (app: App, file: TFile): Promise<PdfDocument> => {
  const pdfjs = (await loadPdfJs()) as { getDocument(source: { data: ArrayBuffer }): { promise: Promise<PdfDocument> } };
  return pdfjs.getDocument({ data: await app.vault.readBinary(file) }).promise;
};

// The titles of the bookmarks of a PDF, in their order.
const titles = (items: PdfOutline[]): PdfOutline[] => items.flatMap((item) => [item, ...titles(item.items)]);

// The chapters that a link to a file can aim at: the titles of a note, the bookmarks of a PDF.
export async function chaptersOf(app: App, file: TFile): Promise<string[]> {
  if (file.extension === `md`) return (app.metadataCache.getFileCache(file)?.headings ?? []).map((h) => h.heading);
  if (file.extension !== `pdf`) return [];
  const pdf = await readPdf(app, file);
  const found = titles((await pdf.getOutline()) ?? []).map((item) => item.title);
  void pdf.destroy();
  return found;
}

async function pageOfChapter(pdf: PdfDocument, chapter: string): Promise<number> {
  const item = titles((await pdf.getOutline()) ?? []).find((o) => sameHeading(o.title, chapter));
  const dest = typeof item?.dest === `string` ? await pdf.getDestination(item.dest) : item?.dest;
  return dest ? (await pdf.getPageIndex(dest[0])) + 1 : 1;
}

// Draws the pages of a PDF one under the other, each one when it comes near the screen, and goes to the page that the link aims at.
async function showPdf(app: App, file: TFile, link: Link, body: HTMLElement, closed: () => boolean): Promise<() => void> {
  const pdf = await readPdf(app, file);
  if (closed()) {
    void pdf.destroy();
    return () => undefined;
  }
  const first = await pdf.getPage(1);
  const size = first.getViewport({ scale: 1 });
  const width = Math.min(1100, Math.max(320, body.clientWidth - 40));
  const pages = Array.from({ length: pdf.numPages }, () => {
    const holder = body.createDiv({ cls: `sketchnote-link-page` });
    holder.style.width = `${width}px`;
    holder.style.height = `${(width * size.height) / size.width}px`;
    return holder;
  });
  const win = body.ownerDocument.defaultView ?? window;
  const observer = new win.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const holder = entry.target as HTMLDivElement;
        if (!entry.isIntersecting || holder.childElementCount > 0) continue;
        const canvas = holder.createEl(`canvas`);
        void pdf.getPage(pages.indexOf(holder) + 1).then((page) => {
          const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * 2 });
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          holder.style.height = `${(width * viewport.height) / viewport.width}px`;
          const context = canvas.getContext(`2d`);
          if (context) void page.render({ canvasContext: context, viewport }).promise.catch(() => undefined);
        });
      }
    },
    { root: body, rootMargin: `400px` },
  );
  for (const holder of pages) observer.observe(holder);
  const aim = link.kind === `file` && link.page ? link.page : link.kind === `file` && link.heading ? await pageOfChapter(pdf, link.heading) : 1;
  if (aim > 1) pages[Math.min(aim, pages.length) - 1].scrollIntoView();
  return () => {
    observer.disconnect();
    void pdf.destroy();
  };
}

// Puts the view of a link over `root` and returns what closes it.
export function showLink(app: App, root: HTMLElement, value: string, source: string, dismissed: () => void): () => void {
  const link = parseLink(value);
  const panel = root.createDiv({ cls: `sketchnote-link` });
  // A click or a scroll in the view does not drive the presentation.
  for (const type of [`click`, `dblclick`, `pointerdown`]) panel.addEventListener(type, (e) => e.stopPropagation());
  const head = panel.createDiv({ cls: `sketchnote-link-head` });
  head.createSpan({ cls: `sketchnote-link-title`, text: link?.kind === `url` ? link.url : value });
  const button = (icon: string, label: string, run: () => void): void => {
    const b = head.createEl(`button`, { cls: `sketchnote-presenter-button`, attr: { "aria-label": label, title: label } });
    setIcon(b, icon);
    b.addEventListener(`click`, run);
  };
  const body = panel.createDiv({ cls: `sketchnote-link-body` });
  const component = new Component();
  component.load();
  let free = (): void => undefined;
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    free();
    component.unload();
    panel.remove();
    dismissed();
  };
  if (link?.kind === `url`) button(`external-link`, t(`Ouvrir dans le navigateur`), () => openLink(app, value, source));
  button(`x`, t(`Fermer`), close);
  const fail = (): void => void body.createDiv({ cls: `sketchnote-link-info`, text: t(`Ce lien n'a pas pu être ouvert.`) });
  const file = link ? fileOf(app, link, source) : null;
  if (link?.kind === `url`) {
    body.addClass(`is-frame`);
    body.createEl(`iframe`, { attr: { src: link.url, sandbox: `allow-scripts allow-same-origin allow-forms allow-popups`, referrerpolicy: `no-referrer` } });
  } else if (!link || !file) {
    fail();
  } else if (file.extension === `md`) {
    const text = body.createDiv({ cls: `sketchnote-link-note markdown-rendered` });
    // The links of the note would change what is behind the presentation.
    text.addEventListener(`click`, (e) => {
      if ((e.target as Element).closest(`a.internal-link`)) e.preventDefault();
    });
    void app.vault
      .cachedRead(file)
      .then((content) => MarkdownRenderer.render(app, content, text, file.path, component))
      .then(() => {
        const heading = link.heading;
        if (heading) Array.from(text.querySelectorAll(`h1, h2, h3, h4, h5, h6`)).find((h) => sameHeading(h.getAttribute(`data-heading`) ?? h.textContent ?? ``, heading))?.scrollIntoView();
      })
      .catch(fail);
  } else if (file.extension === `pdf`) {
    void showPdf(app, file, link, body, () => closed).then((done) => {
      if (closed) done();
      else free = done;
    }, fail);
  } else if ([`png`, `jpg`, `jpeg`, `gif`, `webp`, `svg`, `bmp`, `avif`].includes(file.extension)) {
    body.createEl(`img`, { attr: { src: app.vault.getResourcePath(file), alt: file.name } });
  } else if ([`mp4`, `webm`, `ogv`, `mov`, `mp3`, `wav`, `m4a`, `ogg`].includes(file.extension)) {
    body.createEl(`video`, { attr: { src: app.vault.getResourcePath(file), controls: `` } });
  } else {
    body.createDiv({ cls: `sketchnote-link-info`, text: t(`Ce fichier s'ouvre dans son logiciel.`) });
    openLink(app, value, source);
  }
  return close;
}
