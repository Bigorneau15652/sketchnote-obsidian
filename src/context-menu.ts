// What the menu of the right click offers: the list of its entries, from the state of the selection. The views give each entry its title, its pictogram and its action. Pure module: no
// page, no application.

export type ContextAction =
  | `copy`
  | `copySvg`
  | `duplicate`
  | `paste`
  | `delete`
  | `front`
  | `up`
  | `down`
  | `back`
  | `group`
  | `ungroup`
  | `lock`
  | `unlock`
  | `flipX`
  | `flipY`
  | `selectAll`;

// An entry of the menu: one of the actions above, an action that only a view offers (its identifier starts with `view:`), or a separation.
export type ContextEntry = ContextAction | `sep` | `view:${string}`;

export interface ContextState {
  // How many elements are selected, and whether all of them are locked.
  selected: number;
  allLocked: boolean;
  // What the group button would do and what the lock button would do for the selection (null when nothing).
  group: `group` | `ungroup` | null;
  lock: `lock` | `unlock` | null;
  // The actions that the view itself adds for what is selected (the identifiers start with `view:`), put first.
  extras: string[];
}

// Returns the entries of the menu, without two separations in a row and none at the ends.
export function contextEntries(s: ContextState): ContextEntry[] {
  const out: ContextEntry[] = [];
  if (s.selected === 0) {
    out.push(`paste`, `selectAll`);
    return out;
  }
  if (s.allLocked) {
    out.push(`copy`, `copySvg`, s.lock === `unlock` ? `unlock` : `lock`, `sep`, `paste`, `selectAll`);
    return tidy(out);
  }
  for (const id of s.extras) out.push(id as ContextEntry);
  if (s.extras.length > 0) out.push(`sep`);
  out.push(`copy`, `copySvg`, `duplicate`, `paste`, `delete`, `sep`, `front`, `up`, `down`, `back`, `sep`);
  if (s.group !== null) out.push(s.group);
  if (s.lock !== null) out.push(s.lock);
  out.push(`flipX`, `flipY`, `sep`, `selectAll`);
  return tidy(out);
}

// Takes away the separations at the ends and the ones that follow another.
function tidy(entries: ContextEntry[]): ContextEntry[] {
  const out: ContextEntry[] = [];
  for (const e of entries) {
    if (e === `sep` && (out.length === 0 || out[out.length - 1] === `sep`)) continue;
    out.push(e);
  }
  while (out[out.length - 1] === `sep`) out.pop();
  return out;
}
