// The frames of the presentation, in the structure mode of a page: the panel that lists them (add, order by dragging, title, delete, present) and their outlines on the page (traced,
// moved and resized by dragging). Like the editor of the zones, it listens to the pointer before the view does and keeps the events that it uses to itself.
import { setIcon } from "obsidian";
import type { Point } from "./elements";
import type { SketchnoteDoc } from "./file-format";
import { t } from "./i18n";
import { elementBounds, hitElement } from "./geometry";
import { expandToGroups } from "./groups";
import { Anim, largestScale, DEFAULT_SCALE, MAX_SCALE, MIN_SCALE, Effect, EFFECTS, Frame, FRAME_RATIOS, FrameRatio, MAX_DELAY, MAX_DURATION, MAX_FRAMES, MAX_NOTES, MIN_DURATION, MIN_FRAME_WIDTH, moveFrame, newFrameId, ratioValue, setAnims, DEFAULT_TRANSITION, normalAngle, reframe, turnPoint, MAX_TRANSITION, MIN_TRANSITION, Transition, TransitionEffect, TRANSITIONS, Side, SIDES, Start, STARTS, toggleHidden, tracedFrame } from "./presentation";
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
  // True while a press moves the page (the hand, or the space bar).
  panning(): boolean;
  // The frames of the page and of its zones, made from the structure.
  zoneFrames(ratio: number): Frame[];
  present(from: number): void;
  presentWithNotes(): void;
  // Plays the animations of one slide over the page.
  playSlide(slide: number): void;
}

type Gesture =
  | { kind: `trace`; pointerId: number; start: Point; current: Point }
  | { kind: `move`; pointerId: number; id: string; start: Point; frame: Frame; base: SketchnoteDoc; moved: boolean }
  | { kind: `turn`; pointerId: number; id: string; start: Point; frame: Frame; base: SketchnoteDoc; moved: boolean }
  | { kind: `resize`; corner: [number, number]; pointerId: number; id: string; start: Point; frame: Frame; base: SketchnoteDoc; moved: boolean };

export class FrameEditor {
  open = false;
  private tracing = false;
  private selected: string | null = null;
  private ratio: FrameRatio = `16:9`;
  private gesture: Gesture | null = null;
  // The menu of the animations of the selected slide, in place of the list of the slides.
  private animating = false;
  // The drawings picked for a new animation, the animation whose settings are shown (null: a new one) and the settings of the menu.
  private picked = new Set<string>();
  private row: number | null = null;
  private draft: Omit<Anim, `ids`> = { effect: `fade`, side: `left`, start: `click`, duration: 0.5, delay: 0 };
  // The widths chosen for the two menus.
  private widths = { slides: 295, anim: 250 };
  private panel: HTMLElement | null = null;
  private listed = ``;
  // The panel reduced to its title, and where it was dragged to (null: its usual place, top right).
  private folded = false;
  // The window of the other options, and the texts that are unfolded.
  private options = false;
  private unfolded = new Set<string>();
  private place: { left: number; top: number } | null = null;

  constructor(private host: FrameHost) {}

  attach(scroller: HTMLElement, keys: HTMLElement): void {
    scroller.addEventListener(`pointerdown`, (e) => this.down(e), true);
    // While the slides are arranged the drawings are fixed: a double click does not open them either.
    scroller.addEventListener(`dblclick`, (e) => {
      if (this.editing()) this.stop(e);
    }, true);
    scroller.addEventListener(`pointermove`, (e) => this.move(e), true);
    scroller.addEventListener(`pointerup`, (e) => this.up(e), true);
    scroller.addEventListener(`pointercancel`, (e) => this.up(e), true);
    // On a Mac, Ctrl + click asks for a menu: none while the content of a slide is chosen.
    scroller.addEventListener(`contextmenu`, (e) => {
      if (this.editing() && this.chosen() && (e.ctrlKey || this.animating)) this.stop(e);
    }, true);
    keys.addEventListener(`keydown`, (e) => this.key(e), true);
    this.panel = keys.createDiv({ cls: `sketchnote-frames-panel` });
    this.panel.addEventListener(`pointerdown`, (e) => e.stopPropagation());
    this.panel.addEventListener(`keydown`, (e) => e.stopPropagation());
  }

  toggle(): void {
    this.open = !this.open;
    this.animating = false;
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

  private chosen(): Frame | null {
    return this.frames().find((f) => f.id === this.selected) ?? null;
  }

  // The element under a point, or the members of its group: the one that is drawn there, else the smallest one whose box holds the point (the inside of an empty shape).
  private unitAt(p: Point): string[] {
    const elements = this.host.doc().elements;
    const area = (id: number): number => elementBounds(elements[id]).w * elementBounds(elements[id]).h;
    let hit = [...elements].reverse().find((el) => hitElement(el, p, 6 * this.unit()));
    if (!hit) {
      const around = elements.map((_el, i) => i).filter((i) => {
        const b = elementBounds(elements[i]);
        return p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;
      });
      around.sort((a, b) => area(a) - area(b));
      hit = around.length > 0 ? elements[around[0]] : undefined;
    }
    return hit ? [...expandToGroups(elements, new Set([hit.id]), null)] : [];
  }

  // The slide that a press at a point takes, and how: by one of its corners to resize it, by its inside to move it.
  private grab(p: Point, reach: number): { frame: Frame; corner: [number, number] | null } | null {
    const chosen = this.chosen();
    const frames = [...this.frames()].reverse();
    if (chosen) frames.unshift(chosen);
    for (const frame of frames) {
      const q = this.upright(frame, p);
      for (const corner of [[1, 1], [0, 0], [1, 0], [0, 1]] as [number, number][]) {
        if (Math.hypot(q[0] - frame.x - corner[0] * frame.w, q[1] - frame.y - corner[1] * frame.h) <= reach * 1.4) return { frame, corner };
      }
    }
    const holds = (f: Frame): boolean => {
      const q = this.upright(f, p);
      return q[0] >= f.x - reach && q[0] <= f.x + f.w + reach && q[1] >= f.y - reach && q[1] <= f.y + f.h + reach;
    };
    // The selected slide first, else the smallest one there, so that a slide inside another stays within reach.
    const frame = chosen && holds(chosen) ? chosen : this.frames().filter(holds).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    return frame ? { frame, corner: null } : null;
  }

  // The selected slide when a press at a point is on its turning handle.
  private onTurn(p: Point, reach: number): Frame | null {
    const frame = this.chosen();
    if (!frame) return null;
    const handle = this.turnHandle(frame);
    const q = this.upright(frame, p);
    return Math.hypot(q[0] - handle[0], q[1] - handle[1]) <= reach * 1.4 ? frame : null;
  }

  // A point as the frame sees it before it was turned.
  private upright(frame: Frame, p: Point): Point {
    return turnPoint(p, [frame.x + frame.w / 2, frame.y + frame.h / 2], -(frame.angle ?? 0));
  }

  // The handle that turns the selected slide, above its top side.
  private turnHandle(frame: Frame): Point {
    return [frame.x + frame.w / 2, frame.y - 26 * this.unit()];
  }

  // Shows what a press would do here.
  private cursor(name: string): void {
    const scroller = this.host.scroller();
    if (!scroller) return;
    if (name === ``) delete scroller.dataset.slideCursor;
    else scroller.dataset.slideCursor = name;
  }

  private hover(p: Point, reach: number): void {
    if (!this.editing() || this.animating) this.cursor(``);
    else if (this.tracing) this.cursor(`trace`);
    else if (this.onTurn(p, reach)) this.cursor(`grab`);
    else {
      const taken = this.grab(p, reach);
      this.cursor(!taken ? `` : !taken.corner ? `grab` : taken.corner[0] === taken.corner[1] ? `nwse` : `nesw`);
    }
  }

  private down(e: PointerEvent): void {
    if (!this.editing() || e.button !== 0) return;
    if (this.panel?.contains(e.target as Node)) return;
    // With the hand (or the space bar) the page is moved, as usual.
    if (this.host.panning()) return;
    const p = this.host.point(e);
    const slide = this.chosen();
    // In the menu of the animations a click picks a drawing (Ctrl, Cmd or Shift: several). In the list of the slides, Ctrl or Cmd takes a drawing out of the slide.
    if (slide && this.animating) {
      this.stop(e);
      this.pick(this.unitAt(p), e.ctrlKey || e.metaKey || e.shiftKey);
      return;
    }
    if (slide && !this.tracing && (e.ctrlKey || e.metaKey)) {
      this.stop(e);
      const ids = this.unitAt(p);
      if (ids.length > 0) this.store(this.frames().map((f) => (f.id === slide.id ? toggleHidden(f, ids) : f)));
      return;
    }
    const reach = (e.pointerType === `touch` ? 18 : 10) * this.unit();
    let gesture: Gesture | null = null;
    const turned = this.tracing ? null : this.onTurn(p, reach);
    if (this.tracing) gesture = { kind: `trace`, pointerId: e.pointerId, start: p, current: p };
    else if (turned) gesture = { kind: `turn`, pointerId: e.pointerId, id: turned.id, start: p, frame: turned, base: this.host.doc(), moved: false };
    else {
      const taken = this.grab(p, reach);
      if (taken) {
        const { frame, corner } = taken;
        this.selected = frame.id;
        const common = { pointerId: e.pointerId, id: frame.id, start: p, frame, base: this.host.doc(), moved: false };
        gesture = corner ? { kind: `resize`, corner, ...common } : { kind: `move`, ...common };
        if (!corner) this.cursor(`grabbing`);
      } else if (this.selected !== null) {
        this.selected = null;
        this.host.redrawUi();
      }
    }
    // The drawings never move while the slides are arranged.
    this.stop(e);
    if (!gesture) return;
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
    if (!g) {
      if (this.editing() && !this.host.panning()) this.hover(this.host.point(e), (e.pointerType === `touch` ? 18 : 10) * this.unit());
      return;
    }
    if (g.pointerId !== e.pointerId) return;
    this.stop(e);
    const p = this.host.point(e);
    if (g.kind === `trace`) {
      g.current = p;
      this.host.redrawUi();
      return;
    }
    if (!g.moved && Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) * this.host.zoom() < 3) return;
    g.moved = true;
    let next: Frame;
    if (g.kind === `turn`) {
      // The handle follows the pointer around the middle; Shift keeps steps of 15 degrees.
      const degrees = (Math.atan2(p[1] - g.frame.y - g.frame.h / 2, p[0] - g.frame.x - g.frame.w / 2) * 180) / Math.PI + 90;
      next = this.turned(g.frame, e.shiftKey ? Math.round(degrees / 15) * 15 : degrees);
    } else if (g.kind === `move`) next = { ...g.frame, x: Math.round(g.frame.x + p[0] - g.start[0]), y: Math.round(g.frame.y + p[1] - g.start[1]) };
    else {
      // The opposite corner stays where it is, and the slide keeps its proportions.
      const [cx, cy] = g.corner;
      const ratio = g.frame.w / g.frame.h;
      const ax = g.frame.x + (1 - cx) * g.frame.w;
      const ay = g.frame.y + (1 - cy) * g.frame.h;
      const q = this.upright(g.frame, p);
      const w = Math.round(Math.max(MIN_FRAME_WIDTH, (q[0] - ax) * (cx ? 1 : -1), (q[1] - ay) * (cy ? 1 : -1) * ratio));
      const h = Math.round((w / ratio) * 100) / 100;
      next = reframe(g.frame, { x: cx ? ax : ax - w, y: cy ? ay : ay - h, w, h });
    }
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

  private turned(frame: Frame, degrees: number): Frame {
    const near = normalAngle(degrees);
    // Close to upright, the slide is upright.
    const angle = Math.abs(near) < 3 ? 0 : Math.round(near * 10) / 10;
    const { angle: _a, ...rest } = frame;
    void _a;
    return angle ? { ...rest, angle } : rest;
  }

  private key(e: KeyboardEvent): void {
    if (!this.editing()) return;
    const target = e.target as HTMLElement;
    if (target.instanceOf(HTMLInputElement) || target.instanceOf(HTMLTextAreaElement) || target.instanceOf(HTMLSelectElement)) return;
    const key = e.key.toLowerCase();
    if (key === `escape` && this.animating) {
      if (this.picked.size > 0 || this.row !== null) this.pick([], false);
      else this.animating = false;
      this.stop(e);
      this.host.redrawUi();
    } else if (key === `escape` && (this.tracing || this.selected !== null)) {
      this.tracing = false;
      this.selected = null;
      this.gesture = null;
      this.stop(e);
      this.host.redrawUi();
    } else if ((key === `delete` || key === `backspace`) && this.animating) {
      // In the menu of the animations, the key takes the shown animation away, never a drawing or a slide.
      this.stop(e);
      if (this.row !== null) this.removeRow(this.row);
    } else if ((key === `delete` || key === `backspace`) && this.selected !== null) {
      this.stop(e);
      const id = this.selected;
      this.selected = null;
      this.store(this.frames().filter((f) => f.id !== id));
    }
  }

  // Draws the outlines of the frames over the page, and keeps the panel up to date.
  draw(ui: SVGElement | null): void {
    if (!this.chosen()) this.animating = false;
    if (!this.animating) {
      this.picked.clear();
      this.row = null;
    }
    this.drawPanel();
    if (!this.editing() || this.animating) this.cursor(``);
    if (!ui || !this.editing()) return;
    const u = this.unit();
    this.frames().forEach((f, i) => {
      const group = svgEl(`g`, f.angle ? { transform: `rotate(${f.angle} ${f.x + f.w / 2} ${f.y + f.h / 2})` } : {}, ui);
      const chosen = f.id === this.selected;
      const cls = chosen ? `sketchnote-frame-outline is-selected` : `sketchnote-frame-outline`;
      svgEl(`rect`, { class: cls, x: f.x, y: f.y, width: f.w, height: f.h, "stroke-width": 1.5 * u, "stroke-dasharray": `${6 * u} ${4 * u}`, "pointer-events": `none` }, group);
      svgEl(`circle`, { class: `sketchnote-frame-badge`, cx: f.x, cy: f.y, r: 11 * u, "pointer-events": `none` }, group);
      const label = svgEl(`text`, { class: `sketchnote-frame-number`, x: f.x, y: f.y + 4.5 * u, "font-size": 13 * u, "text-anchor": `middle`, "pointer-events": `none` }, group);
      label.textContent = String(i + 1);
      // A handle at each corner; the number is the one of the top left corner.
      for (const [cx, cy] of [[1, 0], [0, 1], [1, 1]]) svgEl(`rect`, { class: chosen ? `sketchnote-frame-handle is-selected` : `sketchnote-frame-handle`, x: f.x + cx * f.w - 5 * u, y: f.y + cy * f.h - 5 * u, width: 10 * u, height: 10 * u, "pointer-events": `none` }, group);
      if (chosen) {
        const [hx, hy] = this.turnHandle(f);
        svgEl(`line`, { class: `sketchnote-frame-outline is-selected`, x1: hx, y1: f.y, x2: hx, y2: hy, "stroke-width": 1.5 * u, "pointer-events": `none` }, group);
        svgEl(`circle`, { class: `sketchnote-frame-handle is-selected`, cx: hx, cy: hy, r: 6 * u, "pointer-events": `none` }, group);
      }
    });
    this.drawContent(ui);
    const g = this.gesture;
    if (g && g.kind === `trace`) {
      const view = tracedFrame(g.start, g.current, ratioValue(this.ratio));
      if (view) svgEl(`rect`, { class: `sketchnote-frame-outline is-selected`, x: view.x, y: view.y, width: view.w, height: view.h, "stroke-width": 1.5 * u, "pointer-events": `none` }, ui);
    }
  }

  private anims(): Anim[] {
    return this.chosen()?.anims ?? [];
  }

  private storeAnims(anims: Anim[]): void {
    const slide = this.chosen();
    if (slide) this.store(this.frames().map((f) => (f.id === slide.id ? setAnims(f, anims) : f)));
  }

  private pick(ids: string[], more: boolean): void {
    if (!more) this.picked = new Set(ids);
    else {
      const out = ids.every((id) => this.picked.has(id));
      for (const id of ids) {
        if (out) this.picked.delete(id);
        else this.picked.add(id);
      }
    }
    // A drawing that is animated alone shows the settings of its animation.
    const at = more ? -1 : this.anims().findIndex((a) => a.ids.some((id) => this.picked.has(id)));
    this.row = at >= 0 ? at : null;
    if (at >= 0) this.show(this.anims()[at]);
    this.host.redrawUi();
  }

  private show(anim: Anim): void {
    const { ids: _ids, ...rest } = anim;
    void _ids;
    this.draft = { side: `left`, ...rest };
  }

  // A setting was changed: it applies at once to the shown animation.
  private set(change: Partial<Omit<Anim, `ids` | `exit` | `back`>> & { exit?: boolean; back?: boolean }): void {
    const { exit, back, ...rest } = change;
    const next = { ...this.draft, ...rest };
    if (back === true) next.back = true;
    else if (back === false) delete next.back;
    if (exit === true) next.exit = true;
    else if (exit === false) delete next.exit;
    this.draft = next;
    if (this.row !== null) this.storeAnims(this.anims().map((a, i) => (i === this.row ? { ids: a.ids, ...next } : a)));
    else this.host.redrawUi();
  }

  private removeRow(index: number): void {
    this.row = null;
    this.storeAnims(this.anims().filter((_a, i) => i !== index));
  }

  private effectName(effect: Effect): string {
    return { appear: t(`Apparaître`), fade: t(`Fondu`), fly: t(`Glissement`), zoom: t(`Zoom`), grow: t(`Agrandir`) }[effect];
  }

  private sideName(side: Side): string {
    return { left: t(`Côté gauche`), right: t(`Côté droit`), top: t(`Côté haut`), bottom: t(`Côté bas`) }[side];
  }

  // The arrow shows which way the drawing moves: away from its side when it arrives, towards it when it leaves.
  private arrow(side: Side, exit: boolean): string {
    const towards = { left: `←`, right: `→`, top: `↑`, bottom: `↓` };
    const from = { left: `→`, right: `←`, top: `↓`, bottom: `↑` };
    return (exit ? towards : from)[side];
  }

  private startName(start: Start): string {
    return { click: t(`Au clic`), with: t(`Avec le précédent`), after: t(`Après le précédent`) }[start];
  }

  // The name of an animation in the list: the first words written in what moves, else the number of drawings.
  private nameOf(anim: Anim): string {
    const ids = new Set(anim.ids);
    for (const el of this.host.doc().elements) {
      if (!ids.has(el.id)) continue;
      const text = el.type === `text` ? el.text : (el as { label?: { text?: string } }).label?.text;
      if (text?.trim()) return text.trim().split(`\n`)[0].slice(0, 30);
    }
    return anim.ids.length > 1 ? t(`{0} dessins`, anim.ids.length) : t(`Dessin`);
  }

  private drawAnimations(panel: HTMLElement, button: (parent: HTMLElement, label: string, text: string, run: () => void, cls?: string) => HTMLButtonElement): void {
    setIcon(button(panel, t(`Retour aux diapos`), ``, () => {
      this.animating = false;
      this.host.redrawUi();
    }), `arrow-left`);
    panel.createDiv({ cls: `sketchnote-frames-hint`, text: this.picked.size > 0 ? t(`{0} dessin(s)`, this.picked.size) : t(`Cliquez un dessin.`) });
    const fields = panel.createDiv({ cls: `sketchnote-frames-fields` });
    const field = (name: string): HTMLElement => {
      fields.createSpan({ text: name });
      return fields.createDiv();
    };
    const choice = (name: string, options: [string, string][], value: string, run: (value: string) => void): void => {
      const select = field(name).createEl(`select`, { cls: `dropdown` });
      select.setAttribute(`aria-label`, name);
      for (const [key, text] of options) select.createEl(`option`, { text, value: key });
      select.value = value;
      select.addEventListener(`change`, () => run(select.value));
    };
    const slider = (name: string, min: number, max: number, value: number, run: (value: number) => void, unit = (v: number): string => t(`{0} s`, v.toLocaleString())): void => {
      const box = field(name);
      const input = box.createEl(`input`, { type: `range` });
      input.setAttribute(`aria-label`, name);
      input.min = String(min);
      input.max = String(max);
      input.step = `0.1`;
      input.value = String(value);
      const read = box.createSpan({ text: unit(value) });
      input.addEventListener(`input`, () => {
        read.textContent = unit(Number(input.value));
      });
      input.addEventListener(`change`, () => run(Number(input.value)));
    };
    const d = this.draft;
    choice(t(`Effet`), EFFECTS.map((e) => [e, this.effectName(e)]), d.effect, (v) => this.set({ effect: v as Effect }));
    if (d.effect === `grow`) {
      slider(t(`Taille`), MIN_SCALE, MAX_SCALE, d.scale ?? DEFAULT_SCALE, (v) => this.set({ scale: v }), (v) => `${Math.round(v * 100)} %`);
      const frame = this.chosen();
      const boxes = this.host.doc().elements.filter((el) => this.picked.has(el.id)).map((el) => elementBounds(el));
      const most = frame ? largestScale(boxes, frame) : Infinity;
      if ((d.scale ?? DEFAULT_SCALE) > most) fields.createDiv({ cls: `sketchnote-frames-warning`, text: t(`Le dessin sort de la diapo au-delà de {0} %.`, Math.max(100, Math.floor(most * 100))) });
      choice(t(`Ensuite`), [[`stay`, t(`Reste agrandi`)], [`back`, t(`Reprend sa taille`)]], d.back ? `back` : `stay`, (v) => this.set({ back: v === `back` }));
    } else {
      choice(t(`Sens`), [[`in`, t(`Entrée`)], [`out`, t(`Sortie`)]], d.exit ? `out` : `in`, (v) => this.set({ exit: v === `out` }));
    }
    if (d.effect === `fly`) {
      const sides = field(t(`Côté`));
      for (const side of SIDES) button(sides, this.sideName(side), this.arrow(side, d.exit === true), () => this.set({ side }), d.side === side ? `sketchnote-frames-arrow mod-cta` : `sketchnote-frames-arrow`);
    }
    if (d.effect !== `appear`) slider(t(`Durée`), MIN_DURATION, MAX_DURATION, d.duration, (v) => this.set({ duration: v }));
    choice(t(`Départ`), STARTS.map((s) => [s, this.startName(s)]), d.start, (v) => this.set({ start: v as Start }));
    slider(t(`Délai`), 0, MAX_DELAY, d.delay, (v) => this.set({ delay: v }));
    const add = button(panel, t(`Ajouter l'animation`), ``, () => {
      const ids = this.host.doc().elements.map((el) => el.id).filter((id) => this.picked.has(id));
      const at = this.anims().length;
      this.storeAnims([...this.anims(), { ids, ...this.draft }]);
      this.row = at;
      this.host.redrawUi();
    }, `mod-cta`);
    setIcon(add, `plus`);
    add.disabled = this.picked.size === 0;
    const list = panel.createDiv({ cls: `sketchnote-frames-list` });
    const move = (from: number, to: number): void => {
      this.row = null;
      this.storeAnims(moveFrame(this.anims(), from, to));
    };
    this.anims().forEach((anim, i) => {
      const row = list.createDiv({ cls: i === this.row ? `sketchnote-frames-row is-selected` : `sketchnote-frames-row` });
      const grip = row.createSpan({ cls: `sketchnote-frames-grip`, text: String(i + 1) });
      grip.draggable = true;
      grip.addEventListener(`dragstart`, (e) => e.dataTransfer?.setData(`text/plain`, String(i)));
      row.addEventListener(`dragover`, (e) => e.preventDefault());
      row.addEventListener(`drop`, (e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer?.getData(`text/plain`));
        if (Number.isInteger(from)) move(from, i);
      });
      const name = row.createDiv({ cls: `sketchnote-frames-anim` });
      name.createSpan({ text: this.nameOf(anim) });
      const how = [anim.effect === `grow` ? `${Math.round((anim.scale ?? DEFAULT_SCALE) * 100)} %` : anim.exit ? t(`Sortie`) : t(`Entrée`), anim.effect === `fly` ? `${this.effectName(anim.effect)} ${this.arrow(anim.side ?? `left`, anim.exit === true)}` : this.effectName(anim.effect), this.startName(anim.start)];
      name.createEl(`small`, { text: how.join(` · `) });
      name.addEventListener(`click`, () => {
        this.row = i;
        this.picked = new Set(anim.ids);
        this.show(anim);
        this.host.redrawUi();
      });
      button(row, t(`Monter`), `↑`, () => move(i, i - 1));
      button(row, t(`Descendre`), `↓`, () => move(i, i + 1));
      button(row, t(`Supprimer`), `×`, () => this.removeRow(i));
    });
    const index = this.frames().findIndex((f) => f.id === this.selected);
    setIcon(button(panel, t(`Aperçu de la diapo`), ``, () => this.host.playSlide(index)), `play`);
  }

  // The menu is made wider or narrower by its left edge; its right edge stays where it is.
  private resize(panel: HTMLElement): void {
    const key = this.animating ? `anim` : `slides`;
    panel.style.width = `${this.widths[key]}px`;
    const grab = panel.createDiv({ cls: `sketchnote-frames-grab` });
    grab.setAttribute(`aria-label`, t(`Largeur du menu`));
    grab.addEventListener(`pointerdown`, (e) => {
      e.preventDefault();
      const [x, width, left] = [e.clientX, panel.offsetWidth, panel.offsetLeft];
      grab.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent): void => {
        const next = Math.max(190, Math.min(640, width + x - m.clientX));
        this.widths[key] = next;
        panel.style.width = `${next}px`;
        if (this.place) {
          this.place = { left: Math.max(0, left + width - next), top: this.place.top };
          panel.style.left = `${this.place.left}px`;
        }
      };
      const end = (): void => {
        grab.removeEventListener(`pointermove`, move);
        grab.removeEventListener(`pointerup`, end);
        grab.removeEventListener(`pointercancel`, end);
      };
      grab.addEventListener(`pointermove`, move);
      grab.addEventListener(`pointerup`, end);
      grab.addEventListener(`pointercancel`, end);
    });
  }

  // Marks, on the page, what the selected slide leaves out and what is animated.
  private drawContent(ui: SVGElement): void {
    const slide = this.chosen();
    if (!slide) return;
    const u = this.unit();
    const byId = new Map(this.host.doc().elements.map((el) => [el.id, el]));
    const around = (id: string, cls: string): void => {
      const el = byId.get(id);
      if (!el) return;
      const b = elementBounds(el);
      svgEl(`rect`, { class: cls, x: b.x, y: b.y, width: b.w, height: b.h, "stroke-width": 1.5 * u, "pointer-events": `none` }, ui);
    };
    for (const id of slide.hidden ?? []) around(id, `sketchnote-frame-out`);
    if (this.animating) for (const id of this.picked) around(id, `sketchnote-frame-picked`);
    (slide.anims ?? []).forEach((anim, i) => {
      const el = anim.ids.map((id) => byId.get(id)).find((x) => x !== undefined);
      if (!el) return;
      const b = elementBounds(el);
      svgEl(`circle`, { class: `sketchnote-frame-step`, cx: b.x + b.w, cy: b.y, r: 10 * u, "pointer-events": `none` }, ui);
      const label = svgEl(`text`, { class: `sketchnote-frame-number`, x: b.x + b.w, y: b.y + 4 * u, "font-size": 12 * u, "text-anchor": `middle`, "pointer-events": `none` }, ui);
      label.textContent = String(i + 1);
    });
  }

  // What the panel shows: it is made again when this changes.
  private signature(): string {
    const doc = this.host.doc();
    return JSON.stringify([this.options, [...this.unfolded], this.frames(), this.selected, this.tracing, this.ratio, this.folded, this.animating, [...this.picked], this.row, this.draft, doc.overviewBetween, doc.overviewFirst, doc.overviewLast, doc.transition]);
  }

  // Under the line of the selected slide: its own transition with its duration, and its comment.
  private drawSlide(box: HTMLElement, slide: Frame): void {
    const usual = this.host.doc().transition ?? DEFAULT_TRANSITION;
    this.transitionFields(box, t(`Transition`), slide.transition ?? usual, (transition) => {
      this.store(this.frames().map((f) => {
        if (f.id !== slide.id) return f;
        const { transition: _t, ...rest } = f;
        void _t;
        // The same as the others: the slide has nothing of its own.
        return transition.effect === usual.effect && transition.duration === usual.duration ? rest : { ...rest, transition };
      }));
    });
    this.fold(box, `slide`, t(`Commentaire`), (under) => {
      const notes = under.createEl(`textarea`, { cls: `sketchnote-frames-notes` });
      notes.value = slide.notes ?? ``;
      notes.maxLength = MAX_NOTES;
      notes.rows = 3;
      notes.setAttribute(`aria-label`, t(`Notes de cette diapo (pour l'écran présentateur)`));
      notes.addEventListener(`change`, () => {
        const value = notes.value.trim();
        this.store(this.frames().map((f) => {
          if (f.id !== slide.id) return f;
          const { notes: _n, ...rest } = f;
          void _n;
          return value === `` ? rest : { ...rest, notes: value };
        }));
      });
    }, Boolean(slide.notes));
  }

  // The window of the three dots: the global view, one slide for each zone and the shape of the slides.
  private drawOptions(panel: HTMLElement, button: (parent: HTMLElement, label: string, text: string, run: () => void, cls?: string) => HTMLButtonElement): void {
    const box = panel.createDiv({ cls: `sketchnote-frames-options` });
    box.createSpan({ text: t(`Vue globale`) });
    const whole = box.createDiv();
    const option = (key: `overviewFirst` | `overviewBetween` | `overviewLast`, text: string, label: string): void => {
      const on = this.host.doc()[key] === true;
      const b = button(whole, label, text, () => {
        const doc = this.host.doc();
        const next = { ...doc };
        if (on) delete next[key];
        else next[key] = true;
        this.host.commit(doc, next);
        this.host.redrawUi();
      }, on ? `mod-cta` : ``);
      b.setAttribute(`aria-pressed`, String(on));
    };
    option(`overviewFirst`, t(`Début`), t(`Commencer par la vue globale`));
    option(`overviewBetween`, t(`Entre`), t(`Revoir la page entière avant chaque diapo`));
    option(`overviewLast`, t(`Fin`), t(`Finir par la vue globale`));
    box.createSpan({ text: t(`Par zone`) });
    setIcon(button(box.createDiv(), t(`Une diapo par zone`), ``, () => {
      // The frames that were there are replaced; Ctrl + Z brings them back.
      this.selected = null;
      this.options = false;
      this.store(this.host.zoneFrames(ratioValue(this.ratio)));
    }), `layout-grid`);
    box.createSpan({ text: t(`Format`) });
    const ratio = box.createDiv().createEl(`select`, { cls: `dropdown` });
    ratio.setAttribute(`aria-label`, t(`Format des diapos`));
    for (const r of FRAME_RATIOS) ratio.createEl(`option`, { text: r, value: r });
    ratio.value = this.ratio;
    ratio.addEventListener(`change`, () => {
      this.ratio = ratio.value as FrameRatio;
    });
  }

  // A text that is folded under a small triangle, to leave room; a dot tells that something is written in it.
  private fold(panel: HTMLElement, key: string, name: string, fill: (box: HTMLElement) => void, written: boolean): void {
    const open = this.unfolded.has(key);
    const title = panel.createEl(`button`, { cls: `sketchnote-frames-fold`, text: `${open ? `▾` : `▸`} ${name}${written && !open ? ` •` : ``}` });
    title.setAttribute(`aria-expanded`, String(open));
    title.addEventListener(`click`, () => {
      if (open) this.unfolded.delete(key);
      else this.unfolded.add(key);
      // The button is not part of what the panel lists: it is drawn again.
      this.listed = ``;
      this.host.redrawUi();
    });
    if (open) fill(panel);
  }

  // A number of seconds: a double click writes it, the two arrows change it by a tenth.
  private counter(parent: HTMLElement, value: number, run: (value: number) => void): void {
    const set = (next: number): void => run(Math.round(Math.min(MAX_TRANSITION, Math.max(MIN_TRANSITION, next)) * 10) / 10);
    const box = parent.createDiv({ cls: `sketchnote-frames-counter` });
    const input = box.createEl(`input`, { type: `text` });
    input.value = value.toLocaleString();
    input.readOnly = true;
    input.setAttribute(`aria-label`, t(`Durée de la transition`));
    input.setAttribute(`title`, t(`Durée en secondes (double clic pour saisir)`));
    input.addEventListener(`dblclick`, () => {
      input.readOnly = false;
      input.select();
    });
    input.addEventListener(`change`, () => {
      const typed = Number(input.value.replace(`,`, `.`));
      if (Number.isFinite(typed) && input.value.trim() !== ``) set(typed);
      else input.value = value.toLocaleString();
    });
    input.addEventListener(`keydown`, (e) => {
      e.stopPropagation();
      if (e.key === `Enter`) input.blur();
    });
    input.addEventListener(`blur`, () => {
      input.readOnly = true;
    });
    const arrows = box.createDiv();
    for (const [step, text, label] of [[0.1, `▲`, t(`Plus long`)], [-0.1, `▼`, t(`Plus court`)]] as const) {
      const b = arrows.createEl(`button`, { text });
      b.setAttribute(`aria-label`, label);
      b.addEventListener(`click`, () => set(value + step));
    }
  }

  private transitionName(effect: TransitionEffect): string {
    return { zoom: t(`Zoom et déplacement`), glide: t(`Glissement direct`), push: t(`Glisser`), fade: t(`Fondu`), cut: t(`Apparaître`) }[effect];
  }

  // The choice of a transition and of its duration.
  // The notes of the whole page, at the start or at the end.
  private globalNotes(panel: HTMLElement, key: `introNotes` | `outroNotes`, name: string): void {
    this.fold(panel, key, name, (box) => {
    const field = box.createEl(`textarea`, { cls: `sketchnote-frames-notes` });
    field.value = this.host.doc()[key] ?? ``;
    field.maxLength = MAX_NOTES;
    field.rows = 2;
    field.setAttribute(`aria-label`, name);
    field.addEventListener(`change`, () => {
      const doc = this.host.doc();
      const next = { ...doc };
      const value = field.value.trim();
      if (value === ``) delete next[key];
      else next[key] = value;
      this.host.commit(doc, next);
    });
    }, Boolean(this.host.doc()[key]));
  }

  private transitionFields(panel: HTMLElement, name: string, value: Transition, run: (transition: Transition) => void): void {
    const line = panel.createDiv({ cls: `sketchnote-frames-transition` });
    line.createSpan({ text: name });
    const select = line.createEl(`select`, { cls: `dropdown` });
    select.setAttribute(`aria-label`, name);
    for (const effect of TRANSITIONS) select.createEl(`option`, { text: this.transitionName(effect), value: effect });
    select.value = value.effect;
    select.addEventListener(`change`, () => run({ effect: select.value as TransitionEffect, duration: value.duration }));
    if (value.effect !== `cut`) this.counter(line, value.duration, (duration) => run({ effect: value.effect, duration }));
  }

  // The panel is moved by its title bar, and stays inside the view.
  private drag(panel: HTMLElement, head: HTMLElement): void {
    if (this.place) {
      panel.style.left = `${this.place.left}px`;
      panel.style.top = `${this.place.top}px`;
      panel.style.right = `auto`;
    }
    head.addEventListener(`pointerdown`, (e) => {
      if ((e.target as HTMLElement).closest(`button`)) return;
      e.preventDefault();
      const [dx, dy] = [e.clientX - panel.offsetLeft, e.clientY - panel.offsetTop];
      head.setPointerCapture(e.pointerId);
      const move = (m: PointerEvent): void => {
        const parent = panel.parentElement;
        const left = Math.max(0, Math.min(m.clientX - dx, (parent?.clientWidth ?? 800) - 60));
        const top = Math.max(0, Math.min(m.clientY - dy, (parent?.clientHeight ?? 600) - 40));
        this.place = { left, top };
        panel.style.left = `${left}px`;
        panel.style.top = `${top}px`;
        panel.style.right = `auto`;
      };
      const end = (): void => {
        head.removeEventListener(`pointermove`, move);
        head.removeEventListener(`pointerup`, end);
        head.removeEventListener(`pointercancel`, end);
      };
      head.addEventListener(`pointermove`, move);
      head.addEventListener(`pointerup`, end);
      head.addEventListener(`pointercancel`, end);
    });
  }

  // The panel is made again only when what it shows changes, so that a field that is being written keeps the focus.
  private drawPanel(): void {
    const panel = this.panel;
    if (!panel) return;
    const shown = this.editing();
    panel.toggleClass(`is-open`, shown);
    const state = shown ? this.signature() : ``;
    if (state === this.listed) return;
    this.listed = state;
    panel.empty();
    if (!shown) return;
    const head = panel.createDiv({ cls: `sketchnote-frames-head` });
    head.createSpan({ text: this.animating ? t(`Animer la diapo {0}`, this.frames().findIndex((f) => f.id === this.selected) + 1) : t(`Diapos`) });
    const button = (parent: HTMLElement, label: string, text: string, run: () => void, cls = ``): HTMLButtonElement => {
      const b = parent.createEl(`button`, { text, cls });
      b.setAttribute(`aria-label`, label);
      b.addEventListener(`click`, run);
      return b;
    };
    const corner = head.createDiv({ cls: `sketchnote-frames-corner` });
    button(corner, this.folded ? t(`Déplier`) : t(`Réduire`), this.folded ? `▸` : `▾`, () => {
      this.folded = !this.folded;
      this.host.redrawUi();
    });
    button(corner, t(`Fermer`), `×`, () => this.toggle());
    this.drag(panel, head);
    this.resize(panel);
    if (this.folded) return;
    if (this.animating) {
      this.drawAnimations(panel, button);
      return;
    }
    const tools = panel.createDiv({ cls: `sketchnote-frames-tools sketchnote-frames-main` });
    const icon = (parent: HTMLElement, name: string, label: string, run: () => void, cls = ``): void => {
      const b = button(parent, label, ``, run, cls);
      setIcon(b, name);
    };
    icon(tools, `plus`, t(`Ajouter une diapo (faites glisser sur la page)`), () => {
      this.tracing = !this.tracing;
      this.selected = null;
      this.host.redrawUi();
    }, this.tracing ? `mod-cta` : ``);
    icon(tools, `more-vertical`, t(`Autres options`), () => {
      this.options = !this.options;
      this.host.redrawUi();
    }, this.options ? `mod-cta` : ``);
    if (this.chosen()) {
      button(tools, t(`Ctrl + clic sur un dessin le retire de la diapo ou le remet.`), t(`Animation`), () => {
        this.animating = true;
        this.tracing = false;
        this.options = false;
        this.host.redrawUi();
      }, `sketchnote-frames-animate`);
    }
    if (this.options) this.drawOptions(panel, button);
    const usual = this.host.doc().transition ?? DEFAULT_TRANSITION;
    // What is chosen here is for every slide: another effect takes away the own transitions of the slides, another duration is given to them.
    this.transitionFields(panel, t(`Transition`), usual, (transition) => {
      const doc = this.host.doc();
      const frames = this.frames().map((f) => {
        if (!f.transition) return f;
        const { transition: own, ...rest } = f;
        return transition.effect === usual.effect ? { ...rest, transition: { ...own, duration: transition.duration } } : rest;
      });
      this.host.commit(doc, { ...doc, transition, ...(frames.length > 0 ? { frames } : {}) });
      this.host.redrawUi();
    });
    if (this.host.doc().overviewFirst) this.globalNotes(panel, `introNotes`, t(`Introduction`));
    const list = panel.createDiv({ cls: `sketchnote-frames-list` });
    this.frames().forEach((f, i) => {
      const row = list.createDiv({ cls: f.id === this.selected ? `sketchnote-frames-row is-selected` : `sketchnote-frames-row` });
      const grip = row.createSpan({ cls: `sketchnote-frames-grip`, text: String(i + 1) });
      grip.addEventListener(`click`, () => {
        this.selected = f.id;
        this.host.redrawUi();
      });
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
      title.placeholder = t(`Diapo {0}`, i + 1);
      title.setAttribute(`aria-label`, t(`Titre de la diapo {0}`, i + 1));
      title.dataset.slide = f.id;
      title.addEventListener(`focus`, () => {
        if (this.selected === f.id) return;
        this.selected = f.id;
        // The settings of the slide appear under its line: the list is drawn again and the writing goes on in it.
        this.host.redrawUi();
        Array.from(panel.querySelectorAll(`input`)).find((i) => i.dataset.slide === f.id)?.focus();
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
      if (f.id === this.selected) this.drawSlide(list.createDiv({ cls: `sketchnote-frames-detail` }), f);
    });
    if (this.host.doc().overviewLast) this.globalNotes(panel, `outroNotes`, t(`Conclusion`));
    const show = panel.createDiv({ cls: `sketchnote-frames-tools` });
    const go = button(show, t(`Présenter`), ``, () => this.host.present(0), `mod-cta`);
    setIcon(go, `play`);
    go.disabled = this.frames().length === 0;
    const withNotes = button(show, t(`Présenter avec notes`), ``, () => this.host.presentWithNotes());
    setIcon(withNotes, `sticky-note`);
    withNotes.disabled = this.frames().length === 0;
  }
}
