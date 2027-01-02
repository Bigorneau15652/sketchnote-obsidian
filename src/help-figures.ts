// The screenshots of the help document, one per language, packed in main.js. Taken from the plugin with an example page (no real data).
import structureFr from "../assets/help/structure-fr.webp";
import structureEn from "../assets/help/structure-en.webp";
import screenFr from "../assets/help/screen-fr.webp";
import screenEn from "../assets/help/screen-en.webp";
import shapesFr from "../assets/help/shapes-fr.webp";
import shapesEn from "../assets/help/shapes-en.webp";
import brushesFr from "../assets/help/brushes-fr.webp";
import brushesEn from "../assets/help/brushes-en.webp";
import exportFr from "../assets/help/export-fr.webp";
import exportEn from "../assets/help/export-en.webp";
import slidesFr from "../assets/help/slides-fr.webp";
import slidesEn from "../assets/help/slides-en.webp";
import animsFr from "../assets/help/anims-fr.webp";
import animsEn from "../assets/help/anims-en.webp";
import speakerFr from "../assets/help/speaker-fr.webp";
import speakerEn from "../assets/help/speaker-en.webp";

export const HELP_FIGURES: Record<string, { fr: string; en: string }> = {
  structure: { fr: structureFr, en: structureEn },
  screen: { fr: screenFr, en: screenEn },
  shapes: { fr: shapesFr, en: shapesEn },
  brushes: { fr: brushesFr, en: brushesEn },
  export: { fr: exportFr, en: exportEn },
  slides: { fr: slidesFr, en: slidesEn },
  anims: { fr: animsFr, en: animsEn },
  speaker: { fr: speakerFr, en: speakerEn },
};
