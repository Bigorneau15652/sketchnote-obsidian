// The names of the brushes of the pen in the language of the user (the window of the settings, the list of the brushes and the settings of the plugin).
import type { BrushKind } from "./brushes";
import { t } from "./i18n";

// Returns the name of a brush in the language of the user.
export function brushName(brush: BrushKind): string {
  const names: Record<BrushKind, string> = {
    round: t(`Pinceau rond`),
    soft: t(`Pinceau rond souple`),
    pencil: t(`Crayon à grain`),
    felt: t(`Feutre`),
    square: t(`Marqueur carré`),
    ink: t(`Stylo encre BD`),
    nib: t(`Plume de calligraphie`),
    lino: t(`Pointe de linogravure`),
    airbrush: t(`Aérographe`),
    aerosol: t(`Aérosol`),
    watercolor: t(`Aquarelle`),
    gouache: t(`Gouache`),
    oil: t(`Huile`),
    drybrush: t(`Brosse sèche`),
    chalk: t(`Craie`),
    pastel: t(`Pastel`),
    charcoal: t(`Fusain`),
    spraycan: t(`Bombe de peinture`),
    highlighter: t(`Surligneur`),
  };
  return names[brush];
}
