// The show of a presentation on the whole screen: the page is drawn once, and the camera moves from one frame to the next. The keyboard (or a remote control, which sends the same
// keys) goes forward and back; a click on a drawing zooms on it; there is the view of the whole page, a laser pointer and a black screen.
import { setIcon } from "obsidian";
import { t } from "./i18n";
import { growTransform, raise, showGrown } from "./grow";
import { setView, turnGroup } from "./turn";
import { drawBadge } from "./link-badge";
import { openPresenter, PresenterControl } from "./presenter";
import { cameraView, DEFAULT_TRANSITION, turnPoint, Play, ShowOptions, ShowStep, showSteps, Slide, Transition, View } from "./presentation";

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
  // In a window of its own, driven from the screen of the speaker: the first click fills the screen.
  audience?: boolean;
  saveNote?(slide: number, text: string): void;
  // The notes of the whole page at the start and at the end; they are saved as the slides after the last one.
  globalNotes?: [string, string];
  // Called each time what is shown changes.
  changed?(): void;
  // The links of the drawings, which drawing with a link is on a point of the page, and what shows one over the presentation.
  links?: Map<string, string>;
  linkAt?(x: number, y: number, hidden: string[]): string | null;
  openLink?(root: HTMLElement, link: string, dismissed: () => void): () => void;
}

// What drives a show from outside.
export interface ShowControl {
  readonly steps: ShowStep[];
  state(): { index: number; away: boolean; black: boolean };
  forward(): void;
  back(): void;
  overview(): void;
  black(): void;
  // Does what a key of the keyboard does (its name, in lower case).
  key(name: string): void;
  // Shows the laser pointer on a point of the page, or hides it.
  laserAt(point: [number, number] | null): void;
  close(): void;
}

// Opens the show in a window of the application and returns what drives it.
export function openShow(host: Document, show: Show, start = 0): ShowControl {
  const win = host.defaultView ?? window;
  const root = (show.preview ?? host.body).createDiv({ cls: show.preview ? `sketchnote-show is-preview` : `sketchnote-show` });
  root.style.background = show.background;
  root.tabIndex = 0;
  if (show.audience) root.classList.add(`is-audience`);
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
  let panel: PresenterControl | null = null;
  const nodes = new Map(Array.from(svg.querySelectorAll<SVGElement>(`[data-element]`)).map((node) => [node.getAttribute(`data-element`) ?? ``, node]));
  // Moves the elements of a step. Their final state is already set: before its turn an element keeps the first picture of its movement.
  const animate = (play: Play[], target: View, wait: number): void => {
    for (const item of play) {
      for (const id of item.ids) {
        const node = nodes.get(id);
        if (!node || typeof node.animate !== `function`) continue;
        if (item.effect === `grow`) {
          raise(nodes, item.ids);
          const start = { transform: growTransform(nodes, id, item.ids, item.from ?? 1, target) };
          const full = { transform: growTransform(nodes, id, item.ids, item.scale ?? 1, target) };
          node.style.transformBox = `fill-box`;
          node.style.transformOrigin = `center`;
          node.animate(item.back ? [start, full, start] : [start, full], { duration: item.duration * 1000, delay: wait + item.at * 1000, fill: `backwards`, easing: `ease-in-out` });
          continue;
        }
        const b = (node as SVGGraphicsElement).getBBox();
        // Far enough to come from beyond the screen, whatever its shape.
        let away = {
          left: `translate(${target.x - target.w / 2 - b.x - b.width}px, 0px)`,
          right: `translate(${target.x + target.w * 1.5 - b.x}px, 0px)`,
          top: `translate(0px, ${target.y - target.h / 2 - b.y - b.height}px)`,
          bottom: `translate(0px, ${target.y + target.h * 1.5 - b.y}px)`,
        }[item.side];
        if (target.angle && item.effect === `fly`) {
          // The sides are those of the screen: the direction turns with the view.
          const far = (target.w + target.h) * 1.2;
          const straight: Record<typeof item.side, [number, number]> = { left: [-far, 0], right: [far, 0], top: [0, -far], bottom: [0, far] };
          const [dx, dy] = turnPoint(straight[item.side], [0, 0], target.angle);
          away = `translate(${dx}px, ${dy}px)`;
        }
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
    setView(svg, v);
  };
  // Takes the camera to a view: a zoom and move, a glide without going back, a slide to the side, a fade through the background, or at once.
  const goTo = (target: View, transition: Transition = show.overview.transition ?? DEFAULT_TRANSITION, arrived?: () => void, backwards = false): void => {
    win.cancelAnimationFrame(running);
    for (const fading of svg.getAnimations?.() ?? []) fading.cancel();
    const from = view;
    const still = win.matchMedia?.(`(prefers-reduced-motion: reduce)`).matches === true;
    const length = transition.duration * 1000;
    if (still || transition.effect === `cut`) {
      apply(target);
      arrived?.();
      return;
    }
    // A fade and a push change the view in the middle, while nothing is seen.
    const pushes = transition.effect === `push` && typeof svg.animate === `function`;
    const fades = transition.effect === `fade` && typeof svg.animate === `function`;
    if (fades) svg.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 1 }], { duration: length });
    // Going on, what is shown leaves by the left and the next view comes in from the right; going back, the other way.
    const side = backwards ? 100 : -100;
    if (pushes) svg.animate([{ transform: `translateX(0)` }, { transform: `translateX(${side}%)`, offset: 0.5 }, { transform: `translateX(${-side}%)`, offset: 0.5 }, { transform: `translateX(0)` }], { duration: length, easing: `ease-in-out` });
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
      else arrived?.();
    };
    running = win.requestAnimationFrame(step);
  };
  const counter = (): void => {
    const slide = steps[index]?.slide ?? -1;
    count.textContent = ``;
    count.createSpan({ cls: `sketchnote-presenter-number`, text: slide < 0 ? `–` : String(slide + 1) });
    count.createSpan({ text: ` / ${show.frames.length}` });
  };
  const show_ = (next: number): void => {
    const from = steps[index];
    const wasAway = away;
    const target = Math.max(0, Math.min(steps.length - 1, next));
    // Going forward plays the animations; going back shows the step as it ended.
    const forwards = !wasAway && target === index + 1;
    const backwards = target < index;
    index = target;
    away = false;
    counter();
    const step = steps[index];
    const moving = from?.slide !== step.slide || from?.view !== step.view && JSON.stringify(from?.view) !== JSON.stringify(step.view);
    // What the new slide leaves out stays until the camera has arrived; what comes back appears during the movement.
    const out = new Set(moving ? show.frames[step.slide]?.hidden ?? [] : []);
    const before = hidden;
    const late = step.hidden.filter((id) => out.has(id) && !before.includes(id));
    veilElements(step.hidden.filter((id) => !late.includes(id)));
    showGrown(nodes, step.grown ?? {}, step.view);
    unlink?.();
    const wait = step.transition.effect === `cut` ? 0 : step.transition.duration * 1000;
    if (moving && wait > 0) {
      for (const id of before) {
        if (!step.hidden.includes(id)) nodes.get(id)?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: wait });
      }
    }
    goTo(step.view, step.transition, () => {
      hidden = step.hidden;
      for (const id of late) {
        const node = nodes.get(id);
        if (!node) continue;
        node.style.opacity = `0`;
        node.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 250 });
      }
    }, backwards);
    panel?.refresh();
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
    showGrown(nodes, {}, show.page);
    goTo(show.page);
    show.changed?.();
    panel?.refresh();
  };
  const black = (): void => {
    veil.classList.toggle(`is-on`);
    show.changed?.();
    panel?.refresh();
  };
  const pointer = (): void => {
    root.classList.toggle(`has-laser`);
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    unlink?.();
    panel?.close();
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
    // The window of the audience stays when it leaves the full screen.
    // Escape while a link is shown closes the link, not the presentation.
    else if (wasFull && !show.audience) {
      if (unlink) {
        wasFull = false;
        unlink();
      } else close();
    }
  };
  host.addEventListener(`fullscreenchange`, onFullscreen);

  const button = (icon: string, label: string, run: () => void): void => {
    const b = bar.createEl(`button`, { cls: `sketchnote-presenter-button` });
    setIcon(b, icon);
    b.setAttribute(`aria-label`, label);
    b.setAttribute(`title`, label);
    b.addEventListener(`click`, (e) => {
      e.stopPropagation();
      run();
      root.focus();
    });
  };
  button(`chevrons-left`, t(`Première diapo`), () => show_(0));
  button(`chevron-left`, t(`Précédent`), back);
  const count = bar.createSpan({ cls: `sketchnote-presenter-count` });
  button(`chevron-right`, t(`Suivant`), forward);
  button(`chevrons-right`, t(`Dernière diapo`), () => show_(steps.length - 1));
  button(`layout-grid`, t(`Vue d'ensemble`), overview);
  button(`locate-fixed`, t(`Pointeur laser`), pointer);
  button(`monitor-off`, t(`Écran noir`), black);
  // With one screen, the screen of the speaker takes the place of the show, and gives it back.
  const alone = !show.audience && !show.preview;
  if (alone) button(`sticky-note`, t(`Écran présentateur`), () => toggleSpeaker());
  button(`x`, t(`Quitter`), close);
  bar.addEventListener(`click`, (e) => e.stopPropagation());

  const key = (name: string): void => {
    if ([`arrowright`, `arrowdown`, `pagedown`, ` `, `enter`].includes(name)) forward();
    else if ([`arrowleft`, `arrowup`, `pageup`, `backspace`].includes(name)) back();
    else if (name === `home`) show_(0);
    else if (name === `end`) show_(steps.length - 1);
    else if (name === `o`) overview();
    else if (name === `l`) pointer();
    else if (name === `b` || name === `.`) black();
    else if (name === `n` && alone) toggleSpeaker();
    else if (name === `escape`) close();
  };
  root.addEventListener(`keydown`, (e) => {
    e.stopPropagation();
    // While a link is shown the keys move in it; Escape closes it.
    if (unlink) {
      if (e.key === `Escape`) {
        e.preventDefault();
        unlink();
      }
      return;
    }
    e.preventDefault();
    key(e.key.toLowerCase());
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
    // The window of the audience is first put on the projector, then filled by a click.
    if (show.audience && !host.fullscreenElement && !wasFull) {
      void root.requestFullscreen?.().catch(() => undefined);
      wasFull = true;
      hint?.remove();
      return;
    }
    const matrix = turnGroup(svg).getScreenCTM?.();
    if (matrix && !veil.classList.contains(`is-on`)) {
      const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      // A drawing with a link opens it, and the presentation stays where it is.
      const clicked = (e.target as Element).closest?.(`[data-linked]`)?.getAttribute(`data-element`);
      const link = (clicked ? show.links?.get(clicked) : null) ?? show.linkAt?.(at.x, at.y, hidden);
      if (link) {
        follow(link);
        return;
      }
      // On a slide with animations a click goes on, as in a slide show.
      const animated = Boolean(show.frames[steps[index]?.slide ?? -1]?.anims?.length);
      const box = away || animated ? null : show.boxAt(at.x, at.y, hidden);
      // A drawing smaller than the frame is shown from near; one that fills the frame lets the show go on.
      if (box && box.w < view.w * 0.6 && box.h < view.h * 0.6) {
        away = true;
        goTo({ x: box.x - box.w * 0.15, y: box.y - box.h * 0.15, w: box.w * 1.3, h: box.h * 1.3, angle: view.angle });
        return;
      }
    }
    forward();
  });

  const hint = show.audience ? root.createDiv({ cls: `sketchnote-show-hint`, text: t(`Faites glisser cette fenêtre sur le projecteur puis cliquez dedans pour le plein écran.`) }) : null;
  for (const [id, node] of nodes) {
    if (!show.links?.has(id)) continue;
    node.setAttribute(`data-linked`, ``);
    drawBadge(node, (node as SVGGraphicsElement).getBBox?.(), show.page.w / 90);
  }
  apply(view);
  veilElements(steps[index]?.hidden ?? []);
  showGrown(nodes, steps[index]?.grown ?? {}, view);
  // Closes what a link shows, when something is shown.
  let unlink: (() => void) | null = null;
  const follow = (link: string): void => {
    unlink?.();
    unlink = show.openLink?.(root, link, () => {
      unlink = null;
      root.focus();
    }) ?? null;
  };
  counter();
  animate(steps[index]?.play ?? [], view, 300);
  root.focus();
  if (show.audience) {
    // Nothing more: the speaker drives it.
  } else if (!show.preview) void root.requestFullscreen?.().catch(() => undefined);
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
  function toggleSpeaker(): void {
    if (panel) {
      panel.close();
      panel = null;
      root.focus();
      return;
    }
    root.classList.remove(`has-laser`);
    panel = openPresenter(host, {
      svg,
      page: show.page,
      show: control,
      notes: [...show.frames.map((f) => (f as { notes?: string }).notes ?? ``), ...(show.globalNotes ?? [``, ``])],
      titles: show.frames.map((f) => (f as { title?: string }).title ?? ``),
      background: show.background,
      parent: root,
      saveNote: show.saveNote,
      view: toggleSpeaker,
      closed: close,
    });
  }
  const control: ShowControl = {
    steps,
    state: () => ({ index, away, black: veil.classList.contains(`is-on`) }),
    forward,
    back,
    overview,
    black,
    key,
    laserAt: (point) => {
      const matrix = turnGroup(svg).getScreenCTM?.();
      root.classList.toggle(`has-laser`, point !== null);
      if (!point || !matrix) return;
      const at = new DOMPoint(point[0], point[1]).matrixTransform(matrix);
      laser.style.left = `${at.x}px`;
      laser.style.top = `${at.y}px`;
    },
    close,
  };
  return control;
}
