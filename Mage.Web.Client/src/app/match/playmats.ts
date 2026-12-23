import type { CSSProperties } from 'react';
import type { CardImageRef } from '../../core/images/imageLinks';
import { catalogOf, onCatalog } from '../ui/cosmeticsCatalog';

/** The neoprene a player's mat is dyed in: the stage's shades, darkest to lightest, and the dye its art takes. */
export interface MatCloth {
  id: string;
  /** 950, 900, 800, 700, 600, 500, 400 */
  shades: [string, string, string, string, string, string, string];
  dye: string;
  /** a catalog playmat, with a painting of its own */
  career?: boolean;
}

/** The plain cloths. */
const FREE_CLOTHS: MatCloth[] = [
  { id: 'green', shades: ['#070c0a', '#0b120f', '#0f1714', '#142019', '#1c2d27', '#27403a', '#3a5a51'], dye: '#2f6b58' },
  { id: 'navy', shades: ['#070a10', '#0b1018', '#0f1520', '#141c2b', '#1c273a', '#28364f', '#3a4c6b'], dye: '#2f4c7a' },
  { id: 'plum', shades: ['#0d080d', '#140c14', '#1a101a', '#231523', '#301d30', '#432943', '#5c3b5c'], dye: '#6b3566' },
  { id: 'oxblood', shades: ['#0e0707', '#160b0b', '#1d0f0e', '#271413', '#361c1a', '#4b2724', '#663934'], dye: '#7a302a' },
  { id: 'teal', shades: ['#060c0d', '#091315', '#0d191b', '#112225', '#182f33', '#224247', '#335b61'], dye: '#2a6b70' },
  { id: 'charcoal', shades: ['#09090a', '#0e0e10', '#141416', '#1b1b1e', '#25252a', '#34343b', '#4a4a53'], dye: '#55555f' },
];

/**
 * Every cloth: the plain ones and the catalog's painted playmats (ui/cosmeticsCatalog.ts: refilled in place when a new
 * catalog arrives).
 */
export const MAT_CLOTHS: MatCloth[] = [...FREE_CLOTHS];

onCatalog((items) => {
  const career = catalogOf('playmat', items).flatMap((item): MatCloth[] => (item.id && item.dye && item.shades?.length === 7
    ? [{ id: item.id, shades: item.shades as MatCloth['shades'], dye: item.dye, career: true }]
    : []));
  MAT_CLOTHS.splice(0, MAT_CLOTHS.length, ...FREE_CLOTHS, ...career);
});

export const DEFAULT_CLOTH = MAT_CLOTHS[0];

export function clothOf(id: string | null | undefined): MatCloth {
  return MAT_CLOTHS.find((cloth) => cloth.id === id) ?? DEFAULT_CLOTH;
}

/** The opponents' half of the table: the same cloth as yours, a darker shade of it, or any cloth by id. */
export type TheirCloth = 'same' | 'shade' | (string & {});

function darken(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 0xff) * (1 - amount));
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}`;
}

/** A darker shade of a cloth, for the opponents' half: the same colour, so the two halves read as one table. */
export function shadeOf(cloth: MatCloth): MatCloth {
  return { ...cloth, id: `${cloth.id}-shade`, shades: cloth.shades.map((shade) => darken(shade, 0.35)) as MatCloth['shades'] };
}

/**
 * The dye of the opponents' half of the table (MatchStage.module.css .theirCloth): the cloth's own shades, darkest at
 * the edges like the stage's, so their cards read the same on it.
 */
export function theirClothBox(cloth: MatCloth): CSSProperties {
  return { '--their-950': cloth.shades[0], '--their-700': cloth.shades[3] } as CSSProperties;
}

/** The cloth the opponents' half is dyed in, or null when it's the same as yours. */
export function theirClothOf(choice: TheirCloth, mine: MatCloth): MatCloth | null {
  if (choice === 'same') return null;
  if (choice === 'shade') return shadeOf(mine);
  const cloth = clothOf(choice);
  return cloth.id === choice && cloth.id !== mine.id ? cloth : null;
}

/**
 * What the table's one print shows: a painted cloth's own painting (with a card for when painted art is off), or a
 * card's art.
 */
export type MatArt = { painting: string; card: CardImageRef | null } | { card: CardImageRef } | null;

/**
 * The art printed across the whole table: none, the cloth's painting (when it has one), the cover of the deck being
 * played, or a chosen card (the deck's cover until one is chosen).
 */
export function matArtOf(choice: 'none' | 'painting' | 'deck' | 'card', cloth: MatCloth, cover: CardImageRef | null, card: CardImageRef | null): MatArt {
  if (choice === 'none') return null;
  if (choice === 'painting' && cloth.career) return { painting: cloth.id, card: cover };
  const shown = choice === 'card' ? card ?? cover : cover;
  return shown ? { card: shown } : null;
}

/** A cloth's swatch: its light middle fading to its dark edge, rimmed in its dye. */
export function clothSwatch(cloth: MatCloth): CSSProperties {
  return { background: `radial-gradient(circle at 50% 40%, ${cloth.shades[4]}, ${cloth.shades[1]})`, borderColor: cloth.dye };
}

const SHADE_NAMES = ['950', '900', '800', '700', '600', '500', '400'];

/** The custom properties that re-dye the match stage (and the mat print) in a cloth. */
export function clothStyle(cloth: MatCloth): CSSProperties {
  const style: Record<string, string> = { '--print-dye': cloth.dye };
  cloth.shades.forEach((shade, index) => {
    style[`--mat-${SHADE_NAMES[index]}`] = shade;
  });
  return style as CSSProperties;
}
