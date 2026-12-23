import type { CSSProperties } from 'react';
import type { CareerCatalogItem, PlayerLook } from '../../protocol/generated/views';
import { catalogItem } from '../ui/cosmeticsCatalog';
import type { MatCloth } from './playmats';

/**
 * The battlefield touches of a player's look, read from the cosmetics catalog: the color of their attack arrows and
 * hit sparks and the stamp pressed on the result when they win. Anything the catalog doesn't know gives nothing, and
 * the table keeps its usual look.
 */

type Lookup = (kind: string, id: string | undefined) => CareerCatalogItem | undefined;

const fromCatalog: Lookup = (kind, id) => catalogItem(kind, id);

const HEX = /^#[0-9a-f]{3,8}$/i;

function colorOf(kind: 'arrow' | 'spark', id: string | undefined, lookup: Lookup): string | null {
  const color = id ? lookup(kind, id)?.color : undefined;
  return color && HEX.test(color) ? color : null;
}

/** A player's attack-arrow color, or null for the usual oxblood. */
export function arrowColorOf(look: PlayerLook | null | undefined, lookup: Lookup = fromCatalog): string | null {
  return colorOf('arrow', look?.arrow, lookup);
}

/** The color of a player's hit sparks, or null for none. */
export function sparkColorOf(look: PlayerLook | null | undefined, lookup: Lookup = fromCatalog): string | null {
  return colorOf('spark', look?.spark, lookup);
}

/** A player's victory stamp (its art is /career-art/stamp/<id>.webp), or null. */
export function stampOf(look: PlayerLook | null | undefined, lookup: Lookup = fromCatalog): string | null {
  const id = look?.stamp;
  return id && lookup('stamp', id) ? id : null;
}

export function stampArt(id: string): string {
  return `/career-art/stamp/${id}.webp`;
}

/**
 * The dye of the opponents' half of the table (MatchStage.module.css .theirCloth): the cloth's own shades, darkest at
 * the edges like the stage's, so their cards read the same on it.
 */
export function theirClothBox(cloth: MatCloth): CSSProperties {
  return { '--their-950': cloth.shades[0], '--their-700': cloth.shades[3] } as CSSProperties;
}

/**
 * Each permanent's arrow color, for the players who earned one: `players` pairs each player's permanent ids with
 * their look. Every permanent is in it (not only attackers), so a stack's lead colors its arrow whichever member attacks.
 */
export function arrowTints(
  players: readonly { look: PlayerLook | null | undefined; permanents: Iterable<string> }[],
  lookup: Lookup = fromCatalog,
): Map<string, string> {
  const tints = new Map<string, string>();
  for (const player of players) {
    const color = arrowColorOf(player.look, lookup);
    if (!color) continue;
    for (const id of player.permanents) tints.set(id, color);
  }
  return tints;
}

/** "a=x,b=,c=y" (player id = value) back into a map of the non-empty values: lookups keyed by text stay stable. */
export function pairsOf(key: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const pair of key.split(',')) {
    const at = pair.indexOf('=');
    if (at > 0 && at < pair.length - 1) pairs.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return pairs;
}
