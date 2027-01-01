// The show of a presentation on the whole screen: the page is drawn once, and the camera moves from one frame to the next. The keyboard (or a remote control, which sends the same
// keys) goes forward and back; a click on a drawing zooms on it; there is the view of the whole page, a laser pointer and a black screen.
import { t } from "./i18n";
import { cameraView, View } from "./presentation";

export interface Show {
  svg: SVGElement;
  page: View;
  frames: View[];
  // The box of the drawing that is under a point of the page, or null.
  boxAt(x: number, y: number): View | null;
  background: string;
  closed(): void;
}

const DURATION = 1200;

// Opens the show in a window of the application and returns the function that closes it.
export function openShow(host: Document, show: Show, start = 0): () => void {
  const win = host.defaultView ?? window;
  const root = host.body.createDiv({ cls: `sketchnote-show` });
  root.style.background = show.background;
  root.tabIndex = 0;
  const svg = show.svg;
  svg.removeAttribute(`class`);
  svg.removeAttribute(`style`);
  svg.setAttribute(`width`, `100%`);
  svg.setAttribute(`height`, `100%`);
  svg.setAttribute(`preserveAspectRatio`, `xMidYMid meet`);
  root.appendChild(svg);
  const veil = root.createDiv({ cls: `sketchnote-show-veil` });
  const laser = root.createDiv({ cls: `sketchnote-show-laser` });
  const bar = root.createDiv({ cls: `sketchnote-show-bar` });

  let index = Math.max(0, Math.min(show.frames.length - 1, start));
  // True when the camera is away from the current frame (the whole page, or a drawing that was clicked).
  let away = false;
  let view: View = show.frames[index] ?? show.page;
  let running = 0;
  let closed = false;
  const apply = (v: View): void => {
    view = v;
    svg.setAttribute(`viewBox`, `${v.x} ${v.y} ${v.w} ${v.h}`);
  };
  const goTo = (target: View): void => {
    win.cancelAnimationFrame(running);
    const from = view;
    const still = win.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches === true;
    let began = 0;
    const step = (now: number): void => {
      if (began === 0) began = now;
      const part = still ? 1 : (now - began) / DURATION;
      apply(cameraView(from, target, part));
      if (part < 1) running = win.requestAnimationFrame(step);
    };
    running = win.requestAnimationFrame(step);
  };
  const counter = (): void => {
    count.textContent = `${index + 1} / ${show.frames.length}`;
  };
  const show_ = (next: number): void => {
    index = Math.max(0, Math.min(show.frames.length - 1, next));
    away = false;
    counter();
    goTo(show.frames[index]);
  };
  const forward = (): void => show_(away ? index : index + 1);
  const back = (): void => show_(away ? index : index - 1);
  const overview = (): void => {
    if (away) {
      show_(index);
      return;
    }
    away = true;
    goTo(show.page);
  };
  const black = (): void => {
    veil.classList.toggle(`is-on`);
  };
  const pointer = (): void => {
    root.classList.toggle(`has-laser`);
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    win.cancelAnimationFrame(running);
    host.removeEventListener(`fullscreenchange`, onFullscreen);
    if (host.fullscreenElement === root) void host.exitFullscreen().catch(() => undefined);
    root.remove();
    show.closed();
  };
  // Escape in full screen is taken by the system: leaving the full screen ends the show.
  let wasFull = false;
  const onFullscreen = (): void => {
    if (host.fullscreenElement === root) wasFull = true;
    else if (wasFull) close();
  };
  host.addEventListener(`fullscreenchange`, onFullscreen);

  const button = (label: string, run: () => void): void => {
    const b = bar.createEl(`button`, { text: label });
    b.addEventListener(`click`, (e) => {
      e.stopPropagation();
      run();
      root.focus();
    });
  };
  button(t(`Précédent`), back);
  const count = bar.createSpan();
  button(t(`Suivant`), forward);
  button(t(`Vue d'ensemble`), overview);
  button(t(`Pointeur laser`), pointer);
  button(t(`Écran noir`), black);
  button(t(`Quitter`), close);
  bar.addEventListener(`click`, (e) => e.stopPropagation());

  root.addEventListener(`keydown`, (e) => {
    e.stopPropagation();
    e.preventDefault();
    const key = e.key.toLowerCase();
    if ([`arrowright`, `arrowdown`, `pagedown`, ` `, `enter`].includes(key)) forward();
    else if ([`arrowleft`, `arrowup`, `pageup`, `backspace`].includes(key)) back();
    else if (key === `home`) show_(0);
    else if (key === `end`) show_(show.frames.length - 1);
    else if (key === `o`) overview();
    else if (key === `l`) pointer();
    else if (key === `b` || key === `.`) black();
    else if (key === `escape`) close();
  });
  let hide = 0;
  root.addEventListener(`pointermove`, (e) => {
    laser.style.left = `${e.clientX}px`;
    laser.style.top = `${e.clientY}px`;
    bar.classList.add(`is-on`);
    win.clearTimeout(hide);
    hide = win.setTimeout(() => bar.classList.remove(`is-on`), 2500);
  });
  root.addEventListener(`click`, (e) => {
    const matrix = (svg as SVGSVGElement).getScreenCTM?.();
    if (matrix && !veil.classList.contains(`is-on`)) {
      const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      const box = away ? null : show.boxAt(at.x, at.y);
      // A drawing smaller than the frame is shown from near; one that fills the frame lets the show go on.
      if (box && box.w < view.w * 0.6 && box.h < view.h * 0.6) {
        away = true;
        goTo({ x: box.x - box.w * 0.15, y: box.y - box.h * 0.15, w: box.w * 1.3, h: box.h * 1.3 });
        return;
      }
    }
    forward();
  });

  apply(view);
  counter();
  root.focus();
  void root.requestFullscreen?.().catch(() => undefined);
  return close;
}
