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

// The picture that the plugin put in the clipboard of the computer at the last copy (the fingerprint of its bytes). A paste that finds this very picture is a paste of what was copied in the
// plugin, so it pastes the elements, which can still be changed, and not a flat picture. It is kept in memory only.
let ownPicture: string | null = null;

// Remembers the fingerprint of the picture that was just copied.
export function setOwnPicture(print: string | null): void {
  ownPicture = print;
}

// Tells whether a fingerprint is the one of the picture that the plugin copied last.
export function isOwnPicture(print: string): boolean {
  return ownPicture !== null && ownPicture === print;
}

// Returns the fingerprint of some bytes (SHA-256, in hexadecimal).
export async function fingerprint(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const data = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes;
  const hash = new Uint8Array(await crypto.subtle.digest(`SHA-256`, data));
  return Array.from(hash, (b) => b.toString(16).padStart(2, `0`)).join(``);
}
