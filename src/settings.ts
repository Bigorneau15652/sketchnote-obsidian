// Settings of the plugin, and the rules to name and place the drawing notes. Pure module.
import { DEFAULT_ORDER, drawFunctions, readHidden, readOrder } from "./draw-functions";
import { Corner, MAX_AUTHOR, MAX_LOGO, MAX_MARK_MARGIN, MIN_LOGO, readCorner } from "./signature";
import { DEFAULT_TOOL_KEYS, readToolKeys, ToolKeys } from "./tool-keys";
import { PaletteStore, readPaletteStore } from "./palettes";
import { hasControlChar, stripControlChars } from "./text-safety";
import { isSafeImagePath } from "./elements";
import { DEFAULT_TOOL_DEFAULTS, readToolDefaults, ToolDefaults } from "./tool-memory";

export interface SketchnoteSettings {
  // Folder of the vault where the fonts imported by the user are kept (.ttf and .otf files).
  fontsFolder: string;
  // Folder of the vault where the user puts the SVG drawings that are offered with the icons: a sub folder is a theme.
  iconsFolder: string;
  // The folder of the motifs of the Stamp tool, one SVG file for one motif.
  stampsFolder: string;
  // Folder of the vault where the pictures that are imported, dropped or pasted into a drawing are kept.
  imagesFolder: string;
  // Folder of the vault where the exported pictures (PNG, SVG, PDF) are saved.
  exportsFolder: string;
  // Folder of the vault that holds the library of drawings: the drawings that were saved from a selection, to be put on a page again.
  libraryFolder: string;
  // The buttons on the right of a drawing: their order (with the separations), the functions that are hidden, where the menu of the active button is (above or under the drawing).
  drawButtonsOrder: string[];
  drawButtonsHidden: string[];
  contextPosition: `top` | `bottom`;
  // The window of the properties: its place in the drawing area (-1 for the usual place), whether it was closed by its cross, and whether only its header is shown.
  panelLeft: number;
  panelTop: number;
  panelClosed: boolean;
  panelFolded: boolean;
  // The window is docked at the bottom left corner of the drawing; once dragged away it keeps its own place.
  panelDocked: boolean;
  // What a new object starts from, for every tool (colour, width, imperfection, brush...).
  toolDefaults: ToolDefaults;
  // The key that chooses each tool.
  toolKeys: ToolKeys;
  // Zen mode: whether the window also goes full screen.
  zenFullscreen: boolean;
  // Whether the window of the page settings opens when a new sketchnote is created.
  pageSettingsOnCreate: boolean;
  // Whether a picture of each page (page.sketchnote.svg) is written beside the page at each save, so that the export of Bigorneau can print it.
  writeBesideImage: boolean;
  // Dark mode: the page is darkened on the screen only (exports and prints keep their colours).
  darkMode: boolean;
  // Whether the link of a sketchnote alone on its line in a note is replaced by the picture of the page (live preview and reading view), a click opening the page.
  showInNote: boolean;
  // Folder of the vault where the sketchnotes created from a note (command Create a sketchnote in the note) are kept.
  pagesFolder: string;
  // The palettes of colours that the user keeps, and the changes made to the eight that are ready to use.
  paletteStore: PaletteStore;
  // The logo written on the exports (a picture of the vault, empty for none), its height for a width of one, its corner, its width and its space to the edge.
  logoPath: string;
  logoRatio: number;
  logoCorner: Corner;
  logoSize: number;
  markMargin: number;
  // The author written on the exports, and the corner of the name and of the date.
  authorName: string;
  signatureCorner: Corner;
}

export const DEFAULT_SETTINGS: SketchnoteSettings = { fontsFolder: `Sketchnote polices`, iconsFolder: `Sketchnote icônes`, stampsFolder: `Sketchnote/Tampon`, imagesFolder: `Sketchnote images`, exportsFolder: `Sketchnote exports`, libraryFolder: `Sketchnote bibliothèque`, drawButtonsOrder: [...DEFAULT_ORDER], drawButtonsHidden: [], contextPosition: `bottom`, panelLeft: -1, panelTop: -1, panelClosed: false, panelFolded: false, panelDocked: true, toolDefaults: { ...DEFAULT_TOOL_DEFAULTS }, toolKeys: { ...DEFAULT_TOOL_KEYS }, zenFullscreen: false, darkMode: false, pageSettingsOnCreate: true, writeBesideImage: true, showInNote: true, pagesFolder: `Sketchnote pages`, paletteStore: { custom: [], edits: {} }, logoPath: ``, logoRatio: 1, logoCorner: `top-right`, logoSize: 120, markMargin: 16, authorName: ``, signatureCorner: `bottom-right` };

// Returns a folder path of the vault in its clean form (slashes, no slash at the ends), or null when it is not acceptable: empty, with `..`, with a drive
// letter, or with characters that a file name cannot hold. A leading slash (`/dessin`) is accepted and means the root of the vault.
export function normalizeFolder(value: unknown): string | null {
  if (typeof value !== `string`) return null;
  const parts = value.trim().replace(/\\/g, `/`).split(`/`).map((p) => p.trim()).filter((p) => p !== ``);
  if (parts.length === 0 || value.length > 200 || /^[A-Za-z]:/.test(parts[0])) return null;
  for (const part of parts) {
    if (part === `.` || part === `..` || /[<>:"|?*]/.test(part) || hasControlChar(part)) return null;
  }
  return parts.join(`/`);
}

// Reads a saved place in pixels: a whole number from 0 to 20000, or -1 (the usual place) for anything else.
function readPlace(value: unknown): number {
  return typeof value === `number` && Number.isFinite(value) && value >= 0 && value <= 20000 ? Math.round(value) : -1;
}

// Reads a saved number within its bounds.
function readNumber(value: unknown, min: number, max: number, usual: number): number {
  return typeof value === `number` && Number.isFinite(value) && value >= min && value <= max ? value : usual;
}

// Reads the saved settings, keeping the default of anything that is missing or not acceptable.
export function readSettings(raw: unknown): SketchnoteSettings {
  const r = typeof raw === `object` && raw !== null ? (raw as Record<string, unknown>) : {};
  const known = drawFunctions().map((f) => f.id as string);
  return { fontsFolder: normalizeFolder(r.fontsFolder) ?? DEFAULT_SETTINGS.fontsFolder, iconsFolder: normalizeFolder(r.iconsFolder) ?? DEFAULT_SETTINGS.iconsFolder, stampsFolder: normalizeFolder(r.stampsFolder) ?? DEFAULT_SETTINGS.stampsFolder, imagesFolder: normalizeFolder(r.imagesFolder) ?? DEFAULT_SETTINGS.imagesFolder, exportsFolder: normalizeFolder(r.exportsFolder) ?? DEFAULT_SETTINGS.exportsFolder, libraryFolder: normalizeFolder(r.libraryFolder) ?? DEFAULT_SETTINGS.libraryFolder,
    drawButtonsOrder: readOrder(r.drawButtonsOrder, known),
    drawButtonsHidden: readHidden(r.drawButtonsHidden, known),
    contextPosition: r.contextPosition === `top` ? `top` : `bottom`,
    panelLeft: readPlace(r.panelLeft),
    panelTop: readPlace(r.panelTop),
    panelClosed: r.panelClosed === true,
    panelFolded: r.panelFolded === true,
    panelDocked: r.panelDocked !== false,
    toolDefaults: readToolDefaults(r.toolDefaults),
    toolKeys: readToolKeys(r.toolKeys),
    zenFullscreen: r.zenFullscreen === true,
    // Open by default: only an explicit false (or a value that is not true) turns it off.
    pageSettingsOnCreate: r.pageSettingsOnCreate !== false,
    // On by default: only an explicit false turns the picture off.
    darkMode: r.darkMode === true,
    writeBesideImage: r.writeBesideImage !== false,
    showInNote: r.showInNote !== false,
    pagesFolder: normalizeFolder(r.pagesFolder) ?? DEFAULT_SETTINGS.pagesFolder,
    paletteStore: readPaletteStore(r.paletteStore),
    logoPath: isSafeImagePath(r.logoPath) ? r.logoPath : ``,
    logoRatio: readNumber(r.logoRatio, 0.05, 20, 1),
    logoCorner: readCorner(r.logoCorner, `top-right`),
    logoSize: readNumber(r.logoSize, MIN_LOGO, MAX_LOGO, 120),
    markMargin: readNumber(r.markMargin, 0, MAX_MARK_MARGIN, 16),
    authorName: typeof r.authorName === `string` ? stripControlChars(r.authorName).slice(0, MAX_AUTHOR) : ``,
    signatureCorner: readCorner(r.signatureCorner, `bottom-right`),
  };
}

// Removes from a name the characters that a file name cannot hold, and shortens it.
export function cleanName(name: string): string {
  const clean = stripControlChars(name).replace(/[\\/:*?"<>|]/g, ``).replace(/\s+/g, ` `).trim();
  return (clean === `` ? `Sketchnote` : clean).slice(0, 60).trim();
}
