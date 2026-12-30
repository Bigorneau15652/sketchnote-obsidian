// What the general menu of the bottom bar offers: its entries, according to whether the drawing mode is on. Pure module: no page, no application.

export type GeneralEntry = `page` | `background` | `zones` | `others` | `zen` | `dark` | `export` | `keys` | `help` | `settings` | `sep`;

// The settings of the page and the zones belong to the page and its structure; the other zones and the floating list of the keys belong to the drawing mode.
export function generalEntries(drawing: boolean): GeneralEntry[] {
  return drawing
    ? [`background`, `others`, `zen`, `dark`, `sep`, `export`, `sep`, `keys`, `help`, `settings`]
    : [`page`, `background`, `zones`, `zen`, `dark`, `sep`, `export`, `sep`, `help`, `settings`];
}
