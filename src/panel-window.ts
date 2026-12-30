// The floating window of the properties: a header with the name of what is being worked on (the window is moved by it, folded or closed), and a body that holds the settings.
// It stays inside the drawing area. Also the row of a setting with a slider: its name, its value (that can be typed) and the slider.
import { setIcon } from "obsidian";

// The place of the window and what the user did with it, kept in the settings of the plugin.
export interface PanelState {
  // The place of the top left corner, or -1 for the usual place.
  left: number;
  top: number;
  // The window is closed (by its cross) until the palette button opens it again.
  closed: boolean;
  // Only the header is shown.
  folded: boolean;
  // The window is docked at the bottom left corner; dragged away from it, it keeps its own place.
  docked: boolean;
}

export interface PanelWindowOptions {
  state: () => PanelState;
  save: (patch: Partial<PanelState>) => void;
  // The names of the two buttons of the header.
  foldLabel: () => string;
  closeLabel: () => string;
  dragLabel: () => string;
  pinLabel: () => string;
}

// A window let go this close to the bottom left corner is docked there again.
const SNAP = 48;

const MARGIN = 10;

export class PanelWindow {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  private readonly head: HTMLElement;
  private readonly icon: HTMLElement;
  private readonly title: HTMLElement;
  private readonly foldButton: HTMLElement;
  private readonly pinButton: HTMLElement;
  private iconName = ``;
  private shown = false;

  // Creates the window inside the drawing area.
  constructor(private readonly host: HTMLElement, private readonly o: PanelWindowOptions) {
    this.el = host.createDiv({ cls: `sketchdraw-window sketchdraw-window-off` });
    this.head = this.el.createDiv({ cls: `sketchdraw-window-head` });
    const grip = this.head.createSpan({ cls: `sketchdraw-window-grip` });
    setIcon(grip, `grip-vertical`);
    this.head.setAttribute(`aria-label`, o.dragLabel());
    this.icon = this.head.createSpan({ cls: `sketchdraw-window-icon` });
    this.title = this.head.createSpan({ cls: `sketchdraw-window-title` });
    this.pinButton = this.head.createEl(`button`, { cls: `sketchdraw-window-button` });
    this.pinButton.setAttribute(`aria-label`, o.pinLabel());
    this.pinButton.addEventListener(`click`, () => {
      // Docks the window, or lets it free where it is.
      const docked = !o.state().docked;
      o.save(docked ? { docked } : { docked, left: this.el.offsetLeft, top: this.el.offsetTop });
      this.apply();
    });
    this.foldButton = this.head.createEl(`button`, { cls: `sketchdraw-window-button` });
    this.foldButton.setAttribute(`aria-label`, o.foldLabel());
    const close = this.head.createEl(`button`, { cls: `sketchdraw-window-button` });
    setIcon(close, `x`);
    close.setAttribute(`aria-label`, o.closeLabel());
    this.body = this.el.createDiv({ cls: `sketchdraw-window-body` });
    this.foldButton.addEventListener(`click`, () => {
      o.save({ folded: !o.state().folded });
      this.applyFolded();
      this.place();
    });
    close.addEventListener(`click`, () => {
      o.save({ closed: true });
      this.apply();
    });
    this.drag();
    this.applyFolded();
    // A docked window keeps its bottom edge in place when its content changes height.
    if (typeof ResizeObserver !== `undefined`) new ResizeObserver(() => {
      if (this.isOpen() && o.state().docked) this.place();
    }).observe(this.el);
  }

  // Writes the name and the pictogram of what is being worked on.
  setTitle(icon: string, text: string): void {
    if (icon !== this.iconName) {
      this.iconName = icon;
      this.icon.empty();
      setIcon(this.icon, icon);
    }
    this.title.setText(text);
  }

  // Shows the window when there is something to set (and the user did not close it), hides it otherwise.
  setShown(shown: boolean): void {
    this.shown = shown;
    this.apply();
  }

  // Tells whether the window is on the screen.
  isOpen(): boolean {
    return this.shown && !this.o.state().closed;
  }

  // Applies the visibility and puts the window back at its place.
  apply(): void {
    this.el.toggleClass(`sketchdraw-window-off`, !this.isOpen());
    this.applyFolded();
    this.applyPin();
    if (this.isOpen()) this.place();
  }

  private applyFolded(): void {
    const folded = this.o.state().folded;
    this.el.toggleClass(`is-folded`, folded);
    this.foldButton.empty();
    setIcon(this.foldButton, folded ? `chevron-right` : `chevron-down`);
  }

  private applyPin(): void {
    const docked = this.o.state().docked;
    this.pinButton.toggleClass(`is-active`, docked);
    this.pinButton.empty();
    setIcon(this.pinButton, docked ? `pin` : `pin-off`);
  }

  // Puts the window at its place inside the drawing area: docked at the bottom left corner, or where it was left.
  place(): void {
    const s = this.o.state();
    const hostWidth = this.host.clientWidth;
    const hostHeight = this.host.clientHeight;
    this.el.style.maxHeight = `${Math.max(120, hostHeight - 2 * MARGIN)}px`;
    if (s.docked) {
      this.el.style.left = `${MARGIN}px`;
      this.el.style.top = `${Math.max(0, Math.round(hostHeight - this.el.offsetHeight - MARGIN))}px`;
      return;
    }
    const left = s.left < 0 ? MARGIN : s.left;
    const top = s.top < 0 ? MARGIN : s.top;
    const x = Math.max(0, Math.min(hostWidth - this.el.offsetWidth, left));
    const y = Math.max(0, Math.min(hostHeight - this.head.offsetHeight, top));
    this.el.style.left = `${Math.round(x)}px`;
    this.el.style.top = `${Math.round(y)}px`;
    // The window never goes under the bottom of the drawing area: its body scrolls instead.
    this.el.style.maxHeight = `${Math.max(120, hostHeight - y - MARGIN)}px`;
  }

  // The header moves the window; the place is kept when the move ends.
  private drag(): void {
    this.head.addEventListener(`pointerdown`, (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest(`button`)) return;
      e.preventDefault();
      this.head.setPointerCapture(e.pointerId);
      const startX = e.clientX - this.el.offsetLeft;
      const startY = e.clientY - this.el.offsetTop;
      const fromX = e.clientX;
      const fromY = e.clientY;
      // A press without a move is not a drag: the window stays where it is.
      let moved = false;
      const move = (m: PointerEvent): void => {
        if (!moved && Math.hypot(m.clientX - fromX, m.clientY - fromY) < 4) return;
        moved = true;
        const x = Math.max(0, Math.min(this.host.clientWidth - this.el.offsetWidth, m.clientX - startX));
        const y = Math.max(0, Math.min(this.host.clientHeight - this.head.offsetHeight, m.clientY - startY));
        this.el.style.left = `${Math.round(x)}px`;
        this.el.style.top = `${Math.round(y)}px`;
        this.el.style.maxHeight = `${Math.max(120, this.host.clientHeight - y - MARGIN)}px`;
      };
      const stop = (): void => {
        this.head.removeEventListener(`pointermove`, move);
        this.head.removeEventListener(`pointerup`, stop);
        this.head.removeEventListener(`pointercancel`, stop);
        if (!moved) return;
        const nearCorner = this.el.offsetLeft <= SNAP && this.host.clientHeight - (this.el.offsetTop + this.el.offsetHeight) <= SNAP;
        this.o.save(nearCorner ? { docked: true } : { docked: false, left: this.el.offsetLeft, top: this.el.offsetTop });
        this.apply();
      };
      this.head.addEventListener(`pointermove`, move);
      this.head.addEventListener(`pointerup`, stop);
      this.head.addEventListener(`pointercancel`, stop);
    });
  }
}

export interface SliderRow {
  el: HTMLElement;
  set(value: number): void;
}

export interface SliderRowOptions {
  parent: HTMLElement;
  // The name written above the slider (and the tooltip with the longer explanation).
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (value: number) => void;
  // Called when the user lets the slider go or has typed a value: the keyboard goes back to the drawing.
  onDone?: () => void;
}

// A setting with a slider: its name on the left, its value on the right (a number that can be typed), then the slider.
export function sliderRow(o: SliderRowOptions): SliderRow {
  const el = o.parent.createDiv({ cls: `sketchdraw-slider` });
  el.setAttribute(`aria-label`, o.help);
  const head = el.createDiv({ cls: `sketchdraw-slider-head` });
  head.createSpan({ cls: `sketchdraw-slider-name`, text: o.label });
  const value = head.createEl(`input`, { cls: `sketchdraw-slider-value`, type: `number` });
  value.min = String(o.min);
  value.max = String(o.max);
  value.step = String(o.step);
  value.setAttribute(`aria-label`, o.help);
  if (o.unit.trim() !== ``) head.createSpan({ cls: `sketchdraw-slider-unit`, text: o.unit.trim() });
  const range = el.createEl(`input`, { cls: `sketchdraw-range`, type: `range` });
  range.min = String(o.min);
  range.max = String(o.max);
  range.step = String(o.step);
  range.setAttribute(`aria-label`, o.help);
  const clamp = (v: number): number => Math.min(o.max, Math.max(o.min, v));
  range.addEventListener(`input`, () => {
    value.value = range.value;
    o.onChange(Number(range.value));
  });
  range.addEventListener(`change`, () => o.onDone?.());
  value.addEventListener(`change`, () => {
    const v = Number(value.value);
    if (value.value !== `` && Number.isFinite(v)) o.onChange(clamp(v));
    o.onDone?.();
  });
  return {
    el,
    set: (v: number) => {
      range.value = String(v);
      if (value !== el.ownerDocument.activeElement) value.value = String(v);
    },
  };
}
