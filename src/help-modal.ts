// The help window of the drawing: the same document as the Help tab of the settings.
import { App, Modal } from "obsidian";
import { renderHelp } from "./help-view";
import { t } from "./i18n";

export class HelpModal extends Modal {
  constructor(app: App) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass(`sketchnote-help-modal`);
    this.titleEl.setText(t(`Aide de Sketchnote`));
    const el = this.contentEl;
    el.empty();
    renderHelp(el);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
