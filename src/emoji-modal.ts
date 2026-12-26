// The window to add emojis: a field where the emoji panel of the computer is used (Windows key and dot), and a button that puts them on the drawing as pictures.
import { App, Modal } from "obsidian";
import { t } from "./i18n";
import { emojiClusters } from "./emoji";

export class EmojiModal extends Modal {
  private submitted = false;

  // The function is called with the emojis (a text that holds nothing else) when the button is used.
  constructor(app: App, private onEmoji: (text: string) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t(`Émojis`));
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl(`p`, { text: t(`Cliquez dans le champ, puis ouvrez le panneau des émojis de votre ordinateur : touche Windows et point (Mac : Ctrl + Cmd + espace). Choisissez un ou plusieurs émojis, puis cliquez sur Insérer.`) });
    const input = contentEl.createEl(`input`, { cls: `sketchnote-emoji-input`, type: `text` });
    input.maxLength = 60;
    input.setAttribute(`aria-label`, t(`Émojis`));
    const message = contentEl.createEl(`p`, { cls: `sketchnote-emoji-message` });
    const row = contentEl.createDiv({ cls: `modal-button-container` });
    const insert = row.createEl(`button`, { cls: `mod-cta`, text: t(`Insérer`) });
    const cancel = row.createEl(`button`, { text: t(`Annuler`) });
    const done = (): void => {
      if (this.submitted) return;
      const found = emojiClusters(input.value);
      if (found === null) {
        message.setText(t(`Le champ doit contenir uniquement des émojis (12 au plus).`));
        return;
      }
      this.submitted = true;
      const text = input.value;
      this.close();
      // Used after the key press is over, so that the same press does not reach the button that opened this window.
      window.setTimeout(() => this.onEmoji(text), 0);
    };
    insert.addEventListener(`click`, done);
    cancel.addEventListener(`click`, () => this.close());
    input.addEventListener(`keydown`, (e) => {
      if (e.key !== `Enter` || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      done();
    });
    window.setTimeout(() => input.focus(), 30);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
