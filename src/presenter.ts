// The screen of the speaker during a presentation: what the audience sees, the next slide, the notes, the time and the buttons. It drives the show of the other window.
import { setIcon } from "obsidian";
import { t } from "./i18n";
import { setView, turnGroup } from "./turn";
import { showGrown } from "./grow";
import type { ShowControl } from "./present";
import { Grown, MAX_NOTES, ShowStep, View } from "./presentation";

export interface Presenter {
  // The picture of the page, as it is before the show takes its own.
  svg: SVGElement;
  page: View;
  show: ShowControl;
  // The notes of the slides, followed by those of the introduction and of the conclusion.
  notes: string[];
  // Keeps what the speaker writes during the show.
  saveNote?(slide: number, text: string): void;
  titles: string[];
  background: string;
  // Given when the speaker has only one screen: where to put this one, and how to go back to what the audience sees.
  parent?: HTMLElement;
  view?(): void;
  closed(): void;
}

export interface PresenterControl {
  refresh(): void;
  close(): void;
}

const two = (n: number): string => String(n).padStart(2, `0`);

export function openPresenter(host: Document, presenter: Presenter): PresenterControl {
  const win = host.defaultView ?? window;
  const { show } = presenter;
  const root = (presenter.parent ?? host.body).createDiv({ cls: `sketchnote-presenter` });
  root.tabIndex = 0;
  // Inside the show, what happens here must not reach it.
  for (const kind of [`click`, `pointermove`]) root.addEventListener(kind, (e) => e.stopPropagation());
  const top = root.createDiv({ cls: `sketchnote-presenter-top` });
  const main = root.createDiv({ cls: `sketchnote-presenter-main` });
  const current = main.createDiv({ cls: `sketchnote-presenter-current` });
  const side = main.createDiv({ cls: `sketchnote-presenter-side` });
  side.createDiv({ cls: `sketchnote-presenter-label`, text: t(`Diapo suivante`) });
  const next = side.createDiv({ cls: `sketchnote-presenter-next` });
  side.createDiv({ cls: `sketchnote-presenter-label`, text: t(`Notes`) });
  const notes = side.createEl(`textarea`, { cls: `sketchnote-presenter-notes` });
  notes.maxLength = MAX_NOTES;
  notes.placeholder = t(`Écrivez ici les notes de cette diapo`);
  notes.setAttribute(`aria-label`, t(`Notes`));
  // The slide whose notes are in the field, or -1.
  let edited = -1;
  const save = (): void => {
    if (edited < 0) return;
    const value = notes.value.trim();
    if (value === (presenter.notes[edited] ?? ``)) return;
    presenter.notes[edited] = value;
    presenter.saveNote?.(edited, value);
  };
  notes.addEventListener(`change`, save);

  const picture = (parent: HTMLElement): SVGSVGElement => {
    const svg = presenter.svg.cloneNode(true) as SVGSVGElement;
    svg.removeAttribute(`class`);
    svg.removeAttribute(`style`);
    svg.setAttribute(`width`, `100%`);
    svg.setAttribute(`height`, `100%`);
    svg.setAttribute(`preserveAspectRatio`, `xMidYMid meet`);
    svg.style.background = presenter.background;
    parent.appendChild(svg);
    return svg;
  };
  const now = picture(current);
  const after = picture(next);
  const end = next.createDiv({ cls: `sketchnote-presenter-end`, text: t(`Fin de la présentation`) });
  const set = (svg: SVGSVGElement, view: View, hidden: string[], grown: Record<string, Grown> = {}): void => {
    setView(svg, view);
    const out = new Set(hidden);
    for (const node of Array.from(svg.querySelectorAll<SVGElement>(`[data-element]`))) node.style.opacity = out.has(node.getAttribute(`data-element`) ?? ``) ? `0` : ``;
    showGrown(new Map(Array.from(svg.querySelectorAll<SVGElement>(`[data-element]`)).map((node) => [node.getAttribute(`data-element`) ?? ``, node])), grown, view);
  };

  let began = Date.now();
  // The buttons show an icon; their name is said when the mouse is over them.
  const button = (icon: string, label: string, run: () => void): HTMLButtonElement => {
    const b = top.createEl(`button`, { cls: `sketchnote-presenter-button` });
    if (icon === ``) b.textContent = `0:00`;
    else setIcon(b, icon);
    b.setAttribute(`aria-label`, label);
    b.setAttribute(`title`, label);
    b.addEventListener(`click`, () => {
      run();
      if (root.isConnected) root.focus();
    });
    return b;
  };
  const timer = top.createSpan({ cls: `sketchnote-presenter-timer` });
  const tick = (): void => {
    const seconds = Math.floor((Date.now() - began) / 1000);
    const time = new Date();
    timer.textContent = `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}  ·  ${two(time.getHours())}:${two(time.getMinutes())}`;
  };
  button(``, t(`Remettre à zéro`), () => {
    began = Date.now();
    tick();
  });
  let laser = false;
  button(`chevrons-left`, t(`Première diapo`), () => show.key(`home`));
  button(`chevron-left`, t(`Précédent`), () => show.back());
  button(`chevron-right`, t(`Suivant`), () => show.forward());
  button(`chevrons-right`, t(`Dernière diapo`), () => show.key(`end`));
  button(`layout-grid`, t(`Vue d'ensemble`), () => show.overview());
  if (presenter.view) button(`eye`, t(`Voir le public (N)`), () => presenter.view?.());
  const pointer = button(`locate-fixed`, t(`Pointeur laser`), () => toggleLaser());
  if (presenter.view) pointer.style.display = `none`;
  button(`monitor-off`, t(`Écran noir`), () => show.black());
  const title = top.createSpan({ cls: `sketchnote-presenter-title` });
  // The number of the slide stands out in the corner.
  const count = top.createDiv({ cls: `sketchnote-presenter-count` });
  button(`x`, t(`Quitter`), () => presenter.closed());
  const toggleLaser = (): void => {
    laser = !laser;
    pointer.classList.toggle(`mod-cta`, laser);
    current.classList.toggle(`has-laser`, laser);
    if (!laser) show.laserAt(null);
  };

  const refresh = (): void => {
    const state = show.state();
    const steps: ShowStep[] = show.steps;
    const step = steps[state.index];
    const slide = step?.slide ?? -1;
    if (state.away || !step) set(now, presenter.page, []);
    else set(now, step.view, step.hidden, step.grown);
    current.classList.toggle(`is-black`, state.black);
    const total = presenter.titles.length;
    // The whole page at the start is the introduction, at the end the conclusion.
    const intro = slide < 0 && state.index === 0;
    const noted = slide >= 0 ? slide : intro ? total : total + 1;
    count.textContent = ``;
    count.createSpan({ cls: `sketchnote-presenter-number`, text: slide < 0 ? `–` : String(slide + 1) });
    count.createSpan({ text: ` / ${total}` });
    title.textContent = slide >= 0 ? presenter.titles[slide] ?? `` : intro ? t(`Introduction`) : t(`Conclusion`);
    // The field is only written again for another slide, so that what is being typed stays.
    if (noted !== edited) {
      save();
      edited = noted;
      notes.value = presenter.notes[noted] ?? ``;
      notes.disabled = !presenter.saveNote;
    }
    // The next slide, shown as it ends (all that appears on it is there).
    const at = steps.findIndex((s, i) => i > state.index && s.slide !== slide);
    let last = at;
    while (last >= 0 && steps[last + 1]?.slide === steps[at].slide) last++;
    after.style.display = last >= 0 ? `` : `none`;
    end.style.display = last >= 0 ? `none` : ``;
    if (last >= 0) set(after, steps[last].view, steps[last].hidden, steps[last].grown);
  };

  current.addEventListener(`click`, () => {
    show.forward();
    root.focus();
  });
  current.addEventListener(`pointermove`, (e) => {
    const matrix = laser ? turnGroup(now).getScreenCTM() : null;
    if (!matrix) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    show.laserAt([at.x, at.y]);
  });
  root.addEventListener(`keydown`, (e) => {
    e.stopPropagation();
    // In the notes, the keys write; Escape goes back to the show.
    if (e.target === notes) {
      if (e.key === `Escape`) {
        e.preventDefault();
        save();
        root.focus();
      }
      return;
    }
    e.preventDefault();
    const key = e.key.toLowerCase();
    if (key === `n` && presenter.view) presenter.view();
    else if (key === `l` && !presenter.view) toggleLaser();
    else if (key === `escape`) presenter.closed();
    else show.key(key);
  });

  const clock = win.setInterval(tick, 1000);
  tick();
  refresh();
  root.focus();
  return {
    refresh,
    close: () => {
      save();
      win.clearInterval(clock);
      root.remove();
    },
  };
}
