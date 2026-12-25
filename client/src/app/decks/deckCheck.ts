import { formatRules } from '../../core/decks/formats';
import type { DeckCardLists as WireDeck, DeckValidationResult } from '../../protocol/generated/views';
import { apiOn } from '../connection';
import { t } from '../i18n';

const LISTED_PROBLEMS = 3;

/**
 * The server's check of a deck in a format, or null when it can't check one (a format it doesn't list, its card
 * database still building, a lost connection): the server then decides on the seat itself.
 */
export async function checkDeck(serverId: string, deckType: string, deck: WireDeck): Promise<DeckValidationResult | null> {
  return apiOn(serverId).deckValidate(deckType.trim(), deck).catch(() => null);
}

/** True unless the server says the deck isn't legal in the format. */
export async function mayPlay(serverId: string, deckType: string, deck: WireDeck): Promise<boolean> {
  return (await checkDeck(serverId, deckType, deck))?.valid !== false;
}

/** Throws the server's first problems with the deck when it isn't legal in the format there. */
export async function requireLegal(serverId: string, deckType: string, deck: WireDeck): Promise<void> {
  const result = await checkDeck(serverId, deckType, deck);
  if (result?.valid !== false) return;
  throw new Error(illegalDeck(deck.name || t('deck.check.yourDeck'), formatRules(deckType.trim()).label, result));
}

export function illegalDeck(deckName: string, format: string, result: DeckValidationResult): string {
  const errors = result.errors ?? [];
  const listed = errors.slice(0, LISTED_PROBLEMS).map((error) => `${error.group}: ${error.message}`).join(' · ');
  const more = errors.length - LISTED_PROBLEMS;
  return [
    t('deck.check.illegal', { deck: deckName, format }),
    listed,
    more > 0 ? t('deck.check.more', { count: more }) : '',
  ].filter(Boolean).join(' ');
}
