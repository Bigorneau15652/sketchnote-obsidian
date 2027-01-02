// Draws the help as a published document: a cover, a table of contents with one line for each subject, then the chapters with their figures.
import { setIcon } from "obsidian";
import { helpChapters, HelpSection } from "./help-doc";
import { HELP_FIGURES } from "./help-figures";
import { currentLang, t } from "./i18n";

// The colour of each chapter.
const COLOURS = [`#2b6cb0`, `#c05621`, `#2f855a`, `#b7791f`, `#6b46c1`];

export function renderHelp(parent: HTMLElement): void {
  const paper = parent.createDiv({ cls: `sketchnote-help` });
  const cover = paper.createDiv({ cls: `sketchnote-help-cover` });
  cover.createDiv({ cls: `sketchnote-help-brand`, text: `Sketchnote` });
  cover.createDiv({ cls: `sketchnote-help-subtitle`, text: t(`Guide d'utilisation`) });
  cover.createDiv({ cls: `sketchnote-help-motto`, text: t(`Dessiner, annoter, présenter`) });
  const contents = paper.createDiv({ cls: `sketchnote-help-contents` });
  contents.createDiv({ cls: `sketchnote-help-contents-title`, text: t(`Table des matières`) });
  const body = paper.createDiv();
  const line = (text: string, cls: string, target: HTMLElement, colour: string): void => {
    const row = contents.createEl(`button`, { cls, text });
    row.style.setProperty(`--chapter`, colour);
    row.addEventListener(`click`, () => target.scrollIntoView({ block: `start`, behavior: `smooth` }));
  };
  let figures = 0;
  helpChapters().forEach((chapter, c) => {
    const colour = COLOURS[c % COLOURS.length];
    const box = body.createDiv({ cls: `sketchnote-help-chapter` });
    box.style.setProperty(`--chapter`, colour);
    const heading = box.createEl(`h2`, { text: `${c + 1}. ${chapter.title}` });
    line(`${c + 1}. ${chapter.title}`, `sketchnote-help-toc-chapter`, heading, colour);
    chapter.sections.forEach((section, s) => {
      const number = `${c + 1}.${s + 1}`;
      const head = drawSection(box, section, number);
      line(`${number}  ${section.title}`, `sketchnote-help-toc-line`, head, colour);
      if (section.figure) figures = drawFigure(box, section.figure, figures);
    });
  });
}

function drawSection(box: HTMLElement, section: HelpSection, number: string): HTMLElement {
  const head = box.createEl(`h3`, { cls: `sketchnote-help-section` });
  head.createSpan({ cls: `sketchnote-help-number`, text: number });
  if (section.icon) setIcon(head.createSpan({ cls: `sketchnote-help-icon` }), section.icon);
  head.createSpan({ text: section.title });
  for (const paragraph of section.paragraphs) box.createEl(`p`, { text: paragraph });
  if (section.steps) {
    const list = box.createEl(`ol`, { cls: `sketchnote-help-steps` });
    for (const step of section.steps) list.createEl(`li`, { text: step });
  }
  if (section.rows) {
    const table = box.createDiv({ cls: `sketchnote-help-table` });
    for (const [what, does] of section.rows) {
      table.createSpan({ cls: `sketchnote-help-key`, text: what });
      table.createSpan({ text: does });
    }
  }
  if (section.tip) {
    const tip = box.createDiv({ cls: `sketchnote-help-tip` });
    tip.createEl(`strong`, { text: t(`Conseil`) });
    tip.createSpan({ text: ` ${section.tip}` });
  }
  return head;
}

function drawFigure(box: HTMLElement, figure: { id: string; caption: string }, count: number): number {
  const picture = HELP_FIGURES[figure.id];
  if (!picture) return count;
  const holder = box.createDiv({ cls: `sketchnote-help-figure` });
  holder.createEl(`img`, { attr: { src: picture[currentLang()], alt: figure.caption } });
  holder.createDiv({ cls: `sketchnote-help-caption`, text: `${t(`Figure {0}`, count + 1)}. ${figure.caption}` });
  return count + 1;
}
