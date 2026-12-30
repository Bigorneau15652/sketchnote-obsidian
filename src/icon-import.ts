// Adding a bank of pictograms to the folder of the user from files chosen anywhere on the computer: SVG files, or the .zip archives of a bank. The files are only copied: the plugin
// never downloads anything. An archive becomes a pack: a sub folder that has its name.
import { App, normalizePath, TFile } from "obsidian";
import { ensureFolder, ImportReport, inflate, safeName, sameBytes } from "./font-import";
import { MAX_ICON_TEXT } from "./icon-svg";
import { filesOfZip } from "./zip";
import { MAX_PACK_BYTES, MAX_PACK_FILES, packName, packNames, RULES } from "./icon-pack";

// Copies the chosen files into the folder of the pictograms and tells what was done with each one.
export async function importIcons(app: App, folder: string, files: File[]): Promise<ImportReport> {
  const report: ImportReport = { added: [], replaced: [], unchanged: [], skipped: [], failed: [] };
  const write = async (into: string, name: string, data: Uint8Array): Promise<void> => {
    const path = normalizePath(`${into}/${name}`);
    const existing = app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      if (sameBytes(await app.vault.readBinary(existing), data)) {
        report.unchanged.push(name);
        return;
      }
      await app.vault.modifyBinary(existing, data.slice().buffer);
      report.replaced.push(name);
    } else await app.vault.createBinary(path, data.slice().buffer);
    report.added.push(name);
  };
  await ensureFolder(app, folder);
  for (const file of files) {
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith(`.zip`)) {
        if (file.size > MAX_PACK_BYTES) {
          report.failed.push(file.name);
          continue;
        }
        const refused: string[] = [];
        const inside = packNames((await filesOfZip(new Uint8Array(await file.arrayBuffer()), inflate, RULES, refused)).slice(0, MAX_PACK_FILES));
        report.failed.push(...refused.map((name) => `${file.name} : ${name}`));
        if (inside.length === 0) {
          if (refused.length === 0) report.skipped.push(file.name);
          continue;
        }
        const into = `${folder}/${packName(file.name)}`;
        await ensureFolder(app, into);
        for (const entry of inside) if (!entry.name.startsWith(`.`)) await write(into, entry.name, entry.data);
      } else if (lower.endsWith(`.svg`) && !file.name.startsWith(`.`)) {
        if (file.size > MAX_ICON_TEXT) report.failed.push(file.name);
        else await write(folder, safeName(file.name), new Uint8Array(await file.arrayBuffer()));
      } else report.skipped.push(file.name);
    } catch {
      report.failed.push(file.name);
    }
  }
  return report;
}
