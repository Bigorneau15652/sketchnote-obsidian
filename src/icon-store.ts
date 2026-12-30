// The pictograms that can be inserted in a drawing: the SVG drawings that the user keeps in a folder of the vault (a sub folder is a pack). They are read when the window of the
// pictograms opens, and again only when a file changed. The icons of Lucide that older drawings name are still read from Obsidian.
import { App, getIcon, TFile } from "obsidian";
import { IconData, MAX_ICON_TEXT, parseIconSvg } from "./icon-svg";
import { importIcons } from "./icon-import";
import { MAX_PACK_FILES } from "./icon-pack";
import type { ImportReport } from "./font-import";
import { setLucideSource } from "./icon-registry";
import { IconEntry, OWN_THEME } from "./icon-themes";

// What the window of the pictograms needs.
export interface IconSource {
  // Every pictogram of the folder.
  entries(): IconEntry[];
  // Its drawing, or null when it cannot be read.
  dataOf(entry: IconEntry): IconData | null;
  // Reads the folder again.
  refresh(): Promise<void>;
  // Copies files into the folder, then reads it again.
  importFiles(files: File[]): Promise<ImportReport>;
  // The files of the folder that cannot be used, with the reason.
  problems: string[];
  // The folder of the user.
  folder(): string;
}

// The most files that are read from the folder of the user.
const MAX_FILES = MAX_PACK_FILES * 2;

// Reads an icon of Lucide from Obsidian: its SVG, as text, is read by the same reader as the files of the user.
function readLucide(name: string): IconData | null {
  const svg = getIcon(`lucide-${name}`) ?? getIcon(name);
  if (!svg) return null;
  return parseIconSvg(new XMLSerializer().serializeToString(svg));
}

export class IconStore implements IconSource {
  problems: string[] = [];
  private mine: { entry: IconEntry; data: IconData }[] = [];
  private known = new Map<string, { mtime: number; entry: IconEntry | null; data: IconData | null; problem: string | null }>();

  constructor(private app: App, private folderOf: () => string) {}

  // Gives the reader of the icons of Lucide to the drawing of the elements.
  start(): void {
    setLucideSource(readLucide);
  }

  // The folder of the user.
  folder(): string {
    return this.folderOf();
  }

  entries(): IconEntry[] {
    return this.mine.map((m) => m.entry);
  }

  // The drawing of a pictogram.
  dataOf(entry: IconEntry): IconData | null {
    return this.mine.find((m) => m.entry.name === entry.name)?.data ?? null;
  }

  async importFiles(files: File[]): Promise<ImportReport> {
    const report = await importIcons(this.app, this.folderOf(), files);
    await this.refresh();
    return report;
  }

  // Reads the SVG files of the folder of the user: those that did not change since the last time are not read again.
  async refresh(): Promise<void> {
    const folder = this.folderOf();
    const files = this.app.vault
      .getFiles()
      .filter((f) => f.path.startsWith(`${folder}/`) && f.extension.toLowerCase() === `svg`)
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, MAX_FILES);
    const seen = new Set<string>();
    for (const file of files) {
      seen.add(file.path);
      const before = this.known.get(file.path);
      if (before && before.mtime === file.stat.mtime) continue;
      this.known.set(file.path, await this.read(file, folder));
    }
    for (const path of [...this.known.keys()]) if (!seen.has(path)) this.known.delete(path);
    this.mine = [];
    this.problems = [];
    for (const [path, k] of this.known) {
      if (k.entry && k.data) this.mine.push({ entry: k.entry, data: k.data });
      else if (k.problem) this.problems.push(`${path} : ${k.problem}`);
    }
  }

  // Reads one file of the folder of the user.
  private async read(file: TFile, folder: string): Promise<{ mtime: number; entry: IconEntry | null; data: IconData | null; problem: string | null }> {
    const mtime = file.stat.mtime;
    if (file.stat.size > MAX_ICON_TEXT) return { mtime, entry: null, data: null, problem: `fichier trop gros` };
    try {
      const data = parseIconSvg(await this.app.vault.cachedRead(file));
      if (!data || data.shapes.length === 0) return { mtime, entry: null, data: null, problem: `aucune forme que le plugin sache dessiner` };
      const relative = file.path.slice(folder.length + 1).split(`/`);
      const pack = relative.length > 1 ? relative[0] : OWN_THEME;
      const entry: IconEntry = { name: file.path, label: file.basename, pack };
      return { mtime, entry, data, problem: null };
    } catch {
      return { mtime, entry: null, data: null, problem: `fichier illisible` };
    }
  }
}
