// The window of the numbers: their series, their shape, their size and their colours, and what to do with them (number the zones, place them one by one, change or number again
// the ones that are there).
import { App, Modal } from "obsidian";
import { t } from "./i18n";
import { clampSize, clampValue, MAX_NUMBER_SIZE, MAX_NUMBER_VALUE, MIN_NUMBER_SIZE, NUMBER_SERIES, NUMBER_SHAPES, NumberSeries, NumberShape, NumberSpec } from "./numbers";

export type NumberAction = `zones` | `place` | `apply` | `renumber`;

export interface NumberWindow {
  spec: NumberSpec;
  palette: string[];
  // How many zones the page has (none hides the button) and how many numbers an action would change.
  zones: number;
  numbers: number;
  selected: number;
  run: (action: NumberAction, spec: NumberSpec) => void;
}

const SERIES_NAMES = (): Record<NumberSeries, string> => ({ digits: `1, 2, 3`, lower: `a, b, c`, upper: `A, B, C`, roman: `I, II, III` });
const SHAPE_NAMES = (): Record<NumberShape, string> => ({ round: t(`Rond`), square: t(`Carré`), hexagon: t(`Hexagone`), octagon: t(`Octogone`), triangle: t(`Triangle`), marker: t(`Repère`), bare: t(`Sans cadre`) });

export class NumberModal extends Modal {
  constructor(app: App, private window_: NumberWindow) {
    super(app);
  }

  onOpen(): void {
    const w = this.window_;
    const spec: NumberSpec = { ...w.spec };
    this.titleEl.setText(t(`Numéros`));
    const { contentEl } = this;
    contentEl.empty();
    const form = contentEl.createDiv({ cls: `sketchnote-number-form` });
    const row = (label: string): HTMLElement => {
      const line = form.createDiv({ cls: `sketchnote-number-row` });
      line.createSpan({ text: label });
      return line;
    };
    const select = <T extends string>(label: string, names: Record<T, string>, values: readonly T[], value: T, change: (v: T) => void): void => {
      const box = row(label).createEl(`select`, { cls: `dropdown` });
      for (const v of values) box.createEl(`option`, { text: names[v], value: v });
      box.value = value;
      box.setAttribute(`aria-label`, label);
      box.addEventListener(`change`, () => change(box.value as T));
    };
    select(t(`Numérotation`), SERIES_NAMES(), NUMBER_SERIES, spec.series, (v) => (spec.series = v));
    select(t(`Forme`), SHAPE_NAMES(), NUMBER_SHAPES, spec.shape, (v) => (spec.shape = v));
    const number = (label: string, value: number, min: number, max: number, change: (v: number) => void): void => {
      const input = row(label).createEl(`input`, { type: `number` });
      input.min = String(min);
      input.max = String(max);
      input.value = String(value);
      input.setAttribute(`aria-label`, label);
      input.addEventListener(`input`, () => change(Number(input.value)));
    };
    number(t(`Taille`), spec.size, MIN_NUMBER_SIZE, MAX_NUMBER_SIZE, (v) => (spec.size = v));
    number(t(`Premier numéro`), spec.start, 1, MAX_NUMBER_VALUE, (v) => (spec.start = v));
    select(t(`Couleurs`), { same: t(`La même pour tous`), varied: t(`Une par numéro (palette)`) }, [`same`, `varied`] as const, spec.varied ? `varied` : `same`, (v) => (spec.varied = v === `varied`));
    const colours = row(t(`Couleur`)).createDiv({ cls: `sketchnote-number-colours` });
    const own = colours.createEl(`input`, { type: `color` });
    own.value = spec.colour;
    own.setAttribute(`aria-label`, t(`Couleur`));
    own.addEventListener(`input`, () => (spec.colour = own.value));
    for (const colour of w.palette) {
      const swatch = colours.createEl(`button`, { cls: `sketchnote-number-swatch` });
      swatch.style.background = colour;
      swatch.setAttribute(`aria-label`, colour);
      swatch.addEventListener(`click`, () => {
        spec.colour = colour;
        own.value = colour.slice(0, 7);
      });
    }
    const buttons = contentEl.createDiv({ cls: `sketchnote-number-actions` });
    const button = (label: string, action: NumberAction, main = false): void => {
      const b = buttons.createEl(`button`, { text: label, cls: main ? `mod-cta` : `` });
      b.addEventListener(`click`, () => {
        this.close();
        w.run(action, { ...spec, size: clampSize(spec.size), start: clampValue(spec.start) });
      });
    };
    if (w.zones > 0) button(t(`Numéroter les zones`), `zones`, true);
    button(t(`Poser un numéro à chaque clic`), `place`, w.zones === 0);
    if (w.numbers > 0) button(w.selected > 0 ? t(`Appliquer à la sélection`) : t(`Appliquer à tous les numéros`), `apply`);
    if (w.numbers > 0) button(t(`Renuméroter`), `renumber`);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
