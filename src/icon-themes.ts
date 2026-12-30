// The search and the list of the pictograms of the user. A pack is a sub folder of their folder. The search understands French words for the usual names, so that "maison" also finds a
// drawing whose file is named house. Pure module.
import { t } from "./i18n";

// The pack of a drawing that is directly in the folder of the user.
export const OWN_THEME = `Mes dessins`;

// A pictogram that can be offered: its file and the name to show, and its pack.
export interface IconEntry {
  // The path of the file of the user.
  name: string;
  label: string;
  pack: string;
}

export type IconSort = `name` | `pack`;

// French words of the usual icons and the English words of Lucide that they mean.
const FRENCH: Record<string, string> = {
  maison: `house home`, habitat: `house home`, batiment: `building`, immeuble: `building buildings`, usine: `factory`, ecole: `school`, hopital: `hospital`, eglise: `church`, chateau: `castle`,
  porte: `door`, fenetre: `blinds window`, lit: `bed`, bain: `bath bathtub`, douche: `shower`, escalier: `stairs`, mur: `wall brick`, brique: `brick`, cloture: `fence`, tente: `tent`, chantier: `construction`,
  energie: `zap battery plug power`, electricite: `zap plug cable`, eclair: `zap lightning`, batterie: `battery`, pile: `battery`, prise: `plug`, soleil: `sun`, solaire: `sun solar`,
  flamme: `flame`, feu: `flame`, chaleur: `flame thermometer`, froid: `snowflake thermometer`, temperature: `thermometer`, thermometre: `thermometer`, ampoule: `lightbulb`, lampe: `lamp`,
  vent: `wind`, eau: `droplet droplets waves`, goutte: `droplet`, feuille: `leaf`, arbre: `tree`, foret: `trees tree`, plante: `sprout flower plant`, recyclage: `recycle`, dechet: `trash recycle`,
  poubelle: `trash`, atome: `atom`, jauge: `gauge`, compteur: `gauge`, ventilateur: `fan`, nuage: `cloud`, pluie: `rain`, neige: `snowflake`, parapluie: `umbrella`, lune: `moon`, orage: `lightning`,
  personne: `user person`, utilisateur: `user`, groupe: `users group`, equipe: `users`, bebe: `baby`, main: `hand`, oeil: `eye`, oreille: `ear`, cerveau: `brain`, coeur: `heart`, sourire: `smile`,
  fleche: `arrow`, fleches: `arrow arrows`, direction: `arrow navigation compass`, boussole: `compass`, haut: `up`, bas: `down`, gauche: `left`, droite: `right`, retour: `undo corner`, rafraichir: `refresh rotate`,
  cercle: `circle`, carre: `square`, triangle: `triangle`, etoile: `star`, plus: `plus`, moins: `minus`, croix: `x cross`, coche: `check`, valider: `check`, drapeau: `flag`, epingle: `pin`, etiquette: `tag`, couronne: `crown`,
  courrier: `mail`, email: `mail`, message: `message`, telephone: `phone`, envoyer: `send`, cloche: `bell`, partage: `share`, fichier: `file`, dossier: `folder`, livre: `book`, carnet: `notebook`,
  trombone: `paperclip`, stylo: `pen`, crayon: `pencil`, journal: `newspaper`, imprimante: `printer`, calendrier: `calendar`, horloge: `clock`, heure: `clock`, temps: `clock timer`, minuteur: `timer`, sablier: `hourglass`,
  tableau: `table`, regle: `ruler`, ciseaux: `scissors`, graphique: `chart`, courbe: `line-chart chart-line trending`, statistiques: `chart`, histogramme: `bar-chart chart-bar chart-column`, camembert: `pie-chart chart-pie`, serveur: `server`, calculatrice: `calculator`,
  cle: `key`, cadenas: `lock`, outil: `wrench hammer tool`, outils: `wrench hammer toolbox`, marteau: `hammer`, tournevis: `screwdriver`, perceuse: `drill`, scie: `saw`, pelle: `shovel`, peinture: `paint paintbrush`, pinceau: `paintbrush brush`,
  reglage: `settings sliders`, parametre: `settings`, engrenage: `cog settings`, aimant: `magnet`, voiture: `car`, bus: `bus`, train: `train`, velo: `bike`, avion: `plane`, bateau: `ship sailboat`, camion: `truck`, fusee: `rocket`,
  helicoptere: `helicopter`, carburant: `fuel`, chien: `dog`, chat: `cat`, oiseau: `bird`, poisson: `fish`, lapin: `rabbit`, tortue: `turtle`, insecte: `bug`, escargot: `snail`, montagne: `mountain`, fleur: `flower`,
  cafe: `coffee`, tasse: `cup coffee`, fourchette: `utensils`, repas: `utensils`, vin: `wine`, biere: `beer`, pomme: `apple`, cerise: `cherry`, carotte: `carrot`, salade: `salad`, gateau: `cake`, pain: `croissant sandwich`, lait: `milk`,
  oeuf: `egg`, ble: `wheat`, bouteille: `bottle`, frigo: `refrigerator`, sante: `heart-pulse stethoscope`, medicament: `pill`, pilule: `pill`, seringue: `syringe`, pansement: `bandage`, fiole: `flask`,
  camera: `camera`, image: `image`, photo: `camera image`, video: `video`, musique: `music`, micro: `mic`, casque: `headphones`, volume: `volume`, lecture: `play`, tele: `tv`, ecran: `monitor`, ordinateur: `laptop monitor`,
  tablette: `tablet`, souris: `mouse`, clavier: `keyboard`, manette: `gamepad`, processeur: `cpu`, disque: `hard-drive disc`, panier: `shopping-cart shopping-bag`, sac: `shopping-bag backpack`, portefeuille: `wallet`,
  billet: `banknote ticket`, piece: `coins`, recu: `receipt`, tirelire: `piggy-bank`, cadeau: `gift`, colis: `package`, paquet: `package`, balance: `scale`, carte: `map`, globe: `globe`, monde: `globe earth`, terre: `earth`,
  lieu: `map-pin`, localisation: `map-pin locate`, itineraire: `route`, chercher: `search`, recherche: `search`, loupe: `search`, supprimer: `trash`, modifier: `edit pencil`, enregistrer: `save`, sauvegarder: `save`,
  telecharger: `download`, copier: `copy`, coller: `clipboard paste`, filtre: `filter`, lien: `link`, connexion: `log-in`, deconnexion: `log-out`, interrupteur: `toggle power`, aide: `help circle-help`,
  alerte: `alert triangle-alert`, attention: `triangle-alert`, danger: `triangle-alert`, interdit: `ban`, trophee: `trophy`, medaille: `medal`, palette: `palette`, guitare: `guitar`, tambour: `drum`,
  ballon: `volleyball football basketball`, cible: `target`, epee: `sword swords`, bouclier: `shield`, diamant: `gem diamond`, gemme: `gem`, paillette: `sparkles`,
};

// Returns a text without its accents and capitals, with the ligature oe written out, so that cœur and coeur are the same word.
export function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, `oe`)
    .replace(/æ/g, `ae`)
    .normalize(`NFD`)
    .replace(/[̀-ͯ]/g, ``)
    .trim();
}

// Returns the English words that a French (or English) word of a search stands for: the word itself and what the dictionary says it means.
export function expandWord(word: string): string[] {
  const key = plain(word);
  const out = new Set<string>([key]);
  const meaning = Object.prototype.hasOwnProperty.call(FRENCH, key) ? FRENCH[key] : undefined;
  if (meaning) for (const m of meaning.split(` `)) out.add(m);
  return [...out];
}

// Tells whether a pictogram matches a search: every word of the search must be found, as it is written or as the French dictionary understands it, in its name or in the name of
// its pack.
export function matchesSearch(name: string, pack: string, query: string): boolean {
  const words = plain(query).split(/\s+/).filter((x) => x !== ``);
  const text = plain(`${name} ${pack}`);
  return words.every((word) => expandWord(word).some((alt) => text.includes(alt)));
}

// Returns the pictograms of a pack (every one for no pack) that match a search, in the order of their names or pack by pack, at most `limit` of them (and how many there are in all).
export function listIcons(entries: IconEntry[], pack: string | null, query: string, limit: number, sort: IconSort = `name`): { shown: IconEntry[]; total: number } {
  const found = entries.filter((e) => (pack === null || e.pack === pack) && matchesSearch(e.label, e.pack, query));
  const byName = (a: IconEntry, b: IconEntry): number => a.label.localeCompare(b.label, undefined, { numeric: true });
  found.sort(sort === `pack` ? (a, b) => a.pack.localeCompare(b.pack) || byName(a, b) : byName);
  return { shown: found.slice(0, Math.max(0, limit)), total: found.length };
}

// The name of a pack in the language of the user (a folder keeps its name).
export function packLabel(pack: string): string {
  return pack === OWN_THEME ? t(`Mes dessins`) : pack;
}
