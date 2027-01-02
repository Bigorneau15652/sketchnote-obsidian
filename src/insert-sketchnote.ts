// The window where an existing sketchnote is searched by its name, to be put in a note.
import { App, FuzzySuggestModal, TFile } from "obsidian";
import { t } from "./i18n";

export class SketchnotePicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private readonly onPick: (file: TFile) => void) {
    super(app);
    this.setPlaceholder(t(`Nom du sketchnote à insérer`));
  }

  getItems(): TFile[] {
    return this.app.vault.getFiles().filter((f) => f.extension === `sketchnote`).sort((a, b) => b.stat.mtime - a.stat.mtime);
  }

  getItemText(file: TFile): string {
    return file.path.replace(/\.sketchnote$/i, ``);
  }

  onChooseItem(file: TFile): void {
    this.onPick(file);
  }
}
