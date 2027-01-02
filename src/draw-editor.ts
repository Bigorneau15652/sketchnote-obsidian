import { motifElement } from "./stamps";
// The editor of drawings, shared by the view of a drawing note and by the view of a page: a column of buttons on the right, the menu of the active button (tools and properties of the
// lines and fills), text, pictures and icons. The engine (zoom, selection, undo...) is in CanvasView; what depends on the document is given by the view that extends this class.
import { measureInk } from "./measure";
import type { ShapeLabel } from "./elements";
import { formatFrom } from "./text-format";
import { generalEntries, GeneralEntry } from "./general-menu";
import { HelpModal } from "./help-modal";
import { motifFromElements } from "./motif-svg";
import { ensureFolder as ensureVaultFolder, safeName } from "./font-import";
import { NameModal } from "./name-modal";
import { Menu, Notice, Platform, setIcon, TextFileView, WorkspaceLeaf, TFile, normalizePath } from "obsidian";
import { CanvasView, Tool } from "./canvas-view";
import { ColorChoice, ColorModal } from "./color-modal";
import { ConfirmModal } from "./confirm-modal";
import { ImageModal } from "./image-modal";
import { EmojiModal } from "./emoji-modal";
import { emojiClusters } from "./emoji";
import { emojiFile } from "./emoji-picture";
import { showSystemEmojiPanel } from "./emoji-panel";
import { imageUrl } from "./image-registry";
import { importImages } from "./image-import";
import { IconModal, warningText } from "./icon-modal";
import { iconData } from "./icon-registry";
import { iconToElements, strokeCount } from "./icon-strokes";
import type { IconData } from "./icon-svg";
import type { IconEntry } from "./icon-themes";
import { DrawButtonsModal } from "./draw-buttons-list";
import { MENU_FUNCTIONS, DrawFunction, drawFunctions, DrawFunctionId, functionOfTool, railItems } from "./draw-functions";
import { swatchBackground } from "./swatches";
import { toHex6 } from "./page-background";
import { BORDER_KINDS, BorderKind, CORNER_RADII, effectFields, SHADOW_MAX_BLUR, SHADOW_MAX_DISTANCE } from "./effects";
import { ArrowElement, IconElement, ImageElement, MAX_ROUGHNESS, Head, HEADS, LineElement, Point, SketchElement, TextElement, FILL_STYLES, FillStyle } from "./elements";
import { fontStack } from "./fonts";
import { openTextEditor } from "./text-editor";
import { fitZone, refitText, wrapLines, inkRange, tighten } from "./text-layout";
import { Box, rotatePoint } from "./geometry";
import { brightness } from "./page-background";
import { currentLang, t } from "./i18n";
import { panelKinds, PanelSection, sectionShown } from "./panel-kinds";
import { BRUSH_DEFS, BRUSH_KINDS, BrushKind, BrushParam, brushMake, paramsOf, previewPoints } from "./brushes";
import { penCursor } from "./cursors";
import { allLocked, isLocked } from "./lock";
import { MAX_REGULARITY } from "./tidy";
import { WARP_KINDS, WarpKind } from "./text-warp";
import { PluginApi } from "./plugin-api";
import { FIELD_KINDS } from "./field-values";
import { PanelState, PanelWindow, sliderRow } from "./panel-window";
import { brushName } from "./brush-names";
import { defaultsPatch, ToolMemory, HIGHLIGHTER_START } from "./tool-memory";
import { PanelKind, panelTitle } from "./panel-title";
import { firstFreePath } from "./free-path";
import { LibraryModal, SaveDrawingModal } from "./library-modal";
import { drawingFromSelection, libraryElements, libraryName, libraryPath, PLACE_SHARE, placeDrawing } from "./library-file";
import { serializeSketchdraw, SketchdrawDoc } from "./drawing-file";
import { isSafeColor } from "./color";
import { svgEl } from "./svg";
import { lightAt, lightPointOf } from "./light-pad";
import { applyStyleToIds, brushDefaultsPatch, cleanPatch, defaultStyle, MAX_WIDTH, MIN_WIDTH, StylePatch, styleOf, TEXT_SIZES, ToolStyle, withBack } from "./style";
import { CreationTool, dragBox, textElement, zoneElement, zoneFontSize } from "./tools";
import { isLabeledShape, labelBox, labelColor, LabeledShape, pathMiddle } from "./labels";
import { hitTop } from "./geometry";
import { newId } from "./elements";
import { MIN_ERASE_SIZE } from "./erase-data";
import { effectiveToolKeys, isKeyTool, KEY_TOOLS, keyTable, ToolKeys } from "./tool-keys";
import { commandHotkeyText, functionCommandId } from "./hotkeys";
import { MIN_STAMP_SIZE } from "./stamps";
import type { Motif } from "./stamp-store";
import { DEFAULT_PORTRAIT, DEFAULT_PORTRAIT_LOOK, DEFAULT_PORTRAIT_SIZE, PortraitData, portraitElement, withPortrait } from "./portrait";
import { PortraitWindow } from "./portrait-window";
import { FigureWindow } from "./figure-window";
import { canDeform, DeformableShape, isDeformed, restoreShape, setRounded } from "./deform";
import { changeSolidView, isSolid, isWarped, straightenSolid } from "./solid-edit";
import { fingerprint, isOwnPicture, picturesOf } from "./clipboard-images";
import { outlinesFromLines } from "./join-lines";
import { cleanSolid, DEFAULT_SOLID, DEPTH_SOLIDS, hasPerspectiveSetting, ROUND_SOLIDS, SOLID_CHOICES, SOLID_LIMITS, SolidData, SolidKind, solidElement, solidName, withSolid } from "./solids";
import { DEFAULT_BUILD, DEFAULT_FACE, DEFAULT_FIGURE_SIZE, DEFAULT_LOOK, FigureData, figureElementOf, PoseId, figureOf, withFigure } from "./figure";
import { BUBBLE_FORMS, BubbleForm, FESTOON_FORMS, FestoonForm, ShapeForm } from "./shape-forms";

// The longest side of the picture of an emoji when it is put on a drawing (it can be enlarged afterwards).
const EMOJI_SIDE = 72;

// The widths of line that have a button in the window of the properties (the others are set with the slider).
const WIDTH_CHOICES = [1, 3, 5, 9, 16];

// Returns the name of a distortion of the texts in the language of the user.
function warpName(kind: WarpKind | `none`): string {
  const names: Record<WarpKind | `none`, string> = { none: t(`Sans déformation`), arc: t(`Arc`), wave: t(`Vague`), slant: t(`Inclinaison`), perspective: t(`Perspective`), bulge: t(`Bombé`) };
  return names[kind];
}

// A number that makes the identifiers of the filters of the pictograms different.
let previewCount = 0;

// The settings that the panel offers for the brushes: their name, their help, the range and the step of their slider (in percent, or in degrees for the rotation).
const BRUSH_SLIDERS: { param: BrushParam; field: `flow` | `hardness` | `spacing` | `form` | `brushAngle` | `grain` | `dynamics` | `dot` | `spread`; min: number; max: number; step: number; scale: number }[] = [
  { param: `flow`, field: `flow`, min: 5, max: 100, step: 5, scale: 100 },
  { param: `hardness`, field: `hardness`, min: 0, max: 100, step: 5, scale: 100 },
  { param: `spacing`, field: `spacing`, min: 5, max: 200, step: 5, scale: 100 },
  { param: `form`, field: `form`, min: 10, max: 100, step: 5, scale: 100 },
  { param: `rotation`, field: `brushAngle`, min: 0, max: 180, step: 5, scale: 1 },
  { param: `grain`, field: `grain`, min: 0, max: 100, step: 5, scale: 100 },
  { param: `dynamics`, field: `dynamics`, min: 0, max: 100, step: 5, scale: 100 },
  { param: `dot`, field: `dot`, min: 5, max: 100, step: 5, scale: 100 },
  { param: `spread`, field: `spread`, min: 40, max: 300, step: 10, scale: 100 },
];

// Returns the word written above the slider of a setting of the brushes.
function brushSliderShort(param: BrushParam): string {
  switch (param) {
    case `flow`:
      return t(`Flux`);
    case `hardness`:
      return t(`Dureté`);
    case `spacing`:
      return t(`Espacement`);
    case `form`:
      return t(`Forme`);
    case `rotation`:
      return t(`Rotation`);
    case `grain`:
      return t(`Grain`);
    case `dynamics`:
      return t(`Dynamique`);
    case `dot`:
      return t(`Points`);
    case `spread`:
      return t(`Diffusion`);
  }
}

// Returns the help (the tooltip of the slider) of a setting of the brushes.
function brushSliderLabel(param: BrushParam): string {
  switch (param) {
    case `flow`:
      return t(`Flux : la quantité de peinture sur le pinceau (à 100 % le trait est plein, en dessous du blanc apparaît, de plus en plus vers la fin du trait)`);
    case `hardness`:
      return t(`Dureté : le contour du trait, net quand elle est forte, flou au départ, à l'arrivée et sur les bords quand elle est faible`);
    case `spacing`:
      return t(`Espacement : la distance entre deux touches du pinceau`);
    case `form`:
      return t(`Forme : d'une pointe plate à une pointe ronde`);
    case `rotation`:
      return t(`Rotation de la pointe`);
    case `grain`:
      return t(`Grain : de lisse à granuleux`);
    case `dynamics`:
      return t(`Dynamique : le trait s'amincit quand la souris va vite`);
    case `dot`:
      return t(`Taille des points de la bombe`);
    case `spread`:
      return t(`Diffusion : jusqu'où les points s'éparpillent`);
  }
}

export abstract class DrawEditor<D> extends CanvasView<D> {
  protected readonly api: PluginApi;
  protected lastPanel = ``;
  // The two round swatches of the colours: the border and the fill. Each one shows the colour that applies and opens the window of the colours.
  protected strokePastille: HTMLElement | null = null;
  protected fillPastille: HTMLElement | null = null;
  protected readonly panelButtons: { el: HTMLElement; test: (s: ToolStyle) => boolean }[] = [];
  // The text being written (hidden while the text area is over it) and the function that ends the writing.
  protected editingText: string | null = null;
  // The shape whose text is being written (its text is hidden while the text area is over it).
  protected editingLabel: string | null = null;
  protected finishEditor: (() => void) | null = null;
  protected unsubscribeFonts: (() => void) | null = null;

  // Creates the view inside a workspace leaf, with the services of the plugin.
  constructor(leaf: WorkspaceLeaf, api: PluginApi, empty: D) {
    super(leaf, empty);
    this.api = api;
    // A tool stays chosen after each shape, as the pen does, until Escape or another tool.
    this.toolLocked = true;
    this.style = defaultStyle(`#000000`);
  }

  // Ends a text being written and stops following the list of fonts when the view closes.
  async onClose(): Promise<void> {
    this.finishEditor?.();
    this.unsubscribeFonts?.();
    this.unsubscribeFonts = null;
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = null;
    this.cancelPendingContent();
    this.portraitWindow?.close();
    this.figureWindow?.close();
    this.flyout?.remove();
    this.flyout = null;
    this.shortcutsBox?.remove();
    this.shortcutsBox = null;
    await super.onClose();
  }

  // Reads the file, then takes its ink as the colour of new lines and offers its palette.
  setViewData(data: string, clear: boolean): void {
    super.setViewData(data, clear);
    this.style = defaultStyle(this.inkOf());
    this.lastPanel = ``;
    this.updateBar();
    this.contentEl.focus({ preventScroll: true });
  }

  // Tells whether a section of the menu may show (a view that is in a mode that has no use of some sections, as the page in its structure mode, keeps them out).
  protected sectionAllowed(_name: PanelSection): boolean {
    return true;
  }

  // The ink of the document (the colour of new lines), and its palette of colours.
  protected abstract inkOf(): string;
  protected abstract paletteOf(): string[];
  // The section of the display of the menu and what it needs to be drawn again: a view that has something to show there overrides them.
  protected buildDisplaySection(_sec: HTMLElement): void {
    void _sec;
  }
  protected refreshDisplay(): void {}

  // ---------------------------------------------------------------------------------------------------------------- what the engine asks

  // The elements to draw: all of them, without the text that is being written, and the shape being written in without its text.
  protected visibleElements(): SketchElement[] {
    if (this.editingText === null && this.editingLabel === null) return this.elementsOf(this.doc);
    return this.elementsOf(this.doc)
      .filter((e) => e.id !== this.editingText)
      .map((e) => {
        if (e.id !== this.editingLabel || !(isLabeledShape(e) || e.type === `line` || e.type === `arrow`)) return e;
        const { label: _l, ...rest } = e;
        void _l;
        return rest;
      });
  }


  protected creationTools(): CreationTool[] {
    return [`rect`, `diamond`, `ellipse`, `triangle`, `freeform`, `bubble`, `festoon`, `arrow`, `line`, `pen`, `highlighter`, `point`, `solid`];
  }

  // Runs a function of the drawer: the same as a click on its button.
  runFunction(id: string): boolean {
    if (!this.functionsAvailable()) return false;
    const fn = drawFunctions().find((f) => f.id === id);
    if (!fn) return false;
    this.chooseFunction(fn);
    return true;
  }

  canRunFunction(): boolean {
    return this.functionsAvailable();
  }

  // Tells whether there is a last tool to bring back (a tool that makes something was used, and the tools are available).
  canRunLastTool(): boolean {
    return this.functionsAvailable() && this.lastDrawTool !== null;
  }

  // Brings back the last tool that made something (the one that Escape left): the same as a click on its button.
  runLastTool(): boolean {
    if (!this.canRunLastTool() || this.lastDrawTool === null) return false;
    const id = functionOfTool(this.lastDrawTool);
    return id === null ? false : this.runFunction(id);
  }

  // Tells whether the functions of the drawer can be run now (a view that has a mode without them overrides it).
  protected functionsAvailable(): boolean {
    return true;
  }

  // The keys of the tools for the language of the plugin.
  protected toolKeyList(): ToolKeys {
    return effectiveToolKeys(this.api.settings().toolKeys, currentLang());
  }

  // The keys that choose a tool come from the settings.
  protected toolKeys(): Record<string, Tool> {
    return keyTable(this.toolKeyList());
  }

  // The Text tool: a click on a text edits it, a click elsewhere starts a text there, and a drag draws a text zone (a box that the text wraps to).
  protected writeText(p: Point, zone?: Box): void {
    const hit = hitTop(this.elementsOf(this.doc), p, 6 / this.zoom);
    if (hit && hit.type === `text`) this.editText(hit, p);
    else this.editText(null, p, zone);
  }

  // A double click on a text or on a shape, or Enter on a selected one, writes in it: the text of a text, or the text inside a shape.
  protected onActivate(el: SketchElement): void {
    // The text of a locked element cannot be changed.
    if (isLocked(el)) return;
    if (el.type === `text`) this.editText(el, [el.x, el.y]);
    else if (el.type === `icon` && el.portrait) this.openPortrait(el);
    else if (el.type === `icon` && el.figure) this.openFigure(el);
    else if (isLabeledShape(el)) this.editLabel(el);
    else if (el.type === `line` || el.type === `arrow`) this.editLineLabel(el);
  }

  // The pictures can be pasted from the clipboard of the computer, so the paste is always offered.
  protected canPaste(): boolean {
    return true;
  }

  // What the menu of the right click adds for the selection: write in a text or a shape, edit the points of a free shape, turn a picture into strokes, close lines into a free shape.
  protected contextExtras(): { id: string; title: string; icon: string; run: () => void }[] {
    const picked = this.selectedElements().filter((e) => !isLocked(e));
    const out: { id: string; title: string; icon: string; run: () => void }[] = [];
    const single = picked.length === 1 && this.selected.size === 1 ? picked[0] : undefined;
    if (picked.length > 0 && picked.every((e) => e.type !== `text`)) out.push({ id: `link`, title: t(`Lien`), icon: `link`, run: () => this.editLink() });
    if (single && (single.type === `text` || isLabeledShape(single) || single.type === `line` || single.type === `arrow`)) out.push({ id: `text`, title: t(`Modifier le texte`), icon: `type`, run: () => this.onActivate(single) });
    if (single && single.type === `rect` && single.poly !== undefined && canDeform(single)) {
      out.push({ id: `points`, title: t(`Modifier les points`), icon: `sketchnote-freeshape`, run: () => {
        this.pointEdit = single.id;
        this.renderUi();
      } });
    }
    if (single && single.type === `rect` && single.poly !== undefined && canDeform(single)) {
      out.push({ id: `roundAll`, title: t(`Tout arrondir`), icon: `spline`, run: () => this.roundShapes(true, false) });
      out.push({ id: `angularAll`, title: t(`Tout rendre anguleux`), icon: `square`, run: () => this.roundShapes(false, false) });
      if (this.pointEdit === single.id && this.pointSel.length > 0) {
        out.push({ id: `roundPoints`, title: t(`Arrondir le point`), icon: `circle-dot`, run: () => this.roundShapes(true, true) });
        out.push({ id: `angularPoints`, title: t(`Rendre le point anguleux`), icon: `diamond`, run: () => this.roundShapes(false, true) });
      }
    }
    if (picked.some((e) => e.type === `icon` && !e.portrait && !e.figure && !e.solid)) out.push({ id: `strokes`, title: t(`Transformer en traits`), icon: `pen-line`, run: () => this.strokesFromIcons(() => undefined) });
    if (picked.some((e) => e.type !== `text` && e.type !== `image` && e.type !== `drawing`)) {
      out.push({ id: `asStamp`, title: t(`Enregistrer comme tampon`), icon: `sketchnote-tampon`, run: () => this.saveAsMotif(this.api.settings().stampsFolder) });
      out.push({ id: `asIcon`, title: t(`Enregistrer comme picto`), icon: `shapes`, run: () => this.saveAsMotif(this.api.settings().iconsFolder) });
    }
    if (picked.some((e) => e.type === `line`)) out.push({ id: `outline`, title: t(`Fermer en forme libre`), icon: `sketchnote-freeshape`, run: () => this.closeOutlines() });
    return out;
  }

  // Opens the writing of a text over the surface: a new one at a point (or in a zone that was dragged), or the text of an element, which is hidden while it is written. The writing
  // ends with Escape, Ctrl+Enter or a click elsewhere: the text is then kept, changed or (when empty) removed, as one change that can be undone.
  protected editText(el: TextElement | null, at: Point, dragged?: Box): void {
    if (!this.svg) return;
    this.finishEditor?.();
    const style = this.currentStyle();
    const font = el ? el.font : style.font;
    // The height of a box that was dragged gives the size of the letters: one line fills it.
    const size = el ? el.size : dragged ? zoneFontSize(dragged.h) : style.fontSize;
    const color = el ? el.stroke : style.stroke;
    const align = el ? el.align ?? `left` : style.align;
    // A text zone is written in its own box; any other text starts at the point (the click is in the middle of the first line).
    const zoneBox: Box | undefined = el?.zone === true ? { x: el.x, y: el.y, w: el.width, h: el.height } : dragged;
    const x = zoneBox ? zoneBox.x : el ? el.x : at[0];
    const y = zoneBox ? zoneBox.y : el ? (el.tight ? el.y - inkRange(el, measureInk).top : el.y) : at[1] - (size * 1.25) / 2;
    const box = this.svg.getBoundingClientRect();
    this.editingText = el ? el.id : null;
    this.selected = el ? new Set([el.id]) : new Set();
    this.renderContent();
    this.renderUi();
    const format = el ?? formatFrom(style.bold, style.italic, style.casing);
    this.finishEditor = openTextEditor(this.contentEl.ownerDocument, {
      left: box.left + (x - this.surfaceOrigin()[0]) * this.zoom,
      top: box.top + (y - this.surfaceOrigin()[1]) * this.zoom,
      zoom: this.zoom,
      font: fontStack(font),
      size,
      color,
      align,
      format,
      initial: el ? el.text : ``,
      measure: (line) => this.api.fonts.measure(line, font, size, format),
      zone: zoneBox ? { width: zoneBox.w, height: zoneBox.h, centered: false, autoHeight: true, lineCount: (text) => wrapLines(text, zoneBox.w, (line) => this.api.fonts.measure(line, font, size, format)).length } : undefined,
      onDone: (text) => this.endText(el, [x, y], text, style, dragged),
    });
  }

  // Keeps the result of the writing of a text.
  protected endText(el: TextElement | null, at: Point, text: string, style: ToolStyle, dragged?: Box): void {
    this.finishEditor = null;
    this.editingText = null;
    const clean = text.replace(/\s+$/, ``);
    const measure = this.api.fonts.measure;
    if (el) {
      if (clean === ``) {
        this.selected = new Set();
        this.commitElements(this.elementsOf(this.doc).filter((e) => e.id !== el.id));
      } else {
        // A short text written in a large zone gets a frame close to its letters (also when it is only opened and closed).
        const next = tighten(fitZone(clean === el.text ? el : refitText({ ...el, text: clean }, measure, measureInk), measure), measureInk);
        if (next !== el) this.commitElements(this.elementsOf(this.doc).map((e) => (e.id === el.id ? next : e)));
        else this.renderContent();
      }
    } else if (clean !== ``) {
      const id = newId(this.elementsOf(this.doc));
      const made = tighten(dragged ? fitZone(refitText(zoneElement(dragged, clean, style, id), measure), measure) : textElement(at, clean, style, id, measure), measureInk);
      this.commitElements([...this.elementsOf(this.doc), made]);
      this.selected = new Set([made.id]);
      // A text ends with the Select tool, so that it can be moved right away (the shapes and the pen stay chosen).
      this.tool = `select`;
    } else this.renderContent();
    this.renderUi();
    this.updateBar();
    this.contentEl.focus({ preventScroll: true });
  }

  // Opens the writing of the text inside a shape: the text area covers the part of the shape that holds the text, and the text of the shape is hidden while it is written. It
  // ends like any text; an empty text takes the text away from the shape.
  protected editLabel(shape: LabeledShape): void {
    if (!this.svg) return;
    this.finishEditor?.();
    const base = this.toolStyleFor(`text`);
    const label = shape.label;
    const font = label ? label.font : base.font;
    const size = label ? label.size : base.fontSize;
    const align = label ? label.align ?? `center` : `center`;
    const format = label ?? formatFrom(base.bold, base.italic, base.casing);
    const room = labelBox(shape);
    const origin = this.svg.getBoundingClientRect();
    this.editingLabel = shape.id;
    this.selected = new Set([shape.id]);
    this.renderContent();
    this.renderUi();
    this.finishEditor = openTextEditor(this.contentEl.ownerDocument, {
      left: origin.left + (room.x - this.surfaceOrigin()[0]) * this.zoom,
      top: origin.top + (room.y - this.surfaceOrigin()[1]) * this.zoom,
      zoom: this.zoom,
      font: fontStack(font),
      size,
      color: label || base.textColor === `` ? labelColor(shape, this.inkOf()) : base.textColor,
      align,
      format,
      initial: label ? label.text : ``,
      measure: (line) => this.api.fonts.measure(line, font, size, format),
      zone: { width: room.w, height: room.h, centered: true, lineCount: (text) => wrapLines(text, room.w, (line) => this.api.fonts.measure(line, font, size, format)).length },
      onDone: (text) => this.endLabel(shape.id, text, font, size),
    });
  }

  // Opens the writing of the text in the middle of a line or an arrow: the text area is centred on the middle of the line and takes the colour of the drawing, so that the line
  // seems cut under it. The text of the line is hidden while it is written.
  protected editLineLabel(line: LineElement | ArrowElement): void {
    if (!this.svg) return;
    this.finishEditor?.();
    const base = this.toolStyleFor(`text`);
    const label = line.label;
    const font = label ? label.font : base.font;
    const size = label ? label.size : base.fontSize;
    const align = label ? label.align ?? `center` : `center`;
    const format = label ?? formatFrom(base.bold, base.italic, base.casing);
    const { point } = pathMiddle(line);
    const origin = this.svg.getBoundingClientRect();
    this.editingLabel = line.id;
    this.selected = new Set([line.id]);
    this.renderContent();
    this.renderUi();
    this.finishEditor = openTextEditor(this.contentEl.ownerDocument, {
      left: origin.left + (point[0] - this.surfaceOrigin()[0]) * this.zoom,
      top: origin.top + (point[1] - this.surfaceOrigin()[1]) * this.zoom,
      zoom: this.zoom,
      font: fontStack(font),
      size,
      color: label ? label.color ?? line.stroke : base.textColor || line.stroke,
      align,
      format,
      initial: label ? label.text : ``,
      measure: (l) => this.api.fonts.measure(l, font, size, format),
      around: { background: brightness(this.inkOf()) > 0.5 ? `#2a3631` : `#ffffff` },
      onDone: (text) => this.endLabel(line.id, text, font, size),
    });
  }

  // Keeps the result of the writing of the text inside a shape.
  protected endLabel(id: string, text: string, font: string, size: number): void {
    this.finishEditor = null;
    this.editingLabel = null;
    const clean = text.replace(/\s+$/, ``);
    const current = this.elementsOf(this.doc).find((e) => e.id === id);
    if (current && (isLabeledShape(current) || current.type === `line` || current.type === `arrow`)) {
      const old = current.label;
      if (clean === `` && old) {
        const { label: _l, ...rest } = current;
        void _l;
        this.commitElements(this.elementsOf(this.doc).map((e) => (e.id === id ? (rest as SketchElement) : e)));
      } else if (clean !== `` && (!old || old.text !== clean)) {
        // A text that is written again keeps its look; a new one takes what is chosen for the texts.
        const base = this.toolStyleFor(`text`);
        const label: ShapeLabel = old ? { ...old, text: clean } : { text: clean, font, size, ...formatFrom(base.bold, base.italic, base.casing), ...(base.textColor ? { color: base.textColor } : {}) };
        // A new text on a line takes the chosen ground too.
        const ground = !old && (current.type === `line` || current.type === `arrow`) && base.textBack ? { textBack: base.textBack, textBackOpacity: base.textBackOpacity } : {};
        this.commitElements(this.elementsOf(this.doc).map((e) => (e.id === id ? withBack({ ...current, label } as SketchElement, ground) : e)));
      } else this.renderContent();
    } else this.renderContent();
    this.renderUi();
    this.updateBar();
    this.contentEl.focus({ preventScroll: true });
  }

  // Opens the window of the pictures of the vault (the images folder is created the first time).
  protected async openImages(): Promise<void> {
    try {
      await this.api.drawings.ensureFolder(this.api.settings().imagesFolder);
    } catch {
      // The folder is not available: the pictures of the vault can still be chosen.
    }
    new ImageModal(this.app, () => this.api.settings().imagesFolder, (path) => void this.insertImages([path])).open();
  }

  // Opens the window of the emojis: the ones chosen in the panel of the computer are put on the drawing as pictures.
  protected openEmoji(): void {
    // On a computer the panel of the system works at once: a hidden field that has the focus receives the emoji chosen in it, which becomes a picture. Elsewhere the window is used.
    if (!Platform.isDesktopApp) {
      new EmojiModal(this.app, (text) => void this.insertEmojis(text)).open();
      return;
    }
    const field = this.emojiCapture();
    this.emojiStep = 0;
    field.focus();
    const opened = showSystemEmojiPanel();
    new Notice(opened ? t(`Choisissez un émoji dans le panneau : il arrive sur la page.`) : t(`Appuyez sur Windows et point (Mac : Ctrl + Cmd + espace), puis choisissez un émoji : il arrive sur la page.`), 6000);
  }

  // The number of emojis put since the panel was asked for: each one is a little aside from the one before, so that they do not hide each other.
  private emojiStep = 0;
  private emojiField: HTMLInputElement | null = null;

  // Returns the hidden field that receives the emojis of the panel of the system, made the first time it is needed. Whatever it receives is turned into pictures when it is made of emojis only,
  // and is thrown away otherwise; it is emptied each time, so that it never keeps anything. Escape gives the focus back to the drawing.
  private emojiCapture(): HTMLInputElement {
    if (this.emojiField && this.emojiField.isConnected) return this.emojiField;
    const field = this.contentEl.createEl(`input`, { cls: `sketchnote-emoji-capture`, type: `text` });
    field.setAttribute(`aria-hidden`, `true`);
    field.tabIndex = -1;
    field.autocomplete = `off`;
    // What the field holds is taken a moment after the last change: the panel of Windows can write by a composition (several events, the first ones flagged as composing), so that a check
    // made at each event would miss the emoji. An emoji is put on the drawing as a picture; anything else is thrown away.
    let timer = 0;
    const take = (text: string): void => {
      field.value = ``;
      if (emojiClusters(text) === null) return;
      void this.insertEmojis(text, 28 * (this.emojiStep % 8)).then(() => {
        this.emojiStep += 1;
        // The next emoji of the panel needs the field to keep the focus.
        field.focus();
      });
    };
    const soon = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => take(field.value), 60);
    };
    this.registerDomEvent(field, `input`, soon);
    this.registerDomEvent(field, `compositionend`, soon);
    this.registerDomEvent(field, `change`, soon);
    // An emoji that the system sends as a paste.
    this.registerDomEvent(field, `paste`, (e: ClipboardEvent) => {
      e.preventDefault();
      take(e.clipboardData?.getData(`text/plain`) ?? ``);
    });
    this.registerDomEvent(field, `keydown`, (e: KeyboardEvent) => {
      if (e.key !== `Escape`) return;
      e.preventDefault();
      e.stopPropagation();
      field.blur();
      this.contentEl.focus({ preventScroll: true });
    });
    this.emojiField = field;
    return field;
  }

  // Draws each emoji of a text as a picture (with the emoji font of the computer), keeps it in the images folder and puts it on the drawing, small, in the middle of what is shown.
  // Returns false when the text is not made of emojis only.
  protected async insertEmojis(text: string, shift = 0): Promise<boolean> {
    const clusters = emojiClusters(text);
    if (clusters === null) return false;
    const files: File[] = [];
    for (const cluster of clusters) {
      const file = await emojiFile(cluster);
      if (file) files.push(file);
    }
    if (files.length < clusters.length) new Notice(t(`Un émoji n'a pas pu être dessiné par votre ordinateur.`));
    if (files.length === 0) return true;
    const report = await importImages(this.app, this.api.settings().imagesFolder, files);
    if (report.paths.length > 0) await this.insertImages(report.paths, EMOJI_SIDE, shift);
    return true;
  }

  // Ctrl+V without a paste event: the picture of the clipboard of the system when there is one, otherwise the copied elements.
  protected async pasteWithoutEvent(): Promise<void> {
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find((x) => x.startsWith(`image/`));
        if (type) files.push(new File([await item.getType(type)], `image.png`, { type }));
      }
      if (files.length > 0) {
        await this.pastePictures(files);
        return;
      }
      // Emojis copied as text (the panel of the computer): they become pictures.
      if (await this.insertEmojis(await navigator.clipboard.readText())) return;
    } catch {
      // The clipboard cannot be read (no permission): the copied elements are pasted.
    }
    await this.pasteClipboard();
  }

  // A paste that holds pictures: when the first one is the very picture that the plugin put in the clipboard at its last copy, the copied elements are pasted (they can still be changed);
  // any other picture (a screenshot, a picture from a web page) is added to the drawing as a picture.
  protected async pastePictures(files: File[]): Promise<void> {
    try {
      if (isOwnPicture(await fingerprint(await files[0].arrayBuffer()))) {
        await this.pasteClipboard();
        return;
      }
    } catch {
      // The fingerprint cannot be made: the pictures are added.
    }
    await this.takePictures(files);
  }

  // Copies pictures dropped or pasted into the images folder, then puts them in the drawing.
  protected async takePictures(files: File[]): Promise<void> {
    const report = await importImages(this.app, this.api.settings().imagesFolder, files);
    if (report.paths.length > 0) await this.insertImages(report.paths);
    const bad = report.skipped.length + report.failed.length;
    if (bad > 0) new Notice(t(`Fichiers non utilisables comme images (type inconnu, trop volumineux ou copie impossible) : {0}`, [...report.skipped, ...report.failed].join(`, `)));
  }

  // Returns the size that a picture of the vault has once loaded, or null when it cannot be read within a few seconds.
  protected measurePicture(path: string): Promise<[number, number] | null> {
    const url = imageUrl(path);
    if (url === null) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      const timer = window.setTimeout(() => resolve(null), 4000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? [img.naturalWidth, img.naturalHeight] : null);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
  }

  // Returns the middle of the part of the surface that is seen, in page units.
  protected viewCentre(): Point {
    let cx = 200;
    let cy = 200;
    if (this.scroller && this.svg) {
      const sr = this.scroller.getBoundingClientRect();
      const r = this.svg.getBoundingClientRect();
      cx = (Math.max(sr.left, r.left) + Math.min(sr.right, r.right)) / 2 - r.left;
      cy = (Math.max(sr.top, r.top) + Math.min(sr.bottom, r.bottom)) / 2 - r.top;
      cx = cx / this.zoom + this.surfaceOrigin()[0];
      cy = cy / this.zoom + this.surfaceOrigin()[1];
    }
    return [cx, cy];
  }

  // Puts pictures of the vault in the middle of what is shown, as one change that can be undone: each one keeps its proportions (the longest side is at most 360, or what is asked), has no border
  // and the standard look, and is selected. Several pictures are placed one after the other, a little apart.
  protected async insertImages(paths: string[], longestSide = 360, startShift = 0): Promise<void> {
    if (!this.style) return;
    const made: SketchElement[] = [];
    const [cx, cy] = this.viewCentre();
    for (const path of paths) {
      const size = await this.measurePicture(path);
      const [nw, nh] = size ?? [4, 3];
      const k = Math.min(1, longestSide / Math.max(nw, nh));
      const width = Math.max(24, Math.round(nw * k * (size ? 1 : 60)));
      const height = Math.max(24, Math.round(nh * k * (size ? 1 : 60)));
      const shift = startShift + made.length * 24;
      made.push({ id: newId([...this.elementsOf(this.doc), ...made]), type: `image`, x: Math.round(cx - width / 2 + shift), y: Math.round(cy - height / 2 + shift), width, height, path, stroke: this.style.stroke, strokeWidth: this.style.strokeWidth, roughness: this.style.roughness, seed: Math.floor(Math.random() * 1000000) + 1 });
    }
    if (made.length === 0) return;
    this.selected = new Set(made.map((m) => m.id));
    this.tool = `select`;
    this.commitElements([...this.elementsOf(this.doc), ...made]);
  }

  // The crop mode: the handles of the selected picture cut its sides. It stops by itself when the selection is no longer one picture.
  protected cropMode = false;

  protected isCropping(): boolean {
    const only = this.selectedElements();
    if (this.cropMode && !(only.length === 1 && only[0].type === `image` && !isLocked(only[0]))) this.cropMode = false;
    return this.cropMode;
  }

  // Changes the selected pictures that are not locked with a function (their path, their crop or their border), as one change that can be undone.
  // ---------------------------------------------------------------------------------------------------------------- the solids

  // The choices that the next solid is made with.
  protected solidDefaults: SolidData = { ...DEFAULT_SOLID, kind: `parallelepiped` };

  // The solid shown in the panel: the first selected one, or the choices of the next one.
  protected currentSolid(): SolidData {
    const found = this.selectedElements().find((e): e is IconElement => e.type === `icon` && e.solid !== undefined);
    return found && found.solid ? found.solid : this.solidDefaults;
  }

  // True when the angle of the hatching is the one of rings: the selection is only round solids or, with nothing selected, the next solid is one.
  private hatchesRings(): boolean {
    const selected = this.selectedElements();
    if (selected.length > 0) return selected.every((e) => e.type === `icon` && e.solid !== undefined && ROUND_SOLIDS.includes(e.solid.kind));
    return this.activeFn === `solid` && ROUND_SOLIDS.includes(this.currentSolid().kind);
  }

  // Changes the choices of the selected solids (their shapes are drawn again) and those of the next solid.
  protected changeSolids(partial: Partial<SolidData>): void {
    this.solidDefaults = cleanSolid({ ...this.currentSolid(), ...partial });
    const ids = new Set(this.selectedElements().filter((e) => e.type === `icon` && e.solid !== undefined && !isLocked(e)).map((e) => e.id));
    // The depth keeps the size of the front face: the box of the solid changes with it. The other choices keep the box.
    const change = (e: IconElement & { solid: SolidData }): IconElement => ((partial.depth !== undefined || partial.perspective !== undefined) && isSolid(e) ? changeSolidView(e, partial) : withSolid(e, cleanSolid({ ...e.solid, ...partial })));
    if (ids.size > 0) this.commitElements(this.elementsOf(this.doc).map((e) => (ids.has(e.id) && e.type === `icon` && e.solid ? change(e as IconElement & { solid: SolidData }) : e)));
    this.lastPanel = ``;
    this.syncPanel();
  }

  // The solid that a drag with the solid tool makes: a box from corner to corner (a square with Shift, from the centre with Alt), in the colour of the fill and the look of the style.
  protected solidFromDrag(start: Point, end: Point, mods: { shift: boolean; alt: boolean }, style: ToolStyle, id: string, seed: number): SketchElement | null {
    const box = dragBox(start, end, mods);
    if (box.w < 14 || box.h < 14) return null;
    // A parallelepiped drawn with Shift is a cube.
    const data = mods.shift && this.solidDefaults.kind === `parallelepiped` ? { ...this.solidDefaults, kind: `cube` as const } : this.solidDefaults;
    const made = solidElement(data, box, style.fill, { stroke: style.stroke, strokeWidth: style.strokeWidth, roughness: style.roughness, fillRoughness: style.fillRoughness, fillStyle: style.fillStyle, fillSpacing: style.fillSpacing, fillAngle: style.fillAngle, ringAngle: style.ringAngle, seed }, id);
    return { ...made, ...effectFields(style) };
  }

  // What the panel shows besides the style, so that it is drawn again when it changes (the choices of the solid).
  protected panelExtraKey(): string {
    return JSON.stringify(this.currentSolid());
  }

  // Adds the pad of the light: a small square with a black cross that is moved to say where the light comes from (0 to the right, 90 at the top, 180 to the left, 270 at the bottom)
  // and how oblique it is (at the centre the light comes from the front). It sets the light of every selected solid and the light of the relief of every selected text, so that a
  // selection has exactly the same light. The value of the field is the angle times 1000 plus the reach (a single number, as the other fields of the panel have).
  private lightPad(parent: HTMLElement, help: string, read: (s: ToolStyle) => [number, number], visible?: (s: ToolStyle) => boolean): void {
    const wrap = parent.createDiv({ cls: `sketchnote-light-pad` });
    wrap.setAttribute(`role`, `slider`);
    wrap.setAttribute(`aria-label`, help);
    wrap.setAttribute(`title`, help);
    const svg = svgEl(`svg`, { viewBox: `-50 -50 100 100`, class: `sketchnote-light-pad-svg` }, wrap);
    svgEl(`circle`, { cx: 0, cy: 0, r: 31, class: `sketchnote-light-pad-ring` }, svg);
    svgEl(`path`, { d: `M-44 0 H44 M0 -44 V44`, class: `sketchnote-light-pad-axes` }, svg);
    const cross = svgEl(`g`, { class: `sketchnote-light-pad-cross` }, svg);
    svgEl(`path`, { d: `M-7 -7 L7 7 M7 -7 L-7 7`, class: `sketchnote-light-pad-halo` }, cross);
    svgEl(`path`, { d: `M-7 -7 L7 7 M7 -7 L-7 7`, class: `sketchnote-light-pad-x` }, cross);
    const place = (angle: number, reach: number): void => {
      const [x, y] = lightPointOf(angle, reach);
      cross.setAttribute(`transform`, `translate(${(x * 50).toFixed(1)} ${(y * 50).toFixed(1)})`);
      wrap.setAttribute(`aria-valuenow`, String(Math.round(angle)));
    };
    const move = (ev: PointerEvent): void => {
      const box = wrap.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return;
      const found = lightAt(((ev.clientX - box.left) / box.width - 0.5) * 2, ((ev.clientY - box.top) / box.height - 0.5) * 2, ev.shiftKey ? 15 : 1);
      if (found === null) return;
      this.setLight(found.angle, found.reach);
    };
    wrap.addEventListener(`pointerdown`, (ev) => {
      ev.preventDefault();
      try {
        wrap.setPointerCapture(ev.pointerId);
      } catch {
        // A pointer that cannot be captured still moves the cross while it is over the pad.
      }
      move(ev);
    });
    wrap.addEventListener(`pointermove`, (ev) => {
      if (ev.buttons === 1) move(ev);
    });
    this.sliders.push({ wrap, set: (v) => place(Math.floor(v / 1000), v % 1000), read: (st) => { const [angle, reach] = read(st); return angle * 1000 + reach; }, visible });
  }

  // Sets the same light on every selected solid and every selected text with relief, and on the next solid and text. An angle of null (the cross at the centre) keeps the direction.
  protected setLight(angle: number | null, reach: number): void {
    const hasSolid = this.selectedElements().some((e) => e.type === `icon` && e.solid !== undefined);
    if (hasSolid || this.selected.size === 0) this.changeSolids(angle === null ? { lightReach: reach } : { light: angle, lightReach: reach });
    this.change(angle === null ? { reliefReach: reach } : { reliefLight: angle, reliefReach: reach });
  }

  // Adds a field of the solid (the light, the contrast, the depth): a number with its pictogram, for the selected solid or for the next one.
  private solidField(parent: HTMLElement, icon: string, help: string, key: `contrast` | `depth` | `perspective`, step: number, unit: string): void {
    const limits = SOLID_LIMITS[key];
    const field = sliderRow({ parent, label: key === `contrast` ? t(`Contraste`) : key === `depth` ? t(`Profondeur`) : t(`Perspective`), help, min: limits.min, max: limits.max, step, unit, onDone: () => this.contentEl.focus({ preventScroll: true }), onChange: (v) => this.changeSolids({ [key]: v }) });
    void icon;
    // A setting that changes nothing on the solid in hand is not shown.
    const visible = (): boolean => (key === `depth` ? DEPTH_SOLIDS.includes(this.currentSolid().kind) : key === `perspective` ? hasPerspectiveSetting(this.currentSolid().kind) : true);
    this.sliders.push({ wrap: field.el, set: (v) => field.set(v), read: () => this.currentSolid()[key], visible });
  }

  // Puts the selected shapes that were deformed back as they were: the same box with the usual outline of their type.
  // Joins the selected lines that touch and closes each outline into a free shape (a fill can then be given). The lines that cannot make a shape stay as they are.
  protected closeOutlines(): void {
    const lines = this.selectedElements().filter((e): e is LineElement => e.type === `line` && !isLocked(e));
    if (lines.length === 0) return;
    const elements = this.elementsOf(this.doc);
    const tolerance = Math.max(6, ...lines.map((l) => l.strokeWidth * 2));
    const made = outlinesFromLines(lines, tolerance, (taken) => newId([...elements, ...taken.map((id) => ({ id }) as SketchElement)]));
    if (made.shapes.length === 0) {
      new Notice(t(`Aucune forme à fermer : il faut au moins trois points de trait qui se suivent.`));
      return;
    }
    const gone = new Set(made.removed);
    const after = new Map(made.shapes.map((s) => [s.after, s.shape]));
    const next: SketchElement[] = [];
    for (const e of elements) {
      const shape = after.get(e.id);
      if (shape) next.push(shape);
      else if (!gone.has(e.id)) next.push(e);
    }
    this.selected = new Set(made.shapes.map((s) => s.shape.id));
    this.commitElements(next);
  }

  // Rounds or straightens the points of the selected free shapes: all their points, or only the chosen ones (a click on a point in the edition of the points).
  protected roundShapes(rounded: boolean, onlyChosen: boolean): void {
    if (onlyChosen && this.pointSel.length === 0) {
      new Notice(t(`Choisissez d'abord un point : double-cliquez sur la forme, puis cliquez sur un point (Maj pour en choisir plusieurs).`));
      return;
    }
    const ids = new Set(this.selectedElements().filter((e) => e.type === `rect` && e.poly !== undefined && canDeform(e) && !isLocked(e)).map((e) => e.id));
    if (ids.size === 0) return;
    this.commitElements(this.elementsOf(this.doc).map((e) => (ids.has(e.id) ? setRounded(e as DeformableShape, onlyChosen ? this.pointSel : null, rounded) : e)));
  }

  protected restoreShapes(): void {
    const ids = new Set(this.selectedElements().filter((e) => (isDeformed(e) || (isSolid(e) && isWarped(e))) && !isLocked(e)).map((e) => e.id));
    if (ids.size === 0) return;
    this.commitElements(this.elementsOf(this.doc).map((e) => (ids.has(e.id) ? (isSolid(e) ? straightenSolid(e) : isDeformed(e) ? restoreShape(e as DeformableShape) : e) : e)));
  }

  protected editPictures(change: (el: ImageElement) => ImageElement): void {
    const ids = new Set(this.selectedElements().filter((e) => e.type === `image` && !isLocked(e)).map((e) => e.id));
    if (ids.size === 0) return;
    this.commitElements(this.elementsOf(this.doc).map((e) => (e.type === `image` && ids.has(e.id) ? change(e) : e)));
  }

  // The line of the panel that names the file of the picture that is selected.
  protected imageName: HTMLElement | null = null;

  // Returns a picture whose crop was removed with its box widened to show the whole picture at the same scale (the visible part keeps its size on the page).
  protected keepRatioAfterCrop(el: ImageElement, rest: ImageElement): ImageElement {
    const [cl, ct, cr, cb] = el.crop ?? [0, 0, 0, 0];
    const width = el.width / (1 - cl - cr);
    const height = el.height / (1 - ct - cb);
    // The new centre, in the frame of the picture (before its rotation), then on the page.
    const dx = -cl * width + width / 2 - el.width / 2;
    const dy = -ct * height + height / 2 - el.height / 2;
    const c: Point = [el.x + el.width / 2, el.y + el.height / 2];
    const moved = rotatePoint([c[0] + dx, c[1] + dy], c, el.angle ?? 0);
    const r2 = (n: number): number => Math.round(n * 100) / 100;
    return { ...rest, x: r2(moved[0] - width / 2), y: r2(moved[1] - height / 2), width: r2(width), height: r2(height) };
  }

  // The line of the panel that names the icon that is selected.
  protected iconName: HTMLElement | null = null;

  // Opens the window of the icons: Lucide, and the SVG drawings that the user keeps in the folder of the icons (which is created the first time).
  // Opens the library of drawings: a click on a drawing puts it on the page, in the middle of the view.
  protected openLibrary(): void {
    void this.api.drawings.ensureFolder(this.api.settings().libraryFolder).catch(() => undefined);
    new LibraryModal(this.app, () => this.api.settings().libraryFolder, (doc) => this.insertLibraryDrawing(doc)).open();
  }

  // Puts a drawing of the library on the page: in the middle of the view, at its size (smaller when it is wider than half of the view), as one group, selected.
  protected insertLibraryDrawing(doc: SketchdrawDoc): void {
    const scroller = this.scroller;
    const room = scroller && scroller.clientWidth > 0 ? (scroller.clientWidth / this.zoom) * PLACE_SHARE : 400;
    const existing = this.elementsOf(this.doc);
    const placed = placeDrawing(doc, this.viewCentre(), room, existing);
    if (placed.length === 0) {
      new Notice(t(`Ce dessin est vide.`));
      return;
    }
    this.commitElements([...existing, ...placed]);
    this.tool = `select`;
    this.selected = new Set(placed.map((e) => e.id));
    this.renderUi();
    this.updateBar();
  }

  // Keeps the selection as an SVG file of the folder of the stamps or of the pictograms: asks its name, then whether to replace a file of the same name.
  protected saveAsMotif(folder: string): void {
    const made = motifFromElements(this.selectedElements());
    if (`problem` in made) {
      new Notice(made.problem === `empty` ? t(`Rien à enregistrer : sélectionnez des formes ou des traits.`) : t(`Le dessin est trop détaillé pour devenir un motif : sélectionnez moins d'éléments.`));
      return;
    }
    new NameModal(this.app, t(`Nom du motif`), t(`Nom du motif`), t(`Mon motif`), (name) => void this.keepMotif(folder, name, made.svg)).open();
  }

  private async keepMotif(folder: string, name: string, svg: string): Promise<void> {
    const clean = safeName(name).replace(/^\.+/, ``).trim() || t(`Mon motif`);
    const path = normalizePath(`${folder}/${clean}.svg`);
    const write = async (): Promise<void> => {
      try {
        await ensureVaultFolder(this.app, folder);
        const file = this.app.vault.getAbstractFileByPath(path);
        if (file instanceof TFile) await this.app.vault.modify(file, svg);
        else await this.app.vault.create(path, svg);
        new Notice(t(`Motif enregistré : {0}`, path));
      } catch (e) {
        new Notice(t(`Impossible d'enregistrer le dessin : {0}`, e instanceof Error ? e.message : String(e)));
      }
    };
    if (!this.app.vault.getAbstractFileByPath(path)) await write();
    else new ConfirmModal(this.app, t(`Remplacer le fichier`), t(`{0} existe déjà. Le remplacer ?`, path), () => void write(), () => {}).open();
  }

  // Keeps the selection as a drawing of the library: asks its name, then writes the note in the folder of the library.
  protected saveSelectionToLibrary(): void {
    const kept = libraryElements(this.elementsOf(this.doc), this.selected);
    const doc = drawingFromSelection(kept, this.inkOf(), this.paletteOf());
    if (!doc) {
      new Notice(t(`Sélectionnez d'abord ce qu'il faut garder dans la bibliothèque.`));
      return;
    }
    const now = new Date();
    const pad = (n: number): string => String(n).padStart(2, `0`);
    const proposed = `${t(`Dessin`)} ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}`;
    new SaveDrawingModal(this.app, proposed, (name) => void this.writeToLibrary(libraryName(name, proposed), doc)).open();
  }

  private async writeToLibrary(name: string, doc: SketchdrawDoc): Promise<void> {
    try {
      const folder = this.api.settings().libraryFolder;
      await this.api.drawings.ensureFolder(folder);
      const used = new Set(this.app.vault.getFiles().map((f) => f.path));
      const path = await firstFreePath((taken) => libraryPath(folder, name, new Set([...used, ...taken])), (p) => this.app.vault.adapter.exists(p));
      const file = await this.app.vault.create(path, serializeSketchdraw(doc));
      new Notice(t(`Dessin enregistré dans la bibliothèque : {0}`, file.path));
    } catch (e) {
      new Notice(t(`Impossible d'enregistrer le dessin : {0}`, e instanceof Error ? e.message : String(e)));
    }
  }

  protected async openIcons(): Promise<void> {
    try {
      await this.api.drawings.ensureFolder(this.api.icons.folder());
      await this.api.icons.refresh();
    } catch {
      // The folder of the user is not available: the window says that there is nothing.
    }
    new IconModal(this.app, this.api.icons, (entry, data) => this.insertIcon(entry, data)).open();
  }

  // The window of the character: it creates a character in the middle of what is shown, or changes the one that is given (a double click on a character opens it again). The choices are
  // remembered for the next character while the application runs.
  protected portraitWindow: PortraitWindow | null = null;
  private static lastPortrait: PortraitData = { ...DEFAULT_PORTRAIT };
  private static lastPortraitLine = { ...DEFAULT_PORTRAIT_LOOK };

  protected openPortrait(edit: IconElement | null): void {
    this.portraitWindow?.close();
    if (!this.style) return;
    const seed = edit?.seed ?? this.newSeed();
    const ink = edit?.stroke ?? this.toolStyleFor(``).stroke;
    const window = new PortraitWindow({
      parent: this.contentEl,
      initial: edit?.portrait ?? DrawEditor.lastPortrait,
      editing: edit !== null,
      ink,
      seed,
      roughness: edit ? edit.roughness ?? 0 : DrawEditor.lastPortraitLine.roughness,
      strokeWidth: edit ? edit.strokeWidth : DrawEditor.lastPortraitLine.strokeWidth,
      onOk: (data, line) => {
        DrawEditor.lastPortrait = data;
        DrawEditor.lastPortraitLine = line;
        if (edit) this.changePortrait(edit.id, data, line);
        else this.putPortrait(data, seed, line);
      },
      onClose: () => {
        this.portraitWindow = null;
        this.contentEl.focus({ preventScroll: true });
      },
    });
    this.portraitWindow = window;
    window.open();
  }

  // Puts a new character in the middle of what is shown, as one change that can be undone, and selects it.
  protected putPortrait(data: PortraitData, seed: number, line: { roughness: number; strokeWidth: number }): void {
    if (!this.style) return;
    const elements = this.elementsOf(this.doc);
    let cx = 200;
    let cy = 200;
    if (this.scroller && this.svg) {
      const sr = this.scroller.getBoundingClientRect();
      const r = this.svg.getBoundingClientRect();
      cx = ((Math.max(sr.left, r.left) + Math.min(sr.right, r.right)) / 2 - r.left) / this.zoom + this.surfaceOrigin()[0];
      cy = ((Math.max(sr.top, r.top) + Math.min(sr.bottom, r.bottom)) / 2 - r.top) / this.zoom + this.surfaceOrigin()[1];
    }
    const made = portraitElement(data, [cx, cy], DEFAULT_PORTRAIT_SIZE, { stroke: this.toolStyleFor(``).stroke, strokeWidth: line.strokeWidth, roughness: line.roughness, seed }, newId(elements));
    this.selected = new Set([made.id]);
    this.tool = `select`;
    this.commitElements([...elements, made]);
  }

  // Changes the choices of a character that is on the page, as one change that can be undone.
  protected changePortrait(id: string, data: PortraitData, line: { roughness: number; strokeWidth: number }): void {
    const elements = this.elementsOf(this.doc);
    const next = elements.map((e) => (e.id === id && e.type === `icon` && !isLocked(e) ? { ...withPortrait(e, data), roughness: line.roughness, strokeWidth: line.strokeWidth } : e));
    if (next.some((e, i) => e !== elements[i])) this.commitElements(next);
  }

  // The window of the little man, and what it remembers for the next one while the application runs.
  protected figureWindow: FigureWindow | null = null;
  private static lastFigure: FigureData = figureOf(`stand`, DEFAULT_FACE, DEFAULT_BUILD, DEFAULT_LOOK);
  private static lastFigureLine = { ...DEFAULT_PORTRAIT_LOOK };

  protected openFigure(edit: IconElement | null): void {
    this.figureWindow?.close();
    this.portraitWindow?.close();
    if (!this.style) return;
    const seed = edit?.seed ?? this.newSeed();
    const ink = edit?.stroke ?? this.toolStyleFor(``).stroke;
    const window = new FigureWindow({
      parent: this.contentEl,
      initial: edit?.figure ?? DrawEditor.lastFigure,
      editing: edit !== null,
      ink,
      seed,
      roughness: edit ? edit.roughness ?? 0 : DrawEditor.lastFigureLine.roughness,
      strokeWidth: edit ? edit.strokeWidth : DrawEditor.lastFigureLine.strokeWidth,
      onOk: (data, pose, line) => {
        DrawEditor.lastFigure = { ...data, joints: figureOf(pose, data.face, data.build, data.look).joints };
        DrawEditor.lastFigureLine = line;
        if (edit) this.changeFigure(edit.id, data, line);
        else this.putFigure(data, pose, seed, line);
      },
      onClose: () => {
        this.figureWindow = null;
        this.contentEl.focus({ preventScroll: true });
      },
    });
    this.figureWindow = window;
    window.open();
  }

  // Puts a new little man in the middle of what is shown, as one change that can be undone, and selects it.
  protected putFigure(data: FigureData, pose: PoseId, seed: number, line: { roughness: number; strokeWidth: number }): void {
    if (!this.style) return;
    const elements = this.elementsOf(this.doc);
    let cx = 200;
    let cy = 200;
    if (this.scroller && this.svg) {
      const sr = this.scroller.getBoundingClientRect();
      const r = this.svg.getBoundingClientRect();
      cx = ((Math.max(sr.left, r.left) + Math.min(sr.right, r.right)) / 2 - r.left) / this.zoom + this.surfaceOrigin()[0];
      cy = ((Math.max(sr.top, r.top) + Math.min(sr.bottom, r.bottom)) / 2 - r.top) / this.zoom + this.surfaceOrigin()[1];
    }
    const made = figureElementOf(data, pose, [cx, cy], DEFAULT_FIGURE_SIZE, { stroke: this.toolStyleFor(``).stroke, strokeWidth: line.strokeWidth, roughness: line.roughness, seed }, newId(elements));
    this.selected = new Set([made.id]);
    this.tool = `select`;
    this.commitElements([...elements, made]);
  }

  // Changes the choices of a little man that is on the page, as one change that can be undone.
  protected changeFigure(id: string, data: FigureData, line: { roughness: number; strokeWidth: number }): void {
    const elements = this.elementsOf(this.doc);
    const next = elements.map((e) => (e.id === id && e.type === `icon` && !isLocked(e) ? { ...withFigure(e, data), roughness: line.roughness, strokeWidth: line.strokeWidth } : e));
    if (next.some((e, i) => e !== elements[i])) this.commitElements(next);
  }

  // Puts a pictogram of the user in the middle of what is shown, as one change that can be undone. The element carries its shapes. It is made
  // with the standard look (a black line, no fill, no effect) like every new element, and selected so that the panel acts on it.
  protected insertIcon(entry: IconEntry, data: IconData): void {
    if (!this.style) return;
    const elements = this.elementsOf(this.doc);
    const [, , vw, vh] = data.vb;
    const width = 96;
    const height = Math.max(24, Math.min(160, Math.round((width * vh) / vw)));
    // The middle of the part of the surface that is seen, in page units.
    let cx = 200;
    let cy = 200;
    if (this.scroller && this.svg) {
      const sr = this.scroller.getBoundingClientRect();
      const r = this.svg.getBoundingClientRect();
      cx = (Math.max(sr.left, r.left) + Math.min(sr.right, r.right)) / 2 - r.left;
      cy = (Math.max(sr.top, r.top) + Math.min(sr.bottom, r.bottom)) / 2 - r.top;
      cx = cx / this.zoom + this.surfaceOrigin()[0];
      cy = cy / this.zoom + this.surfaceOrigin()[1];
    }
    const base = { id: newId(elements), type: `icon` as const, x: Math.round(cx - width / 2), y: Math.round(cy - height / 2), width, height, stroke: this.style.stroke, strokeWidth: this.style.strokeWidth, roughness: this.style.roughness, seed: Math.floor(Math.random() * 1000000) + 1 };
    const made: SketchElement = { ...base, name: entry.label, vb: data.vb, shapes: data.shapes.map((s) => ({ d: s.d, fill: s.fill, stroke: s.stroke, closed: s.closed })) };
    this.selected = new Set([made.id]);
    this.tool = `select`;
    this.commitElements([...elements, made]);
    if (data.warnings.length > 0) new Notice(warningText(data.warnings));
  }

  // Turns the selected icons into ordinary strokes, after a warning, as one change that can be undone: the icon becomes lines, ellipses and rectangles in a group.
  protected strokesFromIcons(onCancel: () => void = () => undefined): void {
    const icons = this.selectedElements().filter((e): e is IconElement => e.type === `icon` && !isLocked(e));
    if (icons.length === 0) {
      onCancel();
      return;
    }
    const data = icons.map((e) => ({ el: e, data: iconData(e) }));
    const missing = data.filter((d) => d.data === null).length;
    if (missing === data.length) {
      new Notice(t(`Cette icône est inconnue : elle ne peut pas être transformée en traits.`));
      onCancel();
      return;
    }
    const count = data.reduce((n, d) => n + (d.data ? strokeCount(d.data) : 0), 0);
    new ConfirmModal(
      this.app,
      t(`Transformer en traits`),
      t(`{0} deviendra {1} traits ordinaires, groupés, que vous pourrez modifier un par un. Elle ne pourra plus être remplacée par une autre icône ni retrouver sa forme d'origine, sauf en annulant tout de suite (Ctrl+Z). Continuer ?`, icons.length === 1 ? t(`L'icône`) : t(`Les {0} icônes`, String(icons.length)), String(count)),
      () => {
        let next: SketchElement[] = [...this.elementsOf(this.doc)];
        const chosen: string[] = [];
        for (const { el, data: d } of data) {
          if (!d) continue;
          const index = next.findIndex((e) => e.id === el.id);
          if (index < 0) continue;
          const made = iconToElements(el, d, next);
          next = [...next.slice(0, index), ...made.elements, ...next.slice(index + 1)];
          chosen.push(...made.elements.map((e) => e.id));
        }
        this.selected = new Set(chosen);
        this.commitElements(next);
      },
      onCancel,
    ).open();
  }

  // A drawing cannot hold a frame of a drawing.
  protected acceptsElement(el: SketchElement): boolean {
    return el.type !== `drawing`;
  }

  // The Select and Hand buttons are in the toolbar of the right side.
  protected selectToolsInBar(): boolean {
    return false;
  }

  // After an edit the view stays where the user is: it is not fitted again.
  protected onElementsChanged(): void {
    this.fitted = false;
  }

  // Loading a file is not an edit: the drawing is still fitted to the window, and centred, until the user moves or draws.
  protected onLoaded(): void {}

  // ---------------------------------------------------------------------------------------------------------------- bar and toolbar

  // The column of buttons on the right, the menu of the active button above or under the drawing, and what is not a button: the drop of files and the paste of pictures.
  protected rail: HTMLElement | null = null;
  protected context: HTMLElement | null = null;
  protected activeFn: DrawFunctionId = `select`;
  protected lastTool: Tool = `select`;
  protected unsubscribeSettings: (() => void) | null = null;

  protected exportInBar(): boolean {
    return false;
  }

  protected buildSide(main: HTMLElement): void {
    // Pictures are also dropped on the drawing from the computer or pasted from the clipboard.
    this.registerDomEvent(this.contentEl, `dragover`, (e: DragEvent) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes(`Files`)) e.preventDefault();
    });
    this.registerDomEvent(this.contentEl, `drop`, (e: DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length === 0) return;
      e.preventDefault();
      void this.takePictures(files);
    });
    // The paste of Ctrl+V, listened on the whole document while this view is the one that is in use: a picture of the clipboard is added to the drawing, otherwise the copied elements
    // are pasted.
    this.registerDomEvent(activeDocument, `paste`, (e: ClipboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const inside = target instanceof Node && this.contentEl.contains(target);
      if (!inside && this.app.workspace.getActiveViewOfType(TextFileView) !== this) return;
      this.pasteSeen = true;
      const pictures = picturesOf(e.clipboardData?.files, e.clipboardData?.items);
      e.preventDefault();
      const copied = e.clipboardData?.getData(`text/plain`) ?? ``;
      if (pictures.length > 0) void this.pastePictures(pictures);
      else if (emojiClusters(copied) !== null) void this.insertEmojis(copied);
      else void this.pasteClipboard();
    }, true);
    this.contentEl.addClass(`sketchdraw-has-flyout`);
    this.rail = main.createDiv({ cls: `sketchdraw-rail` });
    // The bottom row holds the bar of the undo and the zoom; the properties are in a window that floats over the drawing and can be moved, folded or closed.
    const footer = createDiv({ cls: `sketchdraw-footer` });
    this.footer = footer;
    main.after(footer);
    this.mainEl = main;
    this.panel = new PanelWindow(main, {
      state: () => this.panelState(),
      save: (patch) => this.savePanel(patch),
      foldLabel: () => t(`Replier ou déplier la fenêtre des réglages`),
      closeLabel: () => t(`Fermer la fenêtre des réglages (le bouton palette la rouvre)`),
      dragLabel: () => t(`Fenêtre des réglages : tirez ce bandeau pour la déplacer`),
      pinLabel: () => t(`Accrocher la fenêtre en bas à gauche, ou la détacher`),
    });
    this.context = this.panel.body;
    this.buildContext();
    this.renderRail();
    this.unsubscribeFonts = this.api.fonts.onChange(() => this.refreshFontList());
    // A change of the settings draws the column again and puts the window of the properties back at its place.
    this.unsubscribeSettings = this.api.onSettings(() => {
      if (this.rail && this.context) {
        this.renderRail();
        this.syncPanel();
        this.panel?.apply();
        this.syncDarkMode();
      }
    });
  }

  // The place and the state of the window of the properties, as the settings keep them.
  private panelState(): PanelState {
    const s = this.api.settings();
    return { left: s.panelLeft, top: s.panelTop, closed: s.panelClosed, folded: s.panelFolded, docked: s.panelDocked };
  }

  private savePanel(patch: Partial<PanelState>): void {
    void this.api.updateSettings({
      ...(patch.left !== undefined ? { panelLeft: patch.left } : {}),
      ...(patch.top !== undefined ? { panelTop: patch.top } : {}),
      ...(patch.closed !== undefined ? { panelClosed: patch.closed } : {}),
      ...(patch.folded !== undefined ? { panelFolded: patch.folded } : {}),
      ...(patch.docked !== undefined ? { panelDocked: patch.docked } : {}),
    });
  }

  // The button of the general menu, first of the bottom bar.
  protected buildMenuButton(bar: HTMLElement): void {
    this.button(bar, `menu`, t(`Menu`), () => undefined).addEventListener(`click`, (e) => this.openGeneralMenu(e));
    this.syncDarkMode();
  }

  // What the menu offers that depends on the view: whether the drawing mode is on, and the entries of the page.
  protected inDrawingMode(): boolean {
    return this.functionsAvailable();
  }

  protected viewEntry(_id: GeneralEntry): { title: string; icon: string; checked?: boolean; run: () => void } | null {
    return null;
  }

  private openGeneralMenu(e: MouseEvent): void {
    const run = (id: string): void => void this.runFunction(id);
    const common: Partial<Record<GeneralEntry, { title: string; icon: string; checked?: boolean; run: () => void }>> = {
      others: {
        title: t(`Affichage des autres zones`), icon: `layers`, run: () => {
          run(`display`);
          // The window that holds the setting is opened again when it was closed.
          if (this.api.settings().panelClosed) this.togglePanel();
        },
      },
      zen: { title: t(`Mode zen`), icon: `sketchnote-zen`, checked: this.api.zen.active(), run: () => void this.api.zen.toggle().then(() => this.updateBar()) },
      dark: { title: t(`Mode sombre`), icon: `moon`, checked: this.api.settings().darkMode, run: () => void this.api.updateSettings({ darkMode: !this.api.settings().darkMode }).then(() => this.syncDarkMode()) },
      export: { title: t(`Exporter`), icon: `download`, run: () => this.openExport() },
      keys: {
        title: t(`Raccourcis clavier`), icon: `keyboard`, checked: DrawEditor.shortcutsShown, run: () => {
          DrawEditor.shortcutsShown = !DrawEditor.shortcutsShown;
          this.syncShortcuts();
        },
      },
      help: { title: t(`Aide`), icon: `help-circle`, run: () => new HelpModal(this.app).open() },
      settings: { title: t(`Réglages de Sketchnote`), icon: `settings`, run: () => this.openPluginSettings() },
    };
    const menu = new Menu();
    for (const id of generalEntries(this.inDrawingMode())) {
      if (id === `sep`) {
        menu.addSeparator();
        continue;
      }
      const entry = common[id] ?? this.viewEntry(id);
      if (!entry) continue;
      menu.addItem((item) => {
        item.setTitle(entry.title).setIcon(entry.icon).onClick(() => entry.run());
        if (entry.checked !== undefined) item.setChecked(entry.checked);
      });
    }
    menu.showAtMouseEvent(e);
  }

  // Opens the settings of Obsidian on the page of the plugin (not part of the public API: nothing happens where it is absent).
  private openPluginSettings(): void {
    const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
    setting?.open();
    setting?.openTabById(`sketchnote`);
  }

  // Darkens the page on the screen when the dark mode is chosen.
  protected syncDarkMode(): void {
    this.contentEl.toggleClass(`sketchnote-dark`, this.api.settings().darkMode);
  }

  // The palette button of the bar: closes the window of the properties, or opens it again.
  protected togglePanel(): void {
    const closed = this.api.settings().panelClosed;
    this.savePanel({ closed: !closed });
    this.panel?.apply();
    this.syncPaletteButton();
    if (closed && this.panel && !this.panel.isOpen()) new Notice(t(`Choisissez un outil ou un objet : la fenêtre des réglages apparaît.`));
  }

  protected paletteButton: HTMLElement | null = null;

  private syncPaletteButton(): void {
    this.paletteButton?.toggleClass(`is-active`, this.api.settings().panelClosed !== true);
  }

  // The window stays inside the view when the view changes size.
  onResize(): void {
    super.onResize();
    this.panel?.place();
  }

  protected panel: PanelWindow | null = null;
  protected footer: HTMLElement | null = null;
  // The opacity of the effects: it is hidden while the brush is shown, which has its own.
  protected opacityBox: HTMLElement | null = null;
  protected mainEl: HTMLElement | null = null;

  // The bottom bar is in the row of the menu, at its right.
  protected barHost(host: HTMLElement): HTMLElement {
    return this.footer ?? host;
  }

  // Builds the content of the menu: the tools of each function, the pin that keeps the tool active, then the sections of the properties. It is built again when the setting of the words
  // changes (the words are written into the buttons).
  protected buildContext(): void {
    const context = this.context;
    if (!context) return;
    context.empty();
    this.dropdowns.length = 0;
    this.panelButtons.length = 0;
    this.sections.length = 0;

    this.toolButtons.clear();
    this.checks.length = 0;
    this.folds.length = 0;
    this.sliders.length = 0;
    this.syncers.length = 0;
    const props = context.createDiv({ cls: `sketchdraw-props` });
    this.buildProps(props);
    this.lastPanel = ``;
    this.updateBar();
  }

  // Draws the column of buttons: the button of the plugin first (it opens the list of the buttons), then the functions in the order of the settings, without the hidden ones and with
  // the separations. The name of a button is its tooltip, written once (a pictogram only).
  protected renderRail(): void {
    const rail = this.rail;
    if (!rail) return;
    rail.empty();
    const settings = this.api.settings();
    const menu = rail.createEl(`button`, { cls: `sketchnote-bar-button sketchdraw-rail-button sketchdraw-rail-menu` });
    setIcon(menu, `sketchnote-logo`);
    menu.setAttribute(`aria-label`, t(`Boutons du dessinateur`));
    menu.addEventListener(`click`, () => this.openButtonsWindow());
    const functions = drawFunctions();
    for (const id of railItems(settings.drawButtonsOrder, [...settings.drawButtonsHidden, ...MENU_FUNCTIONS])) {
      if (id.startsWith(`sep:`)) {
        rail.createDiv({ cls: `sketchdraw-rail-separator` });
        continue;
      }
      const fn = functions.find((f) => f.id === id);
      if (!fn) continue;
      const button = rail.createEl(`button`, { cls: `sketchnote-bar-button sketchdraw-rail-button` });
      button.dataset.fn = fn.id;
      const variants = this.variantsOf(fn.id);
      const icon = variants && variants.showChoice ? variants.icon(variants.read(this.toolStyle())) : fn.icon;
      button.dataset.icon = icon;
      setIcon(button, icon);
      // The name and the shortcut: the key of a tool, or the hotkey that was given to the function in the settings of Obsidian. It is read again when the pointer comes over the button.
      const label = (): string => {
        const single = isKeyTool(fn.tools[0]) ? this.toolKeyList()[fn.tools[0]].toUpperCase() : ``;
        const keyText = [single, commandHotkeyText(this.app, functionCommandId(fn.id), t(`Maj`), Platform.isMacOS)].filter((k) => k !== ``).join(`, `);
        return keyText === `` ? fn.name() : `${fn.name()} (${keyText})`;
      };
      button.setAttribute(`aria-label`, label());
      button.addEventListener(`mouseover`, () => button.setAttribute(`aria-label`, label()));
      button.toggleClass(`is-active`, this.activeFn === fn.id);
      button.addEventListener(`click`, () => {
        // A second click on the active button of a function that has forms closes or opens its floating menu.
        if (variants && this.activeFn === fn.id && this.tool === fn.tools[0]) {
          this.flyoutHidden = !this.flyoutHidden;
          this.syncFlyout();
          this.contentEl.focus({ preventScroll: true });
          return;
        }
        this.chooseFunction(fn);
      });
    }
    this.syncFlyout();
  }

  // Whether the floating menu of the keys is shown (kept while the application runs, shared by the drawings that are open).
  protected static shortcutsShown = false;
  protected shortcutsBox: HTMLElement | null = null;
  protected shortcutsToggle: HTMLElement | null = null;
  protected shortcutsPos: { left: number; top: number } | null = null;

  // Shows the floating menu of the keys of the tools (a pictogram and the key of each tool, a click chooses the tool), or removes it. It is drawn again when the keys change.
  protected syncShortcuts(): void {
    this.shortcutsBox?.remove();
    this.shortcutsBox = null;
    this.shortcutsToggle?.toggleClass(`is-active`, DrawEditor.shortcutsShown);
    const rail = this.rail;
    if (!DrawEditor.shortcutsShown || !rail || rail.offsetParent === null) return;
    const keys = this.toolKeyList();
    const box = this.contentEl.createDiv({ cls: `sketchdraw-flyout sketchdraw-shortcuts` });
    this.shortcutsBox = box;
    const handle = box.createDiv({ cls: `sketchdraw-flyout-handle` });
    handle.setAttribute(`aria-label`, t(`Raccourcis clavier`));
    const list = box.createDiv({ cls: `sketchdraw-shortcuts-list` });
    const functions = drawFunctions();
    for (const tool of KEY_TOOLS) {
      const fn = functions.find((f) => f.tools[0] === tool);
      if (!fn) continue;
      const row = list.createEl(`button`, { cls: `sketchdraw-shortcut` });
      row.dataset.tool = tool;
      const variants = this.variantsOf(fn.id);
      const icon = row.createSpan({ cls: `sketchdraw-shortcut-icon` });
      setIcon(icon, variants && variants.showChoice ? variants.icon(variants.read(this.toolStyle())) : fn.icon);
      row.createSpan({ cls: `sketchdraw-shortcut-key`, text: keys[tool].toUpperCase() });
      row.setAttribute(`aria-label`, `${fn.name()} : ${keys[tool].toUpperCase()}`);
      row.toggleClass(`is-active`, this.tool === tool);
      row.addEventListener(`click`, () => this.chooseFunction(fn));
    }
    const host = this.contentEl.getBoundingClientRect();
    const pos = this.shortcutsPos ?? { left: host.width - box.offsetWidth - 70, top: 40 };
    this.placeFlyout(box, pos.left, pos.top);
    this.dragFlyout(handle, box, (left, top) => {
      this.shortcutsPos = { left, top };
    });
  }

  // Lights the tool that is active in the floating menu of the keys.
  protected refreshShortcuts(): void {
    if (!this.shortcutsBox) return;
    for (const row of Array.from(this.shortcutsBox.querySelectorAll<HTMLElement>(`.sketchdraw-shortcut`))) row.toggleClass(`is-active`, row.dataset.tool === this.tool);
  }

  // The style of the tool itself (the one of the next elements), not the one of the selection.
  protected toolStyle(): ToolStyle {
    return this.toolStyleFor(this.tool);
  }

  // The forms that a function offers in its floating menu (bubble, festoon, point and eraser), or null for a function that has none.
  protected variantsOf(id: DrawFunctionId): Variants | null {
    switch (id) {
      case `solid`:
        // The kinds of solid: the choice is the one of the selected solid, or the one that the next solid is made with.
        return { showChoice: true, values: [...SOLID_CHOICES], icon: (v) => `sketchnote-solid-${v}`, name: (v) => solidName(v as SolidKind), read: () => this.currentSolid().kind, write: (v) => {
          this.changeSolids({ kind: v as SolidKind });
          return {};
        } };
      case `bubble`:
        return { showChoice: true, values: [...BUBBLE_FORMS], icon: (v) => bubbleFormIcon(v as ShapeForm), name: (v) => formName(v as ShapeForm), read: (s) => s.bubbleForm, write: (v) => ({ bubbleForm: v as BubbleForm }) };
      case `festoon`:
        return { showChoice: true, values: [...FESTOON_FORMS], icon: (v) => bubbleFormIcon(v as ShapeForm), name: (v) => formName(v as ShapeForm), read: (s) => s.festoonForm, write: (v) => ({ festoonForm: v as FestoonForm }) };
      case `point`:
        return { showChoice: false, values: this.api.stamps.list().map((m) => m.name), icon: (v) => this.api.stamps.find(v).icon, name: (v) => v, read: (s) => this.api.stamps.find(s.stamp).name, write: (v) => ({ stamp: v }) };
      case `eraser`:
        return {
          showChoice: false,
          values: [`soft`, `round`, `square`],
          icon: (v) => `sketchnote-erase-${v}`,
          name: (v) => (v === `soft` ? t(`Pointe douce`) : v === `round` ? t(`Pointe ronde`) : t(`Pointe carrée`)),
          read: (s) => s.eraseShape,
          write: (v) => ({ eraseShape: v as StylePatch[`eraseShape`] }),
        };
      default:
        return null;
    }
  }

  protected flyout: HTMLElement | null = null;
  protected flyoutHidden = false;
  protected flyoutFn: DrawFunctionId | null = null;
  // Where the user dragged the floating menu to (relative to the view), kept while the view is open.
  protected flyoutPos: { left: number; top: number } | null = null;

  // Shows the floating menu of the active function (beside its button, on its left), or removes it. It stays while the tool is active; a second click on the button closes it.
  protected syncFlyout(): void {
    this.syncShortcuts();
    if (this.flyoutFn !== this.activeFn) {
      this.flyoutFn = this.activeFn;
      this.flyoutHidden = false;
    }
    this.flyout?.remove();
    this.flyout = null;
    this.syncBrushWindow();
    if (this.activeFn === `pen`) return;
    const variants = this.variantsOf(this.activeFn);
    const fn = drawFunctions().find((f) => f.id === this.activeFn);
    const rail = this.rail;
    if (!variants || !fn || this.flyoutHidden || !rail || this.tool !== fn.tools[0]) return;
    const anchor = Array.from(rail.querySelectorAll<HTMLElement>(`.sketchdraw-rail-button`)).find((b) => b.dataset.fn === fn.id);
    if (!anchor || anchor.offsetParent === null) return;
    const box = this.contentEl.createDiv({ cls: `sketchdraw-flyout` });
    this.flyout = box;
    const handle = box.createDiv({ cls: `sketchdraw-flyout-handle` });
    handle.setAttribute(`aria-label`, fn.name());
    const list = box.createDiv({ cls: `sketchdraw-flyout-list` });
    for (const value of variants.values) {
      const b = list.createEl(`button`, { cls: `sketchnote-bar-button sketchdraw-flyout-button` });
      b.dataset.value = value;
      setIcon(b, variants.icon(value));
      b.setAttribute(`aria-label`, variants.name(value));
      b.toggleClass(`is-active`, variants.read(this.toolStyle()) === value);
      b.addEventListener(`click`, () => {
        this.change(variants.write(value));
        this.contentEl.focus({ preventScroll: true });
      });
    }
    // The column is as many columns as needed, eleven buttons high at most, fewer when the view is short.
    const rows = Math.max(3, Math.min(11, variants.values.length, Math.floor((this.roomBelow() - 20) / 33)));
    list.style.gridTemplateRows = `repeat(${rows}, 30px)`;
    const host = this.contentEl.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const width = box.offsetWidth;
    const pos = this.flyoutPos ?? { left: rail.getBoundingClientRect().left - host.left - width - 4, top: a.top - host.top - 4 };
    this.placeFlyout(box, pos.left, pos.top);
    this.dragFlyout(handle, box);
  }

  // The list of the brushes is a window of its own, opened and closed by the button of the brush in the window of the settings: each brush as a stroke drawn with it, in the colour that
  // is chosen, with its name; the brush in use is lit. It opens at the right of the window of the settings and can be moved. A click takes a brush, a double click takes it and closes
  // the list, like its cross.
  private static brushOpen = false;
  private brushBox: HTMLElement | null = null;
  private brushPos: { left: number; top: number } | null = null;

  protected syncBrushWindow(): void {
    const wanted = DrawEditor.brushOpen && this.tool !== `highlighter` && sectionShown(`brush`, panelKinds(this.tool, this.selectedElements()));
    if (!wanted) {
      this.brushBox?.remove();
      this.brushBox = null;
      return;
    }
    if (this.brushBox?.isConnected) {
      this.refreshBrushFlyout();
      return;
    }
    const box = this.contentEl.createDiv({ cls: `sketchdraw-flyout sketchdraw-brush-flyout` });
    this.brushBox = box;
    const handle = box.createDiv({ cls: `sketchdraw-brush-head` });
    handle.createSpan({ text: t(`Pinceaux`) });
    const close = handle.createEl(`button`, { cls: `sketchdraw-window-button` });
    setIcon(close, `x`);
    close.setAttribute(`aria-label`, t(`Fermer la liste des pinceaux`));
    close.addEventListener(`pointerdown`, (e) => e.stopPropagation());
    close.addEventListener(`click`, () => this.closeBrushes());
    const list = box.createDiv({ cls: `sketchdraw-brush-flyout-list` });
    // The highlighter has its own button.
    for (const brush of BRUSH_KINDS.filter((b) => b !== `highlighter`)) {
      const row = list.createEl(`button`, { cls: `sketchdraw-brush-row` });
      row.dataset.brush = brush;
      this.brushPreview(row, brush);
      row.createSpan({ cls: `sketchdraw-brush-name`, text: brushName(brush) });
      row.setAttribute(`aria-label`, brushName(brush));
      row.addEventListener(`click`, () => {
        this.change({ brush });
        this.contentEl.focus({ preventScroll: true });
      });
      row.addEventListener(`dblclick`, () => this.closeBrushes());
    }
    this.refreshBrushFlyout();
    const host = this.contentEl.getBoundingClientRect();
    const panel = this.panel?.isOpen() ? this.panel.el.getBoundingClientRect() : null;
    // At the right of the window of the settings, their bottom edges level.
    const usual = panel ? { left: panel.right - host.left + 8, top: panel.bottom - host.top - box.offsetHeight } : { left: 10, top: host.height - box.offsetHeight - 60 };
    const pos = this.brushPos ?? usual;
    this.placeFlyout(box, pos.left, pos.top);
    this.dragFlyout(handle, box, (left, top) => {
      this.brushPos = { left, top };
    });
  }

  private closeBrushes(): void {
    DrawEditor.brushOpen = false;
    this.syncFlyout();
    this.contentEl.focus({ preventScroll: true });
  }

  // Lights the brush in use in the list of the brushes, and gives the strokes the colour that is chosen.
  protected refreshBrushFlyout(): void {
    if (!this.brushBox) return;
    const s = this.currentStyle();
    for (const row of Array.from(this.brushBox.querySelectorAll<HTMLElement>(`.sketchdraw-brush-row`))) {
      row.toggleClass(`is-active`, row.dataset.brush === s.brush);
      row.style.color = s.stroke;
    }
  }

  // Puts the floating menu at a place, kept inside the view.
  protected placeFlyout(box: HTMLElement, left: number, top: number): void {
    const host = this.contentEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(host.width - box.offsetWidth, left));
    const y = Math.max(0, Math.min(this.roomBelow() - box.offsetHeight, top));
    box.style.left = `${Math.round(x)}px`;
    box.style.top = `${Math.round(y)}px`;
  }

  // The height of the view that is free: the status bar of Obsidian covers its lower part.
  private roomBelow(): number {
    const host = this.contentEl.getBoundingClientRect();
    const status = this.contentEl.ownerDocument.querySelector<HTMLElement>(`.status-bar`);
    const bar = status?.getBoundingClientRect();
    return bar && bar.height > 0 && bar.top < host.bottom && bar.top > host.top ? bar.top - host.top - 4 : host.height;
  }

  // The top bar of the floating menu moves it.
  protected dragFlyout(handle: HTMLElement, box: HTMLElement, save?: (left: number, top: number) => void): void {
    handle.addEventListener(`pointerdown`, (e: PointerEvent) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const startX = e.clientX - box.offsetLeft;
      const startY = e.clientY - box.offsetTop;
      const move = (m: PointerEvent): void => {
        this.placeFlyout(box, m.clientX - startX, m.clientY - startY);
        if (save) save(box.offsetLeft, box.offsetTop);
        else this.flyoutPos = { left: box.offsetLeft, top: box.offsetTop };
      };
      const stop = (): void => {
        handle.removeEventListener(`pointermove`, move);
        handle.removeEventListener(`pointerup`, stop);
        handle.removeEventListener(`pointercancel`, stop);
      };
      handle.addEventListener(`pointermove`, move);
      handle.addEventListener(`pointerup`, stop);
      handle.addEventListener(`pointercancel`, stop);
    });
  }

  // Shows the form that is chosen: on the button of the function and in its floating menu.
  protected refreshVariants(s: ToolStyle): void {
    const rail = this.rail;
    if (!rail) return;
    for (const b of Array.from(rail.querySelectorAll<HTMLElement>(`.sketchdraw-rail-button`))) {
      const id = b.dataset.fn as DrawFunctionId | undefined;
      const variants = id ? this.variantsOf(id) : null;
      if (!variants) continue;
      if (!variants.showChoice) continue;
      const icon = variants.icon(variants.read(this.toolStyle()));
      if (b.dataset.icon !== icon) {
        b.dataset.icon = icon;
        b.empty();
        setIcon(b, icon);
      }
    }
    const variants = this.variantsOf(this.activeFn);
    if (this.flyout && variants) for (const b of Array.from(this.flyout.querySelectorAll<HTMLElement>(`.sketchdraw-flyout-button`))) b.toggleClass(`is-active`, variants.read(this.toolStyle()) === b.dataset.value);
    this.refreshBrushFlyout();
    void s;
  }

  // Opens the list where the buttons are checked, ordered and separated.
  protected openButtonsWindow(): void {
    new DrawButtonsModal(this.app, {
      app: this.app,
      order: () => this.api.settings().drawButtonsOrder,
      hidden: () => this.api.settings().drawButtonsHidden,
      save: (order, hidden) => this.api.updateSettings({ drawButtonsOrder: order, drawButtonsHidden: hidden }),
      keys: () => this.toolKeyList(),
      saveKeys: (keys) => this.api.updateSettings({ toolKeys: keys }),
    }).open();
  }

  // A click on a button of the column: its menu shows, its first tool is chosen when it has tools, and a function that has a window opens it.
  protected chooseFunction(fn: DrawFunction): void {
    // The character has a window of its own and no menu: the active function and the tool stay as they were.
    if (fn.opens === `portrait`) {
      this.openPortrait(null);
      return;
    }
    if (fn.opens === `figure`) {
      this.openFigure(null);
      return;
    }
    // The numbers have a window of their own: the active function and the tool stay as they were.
    if (fn.opens === `numbers`) {
      this.openNumbers();
      return;
    }
    this.activeFn = fn.id;
    if (fn.tools.length > 0 && !fn.tools.includes(this.tool)) this.setTool(fn.tools[0] as Tool);
    this.lastTool = this.tool;
    this.lastPanel = ``;
    this.renderRail();
    this.syncPanel();
    if (fn.id === `display`) this.refreshDisplay();
    if (fn.opens === `icons`) void this.openIcons();
    else if (fn.opens === `images`) void this.openImages();
    else if (fn.opens === `library`) this.openLibrary();
    else if (fn.opens === `export`) this.openExport();
    // The emojis keep the focus in their hidden field (it receives what the panel of the system gives); every other function gives it back to the drawing.
    if (fn.opens === `emoji`) this.openEmoji();
    else this.contentEl.focus({ preventScroll: true });
  }

  // Builds the properties panel. It is made of sections, each one shown only for the elements it concerns (the edges for lines and arrows, the heads for arrows, the font for
  // texts, the fill and the width for everything but texts). Every choice is a pictogram; its name is the tooltip.
  protected buildProps(props: HTMLElement): void {
    this.panelButtons.length = 0;
    this.sections.length = 0;
    // The Point tool and the eraser: only the sizes are here, the shape of the point and the tip of the eraser are chosen in the floating menu of their button.
    const stampSec = this.section(props, `stamp`);
    this.sectionIcon(stampSec, `sketchnote-tampon`, t(`Motif du tampon`));
    this.slider(stampSec, t(`Taille`), t(`Taille de la forme`), MIN_STAMP_SIZE, 120, 1, (st) => st.stampSize, (v) => ({ stampSize: v }));


    const eraserSec = this.section(props, `eraser`);
    this.sectionIcon(eraserSec, `sketchnote-eraser`, t(`Gomme`));
    this.slider(eraserSec, t(`Taille`), t(`Taille de la gomme`), MIN_ERASE_SIZE, 120, 1, (st) => st.eraseSize, (v) => ({ eraseSize: v }));
    this.slider(eraserSec, t(`Densité`), t(`Densité : de un effacement léger à un effacement complet`), 10, 100, 5, (st) => Math.round(st.eraseDensity * 100), (v) => ({ eraseDensity: v / 100 }));

    // The section of the texts: the font (a list, each name written in its own font), the size and the alignment.
    const textSec = this.section(props, `text`);
    this.sectionIcon(textSec, `type`, t(`Police, taille et alignement`));
    const select = textSec.createEl(`select`, { cls: `dropdown sketchdraw-font` });
    select.setAttribute(`aria-label`, t(`Police`));
    select.addEventListener(`change`, () => this.change({ font: select.value }));
    this.fontSelect = select;
    this.refreshFontList();
    const sizes = textSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(sizes, `sketchnote-size-small`, t(`Texte petit`), (s) => s.fontSize === TEXT_SIZES.small, () => this.change({ fontSize: TEXT_SIZES.small }));
    this.panelButton(sizes, `sketchnote-size-medium`, t(`Texte moyen`), (s) => s.fontSize === TEXT_SIZES.medium, () => this.change({ fontSize: TEXT_SIZES.medium }));
    this.panelButton(sizes, `sketchnote-size-large`, t(`Texte grand`), (s) => s.fontSize === TEXT_SIZES.large, () => this.change({ fontSize: TEXT_SIZES.large }));
    this.panelButton(sizes, `sketchnote-size-huge`, t(`Texte très grand`), (s) => s.fontSize === TEXT_SIZES.huge, () => this.change({ fontSize: TEXT_SIZES.huge }));
    const aligns = textSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(aligns, `align-left`, t(`Aligné à gauche`), (s) => s.align === `left`, () => this.change({ align: `left` }));
    this.panelButton(aligns, `align-center`, t(`Centré`), (s) => s.align === `center`, () => this.change({ align: `center` }));
    this.panelButton(aligns, `align-right`, t(`Aligné à droite`), (s) => s.align === `right`, () => this.change({ align: `right` }));
    const formats = textSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(formats, `bold`, t(`Gras`), (s) => s.bold, () => this.change({ bold: !this.currentStyle().bold }));
    this.panelButton(formats, `italic`, t(`Italique`), (s) => s.italic, () => this.change({ italic: !this.currentStyle().italic }));
    const cases = textSec.createDiv({ cls: `sketchdraw-row` });
    this.textButton(cases, `Aa`, t(`Casse normale`), (s) => s.casing === `none`, () => this.change({ casing: `none` }));
    this.textButton(cases, `AA`, t(`Majuscules`), (s) => s.casing === `upper`, () => this.change({ casing: `upper` }));
    this.textButton(cases, `Aᴀ`, t(`Petites majuscules`), (s) => s.casing === `smallcaps`, () => this.change({ casing: `smallcaps` }));
    this.textColourRow(textSec);
    this.textBackRow(textSec);

    // An icon: its name, and the button that turns it into ordinary strokes (with a warning: it cannot be replaced by another icon afterwards).
    const iconSec = this.section(props, `icon`);
    this.sectionIcon(iconSec, `shapes`, t(`Icône`));
    this.iconName = iconSec.createDiv({ cls: `sketchdraw-slider-label` });
    // A button that turns the icon into strokes: it opens the warning first, and does nothing when the user cancels.
    this.panelButton(iconSec, `pen-line`, t(`Transformer en traits`), () => false, () => this.strokesFromIcons(() => undefined));

    // A picture: its file name, the crop mode (the handles cut the sides instead of stretching), the crop to undo and another file for the same picture.
    const imageSec = this.section(props, `image`);
    this.sectionIcon(imageSec, `image`, t(`Image`));
    this.imageName = imageSec.createDiv({ cls: `sketchdraw-slider-label` });
    this.panelButton(imageSec, `crop`, t(`Rogner : les poignées coupent les bords de l'image au lieu de l'étirer`), () => this.isCropping(), () => {
      this.cropMode = !this.cropMode;
      this.lastPanel = ``;
      this.renderUi();
      this.syncPanel();
    });
    const imageRow = imageSec.createDiv({ cls: `sketchdraw-row` });
    const whole = this.button(imageRow, `rotate-ccw`, t(`Rétablir l'image entière`), () => this.editPictures((el) => {
      const { crop: _c, ...rest } = el;
      void _c;
      return this.keepRatioAfterCrop(el, rest);
    }));
    whole.addClass(`sketchdraw-chip`);
    const other = this.button(imageRow, `replace`, t(`Choisir une autre image`), () => {
      new ImageModal(this.app, () => this.api.settings().imagesFolder, (path) => this.editPictures((el) => ({ ...el, path }))).open();
    });
    other.addClass(`sketchdraw-chip`);

    // A solid (a cube, a sphere...): where the light comes from, how different the faces are and how deep the solid is.
    const solidSec = this.section(props, `solid`);
    this.sectionIcon(solidSec, `box`, t(`Solide`));
    this.lightPad(solidSec, t(`Éclairage : déplacez la croix pour choisir d'où vient la lumière : au centre elle vient de face (Maj pour des pas de 15 degrés)`), () => [this.currentSolid().light, this.currentSolid().lightReach]);
    this.solidField(solidSec, `sun-moon`, t(`Contraste entre les faces, de 0 (toutes pareilles) à 100`), `contrast`, 5, ` %`);
    this.solidField(solidSec, `layers`, t(`Profondeur du solide`), `depth`, 5, ` %`);
    this.solidField(solidSec, `box`, t(`Perspective : à 0 les arêtes restent parallèles, puis elles se rapprochent de plus en plus en s'éloignant`), `perspective`, 5, ` %`);

    // The colours: a row for the line and a row for the fill, each with the colours of the palette of the page and the colour of the object (that opens the window of the colours).
    const colour = this.section(props, `colour`);
    const colourLabel = this.sectionIcon(colour, `pencil-line`, t(`Couleur`));
    const outlineTitle = this.heading(colour, t(`Contour`));
    this.colourRow(colour, `stroke`);
    this.syncers.push(() => {
      const kinds = panelKinds(this.tool, this.selectedElements());
      const textOnly = kinds.size > 0 && [...kinds].every((k) => k === `text` || k === `free-text`);
      colourLabel?.setText(textOnly ? t(`Couleur du texte`) : t(`Couleur`));
      outlineTitle.toggleClass(`sketchdraw-hidden`, textOnly);
    });

    // The brush of the pen: one menu, then how much paint it puts and, for the nib, its angle. The thickness is the one of every line.
    const brushSec = this.section(props, `brush`);
    this.sectionIcon(brushSec, `paintbrush`, t(`Pinceau`));
    // Opens or closes the floating menu of the brushes, to change brush without going back to the button of the pen.
    const brushChoice = brushSec.createEl(`button`, { cls: `sketchdraw-choice` });
    brushChoice.setAttribute(`aria-label`, t(`Choisir un autre pinceau : ouvre ou ferme la liste des pinceaux`));
    const brushSample = brushChoice.createSpan({ cls: `sketchdraw-choice-sample` });
    const brushText = brushChoice.createSpan({ cls: `sketchdraw-choice-name` });
    setIcon(brushChoice.createSpan(), `chevron-right`);
    brushChoice.addEventListener(`click`, () => {
      DrawEditor.brushOpen = !DrawEditor.brushOpen;
      this.syncFlyout();
      this.contentEl.focus({ preventScroll: true });
    });
    let drawnBrush = ``;
    this.syncers.push((s) => {
      // The button shows the stroke that the chosen brush draws, in the colour of the line.
      brushSample.style.color = s.stroke;
      if (s.brush === drawnBrush) return;
      drawnBrush = s.brush;
      brushSample.empty();
      this.brushPreview(brushSample, s.brush);
      brushText.setText(brushName(s.brush));
    });
    for (const def of BRUSH_SLIDERS) {
      this.slider(brushSec, brushSliderShort(def.param), brushSliderLabel(def.param), def.min, def.max, def.step, (s) => Math.round(s[def.field] * def.scale), (v) => ({ [def.field]: v / def.scale }), (s) => BRUSH_DEFS[s.brush].params.includes(def.param) && (def.param !== `dynamics` || this.penSettings()));
    }
    // Everything that makes the brush is in this one group: the thickness, the regularity and the opacity are here too, in the same order as the other sliders (the groups of the thickness,
    // of the regularity and of the opacity are left out while the brush is shown).
    this.slider(brushSec, t(`Épaisseur`), t(`Épaisseur`), MIN_WIDTH, MAX_WIDTH, 1, (s) => Math.round(s.strokeWidth), (v) => ({ strokeWidth: v }), () => this.penSettings());
    this.slider(brushSec, t(`Régularité`), t(`Régularité du tracé : 0 pour un tracé à main levée, 5 pour une forme parfaite`), 0, MAX_REGULARITY * 10, 1, (s) => Math.round(s.regularity * 10), (v) => ({ regularity: v / 10 }), () => this.penSettings());
    this.slider(brushSec, t(`Opacité`), t(`Opacité de l'élément`), 5, 100, 5, (s) => Math.round(s.opacity * 100), (v) => ({ opacity: v / 100 }), () => this.penSettings());

    const widthSec = this.section(props, `width`);
    this.sectionIcon(widthSec, `sketchnote-width-medium`, t(`Épaisseur`));
    const widths = widthSec.createDiv({ cls: `sketchdraw-row` });
    for (const w of WIDTH_CHOICES) {
      const b = widths.createEl(`button`, { cls: `sketchdraw-chip sketchdraw-width-choice` });
      b.setAttribute(`aria-label`, `${t(`Épaisseur`)} ${w} px`);
      const line = b.createSpan({ cls: `sketchdraw-width-line` });
      line.style.height = `${Math.min(10, Math.max(1, Math.round(w * 0.65)))}px`;
      b.addEventListener(`click`, () => {
        this.change({ strokeWidth: w });
        this.contentEl.focus({ preventScroll: true });
      });
      this.panelButtons.push({ el: b, test: (s) => Math.round(s.strokeWidth) === w });
    }
    this.slider(widthSec, t(`Épaisseur`), t(`Épaisseur`), MIN_WIDTH, MAX_WIDTH, 1, (s) => Math.round(s.strokeWidth), (v) => ({ strokeWidth: v }));
    widthSec.parentElement?.addClass(`is-named-above`);

    const dashSec = this.section(props, `dash`);
    this.sectionIcon(dashSec, `sketchnote-line-dashed`, t(`Style du trait`));
    const dashes = dashSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(dashes, `sketchnote-line-solid`, t(`Trait continu`), (s) => s.border !== `none` && s.lineStyle === `solid`, () => this.chooseLine(`solid`));
    this.panelButton(dashes, `sketchnote-line-dashed`, t(`Tirets`), (s) => s.border !== `none` && s.lineStyle === `dashed`, () => this.chooseLine(`dashed`));
    this.panelButton(dashes, `sketchnote-line-dotted`, t(`Pointillés`), (s) => s.border !== `none` && s.lineStyle === `dotted`, () => this.chooseLine(`dotted`));

    // Sections shown only for lines and arrows: the edges, then the head at each end of an arrow.
    const edgeSec = this.section(props, `edges`);
    this.sectionIcon(edgeSec, `sketchnote-edge-round`, t(`Bords`));
    const edges = edgeSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(edges, `sketchnote-edge-sharp`, t(`Bords droits`), (s) => !s.rounded, () => this.change({ rounded: false }));
    this.panelButton(edges, `sketchnote-edge-round`, t(`Bords arrondis`), (s) => s.rounded, () => this.change({ rounded: true }));
    // The heads: one drop-down menu for each end, each one showing the head that is chosen and listing the six shapes.
    // The taper of lines and arrows: from a line of constant width to one that is as wide as set at its start and ends in a point (the tip of an arrow).
    const taperSec = this.section(props, `taper`);
    this.sectionIcon(taperSec, `sketchnote-taper`, t(`Fuselage`), false);
    this.slider(taperSec, t(`Fuselage`), t(`Fuselage : de pas fuselé à fin au bout de la flèche`), 0, 100, 1, (s) => Math.round(s.taper * 100), (v) => ({ taper: v / 100 }));
    const headSec = this.section(props, `heads`);
    this.sectionIcon(headSec, `sketchnote-head-arrow`, t(`Pointes`));
    const headRow = headSec.createDiv({ cls: `sketchdraw-row` });
    this.dropdown(headRow, t(`Pointe au début`), HEADS, (v) => headIcon(`start`, v), headName, (s) => s.startHead, (v) => ({ startHead: v }));
    this.dropdown(headRow, t(`Pointe à la fin`), HEADS, (v) => headIcon(`end`, v), headName, (s) => s.endHead, (v) => ({ endHead: v }));
    // How the heads that have an inside are drawn: outline only, filled with no border, or filled with a border (the fill is the colour of the fill of the arrow).
    this.panelButton(headRow, `sketchnote-head-look-outline`, t(`Pointe en contour seul`), (s) => s.headLook === `outline`, () => this.change({ headLook: `outline` }));
    this.panelButton(headRow, `sketchnote-head-look-solid`, t(`Pointe pleine, sans bordure`), (s) => s.headLook === `solid`, () => this.change({ headLook: `solid` }));
    this.panelButton(headRow, `sketchnote-head-look-bordered`, t(`Pointe pleine avec bordure`), (s) => s.headLook === `bordered`, () => this.change({ headLook: `bordered` }));

    const lookSec = this.section(props, `look`);
    this.sectionIcon(lookSec, `brush`, t(`Style à main levée`), false);
    // From 0 (a clean line) to the most imperfect: the more it is, the less straight the lines are.
    this.slider(lookSec, t(`Imperfection du trait`), t(`Imperfection du tracé : 0 pour un trait net`), 0, MAX_ROUGHNESS * 10, 1, (s) => Math.round(s.roughness * 10), (v) => ({ roughness: v / 10 }));

    // The pen: from a stroke as drawn (0) to the clean shape it was meant to be (a line, a circle, a rectangle, a triangle). It is the only choice made before drawing that is kept.
    const regularSec = this.section(props, `regularity`);
    this.sectionIcon(regularSec, `pencil-ruler`, t(`Régularité du tracé`), false);
    this.slider(regularSec, t(`Régularité`), t(`Régularité du tracé : 0 pour un tracé à main levée, 5 pour une forme parfaite`), 0, MAX_REGULARITY * 10, 1, (s) => Math.round(s.regularity * 10), (v) => ({ regularity: v / 10 }));

    // The border of the shapes: one drop-down menu, then the corners of a rectangle.
    const cornerSec = this.section(props, `corners`);
    cornerSec.parentElement?.addClass(`is-inline`);
    this.sectionIcon(cornerSec, `sketchnote-corner-round`, t(`Angles`));
    const corners = cornerSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(corners, `sketchnote-corner-square`, t(`Coins carrés`), (s) => s.radius === 0, () => this.change({ radius: CORNER_RADII.square }));
    this.panelButton(corners, `sketchnote-corner-slight`, t(`Coins légèrement arrondis`), (s) => s.radius > 0 && s.radius <= 20, () => this.change({ radius: CORNER_RADII.slight }));
    this.panelButton(corners, `sketchnote-corner-round`, t(`Coins arrondis`), (s) => s.radius > 20 && s.radius <= 100, () => this.change({ radius: CORNER_RADII.round }));
    this.panelButton(corners, `sketchnote-corner-pill`, t(`Coins très arrondis`), (s) => s.radius > 100, () => this.change({ radius: CORNER_RADII.pill }));
    const borderSec = this.section(props, `border`);
    borderSec.parentElement?.addClass(`is-inline`);
    this.sectionIcon(borderSec, `sketchnote-border-double`, t(`Bordure`));
    const borderRow = borderSec.createDiv({ cls: `sketchdraw-row` });
    this.dropdown(borderRow, t(`Bordure`), BORDER_KINDS, (v) => `sketchnote-border-${v}`, borderName, (s) => s.border, (v) => ({ border: v }), true);
    const fillSec = this.section(props, `fill`);
    this.sectionIcon(fillSec, `paint-bucket`, t(`Couleur`));
    this.heading(fillSec, t(`Remplissage`));
    this.colourRow(fillSec, `fill`);
    const pattern = fillSec.createEl(`select`, { cls: `dropdown sketchdraw-pattern` });
    pattern.setAttribute(`aria-label`, t(`Motif du remplissage`));
    const patternNames: Record<FillStyle, string> = { solid: t(`Remplissage uni`), hachure: t(`Hachures au crayon`), [`hachure-wide`]: t(`Hachures au feutre`), dots: t(`Points`), grid: t(`Quadrillage`) };
    for (const style of FILL_STYLES) {
      const option = pattern.createEl(`option`, { text: patternNames[style] });
      option.value = style;
    }
    pattern.addEventListener(`change`, () => {
      const value = pattern.value as FillStyle;
      if (FILL_STYLES.includes(value)) this.change({ fillStyle: value });
      this.contentEl.focus({ preventScroll: true });
    });
    this.syncers.push((s) => {
      pattern.value = s.fillStyle;
      pattern.toggleClass(`sketchdraw-hidden`, s.fill === null);
    });
    // How close the strokes of a pattern are, whatever their regularity.
    this.slider(fillSec, t(`Espacement des hachures`), t(`Espacement des hachures, en pourcentage de l'espacement habituel : plus petit, les traits sont plus serrés`), 50, 250, 10, (s) => Math.round(s.fillSpacing * 100), (v) => ({ fillSpacing: v / 100 }), (s) => s.fill !== null && s.fillStyle !== `solid`);
    // The direction of the hatching.
    this.slider(fillSec, t(`Angle des hachures`), t(`Angle des hachures en degrés depuis l'horizontale (celle de chaque face, pour une forme 3D)`), 0, 180, 1, (s) => (this.hatchesRings() ? s.ringAngle : s.fillAngle), (v) => (this.hatchesRings() ? { ringAngle: v } : { fillAngle: v }), (s) => s.fill !== null && s.fillStyle !== `solid` && s.fillStyle !== `dots`);
    // The imperfection of the fill, apart from the one of the line: a solid fill is coloured with strokes, the other patterns are drawn less regularly.
    this.slider(fillSec, t(`Imperfection du remplissage`), t(`Imperfection du remplissage : un remplissage uni est plein de 0 à 3, puis de plus en plus de blanc apparaît entre les traits`), 0, MAX_ROUGHNESS * 10, 1, (s) => Math.round(s.fillRoughness * 10), (v) => ({ fillRoughness: v / 10 }), (s) => s.fill !== null);

    // The distortion of a text and its vertical writing: one menu, a slider for the strength (only with a distortion) and a box to check.
    const warpGroup = this.section(props, `warp`);
    const warpSec = this.collapsible(warpGroup, t(`Déformation et relief 3D`), `warp`);
    const warpRow = warpSec.createDiv({ cls: `sketchdraw-row` });
    this.dropdown(warpRow, t(`Déformation du texte`), [`none`, ...WARP_KINDS] as (WarpKind | `none`)[], (v) => `sketchnote-warp-${v}`, warpName, (s) => s.warp, (v) => ({ warp: v }), true);
    this.slider(warpSec, t(`Intensité`), t(`Intensité de la déformation : d'un sens à l'autre, 0 pour aucune`), -100, 100, 5, (s) => Math.round(s.warpAmount * 100), (v) => ({ warpAmount: v / 100 }), (s) => s.warp !== `none`);
    // The text of a shape turns on its own, without the shape (a text of its own is turned with its handle).
    this.slider(warpSec, t(`Rotation du texte dans la forme`), t(`Rotation du texte dans la forme, en degrés : la forme ne tourne pas`), -180, 180, 5, (s) => s.textAngle, (v) => ({ textAngle: v }), () => panelKinds(this.tool, this.selectedElements()).has(`shape-text`));
    this.checkbox(warpSec, `align-vertical-space-around`, t(`Texte vertical`), (s) => s.vertical, (on) => ({ vertical: on }), true);
    // The relief (3D) of the text: its thickness, where the light comes from (the relief goes the other way) and how the colour of the sides is moved from its automatic shade.
    this.slider(warpSec, t(`Épaisseur 3D`), t(`Épaisseur du relief des lettres, en pixels (0 pour aucun)`), 0, 30, 1, (s) => s.relief, (v) => ({ relief: v }));
    this.lightPad(warpSec, t(`Éclairage du relief : déplacez la croix pour choisir d'où vient la lumière : au centre elle vient de face (Maj pour des pas de 15 degrés)`), (st) => [st.reliefLight, st.reliefReach], (st) => st.relief > 0);
    this.slider(warpSec, t(`Couleur des côtés`), t(`Couleur des côtés du relief : 0 pour la teinte automatique, vers la gauche plus sombre, vers la droite plus claire`), -100, 100, 5, (s) => s.reliefTone, (v) => ({ reliefTone: v }), (s) => s.relief > 0);

    // 0 is opaque. For a shape it is the transparency of the fill (the border stays sharp), for anything else the transparency of the whole element.
    const transparencySec = this.section(props, `transparency`);
    this.sectionIcon(transparencySec, `sketchnote-opacity`, t(`Transparence`), false);
    this.slider(transparencySec, t(`Transparence`), t(`Transparence`), 0, 100, 5, (s) => Math.round((s.transparency * 100) / 5) * 5, (v) => ({ transparency: v / 100 }));

    // The effects of every element: the opacity, then the shadow and the reflection, which are checked to be used and then unfold their settings.
    const effectSec = this.section(props, `effects`);
    const effectBody = this.collapsible(effectSec, t(`Effets : ombre, reflet`), `effects`);
    const opacityBox = effectBody.createDiv({ cls: `sketchdraw-subgroup` });
    this.opacityBox = opacityBox;
    const shadowBox = effectBody.createDiv({ cls: `sketchdraw-subgroup` });
    const reflectBox = effectBody.createDiv({ cls: `sketchdraw-subgroup` });
    this.slider(opacityBox, t(`Opacité de l'élément`), t(`Opacité de l'élément`), 5, 100, 5, (s) => Math.round(s.opacity * 100), (v) => ({ opacity: v / 100 }));
    this.checkbox(shadowBox, `sketchnote-shadow-soft`, t(`Ombre`), (s) => s.shadow, (on) => ({ shadow: on }), true);
    const shadowOn = (s: ToolStyle): boolean => s.shadow;
    this.slider(shadowBox, t(`Éloignement de l'ombre`), t(`Éloignement de l'ombre`), 0, SHADOW_MAX_DISTANCE, 1, (s) => s.shadowDistance, (v) => ({ shadowDistance: v }), shadowOn);
    this.slider(shadowBox, t(`Flou de l'ombre`), t(`Flou de l'ombre`), 0, SHADOW_MAX_BLUR, 1, (s) => s.shadowBlur, (v) => ({ shadowBlur: v }), shadowOn);
    this.slider(shadowBox, t(`Densité de l'ombre`), t(`Densité de l'ombre : plus ou moins sombre`), 5, 100, 5, (s) => Math.round(s.shadowOpacity * 100), (v) => ({ shadowOpacity: v / 100 }), shadowOn);
    this.shadowColorButton(shadowBox, shadowOn);
    this.checkbox(reflectBox, `sketchnote-reflection`, t(`Reflet`), (s) => s.reflection, (on) => ({ reflection: on }), true);
    const reflectOn = (s: ToolStyle): boolean => s.reflection;
    this.slider(reflectBox, t(`Profondeur du reflet`), t(`Profondeur du reflet : la part de l'élément reflétée`), 10, 100, 5, (s) => Math.round(s.reflectionDepth * 100), (v) => ({ reflectionDepth: v / 100 }), reflectOn);
    this.slider(reflectBox, t(`Dégradé du reflet`), t(`Dégradé du reflet : de pas de dégradé à un reflet qui disparaît`), 0, 100, 5, (s) => Math.round(s.reflectionFade * 100), (v) => ({ reflectionFade: v / 100 }), reflectOn);
    this.slider(reflectBox, t(`Éloignement du reflet`), t(`Éloignement du reflet : de bord à bord à un reflet éloigné`), 0, 100, 5, (s) => Math.round(s.reflectionGap * 100), (v) => ({ reflectionGap: v / 100 }), reflectOn);

    // A shape that was deformed with Ctrl: a button puts it back as it was (the same box, the usual outline).
    const deformSec = this.section(props, `deform`);
    this.sectionIcon(deformSec, `shapes`, t(`Forme déformée`));
    this.panelButton(deformSec, `rotate-ccw`, t(`Rétablir la forme d'origine`), () => false, () => this.restoreShapes());

    // A free shape: its corners can be angular or rounded, all together or some points only (the points are chosen in the edition of the points).
    const smoothSec = this.section(props, `smooth`);
    this.sectionIcon(smoothSec, `spline`, t(`Angles`));
    const smoothRow = smoothSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(smoothRow, `spline`, t(`Tout arrondir : tous les points de la forme deviennent des courbes`), () => false, () => this.roundShapes(true, false));
    this.panelButton(smoothRow, `square`, t(`Tout rendre anguleux : tous les points de la forme redeviennent des angles`), () => false, () => this.roundShapes(false, false));
    const pointRow = smoothSec.createDiv({ cls: `sketchdraw-row` });
    this.panelButton(pointRow, `circle-dot`, t(`Arrondir le point choisi : double-cliquez sur la forme, cliquez sur un point (Maj pour plusieurs) puis sur ce bouton`), () => false, () => this.roundShapes(true, true));
    this.panelButton(pointRow, `diamond`, t(`Rendre le point choisi anguleux`), () => false, () => this.roundShapes(false, true));

    // Lines that are the strokes of an outline (for instance a picture turned into lines): a button joins the ones that touch and closes them into a free shape that can be filled.
    const outlineSec = this.section(props, `outline`);
    this.sectionIcon(outlineSec, `sketchnote-freeshape`, t(`Contour`));
    this.panelButton(outlineSec, `sketchnote-freeshape`, t(`Fermer en forme libre : relie les traits sélectionnés qui se touchent et ferme le contour, pour pouvoir le remplir`), () => false, () => this.closeOutlines());

    // The display of the drawing, then what acts on the selection (group, lock, duplicate, mirror, levels, delete): the last group of the ribbon, shown with every button as soon as
    // something is selected.
    const displaySec = this.section(props, `display`);
    this.buildDisplaySection(displaySec);
    // The keys of the tools: a button that shows or hides the small floating menu that lists them.
    const keysSec = this.section(props, `shortcuts`);
    this.sectionIcon(keysSec, `keyboard`, t(`Raccourcis clavier`));
    const keysButton = keysSec.createEl(`button`, { cls: `sketchdraw-chip` });
    setIcon(keysButton, `keyboard`);
    keysButton.setAttribute(`aria-label`, t(`Raccourcis clavier`));
    keysButton.toggleClass(`is-active`, DrawEditor.shortcutsShown);
    keysButton.addEventListener(`click`, () => {
      DrawEditor.shortcutsShown = !DrawEditor.shortcutsShown;
      this.syncShortcuts();
      this.contentEl.focus({ preventScroll: true });
    });
    this.shortcutsToggle = keysButton;
    this.refreshPastilles();
  }

  // Tells whether the menu is about shapes (a rectangle, an ellipse, a bubble, a picture...), whose border can be taken away.
  protected shapeContext(): boolean {
    const kinds = panelKinds(this.tool, this.selectedElements());
    return [...kinds].some((k) => [`rect`, `diamond`, `ellipse`, `triangle`, `bubble`, `festoon`, `image`, `freeshape`, `new-freeform`].includes(k));
  }

  // A click on a type of line. For a shape, a click on the type that is on takes the border away, and a click on another type puts the border back; a line or an arrow only changes type.
  protected chooseLine(style: `solid` | `dashed` | `dotted`): void {
    const s = this.currentStyle();
    const shape = this.shapeContext();
    if (shape && s.border !== `none` && s.lineStyle === style) {
      this.change({ border: `none` });
      return;
    }
    this.change({ lineStyle: style, ...(shape && s.border === `none` ? { border: `simple` as const } : {}) });
  }

  // The sections of the panel, each with the test that tells for which kind of element it is shown.
  protected readonly sections: { el: HTMLElement; name: PanelSection }[] = [];
  // Functions that show the current style in parts of the panel that are drawn by hand.
  protected readonly syncers: ((s: ToolStyle) => void)[] = [];
  protected readonly dropdowns: { el: HTMLElement; label: string; icon: (s: ToolStyle) => string; name: (s: ToolStyle) => string; shown?: (s: ToolStyle) => string }[] = [];
  protected fontSelect: HTMLSelectElement | null = null;

  // Adds a section to the panel.
  // A group of the menu, like a group of a ribbon: its choices (the body, which the caller fills) and, under them, its name (added by sectionIcon).
  protected section(props: HTMLElement, name: PanelSection): HTMLElement {
    const el = props.createDiv({ cls: `sketchdraw-section` });
    this.sections.push({ el, name });
    return el.createDiv({ cls: `sketchdraw-group-body` });
  }

  // The boxes to check of the panel (the shadow and the reflection): each one reads its state from the style that the panel shows and changes the style when it is checked.
  protected readonly checks: { input: HTMLInputElement; read: (s: ToolStyle) => boolean }[] = [];
  // The parts of the panel that show only when a test is true for the style (the colour of the shadow).
  protected readonly folds: { el: HTMLElement; visible: (s: ToolStyle) => boolean }[] = [];
  protected shadowSwatch: HTMLElement | null = null;

  // Adds a button that is switched on and off (the shadow, the reflection): a pictogram, lit when it is on; its name is the tooltip.
  protected checkbox(parent: HTMLElement, icon: string, label: string, read: (s: ToolStyle) => boolean, write: (on: boolean) => StylePatch, named = false): void {
    this.panelButton(parent, icon, label, read, () => this.change(write(!read(this.currentStyle()))));
    if (!named) return;
    const added = this.panelButtons[this.panelButtons.length - 1].el;
    added.addClass(`is-named`);
    added.createSpan({ cls: `sketchdraw-chip-word`, text: label });
  }

  // Adds the colour of the shadow: a round swatch that shows it. A double click opens the colour window to change it.
  protected shadowColorButton(parent: HTMLElement, visible: (s: ToolStyle) => boolean): void {
    const row = parent.createDiv({ cls: `sketchdraw-row sketchdraw-shadow-colour` });
    const b = row.createEl(`button`, { cls: `sketchdraw-swatch` });
    b.setAttribute(`aria-label`, `${t(`Couleur de l'ombre`)} : ${t(`double clic pour changer`)}`);
    b.addEventListener(`dblclick`, () => {
      new ColorModal(
        this.app,
        this.currentStyle().shadowColor,
        (choice: ColorChoice) => {
          if (choice.color !== null) this.change({ shadowColor: choice.color });
        },
        { palette: this.paletteOf() },
      ).open();
    });
    this.shadowSwatch = b;
    this.folds.push({ el: row, visible });
  }

  // The fields and sliders of the panel. Each one reads its value from the style that the panel shows, and changes the style when it is changed; it can be hidden when it does not apply.
  protected readonly sliders: { wrap: HTMLElement; set: (v: number) => void; read: (s: ToolStyle) => number; visible?: (s: ToolStyle) => boolean }[] = [];

  // Adds a setting with a slider: its name, its value (that can be typed) and the slider. `help` is the longer explanation, shown as the tooltip.
  protected slider(parent: HTMLElement, label: string, help: string, min: number, max: number, step: number, read: (s: ToolStyle) => number, write: (v: number) => StylePatch, visible?: (s: ToolStyle) => boolean): void {
    const unit = FIELD_KINDS[label]?.unit ?? ``;
    const row = sliderRow({ parent, label, help, min, max, step, unit, onChange: (v) => this.change(write(v)), onDone: () => this.contentEl.focus({ preventScroll: true }) });
    this.sliders.push({ wrap: row.el, set: (v) => row.set(v), read, visible });
  }

  // Draws a stroke made with a brush in a small picture, in the colour of the text. The pictograms are drawn with the same code as the brushes themselves, so that they look
  // like what the brush makes.
  protected brushPreview(host: HTMLElement, brush: BrushKind): void {
    const svg = svgEl(`svg`, { viewBox: `0 0 100 40`, class: `sketchdraw-brush-preview`, preserveAspectRatio: `xMidYMid meet` }, host);
    const params = paramsOf(brush, {});
    if (brush === `round`) {
      const pts = previewPoints();
      svgEl(`path`, { d: `M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(` L`)}`, fill: `none`, stroke: `currentColor`, "stroke-width": 3.2, "stroke-linecap": `round`, "stroke-linejoin": `round` }, svg);
      return;
    }
    const made = brushMake({ brush, points: previewPoints(), width: BRUSH_DEFS[brush].previewWidth, color: `currentColor`, seed: 7, params, dynamic: true });
    // The gaps of a brush with little paint on it, as in the drawing.
    let masked: Element = svg;
    if (made.holes !== ``) {
      previewCount++;
      const mid = `skpm${previewCount}`;
      const mask = svgEl(`mask`, { id: mid, maskUnits: `userSpaceOnUse`, x: -10, y: -10, width: 120, height: 60 }, svgEl(`defs`, {}, svg));
      svgEl(`rect`, { x: -10, y: -10, width: 120, height: 60, fill: `#ffffff` }, mask);
      svgEl(`path`, { d: made.holes, fill: `#000000`, stroke: `none` }, mask);
      masked = svgEl(`g`, { mask: `url(#${mid})` }, svg);
    }
    for (const piece of made.pieces) {
      let into: Element = masked;
      if (piece.blur) {
        // A brush with a soft edge is drawn with its blur in the picture too.
        previewCount++;
        const id = `skpv${previewCount}`;
        const filter = svgEl(`filter`, { id, filterUnits: `userSpaceOnUse`, x: -10, y: -10, width: 120, height: 60 }, svgEl(`defs`, {}, svg));
        svgEl(`feGaussianBlur`, { stdDeviation: piece.blur }, filter);
        into = svgEl(`g`, { filter: `url(#${id})` }, masked);
      }
      svgEl(`path`, { d: piece.d, stroke: piece.stroke, "stroke-width": piece.strokeWidth, fill: piece.fill, opacity: piece.opacity, "stroke-linecap": `round` }, into);
    }
  }

  // Adds a drop-down menu: a button that shows the choice that is made (its pictogram, its name as the tooltip) and opens the list of choices, each with its pictogram. The
  // fewer menus the better: only the choices that have too many shapes for buttons go into a menu.
  protected dropdown<V extends string>(parent: HTMLElement, label: string, values: V[], icon: (v: V) => string, name: (v: V) => string, read: (s: ToolStyle) => V, write: (v: V) => StylePatch, showName = false): void {
    const button = parent.createEl(`button`, { cls: `sketchdraw-chip sketchdraw-menu` });
    button.addEventListener(`click`, (e) => {
      const current = read(this.currentStyle());
      const menu = new Menu();
      for (const value of values) {
        menu.addItem((item) =>
          item
            .setTitle(name(value))
            .setIcon(icon(value))
            .setChecked(value === current)
            .onClick(() => {
              this.change(write(value));
              this.contentEl.focus({ preventScroll: true });
            }),
        );
      }
      menu.showAtMouseEvent(e);
    });
    void showName;
    this.dropdowns.push({ el: button, label, icon: (s) => icon(read(s)), name: (s) => `${label} : ${name(read(s))}` });
  }

  // Fills the list of fonts: the built-in fonts, then the imported ones, each name in its own font.
  protected refreshFontList(): void {
    const select = this.fontSelect;
    if (!select) return;
    select.empty();
    for (const f of this.api.fonts.entries()) {
      const option = select.createEl(`option`, { text: f.name });
      option.value = f.id;
      option.style.fontFamily = fontStack(f.id);
    }
    select.value = this.currentStyle().font;
  }

  // Shows the sections that concern the kind of element selected or about to be drawn.
  // Tells whether what is worked on is drawn with the pen (a line or an arrow has its own groups for the thickness and the opacity, and no regularity).
  private penSettings(): boolean {
    const kinds = panelKinds(this.tool, this.selectedElements());
    return kinds.has(`freedraw`) || kinds.has(`freedraw-closed`);
  }

  protected syncSections(): void {
    const kinds = panelKinds(this.tool, this.selectedElements());
    const fn = drawFunctions().find((f) => f.id === this.activeFn);
    const allowed = new Set<string>(fn ? fn.sections : []);
    let any = false;
    // The group of the brush of a pen holds its thickness, regularity and opacity; a line or an arrow keeps its own groups for them.
    const brushShown = allowed.has(`brush`) && sectionShown(`brush`, kinds) && this.penSettings();
    // A line or an arrow drawn with a brush has no dashes and no tapering.
    const brushedLine = !this.penSettings() && sectionShown(`brush`, kinds) && this.currentStyle().brush !== `round`;
    this.opacityBox?.toggleClass(`sketchdraw-hidden`, brushShown);
    for (const sec of this.sections) {
      // A section is shown when the active function has it and it concerns what is selected (or the tool).
      let shown = allowed.has(sec.name) && sectionShown(sec.name, kinds) && this.sectionAllowed(sec.name);
      // The group of the brush holds the thickness and the regularity: their own groups are left out while it is shown.
      if (brushShown && (sec.name === `width` || sec.name === `regularity`)) shown = false;
      if (brushedLine && (sec.name === `dash` || sec.name === `taper`)) shown = false;
      sec.el.toggleClass(`sketchdraw-hidden`, !shown);
      if (shown) any = true;
      // The settings of a locked selection cannot be changed.
      sec.el.toggleClass(`sketchdraw-idle`, sec.name !== `display` && this.selected.size > 0 && allLocked(this.elementsOf(this.doc), this.selected));
    }
    this.syncWindow(any);
  }

  // Names the window after what is worked on, and shows it only when there is something to set.
  private syncWindow(any: boolean): void {
    const panel = this.panel;
    if (!panel) return;
    const nothing = (this.tool === `select` || this.tool === `hand`) && this.selected.size === 0 && this.activeFn !== `display`;
    const title = panelTitle(this.tool, this.selectedElements());
    const naming = this.windowNaming(title.kind, title.count);
    panel.setTitle(naming.icon, naming.text);
    panel.setShown(any && !nothing);
    this.syncPaletteButton();
  }

  // The pictogram and the name that the header of the window shows.
  private windowNaming(kind: PanelKind, count: number): { icon: string; text: string } {
    const fn = (id: DrawFunctionId): { icon: string; text: string } => {
      const f = drawFunctions().find((x) => x.id === id);
      return { icon: f?.icon ?? `sliders-horizontal`, text: f?.name() ?? `` };
    };
    if (kind === `several`) return { icon: `group`, text: t(`{0} éléments`, count) };
    if (kind === `picto`) return { icon: `shapes`, text: t(`Picto`) };
    if (kind === `image`) return { icon: `image`, text: t(`Image`) };
    if (kind === `element` || kind === `none`) return fn(this.activeFn);
    return fn(kind);
  }

  // Names a section of the panel: the name is written above its settings (unless `written` is false, when the settings name themselves). Returns the written name.
  protected sectionIcon(parent: HTMLElement, icon: string, label: string, written = true): HTMLElement | null {
    void icon;
    const group = parent.classList.contains(`sketchdraw-group-body`) && parent.parentElement ? parent.parentElement : parent;
    group.setAttribute(`aria-label`, label);
    if (!written) return null;
    const name = group.createDiv({ cls: `sketchdraw-lab`, text: label });
    group.insertBefore(name, group.firstChild);
    return name;
  }

  // The title of a group of settings (the line, the fill), written above its first section.
  private heading(body: HTMLElement, label: string): HTMLElement {
    const section = body.parentElement ?? body;
    const title = section.createDiv({ cls: `sketchdraw-heading`, text: label });
    section.insertBefore(title, section.firstChild);
    return title;
  }

  // Settings that are seen less often are folded under their name; the choice is kept while the application runs.
  private static readonly unfolded = new Set<string>();

  protected collapsible(parent: HTMLElement, label: string, key: string): HTMLElement {
    const toggle = parent.createEl(`button`, { cls: `sketchdraw-collapse` });
    toggle.createSpan({ text: label });
    const chevron = toggle.createSpan();
    const body = parent.createDiv({ cls: `sketchdraw-collapse-body` });
    const show = (): void => {
      const open = DrawEditor.unfolded.has(key);
      body.toggleClass(`sketchdraw-hidden`, !open);
      chevron.empty();
      setIcon(chevron, open ? `chevron-down` : `chevron-right`);
    };
    toggle.addEventListener(`click`, () => {
      if (!DrawEditor.unfolded.delete(key)) DrawEditor.unfolded.add(key);
      show();
      this.panel?.place();
      this.contentEl.focus({ preventScroll: true });
    });
    show();
    return body;
  }

  // The row of the colours of the line or of the fill: (for the fill) no colour, then the first colours of the palette of the page, then the colour of the object, which opens the
  // window of the colours. The colour in use is outlined.
  protected colourRow(parent: HTMLElement, what: `stroke` | `fill`): void {
    const row = parent.createDiv({ cls: `sketchdraw-swatches` });
    const quick = row.createDiv({ cls: `sketchdraw-swatches-quick` });
    row.createSpan({ cls: `sketchdraw-swatch-divider` });
    const current = this.pastille(row, what === `stroke` ? t(`Autre couleur du trait`) : t(`Autre couleur du remplissage`), () => (what === `stroke` ? this.openStrokeColor() : this.openFillColor()));
    if (what === `stroke`) this.strokePastille = current;
    else this.fillPastille = current;
    let drawn = ``;
    const buttons: { el: HTMLElement; color: string | null }[] = [];
    this.syncers.push((s) => {
      const palette = this.paletteOf().filter((c) => isSafeColor(c)).slice(0, what === `stroke` ? 5 : 4);
      const key = palette.join(`,`);
      if (key !== drawn) {
        drawn = key;
        quick.empty();
        buttons.length = 0;
        for (const color of what === `stroke` ? palette : [null, ...palette]) {
          const b = quick.createEl(`button`, { cls: `sketchdraw-swatch sketchdraw-quick` });
          if (color === null) b.addClass(`is-clear`);
          else b.style.background = color;
          b.setAttribute(`aria-label`, color === null ? t(`Aucun remplissage`) : color);
          b.addEventListener(`click`, () => {
            const style = this.currentStyle();
            if (what === `stroke`) this.change({ stroke: color ?? style.stroke, ...(this.shapeContext() && style.border === `none` ? { border: `simple` as const } : {}) });
            else this.change(color === null ? { fill: null } : { fill: color, fillStyle: style.fillStyle });
            this.contentEl.focus({ preventScroll: true });
          });
          buttons.push({ el: b, color });
        }
      }
      for (const b of buttons) {
        const active = what === `stroke` ? s.border !== `none` && b.color !== null && toHex6(s.stroke) === toHex6(b.color) : b.color === null ? s.fill === null : s.fill !== null && toHex6(s.fill) === toHex6(b.color);
        b.el.toggleClass(`is-active`, active);
      }
    });
  }

  // Adds a pictogram button of the panel that shows as active when its test is true for the current style.
  protected panelButton(parent: HTMLElement, icon: string, label: string, test: (s: ToolStyle) => boolean, onClick: () => void): void {
    const b = parent.createEl(`button`, { cls: `sketchdraw-chip` });
    setIcon(b, icon);
    b.setAttribute(`aria-label`, label);
    b.addEventListener(`click`, () => {
      onClick();
      // The focus goes back to the drawing, so that the keyboard shortcuts keep working after a click on the panel.
      this.contentEl.focus({ preventScroll: true });
    });
    this.panelButtons.push({ el: b, test });
  }

  // A button of the panel that shows letters instead of a pictogram.
  private textButton(parent: HTMLElement, letters: string, label: string, test: (s: ToolStyle) => boolean, onClick: () => void): void {
    this.panelButton(parent, ``, label, test, onClick);
    const button = this.panelButtons[this.panelButtons.length - 1].el;
    button.setText(letters);
    button.addClass(`sketchdraw-letters`);
  }

  // The colour of the text written in a shape or on a line: automatic, one of the first colours of the palette, or any other. A text of its own uses the colour above.
  private textColourRow(parent: HTMLElement): void {
    const box = parent.createDiv();
    box.createDiv({ cls: `sketchdraw-slider-label`, text: t(`Couleur du texte`) });
    const row = box.createDiv({ cls: `sketchdraw-swatches` });
    const auto = row.createEl(`button`, { cls: `sketchdraw-chip sketchdraw-letters`, text: `Auto` });
    auto.setAttribute(`aria-label`, t(`Couleur automatique`));
    const quick = row.createDiv({ cls: `sketchdraw-swatches-quick` });
    const other = this.pastille(row, t(`Autre couleur du texte`), () =>
      new ColorModal(this.app, this.currentStyle().textColor || this.currentStyle().stroke, (choice: ColorChoice) => {
        if (choice.color !== null) this.change({ textColor: choice.color });
      }, { palette: this.paletteOf() }).open());
    auto.addEventListener(`click`, () => {
      this.change({ textColor: `` });
      this.contentEl.focus({ preventScroll: true });
    });
    let drawn = ``;
    this.syncers.push((s) => {
      const kinds = panelKinds(this.tool, this.selectedElements());
      // With the text tool, the colour of the letters is the one of the line, set further down.
      box.toggleClass(`sketchdraw-hidden`, !kinds.has(`text`) || kinds.has(`free-text`) || (this.tool === `text` && this.selected.size === 0));
      const palette = this.paletteOf().filter((c) => isSafeColor(c)).slice(0, 5);
      if (palette.join() !== drawn) {
        drawn = palette.join();
        quick.empty();
        for (const colour of palette) {
          const b = quick.createEl(`button`, { cls: `sketchdraw-swatch` });
          b.style.background = colour;
          b.dataset.colour = colour;
          b.setAttribute(`aria-label`, `${t(`Couleur du texte`)} ${colour}`);
          b.addEventListener(`click`, () => {
            this.change({ textColor: colour });
            this.contentEl.focus({ preventScroll: true });
          });
        }
      }
      for (const b of Array.from(quick.children) as HTMLElement[]) b.toggleClass(`is-active`, b.dataset.colour === s.textColor);
      auto.toggleClass(`is-active`, s.textColor === ``);
      other.style.background = s.textColor ? toHex6(s.textColor) : ``;
      other.toggleClass(`is-none`, s.textColor === ``);
    });
  }

  // The colour behind a text of the page or of a line: none, one of the first colours of the palette, or any other, and how see-through it is.
  private textBackRow(parent: HTMLElement): void {
    const box = parent.createDiv();
    box.createDiv({ cls: `sketchdraw-slider-label`, text: t(`Fond du texte`) });
    const row = box.createDiv({ cls: `sketchdraw-swatches` });
    const none = row.createEl(`button`, { cls: `sketchdraw-chip sketchdraw-letters`, text: t(`Aucun`) });
    const quick = row.createDiv({ cls: `sketchdraw-swatches-quick` });
    const other = this.pastille(row, t(`Autre couleur de fond`), () =>
      new ColorModal(this.app, this.currentStyle().textBack || `#fff3a3`, (choice: ColorChoice) => {
        if (choice.color !== null) this.change({ textBack: choice.color });
      }, { palette: this.paletteOf() }).open());
    none.addEventListener(`click`, () => {
      this.change({ textBack: `` });
      this.contentEl.focus({ preventScroll: true });
    });
    const faint = box.createDiv();
    this.slider(faint, t(`Transparence du fond`), t(`Transparence du fond`), 0, 90, 5, (s) => Math.round(((1 - s.textBackOpacity) * 100) / 5) * 5, (v) => ({ textBackOpacity: 1 - v / 100 }));
    let drawn = ``;
    this.syncers.push((s) => {
      // For a text of the page and for the text of a line: a shape has its own filling.
      const chosen = this.selectedElements();
      const fits = chosen.length > 0 ? chosen.every((e) => e.type === `text` || e.type === `line` || e.type === `arrow`) : this.tool === `text` || this.tool === `line` || this.tool === `arrow`;
      box.toggleClass(`sketchdraw-hidden`, !fits);
      const palette = this.paletteOf().filter((c) => isSafeColor(c)).slice(0, 5);
      if (palette.join() !== drawn) {
        drawn = palette.join();
        quick.empty();
        for (const colour of palette) {
          const b = quick.createEl(`button`, { cls: `sketchdraw-swatch` });
          b.style.background = colour;
          b.dataset.colour = colour;
          b.setAttribute(`aria-label`, `${t(`Fond du texte`)} ${colour}`);
          b.addEventListener(`click`, () => {
            this.change({ textBack: colour });
            this.contentEl.focus({ preventScroll: true });
          });
        }
      }
      for (const b of Array.from(quick.children) as HTMLElement[]) b.toggleClass(`is-active`, b.dataset.colour === s.textBack);
      none.toggleClass(`is-active`, s.textBack === ``);
      other.style.background = s.textBack ? toHex6(s.textBack) : ``;
      other.toggleClass(`is-none`, s.textBack === ``);
      faint.toggleClass(`sketchdraw-hidden`, s.textBack === ``);
    });
  }

  // Adds a round swatch to a section: its name is the tooltip, and a click opens the window of the colours.
  protected pastille(parent: HTMLElement, label: string, open: () => void): HTMLElement {
    const b = parent.createEl(`button`, { cls: `sketchdraw-swatch sketchdraw-pastille` });
    b.setAttribute(`aria-label`, label);
    b.addEventListener(`click`, () => {
      open();
    });
    return b;
  }

  // Shows the colours that apply (the selection, or the next elements) in the two swatches.
  protected refreshPastilles(): void {
    const s = this.currentStyle();
    if (this.strokePastille) {
      // A shape without a border shows its swatch as a crossed circle.
      const none = s.border === `none` && this.shapeContext();
      this.strokePastille.style.background = none ? `` : toHex6(s.stroke);
      this.strokePastille.toggleClass(`is-none`, none);
    }
    if (this.fillPastille) {
      // No fill, or a fill that is fully transparent: a crossed circle.
      const none = s.fill === null || s.transparency >= 0.95;
      this.fillPastille.style.background = none || s.fill === null ? `` : swatchBackground({ color: s.fill, style: s.fillStyle });
      this.fillPastille.toggleClass(`is-none`, none);
    }
  }

  // Opens the window of the colours for the border (the line): the colour chosen is applied to the selection.
  protected openStrokeColor(): void {
    new ColorModal(
      this.app,
      this.currentStyle().stroke,
      (choice: ColorChoice) => {
        if (choice.color !== null) this.change({ stroke: choice.color });
      },
      { palette: this.paletteOf() },
    ).open();
  }

  // Opens the window of the colours for the fill, with the patterns and the button for no colour: the colour and its pattern (or no colour) are applied to the selection.
  protected openFillColor(): void {
    const s = this.currentStyle();
    new ColorModal(
      this.app,
      s.fill ?? this.paletteOf()[1] ?? `#c0392b`,
      (choice: ColorChoice) => this.change(choice.color === null ? { fill: null } : { fill: choice.color, fillStyle: choice.style }),
      { fill: true, style: s.fillStyle, none: s.fill === null, palette: this.paletteOf() },
    ).open();
  }


  // The settings chosen for each tool, kept while the application runs.
  private static readonly memory = new ToolMemory();

  // The style that a new object of a tool starts from: the usual one, then the settings of the plugin, then what was chosen for the tool since the application started.
  private toolStyleFor(tool: string): ToolStyle {
    return { ...(this.style ?? defaultStyle(`#000000`)), ...defaultsPatch(this.api.settings().toolDefaults), ...(tool === `highlighter` ? HIGHLIGHTER_START : {}), ...(tool === `line` || tool === `arrow` ? { brush: `round` as const, ...brushDefaultsPatch(`round`) } : {}), ...DrawEditor.memory.get(tool) };
  }

  // The style a new element is made with.
  protected styleFor(tool: CreationTool): ToolStyle | null {
    return this.style ? this.toolStyleFor(tool) : null;
  }

  protected motifOf(name: string): Motif {
    return this.api.stamps.find(name);
  }

  protected eraserTip(): { size: number; square: boolean } | null {
    return this.tool === `eraser` && this.style ? { size: this.style.eraseSize, square: this.style.eraseShape === `square` } : null;
  }

  // The cursor of the pen: a ring as large as the stroke, or a small target when the stroke is small (see cursors.ts).
  // The stamp under the pointer, at the size and in the colours that a click would give it.
  protected placementPreview(at: Point): SketchElement | null {
    if (this.tool !== `point`) return null;
    const style = this.styleFor(this.tool);
    if (!style) return null;
    const motif = this.motifOf(style.stamp);
    return motifElement(motif, at, style.stampSize, motif.name, { stroke: style.stroke, strokeWidth: style.strokeWidth, roughness: style.roughness, seed: 1 }, `preview`);
  }

  protected creationCursor(): string | null {
    // The stamp is shown under the pointer (placementPreview): no cross.
    if (this.tool === `point` && this.style) return `none`;
    // The tip of the eraser is shown over the page at its true size (eraserTip): the cursor is only the small target.
    if (this.tool === `eraser` && this.style) return penCursor(0);
    if (this.tool !== `pen` && this.tool !== `highlighter`) return null;
    const style = this.styleFor(this.tool);
    if (!style) return null;
    const def = BRUSH_DEFS[style.brush];
    const diameter = style.strokeWidth * def.size * (def.shape === `spray` ? 2 : def.shape === `can` ? 2 * style.spread : 1) * this.zoom;
    return penCursor(diameter);
  }

  // The style shown in the panel: the one of the first selected element that has one (several elements can be selected: a change then applies to all of them), otherwise the
  // one that the next object of the tool will have.
  protected currentStyle(): ToolStyle {
    const base = this.toolStyleFor(this.tool);
    for (const el of this.selectedElements()) {
      const s = styleOf(el);
      // The settings of the eraser belong to the tool, not to the element that is selected.
      if (s) return { ...s, eraseShape: base.eraseShape, eraseSize: base.eraseSize, eraseDensity: base.eraseDensity, stamp: base.stamp, stampSize: base.stampSize, figure: base.figure, figureSize: base.figureSize };
    }
    return base;
  }

  // Applies a change of style to the selected elements (one change that can be undone). A change made while a tool is active (nothing drawn yet, or the object just drawn) is kept for
  // the next objects of that tool; a change made to an object chosen with the Select tool only changes that object.
  protected change(patch: StylePatch): void {
    const clean = cleanPatch(patch);
    // A new brush starts from its own usual settings.
    if (clean.brush !== undefined) Object.assign(clean, { ...brushDefaultsPatch(clean.brush), ...clean });
    if (this.style) {
      const keep: StylePatch = {};
      if (clean.font !== undefined) keep.font = clean.font;
      if (clean.fontSize !== undefined) keep.fontSize = clean.fontSize;
      if (clean.align !== undefined) keep.align = clean.align;
      if (clean.bold !== undefined) keep.bold = clean.bold;
      if (clean.italic !== undefined) keep.italic = clean.italic;
      if (clean.casing !== undefined) keep.casing = clean.casing;
      if (clean.textColor !== undefined) keep.textColor = clean.textColor;
      if (clean.textBack !== undefined) keep.textBack = clean.textBack;
      if (clean.textBackOpacity !== undefined) keep.textBackOpacity = clean.textBackOpacity;
      if (this.tool !== `select` && this.tool !== `hand`) DrawEditor.memory.remember(this.tool, clean);
      if (clean.stamp !== undefined) keep.stamp = clean.stamp;
      if (clean.stampSize !== undefined) keep.stampSize = clean.stampSize;
      if (clean.figure !== undefined) keep.figure = clean.figure;
      if (clean.figureSize !== undefined) keep.figureSize = clean.figureSize;
      if (clean.figureFace !== undefined) keep.figureFace = clean.figureFace;
      if (clean.figureBuild !== undefined) keep.figureBuild = clean.figureBuild;
      if (clean.figureLook !== undefined) keep.figureLook = clean.figureLook;
      if (clean.eraseShape !== undefined) keep.eraseShape = clean.eraseShape;
      if (clean.eraseSize !== undefined) keep.eraseSize = clean.eraseSize;
      if (clean.eraseDensity !== undefined) keep.eraseDensity = clean.eraseDensity;
      if (clean.bubbleForm !== undefined) keep.bubbleForm = clean.bubbleForm;
      if (clean.festoonForm !== undefined) keep.festoonForm = clean.festoonForm;
      if (clean.regularity !== undefined) keep.regularity = clean.regularity;
      // The brush of a line or an arrow is kept for its own tool only: it must not become the one of the pen.
      const ofLine = this.tool === `line` || this.tool === `arrow` || this.selectedElements().some((e) => e.type === `line` || e.type === `arrow`);
      if (clean.brush !== undefined && !ofLine) keep.brush = clean.brush;
      if (!ofLine) for (const key of [`flow`, `hardness`, `spacing`, `form`, `brushAngle`, `grain`, `dynamics`, `dot`, `spread`] as const) if (clean[key] !== undefined) Object.assign(keep, { [key]: clean[key] });
      this.style = { ...this.style, ...keep };
    }
    if (this.selected.size > 0) {
      // A text takes the size of its box again when its font or its size changed.
      const next = applyStyleToIds(this.elementsOf(this.doc), this.selected, clean).map((e) => (e.type === `text` ? refitText(e, this.api.fonts.measure, measureInk) : e));
      if (next.some((e, i) => e !== this.elementsOf(this.doc)[i])) this.commitElements(next);
    }
    this.lastPanel = ``;
    this.syncPanel();
    this.updateCursor();
  }

  // Called when the selection or the tool changes: the panel shows the style that applies.
  protected onSelectionChanged(): void {
    // A tool chosen another way (the keyboard, a shape that was just drawn) makes its function the active one.
    if (this.tool !== this.lastTool) {
      this.lastTool = this.tool;
      const fn = functionOfTool(this.tool);
      if (fn && fn !== this.activeFn) {
        this.activeFn = fn;
        this.renderRail();
      }
    }
    this.refreshShortcuts();
    this.syncPanel();
    this.syncBrushWindow();
  }

  // Shows in the panel which choices are active. Does nothing when nothing changed since the last time.
  protected syncPanel(): void {
    const s = this.currentStyle();
    this.syncSections();
    const key = JSON.stringify(s) + this.panelExtraKey() + this.paletteOf().join(`,`);
    if (key === this.lastPanel) return;
    this.lastPanel = key;
    for (const b of this.panelButtons) b.el.toggleClass(`is-active`, b.test(s));
    for (const d of this.dropdowns) {
      d.el.empty();
      setIcon(d.el, d.icon(s));
      d.el.setAttribute(`aria-label`, d.name(s));
    }
    for (const f of this.syncers) f(s);
    this.refreshVariants(s);
    if (this.imageName) {
      const picture = this.selectedElements().find((e): e is ImageElement => e.type === `image`);
      this.imageName.setText(picture ? picture.path : ``);
    }
    if (this.iconName) {
      const icon = this.selectedElements().find((e): e is IconElement => e.type === `icon`);
      const iconText = icon ? (icon.icon ? `Lucide : ${icon.icon}` : icon.name ?? ``) : ``;
      this.iconName.setText(iconText);
    }
    this.refreshPastilles();
    for (const sl of this.sliders) {
      sl.set(sl.read(s));
      sl.wrap.toggleClass(`sketchdraw-hidden`, sl.visible ? !sl.visible(s) : false);
    }
    for (const c of this.checks) c.input.checked = c.read(s);
    for (const f of this.folds) f.el.toggleClass(`sketchdraw-hidden`, !f.visible(s));
    if (this.shadowSwatch) this.shadowSwatch.style.background = toHex6(s.shadowColor);
    if (this.fontSelect) this.fontSelect.value = s.font;
  }
}

// The name of the form of a bubble or of a festoon, shown as a tooltip and in the menu.
function formName(form: ShapeForm): string {
  const names: Record<ShapeForm, string> = {
    oval: t(`Bulle de dialogue ovale`),
    rounded: t(`Bulle de dialogue rectangulaire`),
    thought: t(`Nuage de pensée`),
    shout: t(`Bulle de cri`),
    ribbon: t(`Banderole`),
    notched: t(`Bandeau à bouts en V`),
    wave: t(`Bandeau ondulé`),
    scallop: t(`Feston à bords arrondis`),
    plaque: t(`Plaque à coins coupés`),
    tag: t(`Étiquette`),
    pennant: t(`Fanion`),
    pointer: t(`Bandeau flèche`),
    hexagon: t(`Hexagone`),
    flag: t(`Drapeau à queue d'aronde`),
    seal: t(`Sceau`),
    cloud: t(`Nuage irrégulier`),
    regular: t(`Hexagone`),
    octagon: t(`Octogone`),
    marker: t(`Repère`),
  };
  return names[form];
}

// The forms that a function offers in its floating menu.
interface Variants {
  values: string[];
  // Whether the button of the function shows the pictogram of the choice that is made (the eraser and the stamp keep their own, their choices are only in the floating menu).
  showChoice: boolean;
  icon: (value: string) => string;
  name: (value: string) => string;
  read: (s: ToolStyle) => string;
  write: (value: string) => StylePatch;
}

// Returns the name of the pictogram of a form (registered by custom-icons.ts).
function bubbleFormIcon(form: ShapeForm): string {
  return `sketchnote-form-${form}`;
}

// The name of an arrow head, shown as a tooltip.
function headName(kind: Head): string {
  const names: Record<Head, string> = {
    none: t(`Aucune`),
    arrow: t(`Flèche`),
    triangle: t(`Triangle`),
    dot: t(`Tampon`),
    bar: t(`Barre`),
    diamond: t(`Losange`),
    feather: t(`Empennage`),
  };
  return names[kind];
}

// Returns the name of the pictogram of a head at one end of an arrow.
function headIcon(side: `start` | `end`, kind: Head): string {
  return side === `start` ? `sketchnote-head-start-${kind}` : `sketchnote-head-${kind}`;
}

// The name of a border, shown as a tooltip and in the menu.
function borderName(kind: BorderKind): string {
  const names: Record<BorderKind, string> = {
    simple: t(`Bordure simple`),
    none: t(`Sans bordure`),
    double: t(`Bordure double`),
    "double-reverse": t(`Bordure double inversée`),
    frame: t(`Cadre de tableau`),
    mat: t(`Cadre avec marie-louise`),
  };
  return names[kind];
}
