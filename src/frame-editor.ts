// The frames of the presentation, in the structure mode of a page: the panel that lists them (add, order by dragging, title, delete, present) and their outlines on the page (traced,
// moved and resized by dragging). Like the editor of the zones, it listens to the pointer before the view does and keeps the events that it uses to itself.
import type { Point } from "./elements";
import type { SketchnoteDoc } from "./file-format";
import { t } from "./i18n";
import { Frame, FRAME_RATIOS, FrameRatio, MAX_FRAMES, MIN_FRAME_WIDTH, moveFrame, newFrameId, ratioValue, tracedFrame } from "./presentation";
import { svgEl } from "./svg";

export interface FrameHost {
  scroller(): HTMLElement | null;
  doc(): SketchnoteDoc;
  zoom(): number;
  point(e: PointerEvent): Point;
  // Whether the frames can be touched now (the structure mode of a page that can be read).
  active(): boolean;
  preview(doc: SketchnoteDoc): void;
  commit(base: SketchnoteDoc, next: SketchnoteDoc): void;
  redrawUi(): void;
  // The frames of the page and of its zones, made from the structure.
  zoneFrames(ratio: number): Frame[];
  present(from: number): void;
}

type Gesture =
  | { kind: `trace`; pointerId: number; start: Point; current: Point }
  | { kind: `move` | `resize`; pointerId: number; id: string; start: Point; frame: Frame; base: SketchnoteDoc; moved: boolean };

export class FrameEditor {
  open = false;
  private tracing = false;
  private selected: string | null = null;
  private ratio: FrameRatio = `16:9`;
  private gesture: Gesture | null = null;
  private panel: HTMLElement | null = null;
  private listed = ``;

  constructor(private host: FrameHost) {}

  attach(scroller: HTMLElement, keys: HTMLElement): void {
    scroller.addEventListener(`pointerdown`, (e) => this.down(e), true);
    scroller.addEventListener(`pointermove`, (e) => this.move(e), true);
    scroller.addEventListener(`pointerup`, (e) => this.up(e), true);
    scroller.addEventListener(`pointercancel`, (e) => this.up(e), true);
    keys.addEventListener(`keydown`, (e) => this.key(e), true);
    this.panel = keys.createDiv({ cls: `sketchnote-frames-panel` });
    this.panel.addEventListener(`pointerdown`, (e) => e.stopPropagation());
    this.panel.addEventListener(`keydown`, (e) => e.stopPropagation());
  }

  toggle(): void {
    this.open = !this.open;
    this.tracing = false;
    this.selected = null;
    this.host.redrawUi();
  }

  private frames(): Frame[] {
    return this.host.doc().frames ?? [];
  }

  private store(frames: Frame[]): void {
    const doc = this.host.doc();
    const { frames: _old, ...rest } = doc;
    void _old;
    this.host.commit(doc, frames.length > 0 ? { ...rest, frames } : rest);
    this.host.redrawUi();
  }

  private editing(): boolean {
    return this.open && this.host.active();
  }

  private stop(e: Event): void {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  // The size of a handle and of the badge of the number, in units of the page (they keep their size on the screen).
  private unit(): number {
    return 1 / this.host.zoom();
  }

  private down(e: PointerEvent): void {
    if (!this.editing() || e.button !== 0) return;
    const p = this.host.point(e);
    const reach = (e.pointerType === `touch` ? 18 : 10) * this.unit();
    let gesture: Gesture | null = null;
    if (this.tracing) gesture = { kind: `trace`, pointerId: e.pointerId, start: p, current: p };
    else {
      const chosen = this.frames().find((f) => f.id === this.selected);
      if (chosen && Math.hypot(p[0] - chosen.x - chosen.w, p[1] - chosen.y - chosen.h) <= reach * 1.4) gesture = { kind: `resize`, pointerId: e.pointerId, id: chosen.id, start: p, frame: chosen, base: this.host.doc(), moved: false };
      else {
        // A frame is taken by its border or by its number: the drawings inside it stay within reach.
        const hit = [...this.frames()].reverse().find((f) => {
          const badge = Math.hypot(p[0] - f.x, p[1] - f.y) <= reach * 1.6;
          const inOuter = p[0] >= f.x - reach && p[0] <= f.x + f.w + reach && p[1] >= f.y - reach && p[1] <= f.y + f.h + reach;
          const inInner = p[0] > f.x + reach && p[0] < f.x + f.w - reach && p[1] > f.y + reach && p[1] < f.y + f.h - reach;
          return badge || (inOuter && !inInner);
        });
        if (hit) {
          this.selected = hit.id;
          gesture = { kind: `move`, pointerId: e.pointerId, id: hit.id, start: p, frame: hit, base: this.host.doc(), moved: false };
        } else if (this.selected !== null) {
          this.selected = null;
          this.host.redrawUi();
        }
      }
    }
    if (!gesture) return;
    this.stop(e);
    try {
      this.host.scroller()?.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone.
    }
    this.gesture = gesture;
    this.host.redrawUi();
  }

  private move(e: PointerEvent): void {
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    this.stop(e);
    const p = this.host.point(e);
    if (g.kind === `trace`) {
      g.current = p;
      this.host.redrawUi();
      return;
    }
    if (!g.moved && Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) * this.host.zoom() < 3) return;
    g.moved = true;
    const ratio = g.frame.w / g.frame.h;
    const w = Math.max(MIN_FRAME_WIDTH, p[0] - g.frame.x, (p[1] - g.frame.y) * ratio);
    const next: Frame = g.kind === `move` ? { ...g.frame, x: Math.round(g.frame.x + p[0] - g.start[0]), y: Math.round(g.frame.y + p[1] - g.start[1]) } : { ...g.frame, w: Math.round(w), h: Math.round((w / ratio) * 100) / 100 };
    this.host.preview({ ...g.base, frames: (g.base.frames ?? []).map((f) => (f.id === g.id ? next : f)) });
    this.host.redrawUi();
  }

  private up(e: PointerEvent): void {
    const g = this.gesture;
    if (!g || g.pointerId !== e.pointerId) return;
    this.stop(e);
    this.gesture = null;
    try {
      this.host.scroller()?.releasePointerCapture(e.pointerId);
    } catch {
      // Nothing to release.
    }
    if (g.kind === `trace`) {
      const view = tracedFrame(g.start, this.host.point(e), ratioValue(this.ratio));
      this.tracing = false;
      if (view && this.frames().length < MAX_FRAMES) {
        const id = newFrameId(this.frames());
        this.selected = id;
        this.store([...this.frames(), { id, ...view }]);
        return;
      }
    } else if (g.moved) this.host.commit(g.base, this.host.doc());
    this.host.redrawUi();
  }

  private key(e: KeyboardEvent): void {
    if (!this.editing()) return;
    const target = e.target as HTMLElement;
    if (target.instanceOf(HTMLInputElement) || target.instanceOf(HTMLTextAreaElement) || target.instanceOf(HTMLSelectElement)) return;
    const key = e.key.toLowerCase();
    if (key === `escape` && (this.tracing || this.selected !== null)) {
      this.tracing = false;
      this.selected = null;
      this.gesture = null;
      this.stop(e);
      this.host.redrawUi();
    } else if ((key === `delete` || key === `backspace`) && this.selected !== null) {
      this.stop(e);
      const id = this.selected;
      this.selected = null;
      this.store(this.frames().filter((f) => f.id !== id));
    }
  }

  // Draws the outlines of the frames over the page, and keeps the panel up to date.
  draw(ui: SVGElement | null): void {
    this.drawPanel();
    if (!ui || !this.editing()) return;
    const u = this.unit();
    this.frames().forEach((f, i) => {
      const chosen = f.id === this.selected;
      const cls = chosen ? `sketchnote-frame-outline is-selected` : `sketchnote-frame-outline`;
      svgEl(`rect`, { class: cls, x: f.x, y: f.y, width: f.w, height: f.h, "stroke-width": 1.5 * u, "stroke-dasharray": `${6 * u} ${4 * u}`, "pointer-events": `none` }, ui);
      svgEl(`circle`, { class: `sketchnote-frame-badge`, cx: f.x, cy: f.y, r: 11 * u, "pointer-events": `none` }, ui);
      const label = svgEl(`text`, { class: `sketchnote-frame-number`, x: f.x, y: f.y + 4.5 * u, "font-size": 13 * u, "text-anchor": `middle`, "pointer-events": `none` }, ui);
      label.textContent = String(i + 1);
      if (chosen) svgEl(`rect`, { class: `sketchnote-frame-badge`, x: f.x + f.w - 6 * u, y: f.y + f.h - 6 * u, width: 12 * u, height: 12 * u, "pointer-events": `none` }, ui);
    });
    const g = this.gesture;
    if (g && g.kind === `trace`) {
      const view = tracedFrame(g.start, g.current, ratioValue(this.ratio));
      if (view) svgEl(`rect`, { class: `sketchnote-frame-outline is-selected`, x: view.x, y: view.y, width: view.w, height: view.h, "stroke-width": 1.5 * u, "pointer-events": `none` }, ui);
    }
  }

  // The panel is made again only when what it shows changes, so that a field that is being written keeps the focus.
  private drawPanel(): void {
    const panel = this.panel;
    if (!panel) return;
    const shown = this.editing();
    panel.toggleClass(`is-open`, shown);
    const state = shown ? JSON.stringify([this.frames().map((f) => [f.id, f.title ?? ``]), this.selected, this.tracing, this.ratio]) : ``;
    if (state === this.listed) return;
    this.listed = state;
    panel.empty();
    if (!shown) return;
    const head = panel.createDiv({ cls: `sketchnote-frames-head` });
    head.createSpan({ text: t(`Présentation`) });
    const button = (parent: HTMLElement, label: string, text: string, run: () => void, cls = ``): HTMLButtonElement => {
      const b = parent.createEl(`button`, { text, cls });
      b.setAttribute(`aria-label`, label);
      b.addEventListener(`click`, run);
      return b;
    };
    button(head, t(`Fermer`), `×`, () => this.toggle());
    const tools = panel.createDiv({ cls: `sketchnote-frames-tools` });
    button(tools, t(`Tracer un cadre`), t(`Tracer un cadre`), () => {
      this.tracing = !this.tracing;
      this.selected = null;
      this.host.redrawUi();
    }, this.tracing ? `mod-cta` : ``);
    const ratio = tools.createEl(`select`, { cls: `dropdown` });
    ratio.setAttribute(`aria-label`, t(`Format des cadres`));
    for (const r of FRAME_RATIOS) ratio.createEl(`option`, { text: r, value: r });
    ratio.value = this.ratio;
    ratio.addEventListener(`change`, () => {
      this.ratio = ratio.value as FrameRatio;
    });
    button(tools, t(`Un cadre par zone`), t(`Un cadre par zone`), () => {
      // The frames that were there are replaced; Ctrl + Z brings them back.
      this.selected = null;
      this.store(this.host.zoneFrames(ratioValue(this.ratio)));
    });
    if (this.tracing) panel.createDiv({ cls: `sketchnote-frames-hint`, text: t(`Faites glisser sur la page pour tracer le cadre.`) });
    const list = panel.createDiv({ cls: `sketchnote-frames-list` });
    this.frames().forEach((f, i) => {
      const row = list.createDiv({ cls: f.id === this.selected ? `sketchnote-frames-row is-selected` : `sketchnote-frames-row` });
      const grip = row.createSpan({ cls: `sketchnote-frames-grip`, text: `${i + 1} ⋮⋮` });
      grip.draggable = true;
      grip.addEventListener(`dragstart`, (e) => e.dataTransfer?.setData(`text/plain`, String(i)));
      row.addEventListener(`dragover`, (e) => e.preventDefault());
      row.addEventListener(`drop`, (e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer?.getData(`text/plain`));
        if (Number.isInteger(from)) this.store(moveFrame(this.frames(), from, i));
      });
      const title = row.createEl(`input`, { type: `text` });
      title.value = f.title ?? ``;
      title.maxLength = 120;
      title.placeholder = t(`Cadre {0}`, i + 1);
      title.setAttribute(`aria-label`, t(`Titre du cadre {0}`, i + 1));
      title.addEventListener(`focus`, () => {
        if (this.selected === f.id) return;
        this.selected = f.id;
        // The list keeps the field that is being written: only the page is drawn again.
        this.listed = JSON.stringify([this.frames().map((x) => [x.id, x.title ?? ``]), this.selected, this.tracing, this.ratio]);
        this.host.redrawUi();
      });
      title.addEventListener(`change`, () => {
        const value = title.value.trim();
        this.store(this.frames().map((x) => {
          if (x.id !== f.id) return x;
          const { title: _t, ...rest } = x;
          void _t;
          return value === `` ? rest : { ...rest, title: value };
        }));
      });
      // Up and down for who cannot drag (a touch pad, a screen without a mouse).
      button(row, t(`Monter`), `↑`, () => this.store(moveFrame(this.frames(), i, i - 1)));
      button(row, t(`Descendre`), `↓`, () => this.store(moveFrame(this.frames(), i, i + 1)));
      button(row, t(`Supprimer`), `×`, () => {
        if (this.selected === f.id) this.selected = null;
        this.store(this.frames().filter((x) => x.id !== f.id));
      });
    });
    const go = button(panel, t(`Présenter`), t(`Présenter`), () => this.host.present(0), `mod-cta`);
    go.disabled = this.frames().length === 0;
  }
}
