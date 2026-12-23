import { create } from 'zustand';
import type { PlayerLook } from '../../protocol/generated/views';
import { readJson, writeJson } from '../stores/persist';
import { CAREER_SLEEVES, careerSleeveOf, provideRandomSleeves } from '../ui/sleeveArt';

/**
 * The looks a match draws, chosen in this browser: one for the player's own side and one for every opponent. Servers
 * don't carry looks, so the opponent's is the player's choice too. Everything in the cosmetics catalog is available.
 */

const LOOKS_KEY = 'playmage.looks';

export type LookSide = 'mine' | 'theirs';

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

provideRandomSleeves(() => Object.values(CAREER_SLEEVES));

/** A deck sleeve as a look stores it: a catalog sleeve by id (its back is art), a free one by colour. */
export function sleeveIdOf(color: string | undefined): string | undefined {
  if (!color) return undefined;
  const lower = color.toLowerCase();
  return careerSleeveOf(lower) ?? lower;
}

/** The colour of a look's sleeve; null when this client doesn't know it. */
export function sleeveColorOf(id: string | undefined): string | null {
  if (!id) return null;
  if (/^#[0-9a-f]{6}$/i.test(id)) return id.toLowerCase();
  return CAREER_SLEEVES[id] ?? null;
}

/** The sleeve a look wears, or the seat's default when it has none. */
export function playerSleeve(look: PlayerLook | undefined, fallback: string): string {
  return sleeveColorOf(look?.sleeve) ?? fallback;
}

/** Only an identical sleeve uses the contrasting seat colour, so opposing cards stay distinguishable. */
export function opponentSleeve(look: PlayerLook | undefined, mine: string, fallback: string): string {
  const theirs = playerSleeve(look, fallback);
  return theirs.toLowerCase() === mine.toLowerCase() ? fallback : theirs;
}
