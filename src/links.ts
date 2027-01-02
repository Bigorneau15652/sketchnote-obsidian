// The link that an object can carry: an address of the internet (https only, without a name or a password) or a file of the vault, with a chapter or a page. Pure module.
export const MAX_LINK = 1000;

export type Link = { kind: `url`; url: string } | { kind: `file`; path: string; heading?: string; page?: number };

// Reads what was typed: an https address, or `file`, `file#chapter`, `file|chapter`, `file.pdf|12`, with or without the double square brackets. Null when it is not a link.
export function parseLink(value: unknown): Link | null {
  if (typeof value !== `string` || value.length > MAX_LINK || /[\u0000-\u001f\u007f]/.test(value)) return null;
  let text = value.trim();
  if (text.startsWith(`[[`) && text.endsWith(`]]`)) text = text.slice(2, -2).trim();
  if (text === ``) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    try {
      const url = new URL(text);
      return url.protocol === `https:` && url.username === `` && url.password === `` ? { kind: `url`, url: url.href } : null;
    } catch {
      return null;
    }
  }
  const cut = text.search(/[|#]/);
  const path = (cut < 0 ? text : text.slice(0, cut)).trim();
  const anchor = cut < 0 ? `` : text.slice(cut + 1).trim();
  if (path === `` || path.startsWith(`/`) || path.startsWith(`\\`) || path.split(/[\\/]/).includes(`..`)) return null;
  if (anchor === ``) return { kind: `file`, path };
  const page = /\.pdf$/i.test(path) ? /^(?:page=)?([1-9]\d{0,5})$/.exec(anchor) : null;
  return page ? { kind: `file`, path, page: Number(page[1]) } : { kind: `file`, path, heading: anchor };
}

// The same chapter, whatever the capitals and the spaces.
export const sameHeading = (a: string, b: string): boolean => a.replace(/\s+/g, ` `).trim().toLocaleLowerCase() === b.replace(/\s+/g, ` `).trim().toLocaleLowerCase();
