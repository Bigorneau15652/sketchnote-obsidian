// Entry point of the plugin: registers the views of a sketchnote and of a drawing, the commands, the settings and the follow-up of the drawing notes.
import { SketchnotePicker } from "./insert-sketchnote";
import { StampStore } from "./stamp-store";
import { MarkdownView, Notice, Platform, Plugin, TFile, WorkspaceLeaf, normalizePath } from "obsidian";
import { CanvasView } from "./canvas-view";
import { drawFunctions } from "./draw-functions";
import { commandHotkeyText, functionCommandId } from "./hotkeys";
import { DrawingStore } from "./drawings";
import { addEmptyStateAction } from "./empty-state";
import { registerIcons } from "./custom-icons";
import { firstFreePath } from "./free-path";
import { FontStore } from "./font-store";
import { ExportServiceImpl } from "./export-service";
import { ZenMode } from "./zen";
import { IconStore } from "./icon-store";
import { isImageName } from "./image-files";
import { cleanPageName, embedLineIndex, embedMarkup, isBesideImagePath, placeEmbed } from "./beside-image";
import { NameModal } from "./name-modal";
import { noteEmbedExtension, readingEmbedProcessor, refreshNoteEmbeds } from "./note-embed";
import { setImageResolver } from "./image-registry";
import { createEmptyDoc, serializeSketchnote } from "./file-format";
import { defaultLayout } from "./layout";
import { setLanguage, t } from "./i18n";
import { PluginApi } from "./plugin-api";
import { DEFAULT_SETTINGS, readSettings, SketchnoteSettings } from "./settings";
import { SketchnoteSettingTab } from "./settings-tab";
import { SketchnoteView, VIEW_TYPE } from "./view";

export default class SketchnotePlugin extends Plugin {
  settingsData: SketchnoteSettings = { ...DEFAULT_SETTINGS };
  drawings!: DrawingStore;
  fonts!: FontStore;
  icons!: IconStore;
  stamps!: StampStore;
  private readonly origins = new Map<string, WorkspaceLeaf>();
  // The window that asks the name of a sketchnote created in a note is open, and the moment when a name was last given: a second request right after is ignored.
  private nameWindowOpen = false;
  private lastNameAt = 0;
  private zen!: ZenMode;

  private readonly settingsListeners = new Set<() => void>();

  // Registers a function to call when the settings change. Returns the function that removes it.
  listenSettings(listener: () => void): () => void {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  // Changes some settings (each one checked again as when the file is read), saves them and tells the open drawings.
  async changeSettings(patch: Partial<SketchnoteSettings>): Promise<void> {
    this.settingsData = readSettings({ ...this.settingsData, ...patch });
    await this.saveData(this.settingsData);
    for (const listener of this.settingsListeners) {
      try {
        listener();
      } catch {
        // A drawing that cannot draw its buttons again does not stop the others.
      }
    }
  }

  // Starts the plugin: settings, language, views, file extensions, commands, settings page and vault events.
  async onload(): Promise<void> {
    this.settingsData = readSettings(await this.loadData());
    setLanguage(`auto`);
    registerIcons();
    this.drawings = new DrawingStore(this.app);
    this.fonts = new FontStore(this.app, () => this.settingsData.fontsFolder);
    this.icons = new IconStore(this.app, () => this.settingsData.iconsFolder);
    this.icons.start();
    this.stamps = new StampStore(this.app, () => this.settingsData.stampsFolder);
    this.app.workspace.onLayoutReady(() => void this.stamps.start());
    const motifsChanged = (path: string): void => void (this.stamps.holds(path) && this.stamps.refresh());
    this.registerEvent(this.app.vault.on(`create`, (file) => motifsChanged(file.path)));
    this.registerEvent(this.app.vault.on(`modify`, (file) => motifsChanged(file.path)));
    this.registerEvent(this.app.vault.on(`delete`, (file) => motifsChanged(file.path)));
    this.registerEvent(this.app.vault.on(`rename`, (file, oldPath) => {
      motifsChanged(file.path);
      motifsChanged(oldPath);
    }));
    this.zen = new ZenMode({ app: this.app, origins: this.origins, settings: () => this.settingsData, changeSettings: (patch) => this.changeSettings(patch), registerEvent: (ref) => this.registerEvent(ref) });
    // The pictures of the drawings are found in the vault by their path.
    setImageResolver((path) => {
      const file = this.app.vault.getAbstractFileByPath(normalizePath(path));
      return file instanceof TFile ? this.app.vault.getResourcePath(file) : null;
    });
    const exportServices = new ExportServiceImpl(this.app, () => this.settingsData.exportsFolder, this.fonts);
    const api: PluginApi = { drawings: this.drawings, fonts: this.fonts, icons: this.icons, stamps: this.stamps, exports: exportServices, zen: this.zen, settings: () => this.settingsData, updateSettings: (patch) => this.changeSettings(patch), onSettings: (listener) => this.listenSettings(listener), origins: this.origins };
    this.registerView(VIEW_TYPE, (leaf) => new SketchnoteView(leaf, api));
    this.registerExtensions([`sketchnote`], VIEW_TYPE);
    this.addCommand({ id: `toggle-zen`, name: t(`Mode zen`), callback: () => void this.zen.toggle() });
    this.addCommand({ id: `create-sketchnote`, name: t(`Créer un sketchnote`), callback: () => void this.createSketchnote() });
    // Used by the button Sketchnote of Bigorneau (the command id is part of the interface between the two plugins): asks a name, creates the page, writes its link in the note and opens it beside.
    this.addCommand({ id: `create-and-embed`, name: t(`Créer un sketchnote dans la note`), callback: () => this.createInNote() });
    this.addCommand({ id: `insert-sketchnote`, name: t(`Insérer un sketchnote existant dans la note`), callback: () => this.insertExisting() });
    this.registerEvent(this.app.workspace.on(`editor-menu`, (menu) => {
      menu.addItem((item) => item.setTitle(t(`Créer un sketchnote dans la note`)).setIcon(`pencil`).onClick(() => this.createInNote()));
      menu.addItem((item) => item.setTitle(t(`Insérer un sketchnote existant dans la note`)).setIcon(`image-plus`).onClick(() => this.insertExisting()));
    }));
    this.addCommand({
      id: `duplicate-selection`,
      name: t(`Dupliquer la sélection`),
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(SketchnoteView);
        if (!(view instanceof CanvasView)) return false;
        if (!checking) void view.duplicateSelection();
        return true;
      },
    });
    // Every button of the drawer is a command of the palette (Ctrl or Cmd with P): Obsidian can give each a hotkey. No hotkey is set by the plugin.
    for (const fn of drawFunctions()) {
      this.addCommand({
        id: functionCommandId(fn.id).replace(`sketchnote:`, ``),
        name: `${t(`Dessinateur`)} : ${fn.name()}`,
        checkCallback: (checking) => {
          const view = this.app.workspace.getActiveViewOfType(SketchnoteView);
          if (!(view instanceof CanvasView)) return false;
          if (checking) return view.canRunFunction();
          return view.runFunction(fn.id);
        },
      });
    }
    // The tool that Escape left comes back with a command of the palette (give it a hotkey in the settings of Obsidian).
    this.addCommand({
      id: `draw-last-tool`,
      name: `${t(`Dessinateur`)} : ${t(`Dernier outil`)}`,
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(SketchnoteView);
        if (!(view instanceof CanvasView)) return false;
        if (checking) return view.canRunLastTool();
        return view.runLastTool();
      },
    });
    this.addGroupCommand(`group-selection`, t(`Grouper la sélection`), (view) => view.groupSelection());
    this.addGroupCommand(`lock-selection`, t(`Verrouiller ou déverrouiller la sélection`), (view) => view.toggleLock());
    this.addGroupCommand(`ungroup-selection`, t(`Dégrouper la sélection`), (view) => view.ungroupSelection());
    this.addRibbonIcon(`pencil`, t(`Créer un sketchnote`), () => void this.createSketchnote());
    // The page of a new tab shows the action New sketchnote beside the ones of Obsidian.
    const addActions = (): void => this.addEmptyStateActions();
    this.registerEvent(this.app.workspace.on(`layout-change`, addActions));
    this.registerEvent(this.app.workspace.on(`active-leaf-change`, addActions));
    this.app.workspace.onLayoutReady(addActions);
    this.addSettingTab(new SketchnoteSettingTab(this.app, this));
    // The link of a sketchnote alone on its line is shown as its picture in the live preview and in the reading view; a click opens the page.
    const embedHost = { app: this.app, openPage: (file: TFile) => this.openPageBesideNote(file), isEnabled: () => this.settingsData.showInNote };
    this.registerEditorExtension(noteEmbedExtension(embedHost));
    this.registerMarkdownPostProcessor((el, ctx) => readingEmbedProcessor(embedHost)(el, ctx.sourcePath));
    // The pictures of the open notes are drawn again, a moment after a picture of a page is written, and when the setting changes.
    let embedTimer: number | null = null;
    const embedImageChanged = (path: string): void => {
      if (!isBesideImagePath(path)) return;
      if (embedTimer !== null) window.clearTimeout(embedTimer);
      embedTimer = window.setTimeout(() => refreshNoteEmbeds(this.app), 300);
    };
    this.registerEvent(this.app.vault.on(`create`, (file) => embedImageChanged(file.path)));
    this.registerEvent(this.app.vault.on(`modify`, (file) => embedImageChanged(file.path)));
    this.registerEvent(this.app.vault.on(`delete`, (file) => embedImageChanged(file.path)));
    this.listenSettings(() => refreshNoteEmbeds(this.app));
    this.registerEvent(this.app.vault.on(`modify`, (file) => this.drawings.handleModify(file)));
    // The fonts folder is read again when a font file is added, changed, renamed or deleted in it.
    const fontsChanged = (path: string): void => {
      if (this.fonts.isFontPath(path)) void this.fonts.refresh();
    };
    this.registerEvent(this.app.vault.on(`create`, (file) => fontsChanged(file.path)));
    this.registerEvent(this.app.vault.on(`modify`, (file) => fontsChanged(file.path)));
    this.registerEvent(this.app.vault.on(`delete`, (file) => fontsChanged(file.path)));
    this.registerEvent(this.app.vault.on(`rename`, (file, oldPath) => {
      fontsChanged(file.path);
      fontsChanged(oldPath);
    }));
    this.app.workspace.onLayoutReady(() => void this.fonts.start());
    this.registerEvent(this.app.vault.on(`rename`, (file, oldPath) => void this.drawings.handleRename(file, oldPath)));
    // The open drawings and pages are drawn again (a moment after the last change) when a picture is added, moved or deleted.
    let imageTimer: number | null = null;
    const imagesChanged = (path: string): void => {
      // The picture written beside a page is not an image of a drawing: writing it must not draw the open pages again.
      if (!isImageName(path) || isBesideImagePath(path)) return;
      if (imageTimer !== null) window.clearTimeout(imageTimer);
      imageTimer = window.setTimeout(() => {
        for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) if (leaf.view instanceof CanvasView) leaf.view.refreshImages();
      }, 300);
    };
    this.registerEvent(this.app.vault.on(`create`, (file) => imagesChanged(file.path)));
    this.registerEvent(this.app.vault.on(`delete`, (file) => imagesChanged(file.path)));
    this.registerEvent(this.app.vault.on(`rename`, (file, oldPath) => {
      imagesChanged(file.path);
      imagesChanged(oldPath);
    }));
    this.registerEvent(this.app.vault.on(`delete`, (file) => this.drawings.handleDelete(file)));
  }

  // Stops the plugin: the fonts leave the browser.
  onunload(): void {
    this.zen.stop();
    this.fonts.destroy();
  }

  // Adds a command of the palette that works on the selection of the active sketchnote or drawing. It has no default keyboard shortcut (Ctrl+G belongs to Obsidian): the
  // user gives it one in the settings of Obsidian.
  private addGroupCommand(id: string, name: string, run: (view: CanvasView<unknown>) => void): void {
    this.addCommand({
      id,
      name,
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(SketchnoteView);
        if (!(view instanceof CanvasView)) return false;
        if (!checking) run(view);
        return true;
      },
    });
  }

  // Returns a free path for a new sketchnote, next to the active note or at the root of the vault. The disk is asked as well as the index of the vault, which does not always
  // know every file of the disk.
  private async freePath(): Promise<string> {
    const active = this.app.workspace.getActiveFile();
    const folder = this.app.fileManager.getNewFileParent(active ? active.path : ``).path;
    const base = t(`Nouveau sketchnote`);
    return firstFreePath(
      (taken) => {
        for (let n = 0; n < 1000; n++) {
          const path = normalizePath(`${folder}/${n === 0 ? base : `${base} ${n}`}.sketchnote`);
          if (!taken.has(path) && !this.app.vault.getAbstractFileByPath(path)) return path;
        }
        return normalizePath(`${folder}/${base} ${Date.now()}.sketchnote`);
      },
      (path) => this.app.vault.adapter.exists(path),
    );
  }

  // Adds the action New sketchnote to every empty view that is open (a new tab). Choosing it makes the sketchnote in that tab.
  private addEmptyStateActions(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view.getViewType() !== `empty`) return;
      try {
        // The hotkey that the user gave to the command Create a sketchnote is shown on the action, as Obsidian does for its own.
        const hotkey = commandHotkeyText(this.app, `${this.manifest.id}:create-sketchnote`, t(`Maj`), Platform.isMacOS).split(`+`).join(` + `);
        addEmptyStateAction(leaf.view.containerEl, { label: t(`Nouveau sketchnote`), icon: `pencil`, hotkey, run: () => void this.createSketchnote(leaf) });
      } catch {
        // The page of a new tab is made by Obsidian: if it is not what was expected, the action is left out.
      }
    });
  }

  // The note that is being edited (the active one, or else the last one used in the main area, which is the case when the command is run from a panel), or null.
  private activeNote(): MarkdownView | null {
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active) return active;
    const last = this.app.workspace.getMostRecentLeaf();
    return last && last.view instanceof MarkdownView ? last.view : null;
  }

  // Command Create a sketchnote in the note: asks a name, then creates the page in the folder of the pages, writes its link alone on its line at the cursor and opens the page
  // in a pane on the right of the note.
  private createInNote(): void {
    const note = this.activeNote();
    if (!note || note.file === null || note.getMode() !== `source`) {
      new Notice(t(`Ouvrez une note en mode édition et placez le curseur à l'endroit voulu avant de créer un sketchnote.`));
      return;
    }
    if (this.nameWindowOpen || Date.now() - this.lastNameAt < 1500) return;
    this.nameWindowOpen = true;
    new NameModal(
      this.app,
      t(`Nouveau sketchnote`),
      t(`Nom du sketchnote`),
      ``,
      (name) => {
        this.lastNameAt = Date.now();
        void this.createEmbedded(note, name);
      },
      () => {
        this.nameWindowOpen = false;
      },
    ).open();
  }

  // Opens a page on the right of the note that shows its picture: the page is shown again when it is already open, else a pane is made beside the note (a tab when no note is open).
  private openPageBesideNote(file: TFile): void {
    const open = this.app.workspace.getLeavesOfType(VIEW_TYPE).find((leaf) => leaf.view instanceof SketchnoteView && leaf.view.file?.path === file.path);
    if (open) {
      // The page that is already open comes to the front (setActiveLeaf exists since an old version of Obsidian, unlike revealLeaf).
      this.app.workspace.setActiveLeaf(open, { focus: true });
      return;
    }
    const note = this.activeNote();
    const leaf = note ? this.app.workspace.createLeafBySplit(note.leaf, `vertical`) : this.app.workspace.getLeaf(`tab`);
    void leaf.openFile(file);
  }

  // Writes the link of a sketchnote alone on its line at the cursor of the note.
  private writeEmbed(note: MarkdownView, file: TFile, notePath: string, caption: string): void {
    const editor = note.editor;
    const line = editor.getCursor().line;
    const place = placeEmbed(editor.getLine(line), embedMarkup(this.app.metadataCache.fileToLinktext(file, notePath, false), caption));
    if (place.atLineEnd) {
      const end = { line, ch: editor.getLine(line).length };
      editor.replaceRange(place.insert, end, end);
    } else {
      editor.replaceRange(place.insert, { line, ch: 0 }, { line, ch: editor.getLine(line).length });
    }
    // The cursor goes on the line after the link: while it is on the line of the link, the text of the link is shown instead of the picture.
    const linkLine = embedLineIndex(place.atLineEnd, line);
    if (linkLine + 1 >= editor.lineCount()) editor.replaceRange(`\n`, { line: linkLine, ch: editor.getLine(linkLine).length });
    editor.setCursor({ line: linkLine + 1, ch: 0 });
  }

  // Command Insert an existing sketchnote: the name is searched, then the link is written in the note.
  private insertExisting(): void {
    const note = this.activeNote();
    if (!note || note.file === null || note.getMode() !== `source`) {
      new Notice(t(`Ouvrez une note en mode édition et placez le curseur à l'endroit voulu avant d'insérer un sketchnote.`));
      return;
    }
    const notePath = note.file.path;
    new SketchnotePicker(this.app, (file) => this.writeEmbed(note, file, notePath, file.basename)).open();
  }

  // Creates the page, writes its link in the note and opens the page on the right of the note.
  private async createEmbedded(note: MarkdownView, name: string): Promise<void> {
    try {
      const notePath = note.file?.path;
      if (!notePath) return;
      const clean = cleanPageName(name);
      const folder = this.settingsData.pagesFolder;
      await this.drawings.ensureFolder(folder);
      const base = clean === `` ? t(`Nouveau sketchnote`) : clean;
      const path = await firstFreePath(
        (taken) => {
          for (let n = 0; n < 1000; n++) {
            const candidate = normalizePath(`${folder}/${n === 0 ? base : `${base} ${n}`}.sketchnote`);
            if (!taken.has(candidate) && !this.app.vault.getAbstractFileByPath(candidate)) return candidate;
          }
          return normalizePath(`${folder}/${base} ${Date.now()}.sketchnote`);
        },
        (candidate) => this.app.vault.adapter.exists(candidate),
      );
      const file: TFile = await this.app.vault.create(path, serializeSketchnote({ ...createEmptyDoc(), layout: defaultLayout(`free`) }));
      // The link goes in first: if the note was closed in the meantime, the page exists anyway and the message says where it is.
      this.writeEmbed(note, file, notePath, clean);
      const leaf = this.app.workspace.createLeafBySplit(note.leaf, `vertical`);
      await leaf.openFile(file);
      // No window of page settings here: the page is meant to be a drawing inside the note, and its format is changed later from the page itself.
      new Notice(t(`Sketchnote créé : {0}`, file.path));
    } catch (e) {
      new Notice(t(`Impossible de créer le sketchnote : {0}`, e instanceof Error ? e.message : String(e)));
    }
  }

  // Creates an empty sketchnote file and opens it in a new tab, or in the tab that is given (the empty one that shows the action New sketchnote).
  private async createSketchnote(leaf?: WorkspaceLeaf): Promise<void> {
    try {
      const file: TFile = await this.app.vault.create(await this.freePath(), serializeSketchnote({ ...createEmptyDoc(), layout: defaultLayout(`free`) }));
      const target = leaf ?? this.app.workspace.getLeaf(`tab`);
      await target.openFile(file);
      // The window of the page settings opens on the new sketchnote, so that its format and its structure are chosen at once.
      if (this.settingsData.pageSettingsOnCreate && target.view instanceof SketchnoteView) target.view.openPageSettings();
      new Notice(t(`Sketchnote créé : {0}`, file.path));
    } catch (e) {
      new Notice(t(`Impossible de créer le sketchnote : {0}`, e instanceof Error ? e.message : String(e)));
    }
  }
}
