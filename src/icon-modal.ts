// The window where a pictogram of the user is chosen: a button that imports a bank of pictograms, a search bar, the packs and the order. A click on a pictogram picks it.
import { App, Modal } from "obsidian";
import { t } from "./i18n";
import type { IconData, IconWarning } from "./icon-svg";
import type { IconSource } from "./icon-store";
import { IconEntry, IconSort, listIcons, packLabel } from "./icon-themes";
import type { ImportReport } from "./font-import";
import { svgEl } from "./svg";

// How many icons are drawn at first, and added by each click on the button that shows more.
const PAGE = 90;

// Returns the sentence that tells the user what was left out of a drawing.
export function warningText(warnings: IconWarning[]): string {
  const names: Record<IconWarning, string> = {
    transform: t(`transformations`),
    gradient: t(`dégradés`),
    text: t(`textes`),
    image: t(`images`),
    style: t(`feuilles de style`),
    use: t(`éléments répétés ou liés`),
    filter: t(`filtres`),
    clip: t(`masques et découpes`),
    unknown: t(`formes inconnues`),
  };
  return t(`Une partie du dessin n'a pas pu être reprise : {0}. Seules les formes en une seule couleur sont gardées.`, warnings.map((w) => names[w]).join(`, `));
}

// Draws the preview of a drawing of the user in a small picture, in the colour of the text.
function previewOf(parent: HTMLElement, data: IconData): void {
  const [x, y, w, h] = data.vb;
  const svg = svgEl(`svg`, { viewBox: `${x} ${y} ${w} ${h}`, class: `sketchnote-icon-preview`, preserveAspectRatio: `xMidYMid meet` }, parent);
  const line = Math.max(w, h) / 14;
  for (const shape of data.shapes) {
    svgEl(`path`, { d: shape.d, fill: shape.fill ? `currentColor` : `none`, stroke: shape.stroke ? `currentColor` : `none`, "stroke-width": line, "stroke-linecap": `round`, "stroke-linejoin": `round` }, svg);
  }
}

export class IconModal extends Modal {
  private pack: string | null = null;
  // The order is remembered while the application runs.
  private static sort: IconSort = `name`;
  private query = ``;
  private shown = PAGE;
  private grid!: HTMLElement;
  private info!: HTMLElement;
  private more!: HTMLElement;
  private packs!: HTMLElement;
  private orders!: HTMLElement;
  private report!: HTMLElement;
  private timer: number | null = null;
  private entries: IconEntry[] = [];

  // Creates the window with the pictograms that it offers and the function to call with the one that is picked and its drawing.
  constructor(app: App, private source: IconSource, private onPick: (entry: IconEntry, data: IconData) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t(`Mes pictos`));
    this.modalEl.addClass(`sketchnote-icons`);
    this.entries = this.source.entries();
    const { contentEl } = this;
    contentEl.empty();
    this.drawImport(contentEl);
    const search = contentEl.createEl(`input`, { cls: `sketchnote-icons-search`, type: `search` });
    search.placeholder = t(`Chercher : maison, flamme, flèche, bâtiment…`);
    search.setAttribute(`aria-label`, t(`Chercher un picto`));
    search.addEventListener(`input`, () => {
      this.query = search.value;
      // The list is drawn again a moment after the last key, so that typing stays smooth.
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.draw(true), 120);
    });
    this.orders = contentEl.createDiv({ cls: `sketchnote-icons-themes sketchnote-icons-sources` });
    this.packs = contentEl.createDiv({ cls: `sketchnote-icons-themes` });
    this.info = contentEl.createDiv({ cls: `sketchnote-icons-info` });
    this.grid = contentEl.createDiv({ cls: `sketchnote-icons-grid` });
    this.more = contentEl.createEl(`button`, { cls: `sketchnote-icons-more`, text: t(`Afficher plus de pictos`) });
    this.more.addEventListener(`click`, () => {
      this.shown += PAGE;
      this.draw(false);
    });
    this.drawOrders();
    this.drawPacks();
    this.draw(true);
    window.setTimeout(() => search.focus(), 30);
  }

  onClose(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.contentEl.empty();
  }

  // The button and the frame that import SVG files and ZIP archives.
  private drawImport(parent: HTMLElement): void {
    const drop = parent.createDiv({ cls: `sketchnote-addfont-drop` });
    drop.createSpan({ text: t(`Glissez ici des fichiers .svg ou .zip`) });
    const choose = drop.createEl(`button`, { cls: `mod-cta sketchnote-addfont-choose`, text: t(`Importer des pictos`) });
    const input = drop.createEl(`input`, { type: `file`, attr: { multiple: `true`, accept: `.svg,.zip`, hidden: `true` } });
    choose.addEventListener(`click`, () => input.click());
    input.addEventListener(`change`, () => void this.take(Array.from(input.files ?? [])));
    drop.addEventListener(`dragover`, (e) => {
      e.preventDefault();
      drop.addClass(`is-over`);
    });
    drop.addEventListener(`dragleave`, () => drop.removeClass(`is-over`));
    drop.addEventListener(`drop`, (e) => {
      e.preventDefault();
      drop.removeClass(`is-over`);
      void this.take(Array.from(e.dataTransfer?.files ?? []));
    });
    this.report = parent.createDiv({ cls: `sketchnote-icons-info` });
  }

  // Imports the chosen files, says what was done and shows the new pictograms.
  private async take(files: File[]): Promise<void> {
    if (files.length === 0) return;
    this.report.setText(t(`Import en cours…`));
    let done: ImportReport;
    try {
      done = await this.source.importFiles(files);
    } catch {
      this.report.setText(t(`L'import a échoué.`));
      return;
    }
    const parts = [t(`{0} fichiers ajoutés, {1} déjà présents.`, String(done.added.length), String(done.unchanged.length))];
    if (done.failed.length > 0) parts.push(t(`{0} fichiers refusés (trop volumineux ou illisibles).`, String(done.failed.length)));
    if (done.skipped.length > 0) parts.push(t(`Aucun SVG dans : {0}`, done.skipped.slice(0, 3).join(`, `)));
    this.report.setText(parts.join(` `));
    this.entries = this.source.entries();
    this.drawPacks();
    this.draw(true);
  }

  // The buttons of the order: by name, or pack by pack.
  private drawOrders(): void {
    this.orders.empty();
    const list: { id: IconSort; name: string }[] = [
      { id: `name`, name: t(`Trier par nom`) },
      { id: `pack`, name: t(`Trier par paquet`) },
    ];
    for (const item of list) {
      const button = this.orders.createEl(`button`, { cls: `sketchnote-icons-theme`, text: item.name });
      if (item.id === IconModal.sort) button.addClass(`is-active`);
      button.addEventListener(`click`, () => {
        IconModal.sort = item.id;
        this.drawOrders();
        this.draw(true);
      });
    }
  }

  // The buttons of the packs.
  private drawPacks(): void {
    this.packs.empty();
    const names = [...new Set(this.entries.map((e) => e.pack))].sort((a, b) => a.localeCompare(b));
    if (this.pack !== null && !names.includes(this.pack)) this.pack = null;
    if (names.length < 2) return;
    for (const id of [null, ...names]) {
      const button = this.packs.createEl(`button`, { cls: `sketchnote-icons-theme`, text: id === null ? t(`Toutes`) : packLabel(id) });
      if (id === this.pack) button.addClass(`is-active`);
      button.addEventListener(`click`, () => {
        this.pack = id;
        this.drawPacks();
        this.draw(true);
      });
    }
  }

  // Draws the pictograms that match the pack and the search.
  private draw(reset: boolean): void {
    if (reset) this.shown = PAGE;
    const { shown, total } = listIcons(this.entries, this.pack, this.query, this.shown, IconModal.sort);
    this.grid.empty();
    for (const entry of shown) {
      const cell = this.grid.createEl(`button`, { cls: `sketchnote-icons-cell` });
      cell.setAttribute(`aria-label`, `${entry.label} (${packLabel(entry.pack)})`);
      const holder = cell.createDiv({ cls: `sketchnote-icons-holder` });
      const data = this.source.dataOf(entry);
      if (data) previewOf(holder, data);
      cell.createSpan({ cls: `sketchnote-icons-label`, text: entry.label });
      cell.addEventListener(`click`, () => this.pick(entry));
    }
    this.more.toggleClass(`sketchnote-hidden`, shown.length >= total);
    const bad = this.source.problems.length;
    const empty = this.entries.length === 0 ? t(`Aucun picto pour le moment : importez des fichiers SVG ou une archive ZIP. Ils sont rangés dans le dossier {0}.`, this.source.folder()) : t(`Aucun picto ne correspond.`);
    const parts = [total === 0 ? empty : t(`{0} pictos`, String(total))];
    if (bad > 0) parts.push(t(`{0} fichiers SVG du dossier {1} n'ont pas pu être utilisés : {2}`, String(bad), this.source.folder(), this.source.problems.slice(0, 3).join(` ; `) + (bad > 3 ? ` …` : ``)));
    this.info.setText(parts.join(` · `));
  }

  // Picks a pictogram: its drawing is given to the caller, and the window closes.
  private pick(entry: IconEntry): void {
    const data = this.source.dataOf(entry);
    if (!data) {
      this.info.setText(t(`Ce picto ne peut pas être lu.`));
      return;
    }
    this.close();
    this.onPick(entry, data);
  }
}
