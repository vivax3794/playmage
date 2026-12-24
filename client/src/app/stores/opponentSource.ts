import type { DeckCardLists as WireDeck } from '../../protocol/generated/views';

const MIRROR = 'mirror';

/**
 * The AI's deck, from the id kept in the AI options: a deck of the roster (saved, starter, format deck, or null for a
 * random pick), or a copy of the player's own deck.
 */
export type OpponentSource =
  | { kind: 'roster'; id: string | null }
  | { kind: 'mirror' };

export function opponentSource(id: string | null): OpponentSource {
  return id === MIRROR ? { kind: 'mirror' } : { kind: 'roster', id };
}

export const MIRROR_OPPONENT_ID = MIRROR;

/** True for a wire deck shaped like a commander deck: its commander (one or two) in the sideboard, and 99 or so cards. */
export function looksCommander(deck: WireDeck): boolean {
  const count = (cards: WireDeck['cards']) => (cards ?? []).reduce((sum, card) => sum + (card.amount ?? 0), 0);
  const side = count(deck.sideboard);
  return side >= 1 && side <= 2 && count(deck.cards) + side >= 98;
}
