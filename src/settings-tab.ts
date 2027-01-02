// The settings page of the plugin: the folder that holds the drawing notes. The field suggests the folders of the vault, and a folder that does not exist is created.
import { AbstractInputSuggest, App, Notice, PluginSettingTab, setIcon, Setting, TFolder } from "obsidian";
import type SketchnotePlugin from "./main";
import { t } from "./i18n";
import { AddFontModal } from "./add-font-modal";
import { AddImageModal } from "./add-image-modal";
import { renderDrawButtonList } from "./draw-buttons-list";
import { importImages } from "./image-import";
import { importFonts } from "./font-import";
import { DEFAULT_SETTINGS, normalizeFolder, SketchnoteSettings } from "./settings";
import { Corner, MAX_AUTHOR, MAX_LOGO, MAX_MARK_MARGIN, MIN_LOGO, readCorner } from "./signature";
import { BRUSH_KINDS } from "./brushes";
import { brushName } from "./brush-names";
import { DEFAULT_TOOL_DEFAULTS, ToolDefaults } from "./tool-memory";
import { TEXT_SIZES } from "./style";
import { currentLang } from "./i18n";
import { effectiveToolKeys } from "./tool-keys";
import { renderHelp } from "./help-view";

type Tab = `general` | `marks` | `tools` | `bar` | `help`;

// Suggests the folders of the vault under a text field.
class FolderSuggest extends AbstractInputSuggest<TFolder> {
  private readonly onPick: (path: string) => void;

  // Creates the suggestions for a field, with the function to call when a folder is picked.
  constructor(app: App, input: HTMLInputElement, onPick: (path: string) => void) {
    super(app, input);
    this.onPick = onPick;
  }

  // Returns the folders whose path holds what was typed (all the folders when nothing is typed), in alphabetical order.
  getSuggestions(query: string): TFolder[] {
    const q = query.trim().toLowerCase().replace(/^\/+/, ``);
    return this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && f.path !== `/` && f.path.toLowerCase().includes(q))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  // Draws one suggestion.
  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path);
  }

  // Puts the picked folder in the field and keeps it.
  selectSuggestion(folder: TFolder): void {
    this.setValue(folder.path);
    this.onPick(folder.path);
    this.close();
  }
}

export class SketchnoteSettingTab extends PluginSettingTab {
  private readonly plugin: SketchnotePlugin;
  private tab: Tab = `general`;
  private explanation: HTMLElement | null = null;

  // Creates the settings page for the plugin.
  constructor(app: App, plugin: SketchnotePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  // Keeps a folder as the fonts folder, creates it when it does not exist and reads it.
  private async keepFontsFolder(folder: string): Promise<void> {
    this.plugin.settingsData.fontsFolder = folder;
    await this.plugin.saveData(this.plugin.settingsData);
    if (await this.plugin.drawings.ensureFolder(folder)) new Notice(t(`Dossier créé : {0}`, folder));
    await this.plugin.fonts.refresh(true);
  }

  // Keeps a folder as the folder of the icons of the user and creates it when it does not exist.
  private async keepIconsFolder(folder: string): Promise<void> {
    this.plugin.settingsData.iconsFolder = folder;
    await this.plugin.saveData(this.plugin.settingsData);
    if (await this.plugin.drawings.ensureFolder(folder)) new Notice(t(`Dossier créé : {0}`, folder));
    await this.plugin.icons.refresh();
  }

  // Keeps a folder as the folder of the images and creates it when it does not exist.
  private async keepImagesFolder(folder: string): Promise<void> {
    this.plugin.settingsData.imagesFolder = folder;
    await this.plugin.saveData(this.plugin.settingsData);
    if (await this.plugin.drawings.ensureFolder(folder)) new Notice(t(`Dossier créé : {0}`, folder));
  }

  // Keeps a folder as the folder of the library of drawings and creates it when it does not exist.
  private async keepLibraryFolder(folder: string): Promise<void> {
    this.plugin.settingsData.libraryFolder = folder;
    await this.plugin.saveData(this.plugin.settingsData);
    if (await this.plugin.drawings.ensureFolder(folder)) new Notice(t(`Dossier créé : {0}`, folder));
  }

  // Keeps a folder as the folder of the exports and creates it when it does not exist.
  private async keepExportsFolder(folder: string): Promise<void> {
    this.plugin.settingsData.exportsFolder = folder;
    await this.plugin.saveData(this.plugin.settingsData);
    if (await this.plugin.drawings.ensureFolder(folder)) new Notice(t(`Dossier créé : {0}`, folder));
  }

  // Keeps a folder as the folder of the sketchnotes created from a note and creates it when it does not exist.
  private async keepPagesFolder(folder: string): Promise<void> {
    this.plugin.settingsData.pagesFolder = folder;
    await this.plugin.saveData(this.plugin.settingsData);
    if (await this.plugin.drawings.ensureFolder(folder)) new Notice(t(`Dossier créé : {0}`, folder));
  }

  // The logo, the author and the date written on what is exported or printed: one line for each theme.
  private addMarks(containerEl: HTMLElement): void {
    const now = () => this.plugin.settingsData;
    const save = (patch: Partial<SketchnoteSettings>): void => void this.plugin.changeSettings(patch);
    const corners: [Corner, string][] = [[`top-left`, t(`En haut à gauche`)], [`top-right`, t(`En haut à droite`)], [`bottom-left`, t(`En bas à gauche`)], [`bottom-right`, t(`En bas à droite`)]];
    const corner = (row: Setting, name: string, key: `logoCorner` | `signatureCorner`): void => {
      row.addDropdown((d) => {
        for (const [id, label] of corners) d.addOption(id, label);
        d.setValue(now()[key]).onChange((v) => save({ [key]: readCorner(v, now()[key]) }));
        d.selectEl.setAttribute(`aria-label`, name);
      });
    };
    const logo = new Setting(containerEl).setName(t(`Logo`)).setDesc(t(`Ajouté à l'export et à l'impression seulement.`));
    // The field is made inside the settings, so that it belongs to their window: a field made elsewhere opens nothing.
    const input = containerEl.createEl(`input`, { type: `file`, attr: { accept: `.png,.jpg,.jpeg`, hidden: `true` } });
    input.addEventListener(`change`, () => void this.keepLogo(input.files?.[0]));
    logo.addButton((b) => b.setIcon(`image-plus`).setTooltip(now().logoPath === `` ? t(`Choisir un logo (PNG ou JPG)`) : now().logoPath).onClick(() => {
      input.value = ``;
      input.click();
    }));
    if (now().logoPath !== ``) logo.addExtraButton((b) => b.setIcon(`trash-2`).setTooltip(t(`Retirer le logo`)).onClick(() => void this.plugin.changeSettings({ logoPath: `` }).then(() => this.display())));
    corner(logo, t(`Coin du logo`), `logoCorner`);
    logo.addSlider((s) => {
      s.setLimits(MIN_LOGO, MAX_LOGO, 10).setValue(now().logoSize).setDynamicTooltip().onChange((v) => save({ logoSize: v }));
      s.sliderEl.setAttribute(`aria-label`, t(`Largeur du logo`));
    });
    const author = new Setting(containerEl).setName(t(`Nom et date`)).setDesc(t(`Le nom de l'auteur et le coin où il est écrit avec la date. La date se règle dans les réglages de chaque page.`));
    author.addText((x) => {
      x.setPlaceholder(t(`Nom de l'auteur`)).setValue(now().authorName).onChange((v) => save({ authorName: v.slice(0, MAX_AUTHOR) }));
    });
    corner(author, t(`Coin du nom et de la date`), `signatureCorner`);
    new Setting(containerEl).setName(t(`Marge au bord`)).setDesc(t(`La distance entre le bord de la page et le logo ou le texte.`)).addSlider((s) => s.setLimits(0, MAX_MARK_MARGIN, 2).setValue(now().markMargin).setDynamicTooltip().onChange((v) => save({ markMargin: v })));
  }

  // Keeps a picture of the computer as the logo: it is copied into the folder of the pictures.
  private async keepLogo(file: File | undefined): Promise<void> {
    if (!file) return;
    const report = await importImages(this.app, this.plugin.settingsData.imagesFolder, [file]);
    const path = report.paths[0];
    if (!path) {
      new Notice(t(`Cette image n'a pas pu être lue.`));
      return;
    }
    let ratio = 1;
    try {
      const picture = await createImageBitmap(file);
      ratio = picture.height / Math.max(1, picture.width);
      picture.close();
    } catch {
      // The proportions are unknown: a square holds the picture without distorting it.
    }
    await this.plugin.changeSettings({ logoPath: path, logoRatio: ratio });
    this.display();
  }

  // The settings that a new object starts from, one line for each theme: what is chosen while drawing is kept only until the application is closed, then these come back.
  private addToolDefaults(containerEl: HTMLElement): void {
    const save = (patch: Partial<ToolDefaults>): void => void this.plugin.changeSettings({ toolDefaults: { ...this.plugin.settingsData.toolDefaults, ...patch } });
    const now = (): ToolDefaults => this.plugin.settingsData.toolDefaults;
    // A colour with a button that goes back to no choice (the ink of the page for the line, no fill).
    const colour = (row: Setting, name: string, key: `stroke` | `fill`, reset: string): void => {
      row.addColorPicker((picker) => picker.setValue(now()[key] === `` ? `#000000` : now()[key]).onChange((value) => save({ [key]: value })));
      row.controlEl.lastElementChild?.setAttribute(`aria-label`, name);
      row.addExtraButton((button) =>
        button.setIcon(`rotate-ccw`).setTooltip(reset).onClick(() => {
          save({ [key]: `` });
          this.display();
        }),
      );
    };
    const list = <T extends string | number>(row: Setting, name: string, values: { value: T; label: string }[], current: T, write: (v: T) => void): void => {
      row.addDropdown((d) => {
        for (const o of values) d.addOption(String(o.value), o.label);
        d.setValue(String(current)).onChange((text) => {
          const found = values.find((o) => String(o.value) === text);
          if (found) write(found.value);
        });
        d.selectEl.setAttribute(`aria-label`, name);
      });
    };
    const levels = [0, 3, 5, 10, 15, 20, 30, 40, 50].map((v) => ({ value: v / 10, label: t(`Imperfection {0}`, v) }));
    const line = new Setting(containerEl).setName(t(`Trait`)).setDesc(t(`Couleur (sans choix : l'encre de la page), épaisseur, style et imperfection du trait d'un nouvel objet.`));
    colour(line, t(`Couleur du trait`), `stroke`, t(`Revenir à l'encre de la page`));
    list(line, t(`Épaisseur du trait`), [1, 2, 3, 5, 9, 16, 24].map((v) => ({ value: v, label: `${v} px` })), now().strokeWidth, (v) => save({ strokeWidth: v }));
    list(line, t(`Style du trait`), [{ value: `solid`, label: t(`Trait continu`) }, { value: `dashed`, label: t(`Tirets`) }, { value: `dotted`, label: t(`Pointillés`) }] as { value: ToolDefaults[`lineStyle`]; label: string }[], now().lineStyle, (v) => save({ lineStyle: v }));
    list(line, t(`Imperfection du trait`), levels, now().roughness, (v) => save({ roughness: v }));
    const fill = new Setting(containerEl).setName(t(`Remplissage`)).setDesc(t(`Couleur (sans choix : aucun remplissage) et imperfection du remplissage d'un nouvel objet.`));
    colour(fill, t(`Couleur du remplissage`), `fill`, t(`Revenir à aucun remplissage`));
    list(fill, t(`Imperfection du remplissage`), levels, now().fillRoughness, (v) => save({ fillRoughness: v }));
    const brush = new Setting(containerEl).setName(t(`Pinceau`)).setDesc(t(`Le pinceau du stylo.`));
    list(brush, t(`Pinceau`), BRUSH_KINDS.filter((v) => v !== `highlighter`).map((v) => ({ value: v, label: brushName(v) })), now().brush, (v) => save({ brush: v }));
    const words = new Setting(containerEl).setName(t(`Textes`)).setDesc(t(`Police et taille des nouveaux textes.`));
    list(words, t(`Police des textes`), [{ value: ``, label: t(`Police habituelle`) }, ...this.plugin.fonts.entries().map((f) => ({ value: f.id, label: f.name }))], now().font, (v) => save({ font: v }));
    list(words, t(`Taille des textes`), [{ value: 0, label: t(`Taille habituelle`) }, { value: TEXT_SIZES.small, label: t(`Texte petit`) }, { value: TEXT_SIZES.medium, label: t(`Texte moyen`) }, { value: TEXT_SIZES.large, label: t(`Texte grand`) }, { value: TEXT_SIZES.huge, label: t(`Texte très grand`) }], now().fontSize, (v) => save({ fontSize: v }));
    new Setting(containerEl).setName(t(`Réglages d'origine`)).setDesc(t(`Remet les outils comme à l'installation. Les réglages choisis en dessinant restent jusqu'à la fermeture d'Obsidian, puis ceux de cet onglet reviennent.`)).addExtraButton((b) =>
      b.setIcon(`rotate-ccw`).setTooltip(t(`Revenir aux réglages de départ d'origine`)).onClick(() => {
        save({ ...DEFAULT_TOOL_DEFAULTS });
        this.display();
      }),
    );
  }

  display(): void {
    this.closeExplanation();
    this.containerEl.empty();
    const tabs = this.containerEl.createDiv({ cls: `sketchnote-setting-tabs` });
    const names: [Tab, string][] = [[`general`, t(`Général`)], [`marks`, t(`Logo et auteur`)], [`tools`, t(`Outils`)], [`bar`, t(`Barre d'outils`)], [`help`, t(`Aide`)]];
    for (const [id, name] of names) {
      const tab = tabs.createEl(`button`, { text: name, cls: id === this.tab ? `mod-cta` : `` });
      tab.addEventListener(`click`, () => {
        this.tab = id;
        this.display();
      });
    }
    const body = this.containerEl.createDiv();
    if (this.tab === `general`) this.addGeneral(body);
    else if (this.tab === `marks`) this.addMarks(body);
    else if (this.tab === `tools`) this.addToolDefaults(body);
    else if (this.tab === `bar`) this.addBar(body);
    else renderHelp(body);
    this.foldExplanations(body);
  }

  // The explanations appear in a small window when the pointer is over the question mark that follows the name.
  private foldExplanations(body: HTMLElement): void {
    body.addClass(`sketchnote-setting-body`);
    for (const item of Array.from(body.querySelectorAll<HTMLElement>(`.setting-item`))) {
      const text = item.querySelector<HTMLElement>(`.setting-item-description`);
      const name = item.querySelector<HTMLElement>(`.setting-item-name`);
      if (!text || !name || !text.textContent) continue;
      const ask = name.createSpan({ cls: `sketchnote-setting-help`, attr: { tabindex: `0` } });
      setIcon(ask, `help-circle`);
      this.explain(ask, text.textContent);
      text.remove();
    }
  }

  // The small window of an explanation is put above everything, on the window of the settings: inside a line it would be cut.
  private explain(ask: HTMLElement, text: string): void {
    const show = (): void => {
      this.closeExplanation();
      const doc = ask.ownerDocument;
      const bubble = doc.body.createDiv({ cls: `sketchnote-setting-bubble`, text });
      const at = ask.getBoundingClientRect();
      const width = doc.documentElement.clientWidth;
      const height = doc.documentElement.clientHeight;
      bubble.style.left = `${Math.max(8, Math.min(at.left - 20, width - bubble.offsetWidth - 8))}px`;
      bubble.style.top = `${at.bottom + 6 + bubble.offsetHeight > height ? Math.max(8, at.top - bubble.offsetHeight - 6) : at.bottom + 6}px`;
      this.explanation = bubble;
    };
    ask.addEventListener(`mouseenter`, show);
    ask.addEventListener(`focus`, show);
    ask.addEventListener(`mouseleave`, () => this.closeExplanation());
    ask.addEventListener(`blur`, () => this.closeExplanation());
  }

  private closeExplanation(): void {
    this.explanation?.remove();
    this.explanation = null;
  }

  hide(): void {
    this.closeExplanation();
    this.containerEl.empty();
  }

  // The folders, the display in the notes and the zen mode.
  private addGeneral(containerEl: HTMLElement): void {
    const fontsSetting = new Setting(containerEl)
      .setName(t(`Dossier des polices`))
      .setDesc(t(`Dossier du coffre où sont rangées les polices ajoutées (fichiers .ttf et .otf). Une police déposée dans ce dossier apparaît dans la liste de l'outil Texte. Le bouton + ouvre la fenêtre qui explique où trouver des polices libres et les importe.`));
    fontsSetting
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.fontsFolder).setValue(this.plugin.settingsData.fontsFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder !== null) void this.keepFontsFolder(folder);
        });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          text.inputEl.removeClass(`mod-error`);
          void this.keepFontsFolder(path);
        });
      })
      .addButton((button) =>
        button
          .setIcon(`plus`)
          .setTooltip(t(`Ajouter une police`))
          .onClick(() => {
            const folder = (): string => this.plugin.settingsData.fontsFolder;
            new AddFontModal(this.app, { folder, importFiles: async (files) => {
              const report = await importFonts(this.app, folder(), files);
              await this.plugin.fonts.refresh(true);
              return report;
            } }, () => undefined).open();
          }),
      );

    new Setting(containerEl)
      .setName(t(`Dossier du tampon`))
      .setDesc(t(`Un fichier SVG par motif : ajoutez-en, remplacez-les ou effacez-les. Le motif prend la couleur choisie au moment de le poser.`))
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.stampsFolder).setValue(this.plugin.settingsData.stampsFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder === null) return;
          this.plugin.settingsData.stampsFolder = folder;
          void this.plugin.saveData(this.plugin.settingsData).then(() => this.plugin.stamps.start());
        });
      })
      .addButton((button) => button.setIcon(`rotate-ccw`).setTooltip(t(`Remettre les motifs d'origine`)).onClick(() => void this.plugin.stamps.restore().then(() => new Notice(t(`Les motifs d'origine sont dans le dossier.`)))));

    new Setting(containerEl)
      .setName(t(`Dossier des pictos`))
      .setDesc(t(`Dossier du coffre de vos pictos au format SVG. Un sous-dossier est un paquet. Seules les formes sont lues, en une seule couleur. Le dossier est créé s'il n'existe pas.`))
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.iconsFolder).setValue(this.plugin.settingsData.iconsFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder !== null) void this.keepIconsFolder(folder);
        });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          text.inputEl.removeClass(`mod-error`);
          void this.keepIconsFolder(path);
        });
      });

    const imagesSetting = new Setting(containerEl)
      .setName(t(`Dossier des images`))
      .setDesc(t(`Dossier du coffre où sont rangées les images ajoutées à un dessin : celles que vous importez, que vous glissez sur un dessin ou que vous collez. Le dessin ne garde que le chemin de l'image : si vous la déplacez ou la supprimez, le dessin la signale introuvable. Le bouton + ouvre la fenêtre qui explique où trouver des images libres et les importe. Le dossier est créé s'il n'existe pas.`));
    imagesSetting
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.imagesFolder).setValue(this.plugin.settingsData.imagesFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder !== null) void this.keepImagesFolder(folder);
        });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          text.inputEl.removeClass(`mod-error`);
          void this.keepImagesFolder(path);
        });
      })
      .addButton((button) =>
        button
          .setIcon(`plus`)
          .setTooltip(t(`Ajouter une image`))
          .onClick(() => {
            const folder = (): string => this.plugin.settingsData.imagesFolder;
            new AddImageModal(this.app, { folder, importFiles: (files) => importImages(this.app, folder(), files) }, () => undefined).open();
          }),
      );

    new Setting(containerEl)
      .setName(t(`Dossier de la bibliothèque de dessins`))
      .setDesc(t(`Dossier du coffre où sont enregistrés les dessins que vous mettez dans la bibliothèque (une sélection de la page, avec le bouton Enregistrer dans la bibliothèque) et où le bouton Dessins va les chercher pour les remettre sur la page. Chaque dessin est une note .sketchdraw que vous pouvez renommer, déplacer ou supprimer dans Obsidian. Le dossier est créé s'il n'existe pas.`))
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.libraryFolder).setValue(this.plugin.settingsData.libraryFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder !== null) void this.keepLibraryFolder(folder);
        });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          text.inputEl.removeClass(`mod-error`);
          void this.keepLibraryFolder(path);
        });
      });

    new Setting(containerEl)
      .setName(t(`Dossier des exports`))
      .setDesc(t(`Dossier du coffre où sont enregistrés les exports (PNG, SVG et PDF) faits avec le bouton Exporter de la barre du bas d'une page ou d'un dessin. Le dossier est créé s'il n'existe pas.`))
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.exportsFolder).setValue(this.plugin.settingsData.exportsFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder !== null) void this.keepExportsFolder(folder);
        });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          text.inputEl.removeClass(`mod-error`);
          void this.keepExportsFolder(path);
        });
      });

    new Setting(containerEl)
      .setName(t(`Dossier des sketchnotes créés depuis une note`))
      .setDesc(t(`Dossier du coffre où la commande Créer un sketchnote dans la note (et le bouton Sketchnote de Bigorneau) range les nouvelles pages. Le dossier est créé s'il n'existe pas.`))
      .addText((text) => {
        text.setPlaceholder(DEFAULT_SETTINGS.pagesFolder).setValue(this.plugin.settingsData.pagesFolder);
        text.inputEl.addEventListener(`change`, () => {
          const folder = normalizeFolder(text.getValue());
          text.inputEl.toggleClass(`mod-error`, folder === null);
          if (folder !== null) void this.keepPagesFolder(folder);
        });
        new FolderSuggest(this.app, text.inputEl, (path) => {
          text.inputEl.removeClass(`mod-error`);
          void this.keepPagesFolder(path);
        });
      });
    new Setting(containerEl)
      .setName(t(`Image à côté de chaque page`))
      .setDesc(t(`À chaque enregistrement, écrit une image de la page (nom de la page suivi de .svg) dans le même dossier. L'export PDF de Bigorneau imprime cette image, et elle s'affiche aussi dans un coffre synchronisé. Désactivée, l'image n'est plus mise à jour.`))
      .addToggle((toggle) => toggle.setValue(this.plugin.settingsData.writeBesideImage).onChange((value) => void this.plugin.changeSettings({ writeBesideImage: value })));
    new Setting(containerEl)
      .setName(t(`Afficher les sketchnotes dans les notes`))
      .setDesc(t(`Remplace le lien d'un sketchnote écrit seul sur sa ligne (![[page.sketchnote|Nom]]) par son dessin, dans l'aperçu en direct et en lecture. Un double clic ouvre la page à droite de la note. Les coins de droite changent la largeur, qui s'écrit dans le lien (![[page.sketchnote|Nom|400]]). Il faut que l'image à côté de la page soit activée.`))
      .addToggle((toggle) => toggle.setValue(this.plugin.settingsData.showInNote).onChange((value) => void this.plugin.changeSettings({ showInNote: value })));
    new Setting(containerEl)
      .setName(t(`Réglages de la page à la création`))
      .setDesc(t(`Ouvre la fenêtre des réglages de la page (format, orientation, fond, structure) dès qu'un nouveau sketchnote est créé.`))
      .addToggle((toggle) => toggle.setValue(this.plugin.settingsData.pageSettingsOnCreate).onChange((value) => void this.plugin.changeSettings({ pageSettingsOnCreate: value })));

    new Setting(containerEl)
      .setName(t(`Plein écran en mode zen`))
      .setDesc(t(`La fenêtre passe aussi en plein écran. Le mode zen se lance avec le bouton Mode zen de la page ou avec la commande du même nom de la palette de commandes (donnez-lui un raccourci dans les réglages d'Obsidian).`))
      .addToggle((toggle) => toggle.setValue(this.plugin.settingsData.zenFullscreen).onChange((value) => void this.plugin.changeSettings({ zenFullscreen: value })));

  }

  // The buttons on the right of the drawing.
  private addBar(containerEl: HTMLElement): void {
    new Setting(containerEl).setName(t(`Boutons à droite du dessin`)).setDesc(t(`Cochez les boutons à afficher, glissez la poignée d'une ligne pour changer l'ordre, ajoutez des séparations entre les groupes et tapez une lettre dans le champ d'un outil pour changer sa touche au clavier (le raccourci des autres fonctions se choisit dans les réglages d'Obsidian, Raccourcis clavier, en cherchant Dessinateur). Le même réglage est dans la fenêtre du premier bouton de la colonne.`));
    renderDrawButtonList(containerEl, {
      app: this.app,
      order: () => this.plugin.settingsData.drawButtonsOrder,
      hidden: () => this.plugin.settingsData.drawButtonsHidden,
      save: (order, hidden) => this.plugin.changeSettings({ drawButtonsOrder: order, drawButtonsHidden: hidden }),
      keys: () => effectiveToolKeys(this.plugin.settingsData.toolKeys, currentLang()),
      saveKeys: (keys) => this.plugin.changeSettings({ toolKeys: keys }),
    });
  }
}
