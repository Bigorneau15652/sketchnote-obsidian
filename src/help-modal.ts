// The help window: the gestures, the keys and what each button of the drawing does.
import { App, Modal, setIcon } from "obsidian";
import { drawFunctions } from "./draw-functions";
import { t } from "./i18n";
import { isKeyTool, ToolKeys } from "./tool-keys";

export class HelpModal extends Modal {
  constructor(app: App, private keys: ToolKeys) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t(`Aide de Sketchnote`));
    const el = this.contentEl;
    el.empty();
    el.addClass(`sketchnote-help`);
    const table = (title: string, rows: [string, string][]): void => {
      el.createEl(`h3`, { text: title });
      const list = el.createDiv({ cls: `sketchnote-help-table` });
      for (const [what, does] of rows) {
        list.createSpan({ cls: `sketchnote-help-key`, text: what });
        list.createSpan({ text: does });
      }
    };
    table(t(`Gestes`), [
      [t(`Double clic sur la page`), t(`Entrer dans le mode dessin de la zone`)],
      [t(`Double clic sur un texte ou une forme`), t(`Écrire le texte ; sur une forme libre, modifier ses points`)],
      [t(`Clic droit`), t(`Menu des actions : copier, grouper, ordre, enregistrer comme tampon ou picto`)],
      [t(`Maj en tirant`), t(`Garder les proportions ; en cliquant, ajouter à la sélection`)],
      [t(`Ctrl en tirant un point`), t(`Déplacer seulement ce point d'une forme libre`)],
      [t(`Espace et glisser`), t(`Déplacer la page`)],
      [t(`Ctrl et molette`), t(`Zoomer`)],
    ]);
    table(t(`Raccourcis clavier`), [
      [`Ctrl + Z`, t(`Annuler`)],
      [`Ctrl + Y`, t(`Rétablir`)],
      [`Ctrl + C, Ctrl + V`, t(`Copier, coller`)],
      [`Ctrl + D`, t(`Dupliquer`)],
      [`Ctrl + A`, t(`Tout sélectionner`)],
      [`Ctrl + L`, t(`Verrouiller ou déverrouiller`)],
      [`Ctrl + ], Ctrl + [`, t(`Premier plan, arrière plan`)],
      [t(`Maj + H, Maj + V`), t(`Retourner horizontalement, verticalement`)],
      [t(`Flèches`), t(`Déplacer la sélection (avec Maj : dix fois plus)`)],
      [t(`Suppr`), t(`Supprimer`)],
      [t(`Entrée`), t(`Écrire le texte de l'élément sélectionné`)],
      [t(`Échap`), t(`Terminer, puis désélectionner`)],
    ]);
    el.createEl(`h3`, { text: t(`Outils`) });
    for (const fn of drawFunctions()) {
      const tool = fn.tools[0];
      const head = el.createDiv({ cls: `sketchnote-help-tool` });
      setIcon(head.createSpan(), fn.icon);
      head.createSpan({ text: tool !== undefined && isKeyTool(tool) ? `${fn.name()} (${this.keys[tool].toUpperCase()})` : fn.name() });
      for (const paragraph of fn.help()) el.createEl(`p`, { text: paragraph });
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
