// The motifs of the Stamp tool: the SVG files of a folder of the vault, one file for one motif. The user adds, replaces and deletes them there.
import { addIcon, App, normalizePath, TFile, TFolder } from "obsidian";
import type { IconShapeData } from "./elements";
import { MAX_ICON_TEXT, parseIconSvg } from "./icon-svg";
import { motifSvg, START_MOTIFS, stampName, stampShapes } from "./stamps";

export interface Motif {
  name: string;
  shapes: IconShapeData[];
  vb: [number, number, number, number];
  // The pictogram registered for the menu.
  icon: string;
}

// The most motifs that the menu offers.
const MAX_MOTIFS = 200;

export class StampStore {
  private motifs: Motif[] = [];
  private known = new Map<string, { mtime: number; motif: Motif | null }>();
  private icons = 0;

  constructor(private app: App, private folder: () => string) {}

  // The motifs, the star first; the built in star when the folder has nothing usable.
  list(): Motif[] {
    if (this.motifs.length > 0) return this.motifs;
    return [{ name: stampName(`star`), shapes: stampShapes(`star`), vb: [0, 0, 100, 100], icon: `sketchnote-stamp-star` }];
  }

  // The motif of a name, or the first one.
  find(name: string): Motif {
    return this.list().find((m) => m.name === name) ?? this.list()[0];
  }

  // Creates the folder with its first motifs when it does not exist; a motif that the user deleted does not come back.
  async start(): Promise<void> {
    if (!(await this.app.vault.adapter.exists(normalizePath(this.folder())))) await this.restore();
    await this.refresh();
  }

  // Writes the motifs of the start again (the files of the user with other names stay).
  async restore(): Promise<void> {
    const folder = normalizePath(this.folder());
    let path = ``;
    for (const part of folder.split(`/`)) {
      path = path === `` ? part : `${path}/${part}`;
      if (!this.app.vault.getAbstractFileByPath(path)) await this.app.vault.createFolder(path);
    }
    // Written through the vault, so that the files are known at once.
    for (const id of START_MOTIFS) {
      const at = `${folder}/${stampName(id)}.svg`;
      const file = this.app.vault.getAbstractFileByPath(at);
      if (file instanceof TFile) await this.app.vault.modify(file, motifSvg(id));
      else await this.app.vault.create(at, motifSvg(id));
    }
    this.known.clear();
    await this.refresh();
  }

  // Tells whether a path is in the folder of the motifs.
  holds(path: string): boolean {
    return path === this.folder() || path.startsWith(`${this.folder()}/`);
  }

  // Reads the SVG files of the folder; those that did not change are not read again.
  async refresh(): Promise<void> {
    const folder = this.app.vault.getAbstractFileByPath(normalizePath(this.folder()));
    const files = folder instanceof TFolder ? folder.children.filter((f): f is TFile => f instanceof TFile && f.extension.toLowerCase() === `svg`).slice(0, MAX_MOTIFS) : [];
    const out: Motif[] = [];
    for (const file of files.sort((a, b) => a.basename.localeCompare(b.basename))) {
      let known = this.known.get(file.path);
      if (!known || known.mtime !== file.stat.mtime) {
        known = { mtime: file.stat.mtime, motif: await this.read(file) };
        this.known.set(file.path, known);
      }
      if (known.motif) out.push(known.motif);
    }
    const star = stampName(`star`);
    this.motifs = out.sort((a, b) => Number(b.name === star) - Number(a.name === star));
  }

  // Reads one file; null when the plugin cannot draw anything of it. Its colours are dropped: a motif takes the colour that is chosen.
  private async read(file: TFile): Promise<Motif | null> {
    if (file.stat.size > MAX_ICON_TEXT) return null;
    try {
      const data = parseIconSvg(await this.app.vault.cachedRead(file));
      if (!data || data.shapes.length === 0) return null;
      const shapes = data.shapes.map((s): IconShapeData => ({ d: s.d, fill: s.fill, stroke: s.stroke, closed: s.closed }));
      const icon = `sketchnote-motif-${++this.icons}`;
      addIcon(icon, iconContent(shapes, data.vb));
      return { name: file.basename, shapes, vb: data.vb, icon };
    } catch {
      return null;
    }
  }
}

const Q = String.fromCharCode(34);

function tag(name: string, attrs: Record<string, string | number>): string {
  return `<${name} ${Object.entries(attrs).map(([k, v]) => `${k}=${Q}${v}${Q}`).join(` `)}/>`;
}

// The content of a pictogram (drawn on a grid of 100 by 100). The paths were checked by the reader of the SVG files.
function iconContent(shapes: IconShapeData[], vb: [number, number, number, number]): string {
  const k = 100 / Math.max(vb[2], vb[3]);
  const paths = shapes.map((s) => tag(`path`, { d: s.d, fill: s.fill ? `currentColor` : `none`, stroke: s.stroke || !s.fill ? `currentColor` : `none`, "stroke-width": 8 / k, "stroke-linecap": `round`, "stroke-linejoin": `round` }));
  return `<g transform=${Q}scale(${k}) translate(${-vb[0]} ${-vb[1]})${Q}>${paths.join(``)}</g>`;
}
