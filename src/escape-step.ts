// What the Escape key does, one thing at each press: the most specific first, the most general last. Pure module: no page, no application.

export type EscapeStep = `multi` | `point-edit` | `tool` | `selection` | `nothing`;

export interface EscapeState {
  // A line, an arrow or a free shape is being made point by point.
  multi: boolean;
  // The points of a free shape are being edited.
  pointEdit: boolean;
  // A drag (the creation of a shape, a move...) is going on.
  gesture: boolean;
  // The tool that is active (`select` when none draws).
  tool: string;
  // How many elements are selected, and whether a group is being edited.
  selected: number;
  editingGroup: boolean;
}

// Returns the step that Escape takes:
// - multi: the line that is being made ends (a free shape closes) and the tool that selects comes back, with the new shape selected, in one press;
// - tool: the drag that is going on is cancelled and the tool that selects comes back (the selection stays, so the shape that was just drawn can be moved at once); the edition of the
//   points ends with it;
// - point-edit: the edition of the points ends (the shape stays selected);
// - selection: the selection (and the group that is edited) is let go;
// - nothing: nothing is going on, nothing happens (the drawing mode is never left by Escape).
export function escapeStep(s: EscapeState): EscapeStep {
  if (s.multi) return `multi`;
  // A tool that is active always goes back to the tool that selects in one press, whatever else is going on (the edition of the points ends with it).
  if (s.gesture || s.tool !== `select`) return `tool`;
  if (s.pointEdit) return `point-edit`;
  if (s.selected > 0 || s.editingGroup) return `selection`;
  return `nothing`;
}
