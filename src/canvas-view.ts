// The engine shared by the view of a page and the view of a drawing: zoom and pan, selection, move, resize, rotate, creation of elements with the tools,
// undo and redo, keyboard shortcuts, and the bottom bar. A subclass says what the document is, how its surface is drawn and which tools it offers.
import { DEFAULT_NUMBER_SPEC, nextValue, numberElement, NumberSpec, readingOrder, withValue } from "./numbers";
import { NumberAction, NumberModal } from "./number-modal";
import { drawElement, PLAIN } from "./element-render";
import { Menu, Notice, setIcon, TextFileView, WorkspaceLeaf } from "obsidian";
import { newId, SketchElement } from "./elements";
import { Box, Side, boxesIntersect, boxOf, centerOf, elementBounds, hitBoxHandle, hitHandle, hitTop, insideShape, tailFromPage, tailPagePoint, unionBox, rotatePoint } from "./geometry";
import { contextEntries } from "./context-menu";
import { escapeStep } from "./escape-step";
import { resizeCursor } from "./cursors";
import type { ContextAction } from "./context-menu";
import { canUngroup, expandToGroups, groupAction, groupElements, topGroupId, ungroupElements } from "./groups";
import { flipElements } from "./flip";
import { AlignMode, alignElements, alignUnits, spreadElements } from "./align";
import { anyLocked, freeIds, isLocked, lockAction, lockElements } from "./lock";
import { measureLine } from "./measure";
import { refitText } from "./text-layout";
import { insertPointAt, lockAngle, midpointIndexAt, movePointTo, pointIndexAt, removePointAt } from "./linear";
import { History } from "./history";
import { currentLang, t } from "./i18n";
import { RenderedPage } from "./page-render";
import { drawUi } from "./selection-render";
import { cloneElements, moveElements, reorder, reorderStep, removeElements } from "./selection-ops";
import { ExportModal, MarkChoice } from "./export-modal";
import { drawBadge } from "./link-badge";
import { LinkModal } from "./link-modal";
import { openLink } from "./link-view";
import { longDate, placeMarks, SIGNATURE_SIZE } from "./signature";
import type { SketchnoteSettings } from "./settings";
import { ExportBackground, ExportScope, elementsBox, isHexColor } from "./export-plan";
import type { ExportSource } from "./export-render";
import { canvasToPng, finishSvg, svgToCanvas } from "./export-render";
import { fingerprint, setOwnPicture } from "./clipboard-images";
import type { ExportServices } from "./export-service";
import { svgEl } from "./svg";
import { snapBox } from "./snap";
import { ToolStyle } from "./style";
import { addPenPoint, CREATION_TOOLS, CreationTool, elementFromDrag, freeShapeOf, linearElement, penElement } from "./tools";
import { motifElement, stampName, stampShapes } from "./stamps";
import type { IconShapeData } from "./elements";
import { figureElement } from "./figure";
import { dragFigureJoint, jointAt } from "./figure-edit";
import type { JointId } from "./figure";
import { BlockFrame, blockFrameOf, makeBlockFrame } from "./block-frame";
import { normalizeAngle, resizeElement, resizeSide, rotateAbout, rotateBy, scaleAbout, translate } from "./transform";
import { MAX_FREEDRAW_POINTS } from "./elements";
import { canDeform, edgeMidpoints, insertVertex, pullCorner, pullVertex, vertexAt } from "./deform";
import { deepenSolid, isSolid, pullSolidCorner, SolidElement, solidHandleAt, turnSolid } from "./solid-edit";
import { isBubbleForm } from "./shape-forms";
import { eraseFromPage, eraseTouches, withErase, withoutErase } from "./erase";
import type { EraseShape } from "./erase-data";
import { wheelZoom, clampZoom, fitZoom, MAX_ZOOM, MIN_ZOOM, pinchZoom, stepZoom } from "./viewport";
import { ZOOM_PRESETS } from "./field-values";
import { valueField, ValueField } from "./value-field";

export type Tool = `select` | `hand` | `text` | `eraser` | CreationTool;
export type Point = [number, number];

type Gesture =
  | { kind: `pan`; pointerId: number; lastX: number; lastY: number }
  | { kind: `move`; pointerId: number; start: Point; startClient: Point; ids: Set<string>; hitId: string; box: Box; moved: boolean }
  | { kind: `resize`; pointerId: number; orig: SketchElement; corner: 0 | 1 | 2 | 3; moved: boolean }
  // Ctrl and a vertex of a shape (or a corner of the box of an ellipse): only that vertex is pulled; the shape keeps its type and its handles.
  | { kind: `deform`; pointerId: number; orig: SketchElement; vertex: number | null; corner: 0 | 1 | 2 | 3 | null; start: Point; moved: boolean; edge?: number }
  // The middle of a side dragged: the element is stretched or squashed along that side.
  | { kind: `resizeSide`; pointerId: number; orig: SketchElement; side: Side; moved: boolean }
  | { kind: `rotate`; pointerId: number; orig: SketchElement; center: Point; startAngle: number; moved: boolean }
  // A point of a line or an arrow dragged anywhere (`point`), or the middle handle of a segment, which creates a new point as soon as it is dragged (`midpoint`).
  | { kind: `tail`; pointerId: number; orig: SketchElement; moved: boolean }
  // A joint of an articulated figure dragged: the limb turns about its parent.
  | { kind: `joint`; pointerId: number; orig: SketchElement; joint: JointId; moved: boolean }
  // A solid turned (the green handle), made deeper (the orange handle) or pulled by a corner (Ctrl and a corner).
  | { kind: `solid`; pointerId: number; orig: SolidElement; mode: `turn` | `depth` | `corner`; corner: number; start: Point; moved: boolean }
  | { kind: `erase`; pointerId: number; points: Point[]; touched: Set<string>; size: number; shape: EraseShape; density: number; moved: boolean }
  | { kind: `point`; pointerId: number; orig: SketchElement; index: number; startClient: Point; moved: boolean }
  | { kind: `midpoint`; pointerId: number; orig: SketchElement; segment: number; startClient: Point; moved: boolean }
  // Several elements resized or turned as one block: the originals are kept, the anchor is the corner opposite to the handle, the centre is the middle of the block.
  | { kind: `blockResize`; pointerId: number; orig: Map<string, SketchElement>; anchor: Point; box: Box; pad: number; corner: 0 | 1 | 2 | 3; turn: { centre: Point; angle: number }; moved: boolean }
  | { kind: `blockRotate`; pointerId: number; orig: Map<string, SketchElement>; center: Point; box: Box; angle: number; startAngle: number; moved: boolean }
  | { kind: `marquee`; pointerId: number; start: Point; current: Point; base: Set<string> }
  | { kind: `create`; pointerId: number; tool: CreationTool; start: Point; pen: Point[]; made: SketchElement | null; dragged: boolean };

// Elements copied with Copy, shared by every sketchnote and drawing of the session.
let clipboard: SketchElement[] = [];
let pasteCount = 0;

// A line, an arrow or a free shape that is made point by point: its first points are kept until it is finished.
interface MultiLine<D> {
  id: string;
  tool: `line` | `arrow` | `freeform`;
  base: D;
  committed: Point[];
  seed: number;
}

export abstract class CanvasView<D> extends TextFileView {
  protected doc: D;
  protected error: string | null = null;
  protected zoom = 1;
  // True while the content is fitted to the window: it stays fitted when the window or the content changes size.
  protected fitted = true;
  protected tool: Tool = `select`;
  protected toolLocked = false;
  protected spaceDown = false;
  protected selected = new Set<string>();
  // The group that the user is editing (after a double click on one of its members): its members are selected one by one instead of as a block.
  protected editingGroup: string | null = null;
  // A press with the Text tool, waiting for the release of the pointer to open the writing.
  private pendingText: { pointerId: number; at: Point; current: Point } | null = null;
  // The point of the selected line or arrow that was clicked last: the Delete key removes it.
  protected activePoint: { id: string; index: number } | null = null;
  // A line or an arrow being drawn point by point (clicks): the committed points, the document before it was started. The last point follows the pointer until the next click.
  private multi: MultiLine<D> | null = null;
  protected readonly history = new History<D>(200);
  protected gesture: Gesture | null = null;
  // The document as it was when the current gesture started: it is restored when the gesture is cancelled and stored in the history when it ends.
  protected baseDoc: D | null = null;
  protected guideX: number[] = [];
  protected guideY: number[] = [];
  protected marquee: Box | null = null;
  // The style of new elements. Only a view that offers creation tools sets it.
  protected style: ToolStyle | null = null;

  protected scroller: HTMLElement | null = null;
  protected svg: SVGElement | null = null;
  protected content: SVGElement | null = null;
  protected ui: SVGElement | null = null;
  private zoomField: ValueField | null = null;
  protected readonly toolButtons = new Map<Tool, HTMLElement[]>();
  private undoButton: HTMLButtonElement | null = null;
  private redoButton: HTMLButtonElement | null = null;
  private selectionActions: HTMLElement | null = null;
  private groupButton: HTMLButtonElement | null = null;
  private restoreButton: HTMLButtonElement | null = null;
  private linkButton: HTMLButtonElement | null = null;
  private saveButton: HTMLButtonElement | null = null;
  private groupIcon = ``;
  private alignButton: HTMLButtonElement | null = null;
  private lockSelectionButton: HTMLButtonElement | null = null;
  private lockIcon = ``;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; zoom: number } | null = null;
  private lastClick: { id: string; time: number; x: number; y: number } | null = null;

  // Creates the view inside a workspace leaf, with the document it starts from.
  constructor(leaf: WorkspaceLeaf, initial: D) {
    super(leaf);
    this.doc = initial;
  }

  // ---------------------------------------------------------------------------------------------------------------- what a subclass provides

  protected abstract elementsOf(doc: D): SketchElement[];
  protected abstract withElements(doc: D, elements: SketchElement[]): D;
  protected abstract parseDoc(data: string): { ok: true; doc: D } | { ok: false; error: string };
  protected abstract serializeDoc(doc: D): string;
  protected abstract emptyDoc(): D;
  // Size of the surface in page units.
  protected abstract surfaceSize(): { w: number; h: number };
  // Where the surface starts, in page units: the origin, except on a page without limits.
  protected surfaceOrigin(): Point {
    return [0, 0];
  }
  // Called before the surface is drawn again, and after a change to tell whether it has to be.
  protected prepareSurface(): void {}
  protected surfaceTooSmall(): boolean {
    return false;
  }
  // The boxes of the surface that moved elements snap to.
  protected snapSurface(): Box[] {
    const size = this.surfaceSize();
    return [{ x: 0, y: 0, w: size.w, h: size.h }];
  }
  // The part of the surface that "fit" brings into view.
  protected abstract fitBox(): Box;
  // Draws the surface (background and groups) at a zoom.
  protected abstract renderSurface(zoom: number): RenderedPage;
  // Draws the elements into their group.
  protected abstract drawContent(group: SVGElement): void;
  // The part of the surface that an export of everything covers (the whole page, or the drawn elements of a drawing with a margin), or null when there is nothing to export.
  protected abstract exportBoxAll(): Box | null;
  // Draws a list of elements for an export (no empty zones, no editor overlay).
  protected abstract drawExport(list: SketchElement[], group: SVGElement): void;
  // The name of what an export of everything exports ("Page" or "Dessin"), and what the views give to the exports.
  protected abstract exportPartName(): string;
  protected abstract exportServices(): ExportServices;

  // Extra places where a moved element sticks (the slots of a structure).
  protected extraSnapTargets(): Box[] {
    return [];
  }

  // The tools of creation that this view offers.
  protected creationTools(): CreationTool[] {
    return [];
  }

  // Runs a function of the drawer by its identifier (a window to open, a menu to show). Returns false when the view has no such function or cannot run it now.
  runFunction(_id: string): boolean {
    void _id;
    return false;
  }

  // Tells whether the functions of the drawer can be run now.
  canRunFunction(): boolean {
    return false;
  }

  // Keys that choose a tool.
  protected toolKeys(): Record<string, Tool> {
    return { v: `select`, h: `hand` };
  }

  // Adds the buttons that are specific to the view at the start of the bottom bar.
  protected buildBarStart(_bar: HTMLElement): void {
    void _bar;
  }

  // Tells whether the Select and Hand buttons are in the bottom bar (the drawing view has them in its toolbar instead).
  protected selectToolsInBar(): boolean {
    return true;
  }

  // Adds a column next to the page (the toolbar of the drawing view).
  protected buildSide(_main: HTMLElement): void {
    void _main;
  }

  // Called when the selection or the buttons need to be shown again.
  protected onSelectionChanged(): void {}

  // Called when an element is double clicked (or double tapped) with the selection tool.
  // Writes a text at a point of the surface (the Text tool), or in a zone that was dragged. Does nothing by default: only the drawings have texts.
  protected writeText(_at: Point, _zone?: Box): void {}

  protected onActivate(_el: SketchElement): void {
    void _el;
  }

  // Lets a subclass change copies before they are added (a frame of a drawing needs a copy of its drawing note).
  protected async adaptClones(copies: SketchElement[]): Promise<SketchElement[]> {
    return copies;
  }

  // Called after the elements of the document changed, so that a subclass can follow (for example to load drawings).
  protected onElementsChanged(): void {}

  // Gives the document that an undo or a redo brings back. By default it is the one of the history; a view that keeps settings in its document outside of the history (the
  // swatches of a drawing) keeps them from the current document.
  protected restoreFrom(restored: D, _current: D): D {
    return restored;
  }

  // Called after a file was read and drawn. By default it does what a change of the elements does.
  protected onLoaded(): void {
    this.onElementsChanged();
  }

  // ---------------------------------------------------------------------------------------------------------------- file

  // Returns the text to write in the file.
  getViewData(): string {
    return this.serializeDoc(this.doc);
  }

  // Receives the text of the file, reads it and draws it. An unreadable file shows its error and is never overwritten by the view.
  setViewData(data: string, clear: boolean): void {
    if (clear) this.clear();
    const result = this.parseDoc(data);
    if (result.ok) {
      this.doc = result.doc;
      this.error = null;
      this.fitted = true;
    } else {
      this.error = result.error;
    }
    this.history.clear();
    this.selected.clear();
    this.gesture = null;
    this.renderAll();
    this.onLoaded();
  }

  // Resets the view to an empty document.
  clear(): void {
    this.doc = this.emptyDoc();
    this.error = null;
    this.svg = null;
    this.content = null;
    this.ui = null;
    this.scroller = null;
    this.zoomField = null;
    this.toolButtons.clear();
    this.selected.clear();
    this.history.clear();
    this.contentEl.empty();
  }

  // Fits the content again when the window changes size and it is still fitted.
  onResize(): void {
    if (this.fitted) this.applyFit();
  }

  // ---------------------------------------------------------------------------------------------------------------- frame and bar

  // Builds the frame once: the scrollable surface, the column of the subclass, and the bottom bar.
  protected ensureFrame(): HTMLElement {
    if (this.scroller) return this.scroller;
    const host = this.contentEl;
    host.empty();
    host.addClass(`sketchnote-host`);
    host.tabIndex = 0;
    const main = host.createDiv({ cls: `sketchnote-main` });
    const scroller = main.createDiv({ cls: `sketchnote-scroller` });
    this.buildSide(main);
    this.buildBar(host);
    this.bindPointer(scroller);
    this.bindKeys(host);
    this.scroller = scroller;
    return scroller;
  }

  // Adds a button with an icon to a parent. The label is a tooltip and a name for screen readers.
  protected button(parent: HTMLElement, icon: string, label: string, onClick: () => void): HTMLButtonElement {
    const b = parent.createEl(`button`, { cls: `sketchnote-bar-button` });
    setIcon(b, icon);
    b.setAttribute(`aria-label`, label);
    b.addEventListener(`click`, onClick);
    return b;
  }

  // Adds a button that chooses a tool; it shows as active while the tool is chosen.
  protected toolButton(parent: HTMLElement, tool: Tool, icon: string, label: string): HTMLButtonElement {
    const b = this.button(parent, icon, label, () => this.setTool(tool));
    this.toolButtons.set(tool, [...(this.toolButtons.get(tool) ?? []), b]);
    return b;
  }

  // Builds the bottom bar: what the subclass adds, the select and hand tools, undo and redo, the zoom, and the actions on the selection.
  private buildBar(host: HTMLElement): void {
    const bar = this.barHost(host).createDiv({ cls: `sketchnote-bar` });
    this.buildBarStart(bar);
    if (this.selectToolsInBar()) {
      this.toolButton(bar, `select`, `mouse-pointer-2`, t(`Sélectionner`));
      this.toolButton(bar, `hand`, `hand`, t(`Main : déplacer la page`));
    }
    this.undoButton = this.button(bar, `undo-2`, t(`Annuler`), () => this.undo());
    this.redoButton = this.button(bar, `redo-2`, t(`Rétablir`), () => this.redo());

    this.button(bar, `zoom-out`, t(`Zoom arrière`), () => this.setZoom(stepZoom(this.zoom, -1)));
    // The zoom is a field: the level in percent, a list of usual levels, and a double click to type one.
    this.zoomField = valueField({ parent: bar, icon: ``, tooltip: t(`Zoom`), min: Math.round(MIN_ZOOM * 100), max: Math.round(MAX_ZOOM * 100), step: 1, unit: ` %`, presets: ZOOM_PRESETS, className: `sketchnote-zoom-field`, onChange: (v) => this.setZoom(v / 100) });
    this.button(bar, `zoom-in`, t(`Zoom avant`), () => this.setZoom(stepZoom(this.zoom, 1)));
    this.button(bar, `maximize`, t(`Ajuster à la fenêtre`), () => this.fitView());
    if (this.exportInBar()) this.button(bar, `download`, t(`Exporter`), () => this.openExport());

    this.buildSelectionActions(bar);
    this.updateBar();
  }

  // The element that holds the bottom bar (the frame itself, or a row that the view shares with its own menu).
  protected barHost(host: HTMLElement): HTMLElement {
    return host;
  }

  // Tells whether the bottom bar has the Export button (the drawing has it among the buttons on its right).
  protected exportInBar(): boolean {
    return true;
  }

  // Gives the selected objects (texts apart) a link, or takes it away.
  protected editLink(): void {
    const picked = this.selectedElements().filter((e) => e.type !== `text` && !isLocked(e));
    if (picked.length === 0) {
      new Notice(t(`Sélectionnez un objet (autre qu'un texte).`));
      return;
    }
    const ids = new Set(picked.map((e) => e.id));
    new LinkModal(this.app, picked.find((e) => e.link)?.link ?? ``, this.file?.path ?? ``, (link) => {
      this.commitElements(this.elementsOf(this.doc).map((el) => {
        if (!ids.has(el.id)) return el;
        const { link: _old, ...rest } = el;
        void _old;
        return (link === `` ? rest : { ...rest, link }) as SketchElement;
      }));
    }).open();
  }

  // Builds the buttons that act on the selection, shown only when something is selected: a block for the levels and a block for group, lock, duplicate, mirror, library and delete.
  protected buildSelectionActions(parent: HTMLElement): HTMLElement {
    const actions = parent.createDiv({ cls: `sketchnote-selection-actions` });
    const levels = actions.createDiv({ cls: `sketchnote-bar-block` });
    levels.setAttribute(`aria-label`, t(`Disposition`));
    // The order goes from the back to the front, as the arrows point.
    this.button(levels, `send-to-back`, t(`Mettre à l'arrière plan`), () => this.reorderSelection(`back`));
    this.button(levels, `arrow-down`, t(`Descendre d'un niveau`), () => this.reorderSelection(`down`));
    this.button(levels, `arrow-up`, t(`Monter d'un niveau`), () => this.reorderSelection(`up`));
    this.button(levels, `bring-to-front`, t(`Mettre au premier plan`), () => this.reorderSelection(`front`));
    this.alignButton = this.button(levels, `align-start-vertical`, t(`Aligner et distribuer`), () => this.openAlignMenu());
    const row = actions.createDiv({ cls: `sketchnote-bar-block` });
    row.setAttribute(`aria-label`, t(`Actions`));
    this.groupButton = this.button(row, `group`, t(`Grouper`), () => this.toggleGroup());
    this.lockSelectionButton = this.button(row, `lock`, t(`Verrouiller`), () => this.toggleLock());
    this.button(row, `copy`, t(`Dupliquer`), () => void this.duplicateSelection());
    this.button(row, `flip-horizontal`, t(`Retourner horizontalement`), () => this.flipSelection(`x`));
    this.button(row, `flip-vertical`, t(`Retourner verticalement`), () => this.flipSelection(`y`));
    this.saveButton = this.button(row, `library`, t(`Enregistrer dans la bibliothèque`), () => this.saveSelectionToLibrary());
    this.restoreButton = this.button(row, `eraser`, t(`Retirer les effacements`), () => this.restoreErased());
    this.linkButton = this.button(row, `link`, t(`Lien`), () => this.editLink());
    this.button(row, `trash-2`, t(`Supprimer`), () => this.deleteSelection());
    this.selectionActions = actions;
    return actions;
  }

  // Gives back the parts that the eraser took away from the selected elements (one change that can be undone).
  private restoreErased(): void {
    const elements = this.elementsOf(this.doc);
    const next = elements.map((e) => (this.selected.has(e.id) && e.locked !== true ? withoutErase(e) : e));
    if (next.some((e, i) => e !== elements[i])) this.commitElements(next);
  }

  // Updates the buttons of the bar: active tool, undo and redo availability, and the actions on the selection.
  protected updateBar(): void {
    for (const [tool, list] of this.toolButtons) for (const b of list) b.toggleClass(`is-active`, this.tool === tool);
    if (this.undoButton) this.undoButton.disabled = !this.history.canUndo();
    if (this.redoButton) this.redoButton.disabled = !this.history.canRedo();
    this.selectionActions?.toggleClass(`is-visible`, this.selected.size > 0);
    this.updateGroupButton();
    this.updateLockButton();
    if (this.saveButton) this.saveButton.disabled = !this.selectedElements().some((e) => e.group !== `structure` && e.type !== `drawing`);
    if (this.restoreButton) this.restoreButton.disabled = !this.selectedElements().some((e) => e.erase !== undefined && e.locked !== true);
    if (this.linkButton) this.linkButton.disabled = !this.selectedElements().some((e) => e.type !== `text` && e.locked !== true);
    this.updateCursor();
    this.onSelectionChanged();
  }

  // The menu that aligns the selected elements with each other, or spreads them with the same space between them.
  private openAlignMenu(): void {
    const count = alignUnits(this.elementsOf(this.doc), this.selected, this.editingGroup).length;
    const menu = new Menu();
    const add = (title: string, icon: string, enabled: boolean, change: (elements: SketchElement[]) => SketchElement[]): void => {
      menu.addItem((i) => {
        i.setTitle(title).setIcon(icon).setDisabled(!enabled).onClick(() => {
          const elements = this.elementsOf(this.doc);
          const next = change(elements);
          if (next.some((el, k) => el !== elements[k])) this.commitElements(next);
          this.contentEl.focus({ preventScroll: true });
        });
      });
    };
    const align = (title: string, icon: string, mode: AlignMode): void => add(title, icon, count > 1, (els) => alignElements(els, this.selected, mode, this.editingGroup));
    align(t(`Aligner à gauche`), `align-start-vertical`, `left`);
    align(t(`Aligner au centre (verticalement)`), `align-center-vertical`, `center`);
    align(t(`Aligner à droite`), `align-end-vertical`, `right`);
    menu.addSeparator();
    align(t(`Aligner en haut`), `align-start-horizontal`, `top`);
    align(t(`Aligner au milieu (horizontalement)`), `align-center-horizontal`, `middle`);
    align(t(`Aligner en bas`), `align-end-horizontal`, `bottom`);
    menu.addSeparator();
    add(t(`Distribuer horizontalement`), `align-horizontal-distribute-center`, count > 2, (els) => spreadElements(els, this.selected, `horizontal`, this.editingGroup));
    add(t(`Distribuer verticalement`), `align-vertical-distribute-center`, count > 2, (els) => spreadElements(els, this.selected, `vertical`, this.editingGroup));
    const at = this.alignButton?.getBoundingClientRect();
    menu.showAtPosition({ x: at?.left ?? 0, y: at?.top ?? 0 });
  }

  // Shows what the group button does for the selection: the group pictogram to group several elements, the ungroup pictogram when a group is selected, and nothing
  // (the button is off) for a single element.
  private updateGroupButton(): void {
    const b = this.groupButton;
    if (!b) return;
    const action = groupAction(this.elementsOf(this.doc), this.selected, this.editingGroup);
    b.disabled = action === null;
    const icon = action === `ungroup` ? `ungroup` : `group`;
    if (icon !== this.groupIcon) {
      this.groupIcon = icon;
      setIcon(b, icon);
    }
    const label = action === `ungroup` ? t(`Dégrouper`) : t(`Grouper`);
    b.setAttribute(`aria-label`, label);
  }

  // Shows what the lock button does for the selection: the closed padlock to lock, the open one to unlock when every selected element is locked.
  private updateLockButton(): void {
    const b = this.lockSelectionButton;
    if (!b) return;
    const action = lockAction(this.elementsOf(this.doc), this.selected);
    b.disabled = action === null;
    const icon = action === `unlock` ? `lock-open` : `lock`;
    if (icon !== this.lockIcon) {
      this.lockIcon = icon;
      setIcon(b, icon);
    }
    const label = action === `unlock` ? t(`Déverrouiller`) : t(`Verrouiller`);
    b.setAttribute(`aria-label`, label);
    b.toggleClass(`is-active`, action === `unlock`);
  }

  // Locks the selected elements (or unlocks them when all of them are locked), as one change that can be undone. A locked element cannot be moved, resized, turned, mirrored,
  // deleted, written in or given another look. Public: the command of the palette calls it.
  toggleLock(): void {
    const elements = this.elementsOf(this.doc);
    const action = lockAction(elements, this.selected);
    if (action === null) return;
    this.commitElements(lockElements(elements, this.selected, action === `lock`));
  }

  // Groups two or more selected elements (or groups) into a new group. Public: the command of the palette calls it, so that the user can give it a keyboard shortcut.
  groupSelection(): void {
    const elements = this.elementsOf(this.doc);
    if (groupAction(elements, this.selected, this.editingGroup) !== `group`) return;
    this.editingGroup = null;
    this.commitElements(groupElements(elements, this.selected).elements);
  }

  // Takes the selected groups apart. Public for the command of the palette.
  ungroupSelection(): void {
    const elements = this.elementsOf(this.doc);
    if (!canUngroup(elements, this.selected, this.editingGroup)) return;
    const next = ungroupElements(elements, this.selected, this.editingGroup);
    this.editingGroup = null;
    this.commitElements(next);
  }

  // The group button: it groups when a selection of several elements is not a group, and ungroups when the selection is a group.
  private toggleGroup(): void {
    if (groupAction(this.elementsOf(this.doc), this.selected, this.editingGroup) === `ungroup`) this.ungroupSelection();
    else this.groupSelection();
  }

  // Chooses the mouse cursor: an open hand when the surface can be dragged, a cross when a tool creates elements.
  protected updateCursor(): void {
    this.svg?.querySelector(`.sketchnote-preview`)?.remove();
    const panning = this.spaceDown || this.tool === `hand`;
    this.scroller?.toggleClass(`is-panning`, panning);
    this.scroller?.toggleClass(`is-dragging`, this.gesture?.kind === `pan`);
    this.scroller?.toggleClass(`is-creating`, !panning && this.tool !== `select`);
    // A tool that makes elements can have a cursor of its own (the ring of the pen); the others have the cross of the style sheet.
    if (this.scroller && (panning || this.tool !== `select`)) this.scroller.style.cursor = (!panning && this.tool !== `select` ? this.creationCursor() : null) ?? ``;
    // The drawn cursor of a tool does not stay when the Select tool is back (the cursors of the Select tool are set when the pointer moves).
    else if (this.scroller && this.scroller.style.cursor.startsWith(`url(`)) this.scroller.style.cursor = ``;
  }

  // The cursor of the tool that is active, when it has one of its own (a value of the CSS property cursor), or null for the usual cross. A view can give one.
  // Tells whether the handles of the selected picture cut its sides instead of stretching it (the crop mode of a drawing). Overridden by the view that has the mode.
  protected isCropping(): boolean {
    return false;
  }

  protected creationCursor(): string | null {
    return null;
  }

  // The tip of the eraser to show over the page (its size in units of the page, and whether it is square), or null when there is none. A view can give one.
  protected eraserTip(): { size: number; square: boolean } | null {
    return null;
  }

  // The object that the tool would put at a point, to be shown under the pointer before the click, or null when the tool has no such preview. A view can give one.
  protected placementPreview(_at: Point): SketchElement | null {
    void _at;
    return null;
  }

  // Shows under the pointer what a click would put there, at its true size and in its colours, a little faded so that it is not mistaken for what is already drawn. It is
  // not shown for a finger, nor while a button is held (the object being made is then drawn itself). Null removes it.
  private movePreview(e: PointerEvent | null): void {
    const svg = this.svg;
    svg?.querySelector(`.sketchnote-preview`)?.remove();
    if (!e || !svg || e.pointerType === `touch` || e.buttons !== 0 || this.gesture || this.spaceDown) return;
    const made = this.placementPreview(this.pagePoint(e));
    if (made) drawElement(made, svgEl(`g`, { class: `sketchnote-preview`, "pointer-events": `none`, opacity: 0.6 }, svg), PLAIN);
  }

  // Shows the tip of the eraser as an outline that follows the pointer, at its true size on the page whatever the zoom (a cursor picture cannot be larger than 128 pixels). Null removes it.
  private moveTip(e: PointerEvent | null): void {
    const tip = e && e.pointerType !== `touch` ? this.eraserTip() : null;
    const svg = this.svg;
    if (!tip || !e || !svg || this.tool !== `eraser`) {
      svg?.querySelector(`.sketchnote-tip`)?.remove();
      return;
    }
    const p = this.pagePoint(e);
    let group = svg.querySelector(`.sketchnote-tip`);
    if (!group) {
      group = svgEl(`g`, { class: `sketchnote-tip`, "pointer-events": `none` }, svg);
      for (const [colour, width] of [[`#ffffff`, 3.6], [`#111111`, 1.4]] as [string, number][]) svgEl(tip.square ? `rect` : `circle`, { fill: `none`, stroke: colour, "stroke-width": width, "vector-effect": `non-scaling-stroke` }, group);
    }
    for (const shape of Array.from(group.children)) {
      if (tip.square) {
        shape.setAttribute(`x`, String(p[0] - tip.size / 2));
        shape.setAttribute(`y`, String(p[1] - tip.size / 2));
        shape.setAttribute(`width`, String(tip.size));
        shape.setAttribute(`height`, String(tip.size));
      } else {
        shape.setAttribute(`cx`, String(p[0]));
        shape.setAttribute(`cy`, String(p[1]));
        shape.setAttribute(`r`, String(tip.size / 2));
      }
    }
  }

  // The style that a new element of a tool is made with. A view can add what it keeps for a tool (the pen keeps its colour and its thickness).
  protected styleFor(_tool: CreationTool): ToolStyle | null {
    void _tool;
    return this.style;
  }

  // Sets the cursor over what the pointer would act on with the Select tool, as the hand of Bigorneau shows what can be moved: an open hand over an element that can be
  // moved, resize arrows on the corner handles, a cross on the points of a line, nothing special elsewhere. Nothing happens for a finger or with another tool.
  private hoverCursor(e: PointerEvent): void {
    const s = this.scroller;
    if (!s || this.tool !== `select` || this.spaceDown || this.gesture || this.multi || e.pointerType === `touch` || !this.svg) return;
    s.style.cursor = this.cursorAt(this.pagePoint(e));
  }

  // Returns the cursor for a point of the surface (an empty string for the usual one).
  private cursorAt(p: Point): string {
    if (anyLocked(this.elementsOf(this.doc), this.selected)) {
      // A locked element cannot be grabbed: the usual cursor over it.
      const over = this.hitAt(p, false);
      return over && !isLocked(over) ? `grab` : ``;
    }
    if (this.selected.size === 1) {
      const el = this.selectedElements()[0];
      if (el && (el.type === `line` || el.type === `arrow`)) {
        const radius = 10 / this.zoom;
        if (pointIndexAt(el.points, p, radius) >= 0 || midpointIndexAt(el.points, p, radius) >= 0) return `crosshair`;
      } else if (el) {
        const handle = hitHandle(el, p, this.zoom, 10);
        // The arrows of the cursor follow the turn of the element: a text turned a quarter of a turn is made wider by the handles of its top and its bottom, which then pull left and right.
        if (handle) return handle.kind === `rotate` ? `grab` : handle.kind === `side` ? resizeCursor(`side`, handle.side, boxOf(el).angle) : resizeCursor(`corner`, handle.corner, boxOf(el).angle);
      }
    } else if (this.selected.size >= 2) {
      const frame = blockFrameOf(this.turnedFrame, this.selectedElements(), this.zoom);
      const handle = frame ? hitBoxHandle(frame.box, frame.angle, p, this.zoom, 10) : null;
      if (frame && handle && handle.kind !== `side`) return handle.kind === `rotate` ? `grab` : resizeCursor(`corner`, handle.corner, frame.angle);
    }
    const over = this.hitAt(p, false);
    return over && !isLocked(over) ? `grab` : ``;
  }

  // The frame of the elements that were last turned together.
  private turnedFrame: BlockFrame | null = null;

  // Keeps the selection as a drawing of the library. A view that has a library overrides it.
  protected saveSelectionToLibrary(): void {}

  // Called for a double click on an element before anything else: a view that handles it returns true.
  protected activateFirst(_el: SketchElement): boolean {
    void _el;
    return false;
  }

  // One press of Escape does one thing (see escape-step.ts): it ends what is going on, from the most specific to the most general. The drawing mode is never left by Escape.
  private onEscape(): void {
    if (this.placingNumbers) {
      this.placingNumbers = false;
      this.renderUi();
      return;
    }
    const step = escapeStep({ multi: this.multi !== null, pointEdit: this.pointEdit !== null, gesture: this.gesture !== null, tool: this.tool, selected: this.selected.size, editingGroup: this.editingGroup !== null });
    if (step === `multi`) {
      // The line ends (a free shape closes) and the tool that selects comes back at once, with the new shape selected.
      const made = this.multi ? this.multi.tool : null;
      this.finishMulti(true);
      if (made) this.lastDrawTool = made;
      this.tool = `select`;
    } else if (step === `point-edit`) {
      this.pointEdit = null;
    } else if (step === `tool`) {
      // The tool that selects comes back and the shape that was just drawn stays selected (it can be moved or deformed at once); the tool is brought back by its command.
      if (this.tool !== `select` && this.tool !== `hand`) this.lastDrawTool = this.tool;
      this.cancelGesture();
      this.pointEdit = null;
      this.tool = `select`;
    } else if (step === `selection`) {
      this.selected.clear();
      this.editingGroup = null;
    }
    this.renderUi();
    this.updateBar();
  }

  // Called for a double click on the empty surface (not on an element), with its position on the page.
  protected onBlankDoubleClick(_p: Point): void {
    void _p;
  }

  // The last click on the empty surface, to tell a double click.
  private lastBlank: { time: number; x: number; y: number } | null = null;

  // Tells whether an element can be selected, touched by the eraser and moved: a view can keep some elements out of reach (the page, while a zone is drawn, only lets the elements of that
  // zone be touched).
  protected isSelectable(_el: SketchElement): boolean {
    void _el;
    return true;
  }

  // Widens a set of selected ids to what is selected with them: the whole groups of the elements. A view can widen it more (a click on a drawing of a zone selects the whole zone).
  protected expandSelection(ids: Set<string>, doc: D = this.doc): Set<string> {
    return expandToGroups(this.elementsOf(doc), ids, this.editingGroup);
  }

  // Returns the element under a point: the one on top that is touched on its line (or inside, when it has a fill), or else the shape that is selected when the point is
  // inside it, so that a shape without a fill can be written in and moved by its inside once it is selected.
  private hitAt(p: Point, touch: boolean): SketchElement | null {
    const hit = hitTop(this.elementsOf(this.doc).filter((e) => this.isSelectable(e)), p, this.reach(touch));
    if (hit) return hit;
    const only = this.selected.size === 1 ? this.selectedElements()[0] : undefined;
    return only && insideShape(only, p) ? only : null;
  }

  // Returns how far from an element, in page units, a click still touches it: a little more for a finger.
  private reach(touch: boolean): number {
    return (touch ? 14 : 9) / this.zoom;
  }

  // Chooses the active tool.
  protected setTool(tool: Tool): void {
    if (this.multi) this.finishMulti();
    // The last tool that makes something is remembered, so that a command can bring it back after Escape.
    if (tool !== `select` && tool !== `hand`) this.lastDrawTool = tool;
    // Another tool that draws starts with nothing selected: what is set in the window then concerns the next object, never one that was left selected.
    if (tool !== this.tool && tool !== `select` && tool !== `hand`) {
      this.selected.clear();
      this.editingGroup = null;
      this.renderUi();
    }
    this.tool = tool;
    this.updateBar();
  }

  // The last tool that makes something (a shape, a line, the pen, the text...) that was used, or null.
  protected lastDrawTool: Tool | null = null;

  // ---------------------------------------------------------------------------------------------------------------- drawing

  // Draws everything again: the surface, the elements and the editor overlay. Used when the surface itself changes.
  // Opens the window of the export: the part (everything or the selection), the format, the size and the background, with a preview and the buttons that save, copy and link.
  openExport(): void {
    const selected = this.selectedElements().length > 0;
    new ExportModal(
      this.app,
      {
        name: this.file ? this.file.basename : `Sketchnote`,
        allLabel: this.exportPartName(),
        hasSelection: selected,
        hasContent: this.exportBoxAll() !== null,
        canCrop: this.cropSurface() !== null,
        framed: this.alwaysFramed(),
        build: (scope, background, color, crop) => this.buildExport(scope, background, color, crop),
        services: this.exportServices(),
        marks: { logo: this.markSettings().logoPath !== ``, author: this.authorName() !== ``, date: this.markDay() !== null },
        sign: (source, wanted, ground, scope) => this.signExport(source, wanted, ground, scope),
      },
    ).open();
  }

  // The place of the picture behind the drawing, which an export of everything always holds.
  protected pictureArea(): Box | null {
    return null;
  }

  // True when an export of everything is always framed on what is drawn.
  protected alwaysFramed(): boolean {
    return false;
  }

  // The colour of the surface when an export of everything can be framed on what is drawn instead of the whole surface, null when it cannot.
  protected cropSurface(): string | null {
    return null;
  }

  // What the settings say of the logo, the author and the date.
  protected abstract markSettings(): SketchnoteSettings;

  // What the page says of its author and of its date.
  protected markPage(): { author?: string; date?: string; ink?: string; background?: string } {
    return {};
  }

  private authorName(): string {
    return (this.markPage().author ?? this.markSettings().authorName).trim();
  }

  // The day written on an export: the one of the page, else today; null when the page wants none.
  private markDay(): string | null {
    const day = this.markPage().date;
    if (day === `none`) return null;
    if (day) return day;
    const now = new Date();
    const two = (n: number): string => String(n).padStart(2, `0`);
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  }

  // Writes the logo, the name and the date in the corners of an export. `ground` fills a band added around: a colour, the one of the page (empty) or none (null).
  private signExport(source: ExportSource, wanted: MarkChoice, ground: string | null, scope: ExportScope): ExportSource {
    const settings = this.markSettings();
    const day = this.markDay();
    const lines = [wanted.author ? this.authorName() : ``, wanted.date && day ? longDate(day, currentLang() === `fr`) : ``].filter((l) => l !== ``);
    const logo = wanted.logo && settings.logoPath !== `` ? { width: settings.logoSize, ratio: settings.logoRatio, corner: settings.logoCorner } : undefined;
    if (!logo && lines.length === 0) return source;
    const { svg, box } = source;
    const drawn = (scope === `selection` ? this.selectedElements() : this.elementsOf(this.doc)).map((el) => elementBounds(el));
    const placed = placeMarks(box, drawn, { logo, lines, linesCorner: settings.signatureCorner, margin: settings.markMargin });
    const out = placed.box;
    if (ground !== null && (out.w > box.w || out.h > box.h)) {
      const fill = ground !== `` ? ground : this.markPage().background ?? `#ffffff`;
      svg.insertBefore(svgEl(`rect`, { x: out.x - 2, y: out.y - 2, width: out.w + 4, height: out.h + 4, fill }), svg.firstChild);
    }
    if (placed.logo) {
      const b = placed.logo;
      svgEl(`image`, { x: b.x, y: b.y, width: b.w, height: b.h, preserveAspectRatio: `xMidYMid meet`, "data-path": settings.logoPath }, svg);
    }
    for (const line of placed.texts) svgEl(`text`, { x: line.x, y: line.y, "text-anchor": line.anchor, "font-size": SIGNATURE_SIZE, "font-family": `sans-serif`, fill: this.markPage().ink ?? `#1e1e1e` }, svg).textContent = line.text;
    return { svg, box: out };
  }

  // Draws what is exported as an SVG of its own: the surface (or nothing, or white), the elements, and the box that is exported. Returns null when there is nothing to export.
  protected buildExport(scope: ExportScope, background: ExportBackground, color = `#ffffff`, crop = false): ExportSource | null {
    const list = scope === `selection` ? this.selectedElements() : this.elementsOf(this.doc);
    // With `crop`, everything is framed on what is drawn, with the same margin as a selection.
    let box = scope === `selection` || crop ? elementsBox(list) : this.exportBoxAll();
    const picture = scope === `all` && crop ? this.pictureArea() : null;
    if (picture) box = box ? unionBox([box, picture]) : picture;
    // A surface without limits is always framed on what is drawn.
    const framed = crop || (scope === `all` && this.alwaysFramed());
    if (!box || list.length === 0 && scope === `selection`) return null;
    const rendered = this.renderSurface(1);
    const svg = rendered.svg;
    // What is not the surface or the elements is not exported: the editor overlay and the dotted guide of a drawing.
    rendered.ui.remove();
    for (const guide of Array.from(svg.querySelectorAll(`.sketchdraw-guide`))) guide.remove();
    if (background !== `page`) {
      // The wallpaper or the picture of the page stays, with the definitions it needs, unless the export is transparent.
      const kept = (child: Element): boolean => child === rendered.content || (background !== `transparent` && (child.localName === `defs` || child.classList.contains(`sketchnote-backdrop`)));
      for (const child of Array.from(svg.children)) if (!kept(child)) child.remove();
      // The white goes a little beyond the box, so that the pixels at the edge are fully white whatever the size of the picture.
      if (background === `white` || background === `color`) svg.insertBefore(svgEl(`rect`, { x: box.x - 2, y: box.y - 2, width: box.w + 4, height: box.h + 4, fill: background === `color` && isHexColor(color) ? color : `#ffffff` }), svg.firstChild);
    }
    this.drawExport(list, rendered.content);
    // The margin of a framed export can go beyond the surface: its colour is laid under it.
    const surface = this.cropSurface();
    if (framed && background === `page` && surface !== null) svg.insertBefore(svgEl(`rect`, { x: box.x - 2, y: box.y - 2, width: box.w + 4, height: box.h + 4, fill: surface }), svg.firstChild);
    return { svg, box };
  }

  // Draws everything again after a picture of the vault was added, moved or deleted (the pictures that were missing may be found, and the ones that were moved are missing).
  refreshImages(): void {
    try {
      this.renderAll();
    } catch {
      // The view is closing: nothing to draw.
    }
  }

  protected renderAll(): void {
    const scroller = this.ensureFrame();
    const before = this.svg ? { origin: this.surfaceOrigin(), left: scroller.scrollLeft, top: scroller.scrollTop } : null;
    this.prepareSurface();
    this.svg?.remove();
    scroller.querySelector(`.sketchnote-error`)?.remove();
    this.svg = null;
    this.content = null;
    this.ui = null;
    if (this.error !== null) {
      scroller.createDiv({ cls: `sketchnote-error`, text: t(`Ce fichier sketchnote est illisible : {0}`, this.error) });
      this.updateBar();
      return;
    }
    if (this.fitted) this.zoom = this.computeFit();
    const rendered = this.renderSurface(this.zoom);
    scroller.appendChild(rendered.svg);
    this.svg = rendered.svg;
    this.content = rendered.content;
    this.ui = rendered.ui;
    this.drawContent(this.content);
    this.showZoom();
    this.renderUi();
    this.updateBar();
    if (this.fitted) this.centerOnFit();
    else if (before) {
      // What was in the window stays there, even when the surface now starts elsewhere.
      const [ox, oy] = this.surfaceOrigin();
      scroller.scrollLeft = before.left + (before.origin[0] - ox) * this.zoom;
      scroller.scrollTop = before.top + (before.origin[1] - oy) * this.zoom;
    }
  }

  // Draws the elements again, without touching the surface.
  protected renderContent(): void {
    this.cancelPendingContent();
    if (!this.content) return;
    while (this.content.firstChild) this.content.removeChild(this.content.firstChild);
    this.drawContent(this.content);
  }

  // On a page with many elements the content is not drawn again for each move of the pointer during a gesture: it is drawn once per frame of the screen, whatever the number of moves,
  // so that the drawing keeps up with the hand. A small page is drawn at once. A call of renderContent draws at once and cancels the frame that was waiting.
  private pendingFrame = 0;
  private static readonly SLOW_PAGE = 400;

  protected requestContent(): void {
    if (this.elementsOf(this.doc).length <= CanvasView.SLOW_PAGE || typeof window.requestAnimationFrame !== `function`) {
      this.renderContent();
      return;
    }
    if (this.pendingFrame !== 0) return;
    this.pendingFrame = window.requestAnimationFrame(() => {
      this.pendingFrame = 0;
      this.renderContent();
    });
  }

  protected cancelPendingContent(): void {
    if (this.pendingFrame === 0) return;
    window.cancelAnimationFrame(this.pendingFrame);
    this.pendingFrame = 0;
  }

  // Draws the editor overlay: selection frames and handles, selection rectangle, magnetism guide lines.
  protected renderUi(): void {
    if (!this.ui) return;
    if (this.pointEdit !== null && !(this.selected.size === 1 && this.selected.has(this.pointEdit))) this.pointEdit = null;
    if (this.pointEdit === null && this.pointSel.length > 0) this.pointSel = [];
    const size = this.surfaceSize();
    drawUi(this.ui, {
      pointEdit: this.pointEdit,
      pointSel: this.pointSel,
      selected: this.elementsOf(this.doc).filter((e) => this.selected.has(e.id)),
      zoom: this.zoom,
      pageWidth: size.w,
      pageHeight: size.h,
      originX: this.surfaceOrigin()[0],
      originY: this.surfaceOrigin()[1],
      marquee: this.marquee,
      turnedFrame: this.turnedFrame,
      guideX: this.guideX,
      guideY: this.guideY,
      activePoint: this.selected.size === 1 && this.activePoint && this.selected.has(this.activePoint.id) ? this.activePoint.index : null,
    });
    // A chain marks the objects that carry a link.
    for (const el of this.elementsOf(this.doc)) {
      if (!el.link) continue;
      const b = elementBounds(el);
      drawBadge(this.ui, { x: b.x, y: b.y, width: b.w, height: b.h }, 12 / this.zoom);
    }
  }

  // ---------------------------------------------------------------------------------------------------------------- changes and history

  // Applies a change of the document: stores the previous state for undo, draws, and asks Obsidian to save. A change of the surface redraws everything.
  protected commit(next: D, surfaceChanged = false): void {
    if (next === this.doc) return;
    this.history.push(this.doc);
    this.doc = next;
    this.afterChange(surfaceChanged);
  }

  // Draws after a change of the document and keeps the selection valid.
  protected afterChange(surfaceChanged: boolean): void {
    const ids = new Set(this.elementsOf(this.doc).map((e) => e.id));
    for (const id of [...this.selected]) if (!ids.has(id)) this.selected.delete(id);
    if (surfaceChanged) this.renderAll();
    else if (this.surfaceTooSmall()) {
      this.fitted = false;
      this.renderAll();
    } else {
      this.renderContent();
      this.renderUi();
      this.updateBar();
    }
    this.onElementsChanged();
    this.requestSave();
  }

  // Undoes the last change.
  protected undo(): void {
    this.cancelGesture();
    const previous = this.history.undo(this.doc);
    if (!previous) return;
    this.doc = this.restoreFrom(previous, this.doc);
    this.afterChange(true);
  }

  // Redoes the last undone change.
  protected redo(): void {
    this.cancelGesture();
    const next = this.history.redo(this.doc);
    if (!next) return;
    this.doc = this.restoreFrom(next, this.doc);
    this.afterChange(true);
  }

  // The look of the numbers, as it was last chosen, and whether a click places the next one.
  private numberSpec: NumberSpec = { ...DEFAULT_NUMBER_SPEC };
  private placingNumbers = false;

  // The colours of the page (the editor of the drawings gives its palette).
  protected paletteOf(): string[] {
    return [`#000000`];
  }

  // The places of the numbers of the zones of the page (none outside a page with a structure).
  protected numberSpots(_size: number): { at: [number, number]; slot: number }[] {
    return [];
  }

  // Opens the window of the numbers. Public: the command of the palette calls it.
  openNumbers(): void {
    const numbers = this.numberTargets();
    new NumberModal(this.app, {
      spec: this.numberSpec,
      palette: this.paletteOf(),
      zones: this.numberSpots(this.numberSpec.size).length,
      numbers: numbers.length,
      selected: numbers.filter((e) => this.selected.has(e.id)).length,
      run: (action, spec) => this.runNumbers(action, spec),
    }).open();
  }

  // The numbers that an action changes: the selected ones, or all of them when none is selected.
  private numberTargets(): SketchElement[] {
    const all = this.elementsOf(this.doc).filter((e) => `num` in e && e.num !== undefined && e.locked !== true);
    const picked = all.filter((e) => this.selected.has(e.id));
    return picked.length > 0 ? picked : all;
  }

  private makeNumber(value: number, at: [number, number], id: string): SketchElement {
    const palette = this.paletteOf();
    return numberElement(this.numberSpec, value, at, id, this.style?.font ?? `caveat`, palette[0] ?? `#000000`, palette);
  }

  private runNumbers(action: NumberAction, spec: NumberSpec): void {
    this.numberSpec = spec;
    const elements = this.elementsOf(this.doc);
    if (action === `place`) {
      this.placingNumbers = true;
      this.tool = `select`;
      new Notice(t(`Cliquez pour poser les numéros, puis appuyez sur Échap pour terminer.`));
      this.renderUi();
      return;
    }
    if (action === `zones`) {
      // The numbers that the zones already had are replaced; the other numbers stay.
      const spots = this.numberSpots(spec.size);
      const zones = new Set(spots.map((s) => s.slot));
      const next = elements.filter((e) => !(`num` in e && e.num !== undefined && e.slot !== undefined && zones.has(e.slot) && e.locked !== true));
      spots.forEach((spot, i) => next.push({ ...this.makeNumber(spec.start + i, spot.at, newId(next)), slot: spot.slot }));
      this.commitElements(next);
      return;
    }
    const targets = this.numberTargets();
    const changed = new Map<string, SketchElement>();
    if (action === `apply`) {
      for (const old of targets) {
        if (!(`num` in old) || !old.num) continue;
        const box = elementBounds(old);
        const made = this.makeNumber(old.num.value, [box.x + box.w / 2, box.y + box.h / 2], old.id);
        changed.set(old.id, { ...made, ...(old.slot !== undefined ? { slot: old.slot } : {}), ...(old.group !== undefined ? { group: old.group } : {}), ...(old.opacity !== undefined ? { opacity: old.opacity } : {}), ...(old.shadow ? { shadow: old.shadow } : {}) });
      }
    } else {
      const order = readingOrder(targets.map((e) => {
        const box = elementBounds(e);
        return { id: e.id, x: box.x, y: box.y, h: box.h };
      }));
      order.forEach((id, i) => {
        const old = targets.find((e) => e.id === id);
        if (old) changed.set(id, withValue(old, spec.start + i));
      });
    }
    this.commitElements(elements.map((e) => changed.get(e.id) ?? e));
  }

  // Places the next number where the pointer is pressed.
  private placeNumber(at: [number, number]): void {
    const elements = this.elementsOf(this.doc);
    this.commitElements([...elements, this.makeNumber(nextValue(elements, this.numberSpec.start), at, newId(elements))]);
  }

  // Returns the selected elements, in drawing order.
  protected selectedElements(): SketchElement[] {
    return this.elementsOf(this.doc).filter((e) => this.selected.has(e.id));
  }

  // Replaces the elements of the document as one change that can be undone.
  protected commitElements(elements: SketchElement[]): void {
    this.commit(this.withElements(this.doc, elements));
  }

  // Deletes the selected elements.
  protected deleteSelection(): void {
    if (this.selected.size === 0) return;
    const elements = this.elementsOf(this.doc);
    const next = removeElements(elements, this.selected);
    if (next.length === elements.length) return;
    // What stays selected is what could not be deleted (the locked elements).
    this.selected = new Set([...this.selected].filter((id) => next.some((e) => e.id === id)));
    this.commitElements(next);
  }

  // Duplicates the selected elements, a little lower and to the right, and selects the copies. Public: the command of the palette calls it.
  async duplicateSelection(): Promise<void> {
    const source = this.selectedElements();
    if (source.length === 0) return;
    await this.pasteElements(source, 20);
  }

  // Adds copies of elements to the page, moved by an offset, and selects them.
  private async pasteElements(source: SketchElement[], offset: number): Promise<void> {
    const copies = await this.adaptClones(cloneElements(this.elementsOf(this.doc), source, offset, offset));
    this.selected = new Set(copies.map((c) => c.id));
    this.commitElements([...this.elementsOf(this.doc), ...copies]);
  }

  // Selects every element that can be selected.
  protected selectAllElements(): void {
    this.selected = new Set(this.elementsOf(this.doc).filter((x) => this.isSelectable(x)).map((x) => x.id));
    this.renderUi();
    this.updateBar();
  }

  // ---------------------------------------------------------------------------------------------------------------- menu of the right click

  // The actions that a view adds to the menu of the right click for what is selected (each has an identifier, a title, a pictogram and what it does). The base has none.
  protected contextExtras(): { id: string; title: string; icon: string; run: () => void }[] {
    return [];
  }

  // Tells whether there is something to paste: the elements copied in the plugin (a view that also pastes pictures says yes).
  protected canPaste(): boolean {
    return clipboard.some((e) => this.acceptsElement(e));
  }

  // The menu of the right click: on an element it selects it first (a click outside the selection) and offers copy, duplicate, delete, the order, the group, the lock and the mirror,
  // with the actions of the view; on the empty surface it lets go of the selection and offers paste and select all.
  private onContextMenu(e: MouseEvent): void {
    if (this.gesture || this.multi || !this.svg) return;
    e.preventDefault();
    const p = this.pagePoint(e);
    const hit = this.hitAt(p, false);
    if (hit && !this.selected.has(hit.id)) {
      const top = topGroupId(hit, this.editingGroup);
      this.selected = top !== null ? expandToGroups(this.elementsOf(this.doc), new Set([hit.id]), top) : new Set([hit.id]);
      this.renderUi();
      this.updateBar();
    } else if (!hit && this.selected.size > 0) {
      this.selected.clear();
      this.renderUi();
      this.updateBar();
    }
    const elements = this.elementsOf(this.doc);
    const picked = this.selectedElements();
    const extras = picked.length > 0 && !picked.every((x) => isLocked(x)) ? this.contextExtras() : [];
    const entries = contextEntries({
      selected: picked.length,
      allLocked: picked.length > 0 && picked.every((x) => isLocked(x)),
      group: groupAction(elements, this.selected, this.editingGroup) === `group` ? `group` : groupAction(elements, this.selected, this.editingGroup) === `ungroup` ? `ungroup` : null,
      lock: lockAction(elements, this.selected),
      extras: extras.map((x) => `view:${x.id}`),
    });
    const names: Record<ContextAction, { title: string; icon: string; run: () => void }> = {
      copy: { title: t(`Copier`), icon: `copy`, run: () => this.copySelection() },
      copySvg: { title: t(`Copier en SVG (texte)`), icon: `file-code`, run: () => void this.copySelectionAsSvg() },
      duplicate: { title: t(`Dupliquer`), icon: `copy-plus`, run: () => void this.duplicateSelection() },
      paste: { title: t(`Coller`), icon: `clipboard-paste`, run: () => void this.pasteWithoutEvent() },
      delete: { title: t(`Supprimer`), icon: `trash-2`, run: () => this.deleteSelection() },
      front: { title: t(`Mettre au premier plan`), icon: `bring-to-front`, run: () => this.reorderSelection(`front`) },
      up: { title: t(`Monter d'un niveau`), icon: `arrow-up`, run: () => this.reorderSelection(`up`) },
      down: { title: t(`Descendre d'un niveau`), icon: `arrow-down`, run: () => this.reorderSelection(`down`) },
      back: { title: t(`Mettre à l'arrière plan`), icon: `send-to-back`, run: () => this.reorderSelection(`back`) },
      group: { title: t(`Grouper`), icon: `group`, run: () => this.groupSelection() },
      ungroup: { title: t(`Dégrouper`), icon: `ungroup`, run: () => this.ungroupSelection() },
      lock: { title: t(`Verrouiller`), icon: `lock`, run: () => this.toggleLock() },
      unlock: { title: t(`Déverrouiller`), icon: `lock-open`, run: () => this.toggleLock() },
      flipX: { title: t(`Retourner horizontalement`), icon: `flip-horizontal`, run: () => this.flipSelection(`x`) },
      flipY: { title: t(`Retourner verticalement`), icon: `flip-vertical`, run: () => this.flipSelection(`y`) },
      selectAll: { title: t(`Tout sélectionner`), icon: `box-select`, run: () => this.selectAllElements() },
    };
    const menu = new Menu();
    for (const entry of entries) {
      if (entry === `sep`) {
        menu.addSeparator();
        continue;
      }
      const extra = entry.startsWith(`view:`) ? extras.find((x) => `view:${x.id}` === entry) : undefined;
      const item = extra ?? names[entry as ContextAction];
      if (!item) continue;
      menu.addItem((i) => {
        i.setTitle(item.title).setIcon(item.icon).onClick(() => {
          item.run();
          this.contentEl.focus({ preventScroll: true });
        });
        if (entry === `paste` && !this.canPaste()) i.setDisabled(true);
      });
    }
    menu.showAtMouseEvent(e);
  }

  // Copies the selected elements into the clipboard of the plugin.
  protected copySelection(): void {
    const source = this.selectedElements();
    if (source.length === 0) return;
    clipboard = source;
    pasteCount = 0;
    // The selection also goes to the clipboard of the computer, as a picture with a transparent background, so that it can be pasted in another program.
    void this.copySelectionAsPicture();
  }

  // Puts the selection in the clipboard of the computer as a PNG picture (two times the size of the drawing, transparent background). The picture is made while the clipboard is written
  // (the browser takes a promise), so that the key that asked for the copy is still valid. A clipboard that cannot be written leaves the copy inside the plugin, which is not an error.
  private async copySelectionAsPicture(): Promise<void> {
    try {
      if (typeof ClipboardItem === `undefined` || !navigator.clipboard) return;
      const blob = this.selectionPicture();
      await navigator.clipboard.write([new ClipboardItem({ [`image/png`]: blob })]);
    } catch {
      // The clipboard of the computer is not available now.
    }
  }

  // Makes the PNG picture of the selection and remembers its fingerprint, to know it again at the next paste.
  private async selectionPicture(): Promise<Blob> {
    const source = this.buildExport(`selection`, `transparent`);
    if (source === null) throw new Error(`empty`);
    const done = await finishSvg(source, 2, this.exportServices());
    const bytes = await canvasToPng(await svgToCanvas(done.text, done.width, done.height));
    setOwnPicture(await fingerprint(bytes));
    return new Blob([bytes.slice().buffer], { type: `image/png` });
  }

  // Puts the SVG text of the selection in the clipboard of the computer (for the programs that read a drawing as text, as Excalidraw or Affinity do). Public for the menu of the right click.
  async copySelectionAsSvg(): Promise<void> {
    try {
      const source = this.buildExport(`selection`, `transparent`);
      if (source === null) return;
      const done = await finishSvg(source, 1, this.exportServices());
      await navigator.clipboard.writeText(done.text);
      new Notice(t(`Sélection copiée en SVG (texte) : collez-la dans le programme voulu.`));
    } catch {
      new Notice(t(`La copie en SVG n'a pas pu être faite.`));
    }
  }

  // Pastes the copied elements, each time a little further.
  protected async pasteClipboard(): Promise<void> {
    const source = clipboard.filter((e) => this.acceptsElement(e));
    if (source.length === 0) return;
    pasteCount += 1;
    await this.pasteElements(source, 20 * pasteCount);
  }

  // The free shape whose points are being edited (a double click on it): its points and the middle of its edges are shown and can be pulled, and the usual handles are hidden. Escape or
  // another selection ends it.
  protected pointEdit: string | null = null;
  // The numbers of the points of that shape that are chosen (a click on a point, Shift for several): they can be rounded or made corners.
  protected pointSel: number[] = [];

  // Set by the paste event of the browser: when Ctrl+V was pressed and this stays false, the browser did not give a paste event and the keyboard does the paste itself.
  protected pasteSeen = false;

  // Ctrl+V: the paste event of the browser decides (it knows if the clipboard holds a picture); if it does not come, the keyboard pastes the copied elements or the picture.
  private onPasteKey(): void {
    this.pasteSeen = false;
    window.setTimeout(() => {
      if (!this.pasteSeen) void this.pasteWithoutEvent();
    }, 150);
  }

  // The paste when the browser gave no paste event: the copied elements of the plugin.
  protected async pasteWithoutEvent(): Promise<void> {
    await this.pasteClipboard();
  }

  // Tells whether an element can live in this document (a drawing cannot hold a frame of a drawing).
  protected acceptsElement(_el: SketchElement): boolean {
    void _el;
    return true;
  }

  // Brings the selection to the front or sends it to the back, or moves it one level up or down.
  protected reorderSelection(where: `front` | `back` | `up` | `down`): void {
    if (this.selected.size === 0) return;
    const elements = this.elementsOf(this.doc);
    const next = where === `up` || where === `down` ? reorderStep(elements, this.selected, where) : reorder(elements, this.selected, where);
    if (next.every((e, i) => e === elements[i])) return;
    this.commitElements(next);
  }

  // Moves the selection by a distance (arrow keys).
  private nudge(dx: number, dy: number): void {
    if (this.selected.size === 0 || freeIds(this.elementsOf(this.doc), this.selected).size === 0) return;
    this.commitElements(moveElements(this.elementsOf(this.doc), this.selected, dx, dy));
  }

  // ---------------------------------------------------------------------------------------------------------------- keyboard

  // Binds the keyboard: Space to drag the surface, Delete, Escape, undo and redo, copy and paste, arrows, and the letters of the tools.
  private bindKeys(host: HTMLElement): void {
    this.registerDomEvent(host, `pointerdown`, () => host.focus({ preventScroll: true }));
    this.registerDomEvent(host, `blur`, () => {
      this.spaceDown = false;
      this.updateCursor();
    });
    this.registerDomEvent(host, `contextmenu`, (e: MouseEvent) => this.onContextMenu(e));
    this.registerDomEvent(host, `keyup`, (e: KeyboardEvent) => {
      if (e.key === ` `) {
        this.spaceDown = false;
        this.updateCursor();
      }
    });
    this.registerDomEvent(host, `keydown`, (e: KeyboardEvent) => this.onKeyDown(e));
    // Escape is also taken when the focus is not inside the drawing (on the page, a button...) while this view is the one in use, so that a press never does nothing because the focus went
    // elsewhere. It is left alone in a field, a window or a menu. It is handled here and nowhere else, so that one press does one step.
    this.registerDomEvent(activeDocument, `keydown`, (e: KeyboardEvent) => {
      if (e.key !== `Escape` || e.defaultPrevented || this.keysElsewhere()) return;
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const inside = target instanceof Node && host.contains(target);
      if (!inside && this.app.workspace.getActiveViewOfType(TextFileView) !== this) return;
      if (activeDocument.querySelector(`.modal-container, .menu, .suggestion-container`)) return;
      e.preventDefault();
      e.stopPropagation();
      this.onEscape();
    }, true);
  }

  // True while something over the drawing (the show of a presentation) takes the keys.
  protected keysElsewhere(): boolean {
    return false;
  }

  // Handles one key press. Returns without doing anything when the key is typed in a field or is not a shortcut of the view.
  private onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (target.instanceOf(HTMLInputElement) || target.instanceOf(HTMLTextAreaElement) || target.instanceOf(HTMLSelectElement)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const step = e.shiftKey ? 10 : 1;
    const flipKey = e.shiftKey && !mod && !e.altKey ? ({ h: `x`, v: `y` } as Record<string, `x` | `y`>)[key] : undefined;
    const letter = !mod && !e.altKey && !flipKey ? this.toolKeys()[key] : undefined;
    const single = this.selected.size === 1 ? this.selectedElements()[0] : undefined;
    if (this.multi && key === `enter`) {
      // The free shape is closed by Enter (and by Escape, see below).
      this.finishMulti(true);
    } else if (key === `enter` && !mod && single && !isLocked(single) && (single.type === `text` || single.type === `rect` || single.type === `ellipse` || single.type === `diamond` || single.type === `triangle` || single.type === `line` || single.type === `arrow`)) {
      this.onActivate(single);
    } else if (key === ` `) {
      this.spaceDown = true;
      this.updateCursor();
    } else if (mod && key === `z`) {
      if (e.shiftKey) this.redo();
      else this.undo();
    } else if (mod && key === `y`) this.redo();
    else if (mod && key === `c`) this.copySelection();
    else if (mod && key === `v`) this.onPasteKey();
    else if (mod && key === `d`) void this.duplicateSelection();
    else if (mod && key === `l`) this.toggleLock();
    else if (mod && key === `a`) this.selectAllElements();
    else if (mod && key === `]`) this.reorderSelection(`front`);
    else if (mod && key === `[`) this.reorderSelection(`back`);
    else if (key === `delete` || key === `backspace`) {
      if (!this.deleteActivePoint()) this.deleteSelection();
    }
    else if (key === `escape`) this.onEscape();
    else if (flipKey) this.flipSelection(flipKey);
    else if (letter) this.setTool(letter);
    else if (key === `arrowleft`) this.nudge(-step, 0);
    else if (key === `arrowright`) this.nudge(step, 0);
    else if (key === `arrowup`) this.nudge(0, -step);
    else if (key === `arrowdown`) this.nudge(0, step);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // ---------------------------------------------------------------------------------------------------------------- pointer

  // Returns the position of a pointer event on the surface, in page units.
  protected pagePoint(e: MouseEvent | WheelEvent): Point {
    const r = this.svg ? this.svg.getBoundingClientRect() : { left: 0, top: 0 };
    const [ox, oy] = this.surfaceOrigin();
    return [(e.clientX - r.left) / this.zoom + ox, (e.clientY - r.top) / this.zoom + oy];
  }

  // Returns the distance in pixels between the first two pointers that touch the surface.
  private pointerDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  // Binds the pointer: mouse, finger and pen. One pointer acts on the elements or drags the surface; two fingers pinch to zoom; Ctrl or Cmd with the wheel zooms.
  private bindPointer(scroller: HTMLElement): void {
    this.registerDomEvent(scroller, `pointerdown`, (e: PointerEvent) => {
      this.movePreview(null);
      this.onPointerDown(e);
    });
    this.registerDomEvent(scroller, `pointermove`, (e: PointerEvent) => {
      this.moveTip(e);
      this.onPointerMove(e);
      this.movePreview(e);
    });
    this.registerDomEvent(scroller, `pointerup`, (e: PointerEvent) => {
      this.onPointerUp(e);
      this.hoverCursor(e);
    });
    this.registerDomEvent(scroller, `pointerleave`, () => {
      this.moveTip(null);
      this.movePreview(null);
      if (!this.gesture) scroller.style.cursor = ``;
    });
    this.registerDomEvent(scroller, `pointercancel`, (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = null;
      this.cancelGesture();
    });
    this.registerDomEvent(
      scroller,
      `wheel`,
      (e: WheelEvent) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        this.setZoom(wheelZoom(this.zoom, e.deltaY));
      },
      { passive: false },
    );
  }

  // Returns a random seed for the hand drawn look of a new element.
  protected newSeed(): number {
    return 1 + Math.floor(Math.random() * 2147483646);
  }

  // Starts a gesture: pan, pinch, create, move, resize, rotate or selection rectangle, depending on the tool, on what is under the pointer and on the keys held.
  private onPointerDown(e: PointerEvent): void {
    try {
      this.scroller?.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone: nothing to capture.
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      this.cancelGesture();
      this.pinch = { distance: this.pointerDistance(), zoom: this.zoom };
      return;
    }
    if (this.pointers.size > 2 || this.error !== null || !this.svg) return;
    if (e.button !== 0 && e.button !== 1) return;
    this.baseDoc = this.doc;
    if (e.button === 1 || this.spaceDown || this.tool === `hand`) {
      this.gesture = { kind: `pan`, pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
      this.updateCursor();
      return;
    }
    const p = this.pagePoint(e);
    if (this.placingNumbers && this.tool === `select`) {
      this.baseDoc = null;
      this.placeNumber(p);
      return;
    }
    if (this.multi) {
      this.baseDoc = null;
      this.multiClick(p, e.shiftKey, e.timeStamp);
      return;
    }
    if (this.tool === `eraser` && this.style) {
      this.startErase(e, p);
      return;
    }
    if (this.tool === `text`) {
      // The writing starts when the pointer is released: the press moves the focus to the surface, which would take it away from the text area at once.
      this.baseDoc = null;
      this.pendingText = { pointerId: e.pointerId, at: p, current: p };
      return;
    }
    // The tip of the tail of the selected bubble can be dragged while a tool is active (the tool of the bubble stays active after one is drawn).
    if (this.tool !== `select` && this.selected.size === 1 && !anyLocked(this.elementsOf(this.doc), this.selected) && this.startTailGesture(e, p)) return;
    // The joints of the figure that was just put can be dragged while the tool of the figure is active.
    if (this.tool === `figure` && this.selected.size === 1 && !anyLocked(this.elementsOf(this.doc), this.selected)) {
      const el = this.selectedElements()[0];
      const joint = el && el.type === `icon` && el.figure ? jointAt(el, p, (e.pointerType === `touch` ? 18 : 10) / this.zoom) : null;
      if (el && joint !== null) {
        this.gesture = { kind: `joint`, pointerId: e.pointerId, orig: el, joint, moved: false };
        return;
      }
    }
    if (this.tool !== `select` && CREATION_TOOLS.includes(this.tool as CreationTool) && this.creationTools().includes(this.tool as CreationTool)) {
      this.startCreation(e, p);
      return;
    }
    this.startSelection(e, p);
    if (this.scroller && this.gesture?.kind === `move`) this.scroller.setCssProps({ cursor: `grabbing` });
  }

  // Starts the creation of an element with a tool. The Point tool creates its element at once.
  private startCreation(e: PointerEvent, p: Point): void {
    const tool = this.tool as CreationTool;
    this.selected.clear();
    this.gesture = { kind: `create`, pointerId: e.pointerId, tool, start: p, pen: tool === `pen` || tool === `highlighter` ? [p] : [], made: null, dragged: false };
    this.updateCreation(this.gesture, p, e);
    if (tool === `pen` && this.styleFor(tool)?.brush === `spraycan`) this.holdSpray(this.gesture);
  }

  // While the pointer is held still with the spray can, the paint goes on: the last point is recorded again and again. It stops with the gesture.
  private holdSpray(g: Extract<Gesture, { kind: `create` }>): void {
    const win = this.contentEl.ownerDocument.defaultView ?? window;
    let still = 0;
    let seen = 0;
    const timer = win.setInterval(() => {
      if (this.gesture !== g || !this.baseDoc || g.pen.length === 0) {
        win.clearInterval(timer);
        return;
      }
      still = g.pen.length === seen ? still + 1 : 0;
      // Nothing more after a few seconds at one place: it is fully painted.
      if (still < 40 && g.pen.length < MAX_FREEDRAW_POINTS) {
        const last = g.pen[g.pen.length - 1];
        g.pen = [...g.pen, [last[0], last[1]]];
        this.updateCreation(g, last, { shiftKey: false, altKey: false });
      }
      seen = g.pen.length;
    }, 90);
  }

  // The motif that a click with the Stamp tool puts (a view reads them from the folder of the user).
  protected motifOf(_name: string): { name: string; shapes: IconShapeData[]; vb: [number, number, number, number] } {
    return { name: stampName(`star`), shapes: stampShapes(`star`), vb: [0, 0, 100, 100] };
  }

  // The solid that a drag with the solid tool makes (a view that has the tool gives it), or null.
  protected solidFromDrag(_start: Point, _end: Point, _mods: { shift: boolean; alt: boolean }, _style: ToolStyle, _id: string, _seed: number): SketchElement | null {
    return null;
  }

  // Builds the element of a creation gesture for the current pointer position and shows it.
  private updateCreation(g: Extract<Gesture, { kind: `create` }>, p: Point, e: { shiftKey: boolean; altKey: boolean }): void {
    const style = this.styleFor(g.tool);
    if (!this.baseDoc || !this.style || !style) return;
    const base = this.elementsOf(this.baseDoc);
    const id = g.made ? g.made.id : newId(base);
    const seed = g.made && `seed` in g.made && g.made.seed ? g.made.seed : this.newSeed();
    let made: SketchElement | null = null;
    if (g.tool === `pen` || g.tool === `highlighter`) {
      // With Shift the highlighter draws a straight line from where it started.
      g.pen = g.tool === `highlighter` && e.shiftKey ? addPenPoint([g.start], p, 1.5 / this.zoom) : addPenPoint(g.pen, p, 1.5 / this.zoom);
      made = penElement(g.pen, style, id, seed, MAX_FREEDRAW_POINTS);
    } else if (g.tool === `figure`) {
      made = figureElement(style.figure, style.figureFace, style.figureBuild, style.figureLook, p, style.figureSize, { stroke: style.stroke, strokeWidth: style.strokeWidth, roughness: style.roughness, seed }, id);
    } else if (g.tool === `solid`) {
      made = this.solidFromDrag(g.start, p, { shift: e.shiftKey, alt: e.altKey }, style, id, seed);
    } else if (g.tool === `point`) {
      const motif = this.motifOf(style.stamp);
      made = motifElement(motif, p, style.stampSize, motif.name, { stroke: style.stroke, strokeWidth: style.strokeWidth, roughness: style.roughness, seed }, id);
    } else {
      made = elementFromDrag(g.tool, g.start, p, { shift: e.shiftKey, alt: e.altKey }, style, id, seed);
    }
    g.made = made;
    this.doc = this.withElements(this.baseDoc, made ? [...base, made] : base);
    this.requestContent();
    this.renderUi();
  }

  // Starts a selection gesture: a handle of the selected element, an element to select and move, or the empty surface (rectangle on a mouse, pan on a finger).
  private startSelection(e: PointerEvent, p: Point): void {
    const touch = e.pointerType === `touch`;
    // The handles of a locked element (or of a block that holds one) do nothing: they are not shown, so a click there is a click on the surface.
    const frozen = anyLocked(this.elementsOf(this.doc), this.selected);
    if (this.selected.size === 1 && !frozen && this.startPointGesture(e, p, touch)) return;
    if (this.selected.size >= 2 && !frozen && this.startBlockGesture(e, p, touch)) return;
    if (this.selected.size === 1 && !frozen) {
      const el = this.selectedElements()[0];
      const editing = el !== undefined && this.pointEdit === el.id;
      const handle = el && !editing ? hitHandle(el, p, this.zoom, touch ? 18 : 10) : null;
      // Editing the points of a free shape (after a double click): a point is pulled by a drag, and a drag from the middle of an edge makes a new point, as on a line.
      if (el && el.type === `rect` && el.poly !== undefined && this.pointEdit === el.id && canDeform(el)) {
        const radius = (touch ? 18 : 10) / this.zoom;
        const vertex = vertexAt(el, p, radius);
        if (vertex !== null) {
          // The point is chosen (with Shift it is added to, or taken off, the chosen ones) and it can be pulled at once.
          this.pointSel = e.shiftKey ? (this.pointSel.includes(vertex) ? this.pointSel.filter((i) => i !== vertex) : [...this.pointSel, vertex]) : this.pointSel.includes(vertex) ? this.pointSel : [vertex];
          this.renderUi();
          this.updateBar();
          this.gesture = { kind: `deform`, pointerId: e.pointerId, orig: el, vertex, corner: null, start: p, moved: false };
          return;
        }
        const at = edgeMidpoints(el).findIndex((m) => Math.hypot(m[0] - p[0], m[1] - p[1]) <= radius);
        if (at >= 0) {
          this.gesture = { kind: `deform`, pointerId: e.pointerId, orig: el, vertex: null, corner: null, start: p, moved: false, edge: at };
          return;
        }
      }
      // Ctrl (Cmd on a Mac) pulls a single vertex of a rectangle, a diamond or a triangle, or a corner of the box of an ellipse, instead of resizing.
      if (el && (e.ctrlKey || e.metaKey) && canDeform(el)) {
        const radius = (touch ? 18 : 10) / this.zoom;
        const vertex = vertexAt(el, p, radius);
        const corner = el.type === `ellipse` && handle && handle.kind === `resize` ? handle.corner : null;
        if (vertex !== null || corner !== null) {
          this.gesture = { kind: `deform`, pointerId: e.pointerId, orig: el, vertex, corner, start: p, moved: false };
          return;
        }
      }
      // Ctrl (Cmd on a Mac) and a corner of the box of a solid pull that corner alone.
      if (el && isSolid(el) && (e.ctrlKey || e.metaKey) && handle && handle.kind === `resize`) {
        this.gesture = { kind: `solid`, pointerId: e.pointerId, orig: el, mode: `corner`, corner: handle.corner, start: p, moved: false };
        return;
      }
      if (el && handle) {
        if (handle.kind === `rotate`) {
          const center = centerOf(boxOf(el).box);
          this.gesture = { kind: `rotate`, pointerId: e.pointerId, orig: el, center, startAngle: this.angleTo(center, p), moved: false };
        } else if (handle.kind === `side`) {
          this.gesture = { kind: `resizeSide`, pointerId: e.pointerId, orig: el, side: handle.side, moved: false };
        } else {
          this.gesture = { kind: `resize`, pointerId: e.pointerId, orig: el, corner: handle.corner, moved: false };
        }
        return;
      }
    }
    const hit = this.hitAt(p, touch);
    if (hit) {
      // Ctrl (Cmd on a Mac) and a click open the link of an object.
      if ((e.ctrlKey || e.metaKey) && hit.link) {
        openLink(this.app, hit.link, this.file?.path ?? ``);
        return;
      }
      this.leaveGroupIfOutside(hit);
      // Shift on an element that is already selected starts a move along one axis (a touchpad often gives a press with no movement first: it must not lose the selection).
      if (e.ctrlKey || e.metaKey || (e.shiftKey && !this.selected.has(hit.id))) {
        // Shift adds an element, Ctrl (Cmd on a Mac) adds or removes one, or a whole group, from the selection.
        const unit = this.expandSelection(new Set([hit.id]));
        const adding = !this.selected.has(hit.id);
        for (const id of unit) {
          if (adding) this.selected.add(id);
          else this.selected.delete(id);
        }
        this.renderUi();
        this.updateBar();
        return;
      }
      if (!this.selected.has(hit.id)) this.selected = this.expandSelection(new Set([hit.id]));
      // Only the free elements follow the pointer: when everything selected is locked, the click only selects.
      const movable = freeIds(this.elementsOf(this.doc), this.selected);
      const box = unionBox(this.selectedElements().filter((x) => movable.has(x.id)).map(elementBounds));
      if (box) this.gesture = { kind: `move`, pointerId: e.pointerId, start: p, startClient: [e.clientX, e.clientY], ids: movable, hitId: hit.id, box, moved: false };
      this.renderUi();
      this.updateBar();
      return;
    }
    // A double click on the empty surface is for the view (the page enters the zone that is under it).
    const nowBlank = Date.now();
    const lastBlank = this.lastBlank;
    if (!touch && lastBlank !== null && nowBlank - lastBlank.time < 400 && Math.hypot(e.clientX - lastBlank.x, e.clientY - lastBlank.y) < 10) {
      this.lastBlank = null;
      this.baseDoc = null;
      this.onBlankDoubleClick(p);
      return;
    }
    this.lastBlank = { time: nowBlank, x: e.clientX, y: e.clientY };
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const base = additive ? new Set(this.selected) : new Set<string>();
    if (!additive) {
      this.selected.clear();
      this.editingGroup = null;
    }
    if (touch) this.gesture = { kind: `pan`, pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    else this.gesture = { kind: `marquee`, pointerId: e.pointerId, start: p, current: p, base };
    this.renderUi();
    this.updateBar();
  }

  // Starts a pass of the eraser: the elements under it get the pass (see erase.ts) as the pointer moves, and nothing is lost: the passes can be taken away again.
  private startErase(e: PointerEvent, p: Point): void {
    const style = this.style;
    if (!style) return;
    this.selected.clear();
    this.gesture = { kind: `erase`, pointerId: e.pointerId, points: [p], touched: new Set(), size: style.eraseSize, shape: style.eraseShape, density: style.eraseDensity, moved: false };
    this.extendErase(this.gesture, null, p);
  }

  // Adds a point to a pass of the eraser: the elements that the new piece touches join the elements of the pass, and every one of them is drawn with the pass so far.
  private extendErase(g: Extract<Gesture, { kind: `erase` }>, from: Point | null, to: Point): void {
    if (!this.baseDoc) return;
    const base = this.elementsOf(this.baseDoc);
    const piece = from ? [from, to] : [to];
    for (const el of base) if (this.isSelectable(el) && !g.touched.has(el.id) && eraseTouches(el, piece, g.size)) g.touched.add(el.id);
    if (g.touched.size === 0) return;
    g.moved = true;
    this.doc = this.withElements(this.baseDoc, base.map((el) => (g.touched.has(el.id) ? withErase(el, eraseFromPage(el, g.points, g.size, g.shape, g.density)) : el)));
    this.requestContent();
  }

  // Starts the dragging of the tip of the tail of a bubble that is selected alone, when the pointer is on it: it points the tail at the speaker. Returns true when it started.
  private startTailGesture(e: PointerEvent, p: Point): boolean {
    const el = this.selectedElements()[0];
    if (!el || el.type !== `rect` || !isBubbleForm(el.form)) return false;
    const tip = tailPagePoint(el);
    if (Math.hypot(p[0] - tip[0], p[1] - tip[1]) > (e.pointerType === `touch` ? 18 : 10) / this.zoom) return false;
    this.gesture = { kind: `tail`, pointerId: e.pointerId, orig: el, moved: false };
    return true;
  }

  // Starts the dragging of a point or of a middle handle when the pointer is on one, on the line or arrow that is selected alone. Returns true when it started.
  private startPointGesture(e: PointerEvent, p: Point, touch: boolean): boolean {
    const el = this.selectedElements()[0];
    if (this.startTailGesture(e, p)) return true;
    // The two coloured handles of a solid: one turns it, the other sets its depth.
    if (el && isSolid(el)) {
      const handle = solidHandleAt(el, p, (touch ? 18 : 10) / this.zoom);
      if (handle !== null) {
        this.gesture = { kind: `solid`, pointerId: e.pointerId, orig: el, mode: handle, corner: 0, start: p, moved: false };
        return true;
      }
      return false;
    }
    if (el && el.type === `icon` && el.figure) {
      const joint = jointAt(el, p, (touch ? 18 : 10) / this.zoom);
      if (joint !== null) {
        this.gesture = { kind: `joint`, pointerId: e.pointerId, orig: el, joint, moved: false };
        return true;
      }
      return false;
    }
    if (!el || (el.type !== `line` && el.type !== `arrow`)) return false;
    const radius = (touch ? 18 : 10) / this.zoom;
    const startClient: Point = [e.clientX, e.clientY];
    const index = pointIndexAt(el.points, p, radius);
    if (index >= 0) {
      this.activePoint = { id: el.id, index };
      this.gesture = { kind: `point`, pointerId: e.pointerId, orig: el, index, startClient, moved: false };
      this.renderUi();
      return true;
    }
    const segment = midpointIndexAt(el.points, p, radius);
    if (segment >= 0) {
      this.gesture = { kind: `midpoint`, pointerId: e.pointerId, orig: el, segment, startClient, moved: false };
      return true;
    }
    return false;
  }

  // Follows the pointer with a point of a line or an arrow, anywhere (no box limits it). Shift locks the angle to a multiple of 15 degrees around the next point. A middle
  // handle makes a new point at the first move and goes on as that point.
  private dragPoint(g: Extract<Gesture, { kind: `point` | `midpoint` }>, p: Point, e: PointerEvent): void {
    if (!g.moved && Math.hypot(e.clientX - g.startClient[0], e.clientY - g.startClient[1]) < 3) return;
    g.moved = true;
    if (g.kind === `midpoint`) {
      const el = g.orig;
      if (el.type !== `line` && el.type !== `arrow`) return;
      const made = insertPointAt(el, g.segment + 1, p);
      const next: Gesture = { kind: `point`, pointerId: g.pointerId, orig: made, index: g.segment + 1, startClient: g.startClient, moved: true };
      this.gesture = next;
      this.activePoint = { id: el.id, index: g.segment + 1 };
      this.applyPoint(next, p, e.shiftKey);
      return;
    }
    this.applyPoint(g, p, e.shiftKey);
  }

  // Puts the dragged point at a position (or at the locked angle) in the document being edited.
  private applyPoint(g: Extract<Gesture, { kind: `point` }>, p: Point, shift: boolean): void {
    const el = g.orig;
    if (el.type !== `line` && el.type !== `arrow`) return;
    let at = p;
    if (shift) {
      const anchor = el.points[g.index - 1] ?? el.points[g.index + 1];
      if (anchor) at = lockAngle(anchor, p);
    }
    this.replaceElement(movePointTo(el, g.index, at));
  }

  // The Delete key on a selected point removes it, when the line keeps at least two points. Returns true when it did.
  protected deleteActivePoint(): boolean {
    const a = this.activePoint;
    if (!a || this.selected.size !== 1 || !this.selected.has(a.id)) return false;
    const el = this.elementsOf(this.doc).find((x) => x.id === a.id);
    if (!el || isLocked(el) || (el.type !== `line` && el.type !== `arrow`)) return false;
    const next = removePointAt(el, a.index);
    if (!next) return false;
    this.activePoint = null;
    this.commitElements(this.elementsOf(this.doc).map((x) => (x.id === a.id ? next : x)));
    return true;
  }

  // Draws the line being made point by point: the committed points and the last one under the pointer.
  private showMulti(cursor: Point | null): void {
    const m = this.multi;
    if (!m || !this.style) return;
    const pts = cursor ? [...m.committed, cursor] : m.committed;
    const base = this.elementsOf(m.base);
    const made = pts.length >= 2 ? this.multiElement(m, pts, true, this.styleFor(m.tool) ?? this.style) : null;
    this.doc = this.withElements(m.base, made ? [...base, made] : base);
    this.requestContent();
    this.renderUi();
  }

  // The element that the points make: a line or an arrow, or for the free shape the closed outline (a line while there are less than three points, or when it is left open).
  private multiElement(m: MultiLine<D>, pts: Point[], closed: boolean, style: ToolStyle): SketchElement | null {
    if (m.tool === `freeform`) return (closed ? freeShapeOf(pts, style, m.id, m.seed) : null) ?? linearElement(`line`, pts, style, m.id, m.seed);
    return linearElement(m.tool, pts, style, m.id, m.seed);
  }

  // The pointer moves while a line is made point by point: the last point follows it.
  private multiMove(p: Point, shift: boolean): void {
    const m = this.multi;
    if (!m) return;
    const last = m.committed[m.committed.length - 1];
    // Near the first point of a line of three corners or more, the last point sticks to it: a click there closes the shape.
    if (m.tool !== `arrow` && m.committed.length >= 3 && this.near(p, m.committed[0])) {
      this.showMulti(m.committed[0]);
      return;
    }
    this.showMulti(shift ? lockAngle(last, p) : p);
  }

  // Tells whether a point of the page is within a few pixels of another one (the distance is the same on the screen at every zoom).
  private near(p: Point, q: Point): boolean {
    return Math.hypot(p[0] - q[0], p[1] - q[1]) * this.zoom < 8;
  }

  // The time of the last point added to the line being made, to tell a double click from two clicks.
  private lastMultiClickAt = 0;

  // A click while a line is made point by point: a click on the last committed point ends the line, a click on the first point or a double click closes it, any other click adds a point.
  private multiClick(p: Point, shift: boolean, time = 0): void {
    const m = this.multi;
    if (!m) return;
    const last = m.committed[m.committed.length - 1];
    const first = m.committed[0];
    // A line (not an arrow) of at least three corners is closed by a click on its first point, or by a double click: it comes back to its first point, so that its inside can be filled.
    if (m.tool !== `arrow` && m.committed.length >= 3 && (this.near(p, first) || (this.near(p, last) && time - this.lastMultiClickAt < 400))) {
      if (m.tool === `line`) m.committed.push([first[0], first[1]]);
      this.finishMulti(true);
      return;
    }
    if (m.committed.length >= 2 && this.near(p, last)) {
      this.finishMulti();
      return;
    }
    m.committed.push(shift ? lockAngle(last, p) : p);
    this.lastMultiClickAt = time;
    this.showMulti(null);
  }

  // Ends the line made point by point (Enter, Escape, a double click, a click on the last point, another tool). It is kept when it has two points or more, with one change
  // that can be undone; otherwise it is dropped.
  private finishMulti(close = false): void {
    const m = this.multi;
    if (!m || !this.style) return;
    this.multi = null;
    const made = m.committed.length >= 2 ? this.multiElement(m, m.committed, close, this.styleFor(m.tool) ?? this.style) : null;
    if (made) {
      this.doc = this.withElements(m.base, [...this.elementsOf(m.base), made]);
      this.history.push(m.base);
      this.selected = new Set([m.id]);
      if (!this.toolLocked || m.tool === `freeform`) this.tool = `select`;
      this.onElementsChanged();
      this.requestSave();
    } else {
      this.doc = m.base;
    }
    this.renderContent();
    this.renderUi();
    this.updateBar();
  }

  // Mirrors the selection horizontally or vertically, as one change that can be undone.
  protected flipSelection(axis: `x` | `y`): void {
    if (this.selected.size === 0) return;
    const elements = this.elementsOf(this.doc);
    const next = flipElements(elements, this.selected, axis);
    if (next.some((e, i) => e !== elements[i])) this.commitElements(next);
  }

  // Starts the resize or the rotation of several selected elements as one block, when the pointer is on a handle of their common frame. Returns true when it started.
  private startBlockGesture(e: PointerEvent, p: Point, touch: boolean): boolean {
    const selected = this.selectedElements();
    const block = blockFrameOf(this.turnedFrame, selected, this.zoom);
    if (!block) return false;
    const { box: frame, angle } = block;
    const handle = hitBoxHandle(frame, angle, p, this.zoom, touch ? 18 : 10);
    if (!handle || handle.kind === `side`) return false;
    const orig = new Map(selected.map((el): [string, SketchElement] => [el.id, el]));
    const pad = 6 / this.zoom;
    const box: Box = { x: frame.x + pad, y: frame.y + pad, w: frame.w - 2 * pad, h: frame.h - 2 * pad };
    if (handle.kind === `rotate`) {
      const center = centerOf(frame);
      this.gesture = { kind: `blockRotate`, pointerId: e.pointerId, orig, center, box, angle, startAngle: this.angleTo(center, p), moved: false };
    } else {
      // The anchor is a corner of the elements themselves (not of the padded frame), opposite to the handle; the pointer is corrected by the padding so that the block does
      // not jump when the handle is grabbed.
      const c = handle.corner;
      const centre = centerOf(frame);
      const anchor = rotatePoint([c === 0 || c === 3 ? box.x + box.w : box.x, c === 0 || c === 1 ? box.y + box.h : box.y], centre, angle);
      this.gesture = { kind: `blockResize`, pointerId: e.pointerId, orig, anchor, box, pad, corner: c, turn: { centre, angle }, moved: false };
    }
    return true;
  }

  // Leaves the group being edited when an element that is not in it is clicked.
  private leaveGroupIfOutside(el: SketchElement): void {
    if (this.editingGroup !== null && !(el.groups ?? []).includes(this.editingGroup)) this.editingGroup = null;
  }

  // Called when a click (a press and a release without any move) ends on an element. The second click of a double click, on the same element, close in time and
  // in place, activates it (opens the drawing of a frame). Any other click is remembered.
  private registerClick(el: SketchElement, e: PointerEvent): void {
    const now = Date.now();
    const last = this.lastClick;
    const same = last !== null && last.id === el.id && now - last.time < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 10;
    this.lastClick = same ? null : { id: el.id, time: now, x: e.clientX, y: e.clientY };
    if (!same) return;
    // A double click on a free shape shows its points and the middle of its edges (another one goes back to the usual handles).
    if (el.type === `rect` && el.poly !== undefined && canDeform(el) && topGroupId(el, this.editingGroup) === null) {
      this.selected = new Set([el.id]);
      this.pointEdit = this.pointEdit === el.id ? null : el.id;
      this.pointSel = [];
      this.renderUi();
      this.updateBar();
      return;
    }
    // The view can take the double click before the groups do (the page enters the zone of the element).
    if (this.activateFirst(el)) return;
    // A double click on a line or an arrow writes a text in the middle of it (a point is added by dragging the small round handle in the middle of a segment).
    if ((el.type === `line` || el.type === `arrow`) && topGroupId(el, this.editingGroup) === null) {
      this.selected = new Set([el.id]);
      this.onActivate(el);
      return;
    }
    // A double click on a member of a group edits the group: the member is selected alone. On anything else it activates the element (opens its drawing).
    const top = topGroupId(el, this.editingGroup);
    if (top !== null) {
      this.editingGroup = top;
      this.selected = expandToGroups(this.elementsOf(this.doc), new Set([el.id]), top);
      this.renderUi();
      this.updateBar();
    } else {
      this.onActivate(el);
    }
  }

  // Returns the angle in degrees of the direction from a centre to a point.
  private angleTo(center: Point, p: Point): number {
    return (Math.atan2(p[1] - center[1], p[0] - center[0]) * 180) / Math.PI;
  }

  // Follows a pointer: pinch, then the current gesture.
  private onPointerMove(e: PointerEvent): void {
    if (this.multi && this.pointers.size < 2) {
      this.multiMove(this.pagePoint(e), e.shiftKey);
      return;
    }
    const previous = this.pointers.get(e.pointerId);
    if (!previous) {
      this.hoverCursor(e);
      return;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2 && this.pinch) {
      this.setZoom(pinchZoom(this.pinch.zoom, this.pinch.distance, this.pointerDistance()));
      return;
    }
    if (this.pendingText && this.pendingText.pointerId === e.pointerId) {
      // The Text tool dragged: the zone that is being drawn shows as a rectangle, as the selection rectangle does.
      const t = this.pendingText;
      t.current = this.pagePoint(e);
      if (Math.hypot(t.current[0] - t.at[0], t.current[1] - t.at[1]) * this.zoom > 6) {
        this.marquee = { x: Math.min(t.at[0], t.current[0]), y: Math.min(t.at[1], t.current[1]), w: Math.abs(t.current[0] - t.at[0]), h: Math.abs(t.current[1] - t.at[1]) };
        this.renderUi();
      }
      return;
    }
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId || !this.baseDoc) return;
    const p = this.pagePoint(e);
    if (g.kind === `pan` && this.scroller) {
      this.scroller.scrollLeft -= e.clientX - g.lastX;
      this.scroller.scrollTop -= e.clientY - g.lastY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
    } else if (g.kind === `create`) {
      if (Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) * this.zoom > 3) g.dragged = true;
      if (g.tool !== `point` && g.tool !== `figure`) this.updateCreation(g, p, e);
    } else if (g.kind === `move`) {
      this.dragMove(g, p, e);
    } else if (g.kind === `resize`) {
      g.moved = true;
      this.replaceElement(resizeElement(g.orig, g.corner, p, e.shiftKey, this.isCropping()));
    } else if (g.kind === `deform`) {
      if (!g.moved && Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) * this.zoom < 3) return;
      g.moved = true;
      if (g.edge !== undefined && g.vertex === null && canDeform(g.orig)) {
        // A new point in the middle of an edge: it is made at the first move and the drag goes on as a drag of that point.
        const made = insertVertex(g.orig, g.edge, p);
        g.orig = made.shape;
        g.vertex = made.index;
        g.edge = undefined;
        this.pointSel = [made.index];
      }
      if (canDeform(g.orig)) this.replaceElement(g.vertex !== null ? pullVertex(g.orig, g.vertex, p) : g.corner !== null ? pullCorner(g.orig, g.corner, g.start, p) : g.orig);
    } else if (g.kind === `resizeSide`) {
      g.moved = true;
      this.replaceElement(resizeSide(g.orig, g.side, p, e.shiftKey, this.isCropping()));
    } else if (g.kind === `rotate`) {
      g.moved = true;
      let delta = this.angleTo(g.center, p) - g.startAngle;
      if (e.shiftKey) {
        const current = `angle` in g.orig ? (g.orig.angle ?? 0) : 0;
        delta = Math.round((current + delta) / 15) * 15 - current;
      }
      this.replaceElement(rotateBy(g.orig, normalizeAngle(delta)));
    } else if (g.kind === `erase`) {
      const last = g.points[g.points.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) * this.zoom >= 2) {
        g.points.push(p);
        this.extendErase(g, last, p);
      }
    } else if (g.kind === `solid`) {
      if (!g.moved && Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) * this.zoom < 3) return;
      g.moved = true;
      this.replaceElement(g.mode === `turn` ? turnSolid(g.orig, g.start, p, e.shiftKey) : g.mode === `depth` ? deepenSolid(g.orig, p) : pullSolidCorner(g.orig, g.corner, g.start, p));
    } else if (g.kind === `joint`) {
      g.moved = true;
      if (g.orig.type === `icon`) this.replaceElement(dragFigureJoint(g.orig, g.joint, p));
    } else if (g.kind === `tail`) {
      g.moved = true;
      if (g.orig.type === `rect`) this.replaceElement({ ...g.orig, tail: tailFromPage(g.orig, p) });
    } else if (g.kind === `point` || g.kind === `midpoint`) {
      this.dragPoint(g, p, e);
    } else if (g.kind === `blockResize`) {
      g.moved = true;
      // A turned frame is measured along its own sides.
      const k = this.blockScale(g, rotatePoint(p, g.anchor, -g.turn.angle));
      const scaled = (el: SketchElement): SketchElement => scaleAbout(el, g.anchor, k);
      if (g.turn.angle) {
        const [cx, cy] = [g.anchor[0] + (g.turn.centre[0] - g.anchor[0]) * k, g.anchor[1] + (g.turn.centre[1] - g.anchor[1]) * k];
        this.turnedFrame = makeBlockFrame([...g.orig.values()].map(scaled), { x: cx - (g.box.w * k) / 2, y: cy - (g.box.h * k) / 2, w: g.box.w * k, h: g.box.h * k }, g.turn.angle);
      }
      this.applyBlock(scaled, g.orig);
    } else if (g.kind === `blockRotate`) {
      g.moved = true;
      let delta = this.angleTo(g.center, p) - g.startAngle;
      if (e.shiftKey) delta = Math.round(delta / 15) * 15;
      const turned = (el: SketchElement): SketchElement => rotateAbout(el, g.center, normalizeAngle(delta));
      this.turnedFrame = makeBlockFrame([...g.orig.values()].map(turned), g.box, normalizeAngle(g.angle + delta));
      this.applyBlock(turned, g.orig);
    } else if (g.kind === `marquee`) {
      g.current = p;
      this.marquee = { x: Math.min(g.start[0], p[0]), y: Math.min(g.start[1], p[1]), w: Math.abs(p[0] - g.start[0]), h: Math.abs(p[1] - g.start[1]) };
      const inside = this.elementsOf(this.baseDoc).filter((el) => this.isSelectable(el) && this.marquee && boxesIntersect(this.marquee, elementBounds(el))).map((el) => el.id);
      this.selected = this.expandSelection(new Set([...g.base, ...inside]), this.baseDoc);
      this.renderUi();
      this.updateBar();
    }
  }

  // Moves the selected elements with the pointer, with magnetism on the extra targets, the surface and the other elements (the Alt key switches it off).
  private snapCache: { doc: D; ids: Set<string>; boxes: Box[] } | null = null;

  private dragMove(g: Extract<Gesture, { kind: `move` }>, p: Point, e: PointerEvent): void {
    if (!this.baseDoc) return;
    if (!g.moved && Math.hypot(e.clientX - g.startClient[0], e.clientY - g.startClient[1]) < 3) return;
    g.moved = true;
    let dx = p[0] - g.start[0];
    let dy = p[1] - g.start[1];
    // With Shift, the elements stay on the horizontal or the vertical of where they started, as the pointer went further in one direction or the other.
    const locked: `x` | `y` | null = e.shiftKey ? (Math.abs(dx) >= Math.abs(dy) ? `y` : `x`) : null;
    if (locked === `x`) dx = 0;
    if (locked === `y`) dy = 0;
    this.guideX = [];
    this.guideY = [];
    const base = this.elementsOf(this.baseDoc);
    if (!e.altKey) {
      // The boxes of the other elements do not change during the gesture: they are measured once.
      if (this.snapCache === null || this.snapCache.doc !== this.baseDoc || this.snapCache.ids !== g.ids) this.snapCache = { doc: this.baseDoc, ids: g.ids, boxes: base.filter((el) => !g.ids.has(el.id)).map(elementBounds) };
      const others = this.snapCache.boxes;
      const moving: Box = { x: g.box.x + dx, y: g.box.y + dy, w: g.box.w, h: g.box.h };
      const snap = snapBox(moving, [...others, ...this.extraSnapTargets(), ...this.snapSurface()], 6 / this.zoom);
      // The magnetism never pulls the elements off the line that Shift keeps them on.
      if (locked !== `x`) dx += snap.dx;
      if (locked !== `y`) dy += snap.dy;
      this.guideX = locked === `x` ? [] : snap.guideX;
      this.guideY = locked === `y` ? [] : snap.guideY;
    }
    this.doc = this.withElements(this.baseDoc, base.map((el) => (g.ids.has(el.id) ? translate(el, dx, dy) : el)));
    this.requestContent();
    this.renderUi();
  }

  // Returns the factor of a block resize for the pointer position: the frame grows or shrinks uniformly, so the block keeps its proportions (the larger of the two ratios).
  private blockScale(g: Extract<Gesture, { kind: `blockResize` }>, p: Point): number {
    const sx = g.corner === 0 || g.corner === 3 ? -1 : 1;
    const sy = g.corner === 0 || g.corner === 1 ? -1 : 1;
    const w = Math.max(1, sx * (p[0] - g.anchor[0]) - g.pad);
    const h = Math.max(1, sy * (p[1] - g.anchor[1]) - g.pad);
    return Math.max(0.05, Math.max(w / Math.max(1, g.box.w), h / Math.max(1, g.box.h)));
  }

  // Applies a change to every element of a block from its original during a gesture, without recording anything yet.
  private applyBlock(change: (el: SketchElement) => SketchElement, orig: Map<string, SketchElement>): void {
    if (!this.baseDoc) return;
    this.doc = this.withElements(this.baseDoc, this.elementsOf(this.baseDoc).map((el) => {
      const o = orig.get(el.id);
      return o ? change(o) : el;
    }));
    this.requestContent();
    this.renderUi();
  }

  // Replaces one element of the document during a gesture, without recording anything yet.
  private replaceElement(next: SketchElement): void {
    if (!this.baseDoc) return;
    // A text zone has the height of its lines: it is measured again when its width or its letters change.
    const fitted = next.type === `text` && next.zone === true ? refitText(next, measureLine) : next;
    this.doc = this.withElements(this.baseDoc, this.elementsOf(this.baseDoc).map((el) => (el.id === fitted.id ? fitted : el)));
    this.requestContent();
    this.renderUi();
  }

  // Ends a gesture: a move, resize, rotation or creation is stored in the history and saved; a selection rectangle just disappears.
  private onPointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pendingText && this.pendingText.pointerId === e.pointerId) {
      const { at, current } = this.pendingText;
      this.pendingText = null;
      this.marquee = null;
      // A drag draws a text zone (when it is large enough to write in); a click starts a text as large as its lines.
      const zone: Box = { x: Math.min(at[0], current[0]), y: Math.min(at[1], current[1]), w: Math.abs(current[0] - at[0]), h: Math.abs(current[1] - at[1]) };
      this.renderUi();
      this.writeText(at, zone.w * this.zoom >= 30 && zone.h * this.zoom >= 20 ? zone : undefined);
      return;
    }
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    this.gesture = null;
    this.guideX = [];
    this.guideY = [];
    this.marquee = null;
    const base = this.baseDoc;
    this.baseDoc = null;
    if (g.kind === `create`) {
      this.finishCreation(g, base);
      return;
    }
    if ((g.kind === `move` || g.kind === `resize` || g.kind === `deform` || g.kind === `resizeSide` || g.kind === `rotate` || g.kind === `blockResize` || g.kind === `blockRotate` || g.kind === `tail` || g.kind === `joint` || g.kind === `solid` || g.kind === `erase` || g.kind === `point` || g.kind === `midpoint`) && g.moved && base) {
      this.history.push(base);
      this.onElementsChanged();
      this.requestSave();
    }
    if (g.kind === `move` && !g.moved) {
      const clicked = this.elementsOf(this.doc).find((el) => el.id === g.hitId);
      if (clicked) this.registerClick(clicked, e);
    } else {
      this.lastClick = null;
    }
    this.renderUi();
    this.updateBar();
  }

  // Ends the creation of an element: it is kept and selected, or dropped when it is too small. The tool goes back to Select unless it is locked.
  private finishCreation(g: Extract<Gesture, { kind: `create` }>, base: D | null): void {
    if (base && !g.dragged && (g.tool === `line` || g.tool === `arrow` || g.tool === `freeform`) && this.style) {
      // A click without a drag: the line goes on point by point, with one click for each point (Enter, Escape, a double click or a click on the last point end it).
      this.multi = { id: newId(this.elementsOf(base)), tool: g.tool, base, committed: [g.start], seed: this.newSeed() };
      this.selected.clear();
      this.updateBar();
      return;
    }
    if (base && g.made) {
      this.history.push(base);
      this.selected = new Set([g.made.id]);
      // The pen stays active: strokes follow one another, and the stroke that was just drawn is the one the panel acts on. Escape or the Select tool end it.
      if (!this.toolLocked && g.tool !== `pen` && g.tool !== `highlighter`) this.tool = `select`;
      this.onElementsChanged();
      this.requestSave();
    } else if (base) {
      this.doc = base;
      this.renderContent();
    }
    this.renderUi();
    this.updateBar();
  }

  // Cancels the current gesture and puts back the document as it was when the gesture started.
  protected cancelGesture(): void {
    const had = this.gesture !== null;
    if (this.baseDoc && this.gesture && this.gesture.kind !== `pan` && this.gesture.kind !== `marquee`) this.doc = this.baseDoc;
    this.gesture = null;
    this.baseDoc = null;
    this.snapCache = null;
    this.guideX = [];
    this.guideY = [];
    this.marquee = null;
    if (had) {
      this.renderContent();
      this.renderUi();
      this.updateBar();
    }
  }

  // ---------------------------------------------------------------------------------------------------------------- zoom

  // Returns the zoom that fits the content in the window, or the current zoom while the window has no size yet.
  private computeFit(): number {
    const s = this.scroller;
    if (!s || s.clientWidth === 0 || s.clientHeight === 0) return this.zoom;
    const b = this.fitBox();
    return fitZoom(b.w, b.h, s.clientWidth, s.clientHeight);
  }

  // Fits the content in the window and keeps it fitted.
  protected fitView(): void {
    this.fitted = true;
    this.applyFit();
  }

  // Applies the zoom that fits the content and puts it in the middle of the window.
  private applyFit(): void {
    this.zoom = this.computeFit();
    this.resizeSvg();
    this.centerOnFit();
  }

  // Scrolls so that the middle of the fit box is in the middle of the window.
  private centerOnFit(): void {
    const s = this.scroller;
    const svg = this.svg;
    if (!s || !svg) return;
    const b = this.fitBox();
    const sr = s.getBoundingClientRect();
    const vr = svg.getBoundingClientRect();
    const left = vr.left - sr.left + s.scrollLeft;
    const top = vr.top - sr.top + s.scrollTop;
    const [ox, oy] = this.surfaceOrigin();
    s.scrollLeft = left + (b.x - ox + b.w / 2) * this.zoom - s.clientWidth / 2;
    s.scrollTop = top + (b.y - oy + b.h / 2) * this.zoom - s.clientHeight / 2;
  }

  // Sets a zoom chosen by the user, keeping the centre of the window on the same point.
  protected setZoom(value: number): void {
    const zoom = clampZoom(value);
    const s = this.scroller;
    if (zoom === this.zoom || !s || !this.svg) return;
    const size = this.surfaceSize();
    const oldWidth = size.w * this.zoom;
    const oldHeight = size.h * this.zoom;
    const cx = (s.scrollLeft + s.clientWidth / 2) / oldWidth;
    const cy = (s.scrollTop + s.clientHeight / 2) / oldHeight;
    this.fitted = false;
    this.zoom = zoom;
    this.resizeSvg();
    s.scrollLeft = cx * size.w * zoom - s.clientWidth / 2;
    s.scrollTop = cy * size.h * zoom - s.clientHeight / 2;
    this.showSelectionAtCentre();
  }

  // With a selection, the zoom goes to it: its middle is brought to the middle of the window, as far as the page can be scrolled.
  private showSelectionAtCentre(): void {
    const s = this.scroller;
    if (!s || !this.svg || this.selected.size === 0) return;
    const box = unionBox(this.selectedElements().map(elementBounds));
    if (!box) return;
    const [ox, oy] = this.surfaceOrigin();
    const sr = s.getBoundingClientRect();
    const vr = this.svg.getBoundingClientRect();
    s.scrollLeft += vr.left - sr.left + (box.x - ox + box.w / 2) * this.zoom - s.clientWidth / 2;
    s.scrollTop += vr.top - sr.top + (box.y - oy + box.h / 2) * this.zoom - s.clientHeight / 2;
  }

  // Gives the surface its size on screen for the current zoom, and draws the overlay again because its handles keep a constant size on screen.
  private resizeSvg(): void {
    if (!this.svg) return;
    const size = this.surfaceSize();
    this.svg.setAttribute(`width`, String(size.w * this.zoom));
    this.svg.setAttribute(`height`, String(size.h * this.zoom));
    this.showZoom();
    this.renderUi();
    // The ring of the pen is as large as the stroke on the screen, so it follows the zoom.
    this.updateCursor();
  }

  // Shows the zoom level in the bottom bar and moves the slider.
  private showZoom(): void {
    this.zoomField?.set(Math.round(this.zoom * 100));
  }
}
