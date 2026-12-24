import { create } from 'zustand';
import { readJson, writeJson } from '../stores/persist';
import { DEFAULT_SLEEVE, PLAIN_SLEEVES, sameSleeve, sleeveOf, wornSleeve } from '../ui/sleeves';

/**
 * The looks a match draws, chosen in this browser: one for the player's own side and one for every opponent. Servers
 * don't carry looks, so the opponent's is the player's choice too. Everything in the cosmetics catalog is available.
 */

const LOOKS_KEY = 'playmage.looks';

export type LookSide = 'mine' | 'theirs';

export interface PlayerLook {
  /** a sleeve id (ui/sleeves.ts) */
  sleeve?: string;
}

interface LooksState {
  mine: PlayerLook;
  theirs: PlayerLook;
  choose(side: LookSide, patch: Partial<PlayerLook>): void;
}

const saved = readJson<{ mine?: PlayerLook; theirs?: PlayerLook }>(LOOKS_KEY, {});

export const useLooks = create<LooksState>((set, get) => ({
  mine: saved.mine ?? {},
  theirs: saved.theirs ?? {},
  choose(side, patch) {
    const next = { ...get()[side], ...patch };
    for (const key of Object.keys(patch) as (keyof PlayerLook)[]) if (patch[key] === undefined) delete next[key];
    set({ [side]: next });
    const { mine, theirs } = get();
    writeJson(LOOKS_KEY, { mine, theirs });
  },
}));

/** The sleeve decks without one of their own wear. */
export function useDefaultSleeve(): string {
  return useLooks((state) => state.mine.sleeve) ?? DEFAULT_SLEEVE;
}

/** A plain dye unlike `mine`, for opponents who'd otherwise wear the same sleeve. */
export function contrastingSleeve(mine: string): string {
  const color = sleeveOf(mine).color;
  return PLAIN_SLEEVES.find((dye) => dye !== color && dye !== PLAIN_SLEEVES[0]) ?? PLAIN_SLEEVES[2];
}

/** The opponents' sleeve: their look's (random picked per player and game), unless it looks like mine. */
export function opponentSleeve(look: PlayerLook | undefined, mine: string, seed: string): string {
  const theirs = look?.sleeve ? wornSleeve(look.sleeve, seed) : undefined;
  return theirs && !sameSleeve(theirs, mine) ? theirs : contrastingSleeve(mine);
}
