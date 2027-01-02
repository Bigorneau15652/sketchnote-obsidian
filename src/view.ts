// The view that opens a .sketchnote file: the page, its structure and everything drawn on it. It has two modes. In the structure mode the whole page is shown with the dotted places of the
// structure and the menus of the page; a zone is selected, moved, resized and turned as one block. A double click on a zone enters the drawing mode: the view zooms on that zone, the tools
// and the menus of the drawing appear, the rest of the page stays visible but faded, and what is drawn belongs to the zone. Escape or the back button returns to the structure.
// The editing (tools, menus, properties) is in DrawEditor and the engine (zoom, selection, undo...) in CanvasView; this file adds what is specific to a page.
import { openShow, Show } from "./present";
import { showLink } from "./link-view";
import { openPresenter, PresenterControl } from "./presenter";
import { framesFromZones } from "./presentation";
import { FrameEditor } from "./frame-editor";
import type { GeneralEntry } from "./general-menu";
import { Notice, setIcon, TFile, WorkspaceLeaf, Platform } from "obsidian";
import { Tool } from "./canvas-view";
import { backdropOpacity, BACKDROP_MAX_FADE, BackdropSettings, cleanBackdrop, DEFAULT_BACKDROP } from "./backdrop";
import { DrawEditor } from "./draw-editor";
import { applySettings, structureEdited } from "./doc-ops";
import { drawElements } from "./element-render";
import { DrawingElement, SketchElement } from "./elements";
import { createEmptyDoc, PageSettings, parseSketchnote, serializeSketchnote, SketchnoteDoc } from "./file-format";
import type { SketchnoteSettings } from "./settings";
import { Box, hitElement, unionBox, elementBounds } from "./geometry";
import { t } from "./i18n";
import { buildStructure, hasTitleOption, LayoutSettings, sameLayout, Slot, slotIndexAt } from "./layout";
import { ZoneEditor } from "./zone-editor";
import { PageModal } from "./page-modal";
import { BackgroundModal } from "./background-modal";
import { pictureBox } from "./page-picture";
import { elementsBox } from "./export-plan";
import { canvasAround, canvasHolds, homeView } from "./unlimited";
import { slotStyle } from "./page-background";
import { renderPage, RenderedPage } from "./page-render";
import type { ExportServices } from "./export-service";
import { PluginApi } from "./plugin-api";
import type { PanelSection } from "./panel-kinds";
import { CreationTool } from "./tools";
import { svgEl } from "./svg";
import { besideImagePath } from "./beside-image";
import { finishSvg } from "./export-render";
import { expandToZones, framesToInline, inlineDrawing, withoutFrames, withZone, zoneBounds, zoneIsEmpty } from "./zone-content";
import { expandToGroups } from "./groups";

export const VIEW_TYPE = `sketchnote-view`;

// The room kept around a zone when the view zooms on it, as a part of its size.
const ZONE_MARGIN = 0.08;
// The drawing mode of the free part of the page: what is drawn outside the zones (annotations, arrows between zones, a page that has no structure). It belongs to no zone.
const FREE_ZONE = -1;

export class SketchnoteView extends DrawEditor<SketchnoteDoc> {
  private slots: Slot[] = [];
  private showZones = true;
  private addButton: HTMLButtonElement | null = null;
  private wholeButton: HTMLElement | null = null;
  // The number of the zone that is being drawn, or null in the structure mode.
  private drawZone: number | null = null;
  // In the drawing mode: whether the whole page is shown (the fit button) instead of the zone.
  private wholePage = false;
  // The display of the rest of the page while a zone is drawn (shown or not, and how faded), kept while the application runs.
  private static display: BackdropSettings = { ...DEFAULT_BACKDROP, others: true };
  private displayBox: HTMLElement | null = null;
  private migrating = false;
  // The editor of the zones of the free structure (made when the view first shows a page).
  private zoneEditor: ZoneEditor | null = null;
  // The frames of the presentation, and the function that ends the show that is running.
  private frameEditor: FrameEditor | null = null;
  private endShow: (() => void) | null = null;
  // While the picture of a show is made, each element is drawn in a group of its own that bears its id.
  private tagElements = false;

  // Creates the view inside a workspace leaf, with the services of the plugin.
  constructor(leaf: WorkspaceLeaf, api: PluginApi) {
    super(leaf, api, createEmptyDoc());
    this.applyMode();
  }

  // The timer that waits for the end of a series of changes before the picture of the page is written, and the text of the picture that was written last.
  private besideTimer: number | null = null;
  private besideLast = ``;

  // Saves the file, then plans the writing of the picture of the page beside it.
  async save(clear?: boolean): Promise<void> {
    await super.save(clear);
    this.scheduleBesideImage();
  }

  // Writes a picture that is still waiting, then closes the view.
  async onClose(): Promise<void> {
    this.endShow?.();
    if (this.besideTimer !== null) {
      window.clearTimeout(this.besideTimer);
      this.besideTimer = null;
      await this.writeBesideImage();
    }
    await super.onClose();
  }

  // Plans the writing of the picture a moment after the last save, so that a series of changes writes it once.
  private scheduleBesideImage(): void {
    if (!this.api.settings().writeBesideImage || this.file === null) return;
    if (this.besideTimer !== null) window.clearTimeout(this.besideTimer);
    this.besideTimer = window.setTimeout(() => {
      this.besideTimer = null;
      void this.writeBesideImage();
    }, 1500);
  }

  protected cropSurface(): string | null {
    return this.doc.page.background;
  }

  // Writes the picture of the page, framed on what is drawn (SVG, white background, fonts and pictures inside), beside the file, as page.sketchnote.svg. An empty page has no picture, and a
  // picture that has not changed is not written again. Any problem is left aside: the picture is a help for the export and never stops the saving of the page.
  private async writeBesideImage(): Promise<void> {
    try {
      const file = this.file;
      if (!this.api.settings().writeBesideImage || file === null || this.error !== null) return;
      // On a page without limits, or with a picture behind the drawing, the paper is part of the picture (a light line on a slate must stay visible).
      const source = this.buildExport(`all`, this.unlimited || this.doc.page.picture ? `page` : `white`, `#ffffff`, true);
      if (source === null) return;
      const done = await finishSvg(source, 1, this.api.exports);
      if (done.text === this.besideLast) return;
      const bytes = new TextEncoder().encode(done.text);
      const path = besideImagePath(file.path);
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing instanceof TFile) await this.app.vault.modifyBinary(existing, bytes.slice().buffer);
      else if (existing === null) await this.app.vault.createBinary(path, bytes.slice().buffer);
      this.besideLast = done.text;
    } catch {
      // Nothing to do: the next save tries again.
    }
  }

  // Returns the identifier of the view type.
  getViewType(): string {
    return VIEW_TYPE;
  }

  // Returns the title shown in the tab.
  getDisplayText(): string {
    return this.file ? this.file.basename : t(`Nouveau sketchnote`);
  }

  // Returns the icon shown in the tab.
  getIcon(): string {
    return `pencil`;
  }

  protected inkOf(): string {
    return this.doc.page.ink;
  }

  protected paletteOf(): string[] {
    return this.doc.page.palette;
  }

  // Reads the file, then brings into the page the drawings that an earlier version kept in notes of their own.
  setViewData(data: string, clear: boolean): void {
    this.drawZone = null;
    this.wholePage = false;
    super.setViewData(data, clear);
    this.bindZoneEditor();
    this.applyMode();
    void this.inlineFrames();
    // A page that has no picture yet (a page made before the picture was written) gets it a moment after it is opened.
    if (this.file !== null && this.app.vault.getAbstractFileByPath(besideImagePath(this.file.path)) === null) this.scheduleBesideImage();
  }

  // ---------------------------------------------------------------------------------------------------------------- what the engine asks

  protected elementsOf(doc: SketchnoteDoc): SketchElement[] {
    return doc.elements;
  }

  // In the drawing mode every new element belongs to the zone that is being drawn.
  protected withElements(doc: SketchnoteDoc, elements: SketchElement[]): SketchnoteDoc {
    const zone = this.drawZone;
    if (zone === null || zone === FREE_ZONE) return { ...doc, elements };
    const known = new Set(doc.elements.map((e) => e.id));
    return { ...doc, elements: elements.map((e) => (!known.has(e.id) && e.slot === undefined && e.group !== `structure` && e.type !== `drawing` ? withZone(e, zone) : e)) };
  }

  protected parseDoc(data: string): { ok: true; doc: SketchnoteDoc } | { ok: false; error: string } {
    return parseSketchnote(data);
  }

  protected serializeDoc(doc: SketchnoteDoc): string {
    return serializeSketchnote(doc);
  }

  protected emptyDoc(): SketchnoteDoc {
    return createEmptyDoc();
  }

  // The canvas of a page without limits: it holds what is drawn with a wide free margin, and only grows while the page is open.
  private canvas: Box | null = null;
  private canvasFor = ``;

  private get unlimited(): boolean {
    return this.doc.page.unlimited === true;
  }

  protected surfaceSize(): { w: number; h: number } {
    if (!this.unlimited) return { w: this.doc.page.width, h: this.doc.page.height };
    const c = this.canvasBox();
    return { w: c.w, h: c.h };
  }

  protected surfaceOrigin(): [number, number] {
    if (!this.unlimited) return [0, 0];
    const c = this.canvasBox();
    return [c.x, c.y];
  }

  private canvasBox(): Box {
    return this.canvas ?? (this.canvas = canvasAround(this.doc.page, this.drawn(), null));
  }

  // What is on the page: the elements and the single picture behind them. Null for nothing.
  private drawn(): Box | null {
    const elements = elementsBox(this.doc.elements, 0);
    const picture = this.pictureArea();
    return elements && picture ? unionBox([elements, picture]) : elements ?? picture;
  }

  protected pictureArea(): Box | null {
    return pictureBox(this.doc.page, this.doc.page.picture);
  }

  protected prepareSurface(): void {
    const key = this.file?.path ?? ``;
    if (!this.unlimited || key !== this.canvasFor) this.canvas = null;
    this.canvasFor = key;
    if (this.unlimited) this.canvas = canvasAround(this.doc.page, this.drawn(), this.canvas);
  }

  protected surfaceTooSmall(): boolean {
    return this.unlimited && !canvasHolds(this.canvasBox(), this.drawn());
  }

  protected snapSurface(): Box[] {
    return this.unlimited ? [] : super.snapSurface();
  }

  // The part of the page that fit shows: the whole page, or while a zone is drawn the zone (and what is drawn around it) with a margin.
  protected fitBox(): Box {
    const page: Box = { x: 0, y: 0, w: this.doc.page.width, h: this.doc.page.height };
    const index = this.drawZone;
    if (this.unlimited) return homeView(this.doc.page, this.drawn());
    if (index === null || index === FREE_ZONE || this.wholePage) return page;
    const slot = this.slots[index];
    const parts: Box[] = [];
    if (slot) parts.push({ x: slot.x, y: slot.y, w: slot.width, h: slot.height });
    const drawn = zoneBounds(this.doc.elements, index);
    if (drawn) parts.push(drawn);
    const box = unionBox(parts);
    if (!box) return page;
    const mx = box.w * ZONE_MARGIN;
    const my = box.h * ZONE_MARGIN;
    return { x: box.x - mx, y: box.y - my, w: box.w + 2 * mx, h: box.h + 2 * my };
  }

  // Makes the editor of the zones and binds it to the page, once.
  private bindZoneEditor(): void {
    if (this.zoneEditor || !this.scroller) return;
    this.frameEditor = new FrameEditor({
      scroller: () => this.scroller,
      doc: () => this.doc,
      zoom: () => this.zoom,
      point: (e) => this.pagePoint(e),
      active: () => this.drawZone === null && this.error === null,
      panning: () => this.spaceDown || this.tool === `hand`,
      preview: (doc) => {
        this.doc = doc;
      },
      commit: (base, next) => {
        this.doc = base;
        this.commit(next);
      },
      redrawUi: () => this.renderUi(),
      zoneFrames: (ratio) => {
        const page = this.exportBoxAll() ?? { x: 0, y: 0, w: this.doc.page.width, h: this.doc.page.height };
        const layout = this.doc.layout;
        const titled = layout !== null && (layout.type === `radial` || layout.type === `popcorn` || (hasTitleOption(layout.type) && layout.title));
        // A frame holds its zone and what is drawn in it, even when the drawing goes beyond.
        const zones = this.slots.map((s, i) => {
          const slot = { x: s.x, y: s.y, w: s.width, h: s.height };
          const drawn = zoneBounds(this.doc.elements, i);
          return drawn ? unionBox([slot, drawn]) ?? slot : slot;
        }).slice(titled ? 1 : 0);
        return framesFromZones(page, zones, ratio);
      },
      present: (from) => this.present(from),
      presentWithNotes: () => this.presentWithNotes(),
      playSlide: (slide) => this.present(0, slide),
    });
    this.frameEditor.attach(this.scroller, this.contentEl);
    this.zoneEditor = new ZoneEditor({
      scroller: () => this.scroller,
      doc: () => this.doc,
      zoom: () => this.zoom,
      point: (e) => this.pagePoint(e),
      active: () => this.drawZone === null && this.doc.layout !== null && this.doc.layout.type === `free` && this.tool === `select` && this.error === null,
      preview: (doc) => {
        this.doc = doc;
        this.renderContent();
      },
      commit: (base, next) => {
        this.doc = base;
        this.commit(next, true);
      },
      redrawUi: () => this.renderUi(),
      enterZone: (index) => this.enterZone(index),
      hitsFreeElement: (p) => this.doc.elements.some((e) => e.slot === undefined && e.group !== `structure` && e.type !== `drawing` && hitElement(e, p, 4 / this.zoom)),
      clearElementSelection: () => {
        this.selected.clear();
        this.updateBar();
      },
      changed: () => this.onSelectionChanged(),
    });
    this.zoneEditor.attach(this.scroller, this.contentEl);
    // The buttons were drawn before the editor existed: they are drawn again.
    this.onSelectionChanged();
  }

  // The editor overlay of the page, then the outline and the handles of the zone that is selected.
  protected renderUi(): void {
    super.renderUi();
    this.zoneEditor?.draw(this.ui);
    this.frameEditor?.draw(this.ui);
  }

  protected keysElsewhere(): boolean {
    return this.endShow !== null;
  }

  // What a presentation needs to show the links of the drawings.
  private linkShow(): Pick<Show, `links` | `linkAt` | `openLink`> {
    const linked = this.doc.elements.filter((e) => e.link);
    return {
      links: new Map(linked.map((e) => [e.id, e.link!])),
      linkAt: (x, y, hidden) => {
        const hit = [...linked].reverse().find((e) => {
          const b = elementBounds(e);
          return !hidden.includes(e.id) && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
        });
        return hit?.link ?? null;
      },
      openLink: (root, link, dismissed) => showLink(this.app, root, link, this.file?.path ?? ``, dismissed),
    };
  }

  // Shows the presentation of the page on the whole screen, from a frame. Public: the command of the palette calls it.
  present(from = 0, preview: number | null = null): void {
    const all = this.doc.frames ?? [];
    const frames = preview === null ? all : all.slice(preview, preview + 1);
    this.tagElements = true;
    const source = this.buildExport(`all`, `page`);
    this.tagElements = false;
    if (frames.length === 0 || !source) {
      new Notice(t(`Ajoutez au moins une diapo et un dessin pour présenter.`));
      return;
    }
    this.endShow?.();
    const show = openShow(this.contentEl.ownerDocument, {
      svg: source.svg,
      page: source.box,
      frames,
      boxAt: (x, y, hidden) => {
        const hit = [...this.doc.elements].reverse().find((e) => e.group !== `structure` && !hidden.includes(e.id) && hitElement(e, [x, y], 4));
        return hit ? elementBounds(hit) : null;
      },
      background: this.doc.page.background,
      ...this.linkShow(),
      overview: preview === null ? { transition: this.doc.transition, between: this.doc.overviewBetween === true, first: this.doc.overviewFirst === true, last: this.doc.overviewLast === true } : {},
      preview: preview === null ? undefined : this.contentEl,
      saveNote: (slide, text) => this.saveNote(frames, slide, text),
      globalNotes: [this.doc.introNotes ?? ``, this.doc.outroNotes ?? ``],
      closed: () => {
        this.endShow = null;
        this.contentEl.focus({ preventScroll: true });
      },
    }, from);
    this.endShow = () => show.close();
  }

  // Keeps the notes written during the presentation: those of a slide, then of the introduction and of the conclusion.
  private saveNote(shown: { id: string }[], slide: number, text: string): void {
    if (slide >= shown.length) {
      const key = slide === shown.length ? `introNotes` : `outroNotes`;
      const doc = { ...this.doc };
      if (text === ``) delete doc[key];
      else doc[key] = text;
      this.commit(doc);
      return;
    }
    const frames = (this.doc.frames ?? []).map((f) => {
      if (f.id !== shown[slide]?.id) return f;
      const { notes: _n, ...rest } = f;
      void _n;
      return text === `` ? rest : { ...rest, notes: text };
    });
    this.commit({ ...this.doc, frames });
  }

  // Shows the presentation in a second window, for the projector, and the screen of the speaker in this one.
  presentWithNotes(): void {
    if (!Platform.isDesktopApp) {
      new Notice(t(`La seconde fenêtre n'existe que sur ordinateur : la présentation s'ouvre sur cet écran.`));
      this.present();
      return;
    }
    const frames = this.doc.frames ?? [];
    const draw = () => {
      this.tagElements = true;
      const source = this.buildExport(`all`, `page`);
      this.tagElements = false;
      return source;
    };
    const mine = frames.length > 0 ? draw() : null;
    const theirs = mine ? draw() : null;
    if (!mine || !theirs) {
      new Notice(t(`Ajoutez au moins une diapo et un dessin pour présenter.`));
      return;
    }
    this.endShow?.();
    const leaf = this.app.workspace.openPopoutLeaf();
    const other = leaf.view.containerEl.ownerDocument;
    this.api.fonts.copyTo(other);
    let speaker: PresenterControl | null = null;
    let ended = false;
    const end = (): void => {
      if (ended) return;
      ended = true;
      this.endShow = null;
      speaker?.close();
      show.close();
      leaf.detach();
      this.contentEl.focus({ preventScroll: true });
    };
    const show = openShow(other, {
      svg: theirs.svg,
      page: theirs.box,
      frames,
      boxAt: () => null,
      background: this.doc.page.background,
      ...this.linkShow(),
      overview: { transition: this.doc.transition, between: this.doc.overviewBetween === true, first: this.doc.overviewFirst === true, last: this.doc.overviewLast === true },
      audience: true,
      changed: () => speaker?.refresh(),
      closed: () => end(),
    });
    speaker = openPresenter(this.contentEl.ownerDocument, {
      svg: mine.svg,
      page: mine.box,
      show,
      notes: [...frames.map((f) => f.notes ?? ``), this.doc.introNotes ?? ``, this.doc.outroNotes ?? ``],
      saveNote: (slide, text) => this.saveNote(frames, slide, text),
      titles: frames.map((f) => f.title ?? ``),
      background: this.doc.page.background,
      closed: () => end(),
    });
    this.endShow = end;
    // The speaker closed the window of the audience by hand.
    other.defaultView?.addEventListener(`pagehide`, () => end());
  }

  // Draws the page, and keeps the slots of its structure (the dotted zones) for the overlay, the magnetism and the double click.
  protected renderSurface(zoom: number): RenderedPage {
    this.slots = this.doc.layout ? buildStructure(this.doc.layout, this.doc.page).slots : [];
    return this.unlimited ? renderPage(this.doc.page, zoom, this.canvasBox()) : renderPage(this.doc.page, zoom);
  }

  // Draws the elements of the page. In the structure mode: everything, and the dotted outline of the empty zones unless the eye hid them. While a zone is drawn: the rest of the page,
  // faded and out of reach, then the dotted outline of the zone and what is drawn in it.
  protected drawContent(group: SVGElement): void {
    const options = { lookup: (path: string) => this.api.drawings.lookup(path), showZones: false, background: this.doc.page.background, ink: this.doc.page.ink };
    const elements = this.visibleElements();
    const index = this.drawZone;
    if (index === null) {
      drawElements(elements, group, options);
      if (this.showZones) this.drawEmptyZones(group, elements);
      return;
    }
    const mine = (e: SketchElement): boolean => (index === FREE_ZONE ? e.slot === undefined : e.slot === index) && e.group !== `structure` && e.type !== `drawing`;
    const shown = SketchnoteView.display;
    if (shown.others) {
      const layer = svgEl(`g`, { class: `sketchnote-faded`, opacity: backdropOpacity(shown.fade), "pointer-events": `none` }, group);
      drawElements(elements.filter((e) => !mine(e)), layer, options);
      this.drawEmptyZones(layer, elements, index);
    }
    if (index !== FREE_ZONE) this.drawZoneOutline(group, index);
    drawElements(elements.filter(mine), group, options);
  }

  // Draws the dotted outline of the zones that have nothing in them (except the one that is excluded).
  private drawEmptyZones(parent: Element, elements: SketchElement[], except: number | null = null): void {
    this.slots.forEach((slot, i) => {
      if (i === except || !zoneIsEmpty(elements, i) || elements.some((e) => e.type === `drawing` && e.slot === i)) return;
      this.outline(parent, slot, true);
    });
  }

  // Draws the dotted outline of the zone that is being drawn: a guide, with no fill.
  private drawZoneOutline(parent: Element, index: number): void {
    const slot = this.slots[index];
    if (slot) this.outline(parent, slot, false);
  }

  private outline(parent: Element, slot: Slot, filled: boolean): void {
    const style = slotStyle(this.doc.page.background);
    const look = { class: `sketchnote-frame-empty`, fill: filled ? style.color : `none`, "fill-opacity": style.fillOpacity, stroke: style.color, "stroke-opacity": style.strokeOpacity, "stroke-width": 1.5, "stroke-dasharray": `8 6`, "pointer-events": `none` };
    if (slot.shape === `ellipse`) svgEl(`ellipse`, { cx: slot.x + slot.width / 2, cy: slot.y + slot.height / 2, rx: slot.width / 2, ry: slot.height / 2, ...look }, parent);
    else svgEl(`rect`, { x: slot.x, y: slot.y, width: slot.width, height: slot.height, rx: 6, ...look }, parent);
  }

  protected exportBoxAll(): Box | null {
    const picture = this.pictureArea();
    if (this.doc.elements.length === 0 && !picture) return null;
    if (!this.unlimited) return { x: 0, y: 0, w: this.doc.page.width, h: this.doc.page.height };
    const elements = elementsBox(this.doc.elements);
    return elements && picture ? unionBox([elements, picture]) : elements ?? picture;
  }

  protected alwaysFramed(): boolean {
    return this.unlimited;
  }

  // The zones are not drawn in an export.
  protected drawExport(list: SketchElement[], group: SVGElement): void {
    const options = { lookup: (path: string) => this.api.drawings.lookup(path), showZones: false, background: this.doc.page.background, ink: this.doc.page.ink };
    if (!this.tagElements) drawElements(list, group, options);
    else for (const el of list) drawElements([el], svgEl(`g`, { "data-element": el.id }, group), options);
  }

  protected exportPartName(): string {
    return t(`Page`);
  }

  protected markSettings(): SketchnoteSettings {
    return this.api.settings();
  }

  protected markPage(): PageSettings {
    return this.doc.page;
  }

  protected exportServices(): ExportServices {
    return this.api.exports;
  }

  // A number sits in the top left corner of its zone (in the top middle of a round one).
  protected numberSpots(size: number): { at: [number, number]; slot: number }[] {
    const pad = size / 2 + 6;
    const spots = this.slots.map((s, slot): { at: [number, number]; slot: number } => ({ at: [s.shape === `ellipse` ? s.x + s.width / 2 : s.x + pad, s.y + pad], slot }));
    // The zone of the title (the top one, or the centre of a radial or popcorn structure) is not a drawing: it takes no number.
    const layout = this.doc.layout;
    const titled = layout !== null && (layout.type === `radial` || layout.type === `popcorn` || (hasTitleOption(layout.type) && layout.title));
    return titled ? spots.slice(1) : spots;
  }

  protected extraSnapTargets(): Box[] {
    return this.slots.map((s) => ({ x: s.x, y: s.y, w: s.width, h: s.height }));
  }

  // ---------------------------------------------------------------------------------------------------------------- the two modes

  // In the structure mode only the tools that select and move exist; the tools that draw come with the drawing mode.
  protected creationTools(): CreationTool[] {
    return this.drawZone === null ? [] : super.creationTools();
  }

  protected toolKeys(): Record<string, Tool> {
    if (this.drawZone !== null) return super.toolKeys();
    const all = super.toolKeys();
    return Object.fromEntries(Object.entries(all).filter(([, tool]) => tool === `select` || tool === `hand`));
  }

  // The functions of the drawer (windows, display) belong to the drawing mode.
  protected functionsAvailable(): boolean {
    return this.drawZone !== null;
  }

  // In the structure mode the menu has settings only when lines or arrows of the structure alone are selected: the settings of a line (heads, thickness, colour, regularity...). The
  // actions on the selection are in the bottom bar.
  protected sectionAllowed(_name: PanelSection): boolean {
    if (this.drawZone !== null) return true;
    const picked = this.selectedElements();
    return picked.length > 0 && picked.every((e) => e.group === `structure` && (e.type === `line` || e.type === `arrow`));
  }

  // While a zone is drawn only what belongs to it can be touched: the rest of the page is out of reach.
  protected isSelectable(el: SketchElement): boolean {
    const index = this.drawZone;
    if (index === null) return true;
    return (index === FREE_ZONE ? el.slot === undefined : el.slot === index) && el.group !== `structure` && el.type !== `drawing`;
  }

  // A click on a drawing of a zone selects the whole zone, in the structure mode.
  protected expandSelection(ids: Set<string>, doc: SketchnoteDoc = this.doc): Set<string> {
    const grouped = expandToGroups(doc.elements, ids, this.editingGroup);
    return this.drawZone === null ? expandToZones(doc.elements, grouped) : grouped;
  }

  // The classes that show or hide the parts of the interface that belong to a mode.
  private applyMode(): void {
    this.contentEl.toggleClass(`sketchnote-mode-draw`, this.drawZone !== null);
    this.contentEl.toggleClass(`sketchnote-mode-structure`, this.drawZone === null);
  }

  // Enters the drawing mode on a zone: the view zooms on it and the tools appear.
  private enterZone(index: number): void {
    if (this.error !== null || index >= this.slots.length || index < FREE_ZONE) return;
    this.drawZone = index;
    this.wholePage = false;
    this.selected.clear();
    this.editingGroup = null;
    this.activeFn = `select`;
    this.tool = `select`;
    this.applyMode();
    this.renderRail();
    this.renderContent();
    this.fitView();
    this.renderUi();
    this.lastPanel = ``;
    this.updateBar();
    this.contentEl.focus({ preventScroll: true });
  }

  // Leaves the drawing mode: the whole page is shown again.
  private leaveZone(): void {
    if (this.drawZone === null) return;
    this.cancelGesture();
    this.drawZone = null;
    this.wholePage = false;
    this.selected.clear();
    this.editingGroup = null;
    this.tool = `select`;
    this.applyMode();
    this.renderContent();
    this.fitView();
    this.renderUi();
    this.updateBar();
    this.contentEl.focus({ preventScroll: true });
  }

  // Shows the whole page, or the zone again.
  private toggleWhole(): void {
    this.wholePage = !this.wholePage;
    this.fitView();
    this.updateBar();
  }

  // A double click on a drawing of a zone enters the drawing mode of that zone, even when the drawing is grouped; any other element does what it does in the editor (a text is
  // written, a line gets its text).
  protected activateFirst(el: SketchElement): boolean {
    if (this.drawZone !== null || el.slot === undefined || el.type === `drawing`) return false;
    this.enterZone(el.slot);
    return true;
  }

  // On the page (outside a drawing mode) the menu of the right click also offers to draw in the zone of the selected element; in a drawing mode it is the one of the editor.
  protected contextExtras(): { id: string; title: string; icon: string; run: () => void }[] {
    if (this.drawZone !== null) return super.contextExtras();
    const picked = this.selectedElements();
    const slot = picked.length === 1 ? picked[0].slot : undefined;
    const link = picked.length > 0 && picked.every((e) => e.type !== `text`) ? [{ id: `link`, title: t(`Lien`), icon: `link`, run: () => this.editLink() }] : [];
    return slot === undefined ? link : [...link, { id: `zone`, title: t(`Dessiner dans cette zone`), icon: `pencil`, run: () => this.enterZone(slot) }];
  }

  // A double click on a dotted zone that has nothing in it enters the drawing mode of that zone; anywhere else on the page it enters the drawing mode of the free part of the page.
  protected onBlankDoubleClick(p: [number, number]): void {
    if (this.drawZone !== null) return;
    const index = slotIndexAt(this.slots, p);
    this.enterZone(index >= 0 ? index : FREE_ZONE);
  }

  // ---------------------------------------------------------------------------------------------------------------- bar and menu

  protected selectToolsInBar(): boolean {
    return false;
  }

  // The bottom bar at the start: in the structure mode the settings of the page, the add zone button, the eye that shows or hides the zones, the zen mode, the tools that select and move
  // and the export; in the drawing mode the back button and the button that shows the whole page.
  protected buildBarStart(bar: HTMLElement): void {
    this.buildMenuButton(bar);
    const structure = bar.createDiv({ cls: `sketchnote-structure-buttons` });
    // The button that traces a zone of the free structure (hidden for the other structures, whose number of zones is set in the page settings).
    this.addButton = this.button(structure, `sketchnote-zone-trace`, t(`Tracer une zone`), () => this.zoneEditor?.toggleAdding());
    this.toolButton(structure, `select`, `mouse-pointer-2`, t(`Sélectionner`));
    this.toolButton(structure, `hand`, `hand`, t(`Main : déplacer la page`));
    this.button(structure, `list-ordered`, t(`Numéros`), () => this.openNumbers());
    this.button(structure, `presentation`, t(`Présentation`), () => this.frameEditor?.toggle());
    this.button(structure, `wallpaper`, t(`Fond`), () => this.openBackground());
    this.button(structure, `download`, t(`Exporter`), () => this.openExport());
    const draw = bar.createDiv({ cls: `sketchnote-draw-buttons` });
    this.paletteButton = this.button(draw, `palette`, t(`Fenêtre des réglages : l'ouvrir ou la fermer`), () => this.togglePanel());
    this.button(draw, `arrow-left`, t(`Retour à la structure`), () => this.leaveZone());
    this.wholeButton = this.button(draw, `scan`, t(`Voir toute la page`), () => this.toggleWhole());
  }

  protected inDrawingMode(): boolean {
    return this.drawZone !== null;
  }

  // The entries of the general menu that belong to the page.
  protected viewEntry(id: GeneralEntry): { title: string; icon: string; checked?: boolean; run: () => void } | null {
    if (id === `page`) return { title: t(`Réglages de la page`), icon: `file-cog`, run: () => this.openPageSettings() };
    if (id === `background`) return { title: t(`Fond`), icon: `wallpaper`, run: () => this.openBackground() };
    if (id === `zones`) {
      return {
        title: t(`Afficher les zones`), icon: `eye`, checked: this.showZones, run: () => {
          this.showZones = !this.showZones;
          this.renderContent();
          this.updateBar();
        },
      };
    }
    return null;
  }

  // Keeps the add zone button and the button of the whole page in step with the structure and the mode.
  protected onSelectionChanged(): void {
    super.onSelectionChanged();
    const layout = this.doc.layout;
    if (this.addButton) {
      const free = layout !== null && layout.type === `free`;
      this.addButton.style.display = free ? `` : `none`;
      this.addButton.disabled = !(this.zoneEditor?.canAdd() ?? false);
      this.addButton.toggleClass(`is-active`, this.zoneEditor?.adding === true);
    }
    if (this.wholeButton) {
      const label = this.wholePage ? t(`Revenir à la zone`) : t(`Voir toute la page`);
      this.wholeButton.setAttribute(`aria-label`, label);
      this.wholeButton.toggleClass(`is-active`, this.wholePage);
    }
  }

  // The section of the display of the menu: the rest of the page, shown faded behind the zone, with a slider for the fading.
  protected buildDisplaySection(sec: HTMLElement): void {
    this.sectionIcon(sec, `eye`, t(`Affichage`));
    this.displayBox = sec.createDiv({ cls: `sketchdraw-display-box` });
    this.refreshDisplay();
  }

  protected refreshDisplay(): void {
    const box = this.displayBox;
    if (!box) return;
    box.empty();
    const shown = SketchnoteView.display;
    const row = box.createDiv({ cls: `sketchdraw-row` });
    const own = row.createEl(`button`, { cls: `sketchdraw-chip` });
    setIcon(own, `square`);
    own.setAttribute(`aria-label`, t(`Cette zone seule`));
    const others = row.createEl(`button`, { cls: `sketchdraw-chip` });
    setIcon(others, `layers-2`);
    others.setAttribute(`aria-label`, t(`Avec le reste de la page`));
    (shown.others ? others : own).addClass(`is-active`);
    own.addEventListener(`click`, () => {
      SketchnoteView.display = cleanBackdrop({ ...shown, others: false });
      this.renderContent();
      this.refreshDisplay();
    });
    others.addEventListener(`click`, () => {
      SketchnoteView.display = cleanBackdrop({ ...shown, others: true });
      this.renderContent();
      this.refreshDisplay();
    });
    if (!shown.others) return;
    const slider = box.createEl(`input`, { cls: `sketchdraw-range sketchdraw-display-slider`, type: `range` });
    slider.min = `0`;
    slider.max = String(BACKDROP_MAX_FADE);
    slider.step = `5`;
    slider.value = String(shown.fade);
    slider.setAttribute(`aria-label`, t(`Estompage du reste de la page`));
    slider.addEventListener(`input`, () => {
      SketchnoteView.display = cleanBackdrop({ ...SketchnoteView.display, fade: Number(slider.value) });
      this.renderContent();
    });
  }

  // ---------------------------------------------------------------------------------------------------------------- page settings

  // Opens the window of page settings.
  openPageSettings(): void {
    new PageModal(
      this.app,
      this.doc.page,
      this.doc.layout,
      (page, layout) => this.commit(applySettings(this.doc, page, layout), true),
      (page, layout) => this.replacesEditedStructure(page, layout),
      { get: () => this.api.settings().paletteStore, set: (store) => void this.api.updateSettings({ paletteStore: store }) },
    ).open();
  }

  // Opens the window of the background: colour of the paper, kind of paper, wallpaper or picture.
  openBackground(): void {
    new BackgroundModal(this.app, {
      page: () => this.doc.page,
      apply: (page) => this.commit(applySettings(this.doc, page, this.doc.layout), true),
      imagesFolder: () => this.api.settings().imagesFolder,
      drawnArea: () => elementsBox(this.doc.elements),
    }).open();
  }

  // Tells whether new page settings would redraw a structure that the user has edited.
  private replacesEditedStructure(page: PageSettings, layout: LayoutSettings | null): boolean {
    if (!structureEdited(this.doc)) return false;
    return page.width !== this.doc.page.width || page.height !== this.doc.page.height || !sameLayout(this.doc.layout, layout);
  }

  // ---------------------------------------------------------------------------------------------------------------- drawings of earlier versions

  // A page of an earlier version holds frames that show drawings kept in notes of their own. They are brought into the page once, at the place and the scale where the frames showed them,
  // each one in its zone: the page then holds everything, and the notes of the drawings stay in the vault as they were. The empty frames of the zones are dropped (a zone is a slot of
  // the structure). A frame whose note cannot be read is left as it is.
  private async inlineFrames(): Promise<void> {
    if (this.migrating || this.error !== null) return;
    const frames = framesToInline(this.doc.elements);
    const empties = this.doc.elements.some((e) => e.type === `drawing` && e.path === null);
    if (frames.length === 0 && !empties) return;
    this.migrating = true;
    try {
      const added: SketchElement[] = [];
      const done = new Set<string>();
      for (const frame of frames) {
        if (frame.path === null) continue;
        await this.api.drawings.load(frame.path);
        const drawing = this.api.drawings.lookup(frame.path);
        if (!drawing) continue;
        added.push(...inlineDrawing(frame, drawing, [...this.doc.elements, ...added]));
        done.add(frame.id);
      }
      const rest = withoutFrames(this.doc.elements, done);
      if (rest.length === this.doc.elements.length && added.length === 0) return;
      // The change is not an edit of the user: it is written without an entry of the history.
      this.doc = this.withElements(this.doc, [...rest, ...added]);
      this.history.clear();
      this.renderAll();
      this.requestSave();
      if (done.size > 0) new Notice(t(`Les dessins de la page sont maintenant dans la page : les anciennes notes de dessin restent dans le coffre.`));
    } catch (e) {
      new Notice(t(`Impossible d'intégrer les dessins à la page : {0}`, e instanceof Error ? e.message : String(e)));
    } finally {
      this.migrating = false;
    }
  }

  // A copy of a zone, or of a drawing of a zone, is free: it does not join the zone of the original.
  protected async adaptClones(copies: SketchElement[]): Promise<SketchElement[]> {
    return copies.map((e) => withZone(e, undefined));
  }

  // The frames that a page of an earlier version still holds (the note of a drawing could not be read), for the drawings that show the page behind them.
  backdropSource(): { frames: DrawingElement[]; background: string; ink: string } | null {
    const frames = this.doc.elements.filter((e): e is DrawingElement => e.type === `drawing` && e.path !== null);
    return frames.length === 0 ? null : { frames, background: this.doc.page.background, ink: this.doc.page.ink };
  }
}
