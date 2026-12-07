// Finds the pictures in the clipboard of the computer (a screenshot, a picture copied from a web page or a program). Pure module: it works on the lists that the browser gives.

// The minimal shape of what the browser gives for the items and the files of a clipboard.
export interface ClipboardItemLike {
  kind: string;
  type: string;
  getAsFile: () => File | null;
}

// Returns the pictures of a clipboard: the files that are pictures, or else the items that are files of a picture type (some programs only fill the items).
export function picturesOf(files: ArrayLike<File> | null | undefined, items: ArrayLike<ClipboardItemLike> | null | undefined): File[] {
  const fromFiles = Array.from(files ?? []).filter((f) => f.type.startsWith(`image/`));
  if (fromFiles.length > 0) return fromFiles;
  const out: File[] = [];
  for (const item of Array.from(items ?? [])) {
    if (item.kind !== `file` || !item.type.startsWith(`image/`)) continue;
    const file = item.getAsFile();
    if (file) out.push(file);
  }
  return out;
}
