// A small window that asks a name: a title, a text field that starts with a proposed name, and a button that keeps it (Enter does the same). The name is checked by the caller.
import { App, Modal } from "obsidian";
import { t } from "./i18n";

export class NameModal extends Modal {
  // True once the name was given: a second press cannot give it again.
  private submitted = false;

  // The optional last function is called when the window is closed, whether a name was given or not.
  constructor(app: App, private title: string, private label: string, private proposed: string, private onName: (name: string) => void, private onClosed?: () => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.title);
    const { contentEl } = this;
    contentEl.empty();
    const input = contentEl.createEl(`input`, { cls: `sketchnote-library-name`, type: `text` });
    input.value = this.proposed;
    input.maxLength = 80;
    input.setAttribute(`aria-label`, this.label);
    const row = contentEl.createDiv({ cls: `modal-button-container` });
    const save = row.createEl(`button`, { cls: `mod-cta`, text: t(`Enregistrer`) });
    const cancel = row.createEl(`button`, { text: t(`Annuler`) });
    const done = (): void => {
      if (this.submitted) return;
      this.submitted = true;
      const name = input.value;
      this.close();
      // The name is used after the key press is over (see the key handler below).
      window.setTimeout(() => this.onName(name), 0);
    };
    save.addEventListener(`click`, done);
    cancel.addEventListener(`click`, () => this.close());
    input.addEventListener(`keydown`, (e) => {
      if (e.key !== `Enter`) return;
      // The key press ends here. When the window closes, the focus goes back to the button that opened it (the button of the panel of Bigorneau), and the same press would click
      // that button again: the window opened a second time, and a second sketchnote was made for each press.
      e.preventDefault();
      e.stopPropagation();
      done();
    });
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 30);
  }

  onClose(): void {
    this.contentEl.empty();
    this.onClosed?.();
  }
}
