// The window that gives a link to an object: a file of the vault (with its chapter) or an address, and a button to remove it.
import { App, Modal, Setting, TFile } from "obsidian";
import { t } from "./i18n";
import { chaptersOf } from "./link-view";
import { parseLink } from "./links";

export class LinkModal extends Modal {
  constructor(app: App, private value: string, private source: string, private keep: (link: string) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t(`Lien`));
    const el = this.contentEl;
    el.empty();
    const list = el.createEl(`datalist`, { attr: { id: `sketchnote-link-files` } });
    for (const file of this.app.vault.getFiles()) list.createEl(`option`, { value: file.extension === `md` ? file.path.slice(0, -3) : file.path });
    const parsed = parseLink(this.value);
    let target = parsed?.kind === `url` ? parsed.url : parsed?.path ?? ``;
    let chapter = parsed?.kind === `file` ? parsed.heading ?? (parsed.page ? String(parsed.page) : ``) : ``;
    const full = (): string => (chapter.trim() === `` || /^https:/i.test(target.trim()) ? target.trim() : `${target.trim()}|${chapter.trim()}`);
    const chapters = el.createEl(`datalist`, { attr: { id: `sketchnote-link-chapters` } });
    const info = createDiv({ cls: `sketchnote-link-info` });
    const readChapters = (): void => {
      chapters.empty();
      const link = parseLink(target);
      const file = link?.kind === `file` ? this.app.metadataCache.getFirstLinkpathDest(link.path, this.source) : null;
      if (file instanceof TFile) {
        void chaptersOf(this.app, file).then((found) => {
          chapters.empty();
          for (const name of found) chapters.createEl(`option`, { value: name });
        }, () => undefined);
      }
    };
    new Setting(el).setName(t(`Fichier ou adresse`)).addText((x) => {
      x.setValue(target).setPlaceholder(`https://`).onChange((v) => {
        target = v;
        info.setText(``);
        readChapters();
      });
      x.inputEl.setAttribute(`list`, `sketchnote-link-files`);
    });
    new Setting(el).setName(t(`Chapitre ou page`)).addText((x) => {
      x.setValue(chapter).onChange((v) => {
        chapter = v;
      });
      x.inputEl.setAttribute(`list`, `sketchnote-link-chapters`);
    });
    el.appendChild(info);
    const actions = new Setting(el);
    if (this.value !== ``) {
      actions.addExtraButton((b) => b.setIcon(`unlink`).setTooltip(t(`Retirer le lien`)).onClick(() => {
        this.keep(``);
        this.close();
      }));
    }
    actions.addButton((b) => b.setIcon(`check`).setTooltip(t(`Valider`)).setCta().onClick(() => {
      if (!parseLink(full())) {
        info.setText(t(`Lien refusé : un fichier du coffre ou une adresse commençant par https.`));
        return;
      }
      this.keep(full());
      this.close();
    }));
    readChapters();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
