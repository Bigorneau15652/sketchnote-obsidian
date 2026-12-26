// Emojis: finds the emojis of a text (the ones of the panel of Windows, the Windows key and the dot) and gives the name of the file of each one. Pure module: no page, no
// application. A text counts as emojis only when it holds nothing else than emojis and spaces, so that a copied sentence is never turned into pictures.

// The most emojis that one paste or one entry makes.
export const MAX_EMOJIS = 12;

// One emoji, as one unit: a flag (two regional letters), a key (a digit and the keycap), a tag flag, or a pictograph with its variation, its skin tone and the ones joined to it.
const UNIT = /\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*/gu;

// What makes a pictograph an emoji: it is drawn as a picture by default, or it asks for it (a variation selector), or it is a flag or a key. The copyright sign and its like are not.
const ASKS_FOR_PICTURE = /\p{Emoji_Presentation}|\uFE0F|\u20E3|\p{Regional_Indicator}{2}/u;

// Returns the emojis of a text, one by one, or null when the text is empty, holds anything else than emojis and spaces, or holds more than MAX_EMOJIS.
export function emojiClusters(text: string): string[] | null {
  if (typeof text !== `string` || text.length === 0 || text.length > 400) return null;
  const found = text.match(UNIT) ?? [];
  if (found.length === 0 || found.length > MAX_EMOJIS) return null;
  if (found.some((unit) => !ASKS_FOR_PICTURE.test(unit))) return null;
  if (text.replace(UNIT, ``).replace(/[\s\uFE0F\u200D]/gu, ``) !== ``) return null;
  return found;
}

// Returns the name of the file of the picture of an emoji: the numbers of its characters, so that the same emoji always has the same file.
export function emojiFileName(cluster: string): string {
  const codes: string[] = [];
  for (const ch of cluster) codes.push((ch.codePointAt(0) ?? 0).toString(16));
  return `emoji-${codes.join(`-`)}.png`;
}
