import { configuredImageProxy, proxiedScryfallUrl } from '../../core/images/imageProxy';
import { catalogOf, onCatalog } from './cosmeticsCatalog';

/**
 * Sleeves: what a player's hidden cards show and the rim round their cards face down. One list, stored by id:
 * - a plain dye by its colour ("#20302b"), with the woven back in that colour;
 * - a painted back by design ("back-orrery"), on a brown dye;
 * - the classic Magic back ("classic");
 * - a catalog sleeve by its catalog id, with its painted back;
 * - "random": any of them, a steady pick per game.
 * Painted backs need the painted-art setting; without it they show the woven back in their dye.
 */

export const PLAIN_SLEEVES = ['#20302b', '#1f2a44', '#3b1f2b', '#4a2a17', '#2c2c2e', '#3e3a2a', '#24403f', '#5a2320'] as const;

export const BACK_DESIGNS = [
  'stitch-hand', 'stitched-rings', 'quiet', 'rosette', 'woven', 'sunburst', 'deck-stack', 'rings-five',
  'die-laurel', 'damask', 'world-tree', 'moon-peaks', 'labyrinth', 'orrery', 'knotwork', 'lantern',
] as const;

export const CLASSIC_SLEEVE = 'classic';
export const RANDOM_SLEEVE = 'random';
export const DEFAULT_SLEEVE = 'back-stitch-hand';

const DESIGN_PREFIX = 'back-';
const PAINTED_DYE = '#4a2a17';
const CLASSIC_DYE = '#15110e';
const HEX = /^#[0-9a-f]{6}$/i;

/** The original Magic card back as Scryfall serves it (its default card_back_id), through the image proxy if any. */
export const CLASSIC_BACK = proxiedScryfallUrl(
  'https://backs.scryfall.io/large/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg',
  configuredImageProxy(),
);

/** Catalog sleeves, id to dye: filled from the cosmetics catalog so sleeves resolve without React. */
const catalogSleeves = new Map<string, string>();

onCatalog((items) => {
  catalogSleeves.clear();
  for (const sleeve of catalogOf('sleeve', items)) {
    if (sleeve.id && sleeve.color) catalogSleeves.set(sleeve.id, sleeve.color.toLowerCase());
  }
});

export interface Sleeve {
  /** the dye: the rim round a hidden card, and the woven back's colour */
  color: string;
  /** the back's picture; null for the woven back */
  back: string | null;
  /** the back is painted art, shown only with painted art on */
  painted: boolean;
}

export type SleeveKind = 'plain' | 'design' | 'classic' | 'catalog';

export function sleeveKind(id: string): SleeveKind | null {
  if (id === CLASSIC_SLEEVE) return 'classic';
  if (id.startsWith(DESIGN_PREFIX) && (BACK_DESIGNS as readonly string[]).includes(id.slice(DESIGN_PREFIX.length))) return 'design';
  if (catalogSleeves.has(id)) return 'catalog';
  if (HEX.test(id)) return 'plain';
  return null;
}

/** A sleeve id's dye and back. Unknown ids (a catalog that hasn't loaded, "random" unpicked) wear the default. */
export function sleeveOf(id: string | undefined): Sleeve {
  const kind = id ? sleeveKind(id) : null;
  if (!id || !kind) return sleeveOf(DEFAULT_SLEEVE);
  switch (kind) {
    case 'classic':
      return { color: CLASSIC_DYE, back: CLASSIC_BACK, painted: false };
    case 'design':
      return { color: PAINTED_DYE, back: `/card-back/${id.slice(DESIGN_PREFIX.length)}.webp`, painted: true };
    case 'catalog':
      return { color: catalogSleeves.get(id)!, back: `/career-art/sleeve/${id}.webp`, painted: true };
    case 'plain': {
      const color = id.toLowerCase();
      // decks once stored catalog sleeves by their dye
      const catalogId = [...catalogSleeves].find(([, dye]) => dye === color)?.[0];
      return catalogId ? sleeveOf(catalogId) : { color, back: null, painted: false };
    }
  }
}

/** The picture on a hidden card in this sleeve, or null for the woven back. */
export function sleeveBack(id: string | undefined, paintedArt: boolean): string | null {
  const { back, painted } = sleeveOf(id);
  return back && (paintedArt || !painted) ? back : null;
}

/** Whether two sleeves look the same on the table. */
export function sameSleeve(a: string | undefined, b: string | undefined): boolean {
  const left = sleeveOf(a);
  const right = sleeveOf(b);
  return left.color === right.color && left.back === right.back;
}

/** Every sleeve, in the pickers' order. */
export function allSleeves(): string[] {
  return [...PLAIN_SLEEVES, ...BACK_DESIGNS.map((design) => `${DESIGN_PREFIX}${design}`), CLASSIC_SLEEVE, ...catalogSleeves.keys()];
}

/** A chosen sleeve as worn: "random" picks one of every sleeve, the same one for the same seed (a game and a deck). */
export function wornSleeve(id: string, seed: string): string {
  if (id !== RANDOM_SLEEVE) return id;
  const pool = allSleeves();
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return pool[hash % pool.length];
}
