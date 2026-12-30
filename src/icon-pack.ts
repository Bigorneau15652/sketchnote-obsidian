// The names and the limits of a bank of pictograms that is imported. Pure module.
import { MAX_ICON_TEXT } from "./icon-svg";
import { ZipEntry } from "./zip";

// The characters that a path cannot hold.
const safe = (name: string): string => name.replace(/[\\/:*?"<>|]/g, `_`);

// The most files that one archive gives, and the size of all of them together.
export const MAX_PACK_FILES = 5000;
export const MAX_PACK_BYTES = 100 * 1024 * 1024;
export const RULES = { match: /\.svg$/i, entries: MAX_PACK_FILES * 2, entry: MAX_ICON_TEXT, total: MAX_PACK_BYTES };

// The name of the pack of an archive: its file name without the extension.
export function packName(fileName: string): string {
  return safe(fileName.replace(/\.zip$/i, ``)).replace(/^\.+/, ``).trim().slice(0, 80) || `Pack`;
}

// The file name of each drawing of an archive, all in one pack: the folders of the archive are dropped, and put before the name only when two drawings have the same one.
export function packNames(entries: ZipEntry[]): { name: string; data: Uint8Array }[] {
  const used = new Set<string>();
  return entries.map((e) => {
    const folders = e.path.split(`/`).slice(0, -1);
    let name = safe(e.name);
    for (let i = folders.length - 1; i >= 0 && used.has(name.toLowerCase()); i--) name = safe(`${folders[i]}-${name}`);
    for (let n = 2; used.has(name.toLowerCase()); n++) name = safe(e.name.replace(/\.svg$/i, ` ${n}.svg`));
    used.add(name.toLowerCase());
    return { name, data: e.data };
  });
}
