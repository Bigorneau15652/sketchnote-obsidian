// The show of a presentation on the whole screen: the page is drawn once, and the camera moves from one frame to the next. The keyboard (or a remote control, which sends the same
// keys) goes forward and back; a click on a drawing zooms on it; there is the view of the whole page, a laser pointer and a black screen.
import { t } from "./i18n";
import { cameraView, DEFAULT_TRANSITION, Play, ShowOptions, showSteps, Slide, Transition, View } from "./presentation";

export interface Show {
  svg: SVGElement;
  page: View;
  frames: Slide[];
  // The box of the drawing that is under a point of the page and is seen, or null.
  boxAt(x: number, y: number, hidden: string[]): View | null;
  background: string;
  // Where the whole page is shown: between the slides, at the start, at the end.
  overview: ShowOptions;
  closed(): void;
  // Inside this element instead of on the whole screen, the clicks going by themselves: the preview of the animations.
  preview?: HTMLElement;
}

// Opens the show in a window of the application and returns the function that closes it.
export function openShow(host: Document, show: Show, start = 0): () => void {
  const win = host.defaultView ?? window;
  const root = (show.preview ?? host.body).createDiv({ cls: show.preview ? `sketchnote-show is-preview` : `sketchnote-show` });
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

  const steps = showSteps(show.frames, show.page, show.overview);
  let index = start > 0 ? Math.max(0, steps.findIndex((s) => s.slide === start)) : 0;
  // The elements that are not seen now.
  let hidden: string[] = [];
  const veilElements = (ids: string[]): void => {
    hidden = ids;
    const out = new Set(ids);
    for (const [id, node] of nodes) {
      for (const running of node.getAnimations?.() ?? []) running.cancel();
      node.style.opacity = out.has(id) ? `0` : ``;
    }
  };
  // True when the camera is away from the current frame (the whole page, or a drawing that was clicked).
  let away = false;
  let view: View = steps[index]?.view ?? show.page;
  let running = 0;
  let closed = false;
  const nodes = new Map(Array.from(svg.querySelectorAll<SVGElement>(`[data-element]`)).map((node) => [node.getAttribute(`data-element`) ?? ``, node]));
  // Moves the elements of a step. Their final state is already set: before its turn an element keeps the first picture of its movement.
  const animate = (play: Play[], target: View, wait: number): void => {
    for (const item of play) {
      for (const id of item.ids) {
        const node = nodes.get(id);
        if (!node || typeof node.animate !== `function`) continue;
        const b = (node as SVGGraphicsElement).getBBox();
        // Far enough to come from beyond the screen, whatever its shape.
        const away = {
          left: `translate(${target.x - target.w / 2 - b.x - b.width}px, 0px)`,
          right: `translate(${target.x + target.w * 1.5 - b.x}px, 0px)`,
          top: `translate(0px, ${target.y - target.h / 2 - b.y - b.height}px)`,
          bottom: `translate(0px, ${target.y + target.h * 1.5 - b.y}px)`,
        }[item.side];
        const out: Keyframe = item.effect === `fly` ? { transform: away, opacity: 1 } : item.effect === `zoom` ? { transform: `scale(0.05)`, opacity: 0 } : { opacity: 0 };
        const there: Keyframe = item.effect === `fly` ? { transform: `translate(0px, 0px)`, opacity: 1 } : item.effect === `zoom` ? { transform: `scale(1)`, opacity: 1 } : { opacity: 1 };
        node.style.transformBox = `fill-box`;
        node.style.transformOrigin = `center`;
        const timing = { duration: item.effect === `appear` ? 1 : item.duration * 1000, delay: wait + item.at * 1000, fill: `backwards` as const, easing: `ease-in-out` };
        const running = node.animate(item.exit ? [there, out] : [out, there], timing);
        // An element that leaves is there until its turn, then gone.
        if (item.exit) running.effect?.updateTiming({ fill: `both` });
      }
    }
  };
  const apply = (v: View): void => {
    view = v;
    svg.setAttribute(`viewBox`, `${v.x} ${v.y} ${v.w} ${v.h}`);
  };
  // Takes the camera to a view: a zoom and move, a glide without going back, a push to the left, a fade through the background, or at once.
  const goTo = (target: View, transition: Transition = show.overview.transition ?? DEFAULT_TRANSITION): void => {
    win.cancelAnimationFrame(running);
    for (const fading of svg.getAnimations?.() ?? []) fading.cancel();
    const from = view;
    const still = win.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches === true;
    const length = transition.duration * 1000;
    if (still || transition.effect === `cut`) {
      apply(target);
      return;
    }
    // A fade and a push change the view in the middle, while nothing is seen.
    const pushes = transition.effect === `push` && typeof svg.animate === `function`;
    const fades = transition.effect === `fade` && typeof svg.animate === `function`;
    if (fades) svg.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }], { duration: length });
    // What is shown leaves by the left, then the next view comes in from the right.
    if (pushes) svg.animate([{ transform: `translateX(0)` }, { transform: `translateX(-100%)`, offset: 0.5 }, { transform: `translateX(100%)`, offset: 0.5 }, { transform: `translateX(0)` }], { duration: length, easing: `ease-in-out` });
    let began = 0;
    const step = (now: number): void => {
      if (began === 0) began = now;
      const part = (now - began) / length;
      if (pushes) {
        // The easing moves the middle of the movement: the view is changed when the picture is out of the screen.
        const out = (svg.getAnimations?.()[0]?.effect?.getComputedTiming().progress ?? part) as number;
        apply(out < 0.5 && part < 1 ? from : target);
      } else if (fades) apply(part < 0.5 ? from : target);
      else apply(cameraView(from, target, part, transition.effect === `zoom`));
      if (part < 1) running = win.requestAnimationFrame(step);
    };
    running = win.requestAnimationFrame(step);
  };
  const counter = (): void => {
    const slide = steps[index]?.slide ?? -1;
    count.textContent = slide < 0 ? t(`Vue d'ensemble`) : `${slide + 1} / ${show.frames.length}`;
  };
  const show_ = (next: number): void => {
    const from = steps[index];
    const wasAway = away;
    const target = Math.max(0, Math.min(steps.length - 1, next));
    // Going forward plays the animations; going back shows the step as it ended.
    const forwards = !wasAway && target === index + 1;
    index = target;
    away = false;
    counter();
    const step = steps[index];
    veilElements(step.hidden);
    const moving = from?.slide !== step.slide || from?.view !== step.view && JSON.stringify(from?.view) !== JSON.stringify(step.view);
    goTo(step.view, step.transition);
    const wait = step.transition.effect === `cut` ? 0 : step.transition.duration * 1000;
    if (forwards) animate(step.play, step.view, moving ? wait : 0);
  };
  const forward = (): void => show_(away ? index : index + 1);
  const back = (): void => show_(away ? index : index - 1);
  const overview = (): void => {
    if (away) {
      show_(index);
      return;
    }
    away = true;
    veilElements([]);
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
    else if (key === `end`) show_(steps.length - 1);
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
      // On a slide with animations a click goes on, as in a slide show.
      const animated = Boolean(show.frames[steps[index]?.slide ?? -1]?.anims?.length);
      const box = away || animated ? null : show.boxAt(at.x, at.y, hidden);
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
  veilElements(steps[index]?.hidden ?? []);
  counter();
  animate(steps[index]?.play ?? [], view, 300);
  root.focus();
  if (!show.preview) void root.requestFullscreen?.().catch(() => undefined);
  else {
    // Each click comes by itself once the step is over, then the preview ends.
    const next = (): void => {
      if (closed) return;
      const step = steps[index];
      const length = Math.max(0, ...(step?.play ?? []).map((p) => p.at + p.duration));
      win.setTimeout(() => {
        if (closed) return;
        if (index >= steps.length - 1) close();
        else {
          show_(index + 1);
          next();
        }
      }, length * 1000 + 900);
    };
    next();
  }
  return close;
}
