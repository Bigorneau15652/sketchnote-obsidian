// The window of the background of a page: the colour and the kind of the paper, then a wallpaper or one picture of the user. Every change shows at once on the page.
import { App, Modal, Notice, Setting } from "obsidian";
import { addColorSwatch } from "./color-modal";
import { PageSettings, Pattern } from "./file-format";
import { t } from "./i18n";
import { ImageModal } from "./image-modal";
import { imageUrl } from "./image-registry";
import { MAX_TRANSPARENCY, newPagePicture, PagePicture, PICTURE_SCALE, PictureKind } from "./page-picture";
import { changeBackground, changeStyle } from "./page-settings";

export interface BackgroundHost {
  page(): PageSettings;
  apply(page: PageSettings): void;
  imagesFolder(): string;
}

export class BackgroundModal extends Modal {
  // The kind asked while no picture is chosen yet.
  private wanted: PictureKind | null = null;

  constructor(app: App, private host: BackgroundHost) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t(`Fond`));
    this.build();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private apply(page: PageSettings): void {
    this.host.apply(page);
    this.build();
  }

  private setPicture(picture: PagePicture | null): void {
    const page: PageSettings = { ...this.host.page() };
    if (picture) page.picture = picture;
    else delete page.picture;
    this.apply(page);
  }

  // Asks for a picture of the vault (or of the computer) and reads its size before it is put behind the drawing.
  private choose(kind: PictureKind): void {
    new ImageModal(this.app, () => this.host.imagesFolder(), (path) => {
      const url = imageUrl(path);
      const probe = this.contentEl.ownerDocument.createElement(`img`);
      probe.addEventListener(`load`, () => {
        const before = this.host.page().picture;
        const made = newPagePicture(kind, path, probe.naturalWidth || 200, probe.naturalHeight || 200);
        this.setPicture(before && before.kind === kind ? { ...made, transparency: before.transparency, fit: before.fit } : made);
      });
      probe.addEventListener(`error`, () => new Notice(t(`Cette image ne peut pas être lue.`)));
      if (url === null) new Notice(t(`Cette image ne peut pas être lue.`));
      else probe.src = url;
    }).open();
  }

  private menu(name: string, items: [string, string][], current: string, pick: (value: string) => void): void {
    new Setting(this.contentEl).setName(name).addDropdown((d) => {
      for (const [value, label] of items) d.addOption(value, label);
      d.setValue(current).onChange(pick);
    });
  }

  // A slider whose value is applied when it is released, so that one move is one step of the undo.
  private slider(name: string, min: number, max: number, value: number, pick: (value: number) => void): void {
    const row = new Setting(this.contentEl).setName(`${name} : ${value} %`);
    const input = row.controlEl.createEl(`input`, { type: `range`, attr: { min: String(min), max: String(max), step: `1`, "aria-label": name } });
    input.value = String(value);
    input.addEventListener(`change`, () => pick(Number(input.value)));
  }

  private build(): void {
    this.contentEl.empty();
    const page = this.host.page();
    const colour = new Setting(this.contentEl).setName(t(`Couleur du fond`));
    addColorSwatch(colour.controlEl, this.app, page.background, t(`Couleur du fond`), (v) => this.apply(changeBackground(this.host.page(), v)));
    const papers: [Pattern, string][] = [[`blank`, t(`Blanc`)], [`lines`, t(`Lignes`)], [`grid`, t(`Quadrillage`)], [`dots`, t(`Points`)], [`craft`, t(`Papier craft`)], [`chalkboard`, t(`Tableau noir`)]];
    this.menu(t(`Papier`), papers, page.pattern, (v) => this.apply(changeStyle(this.host.page(), v as Pattern)));

    const picture = page.picture;
    const kind = picture?.kind ?? this.wanted;
    this.menu(t(`Image de fond`), [[``, t(`Aucune`)], [`wallpaper`, t(`Papier peint (motif répété)`)], [`image`, t(`Une seule image`)]], kind ?? ``, (v) => {
      this.wanted = v === `wallpaper` || v === `image` ? v : null;
      if (this.wanted === null) this.setPicture(null);
      else if (picture) this.setPicture({ ...picture, kind: this.wanted });
      else {
        this.build();
        this.choose(this.wanted);
      }
    });
    if (kind === null) return;
    new Setting(this.contentEl)
      .setName(picture ? picture.path.slice(picture.path.lastIndexOf(`/`) + 1) : t(`Aucune image choisie`))
      .addButton((b) => b.setButtonText(t(`Choisir une image`)).onClick(() => this.choose(kind)));
    if (!picture) return;
    this.slider(t(`Transparence`), 0, MAX_TRANSPARENCY, picture.transparency, (v) => this.setPicture({ ...picture, transparency: v }));
    if (picture.kind === `wallpaper`) this.slider(t(`Taille du motif`), PICTURE_SCALE.min, PICTURE_SCALE.max, picture.scale, (v) => this.setPicture({ ...picture, scale: v }));
    else if (page.unlimited !== true) this.menu(t(`Cadrage`), [[`cover`, t(`Remplir la feuille`)], [`contain`, t(`Image entière`)]], picture.fit, (v) => this.setPicture({ ...picture, fit: v === `contain` ? `contain` : `cover` }));
  }
}
