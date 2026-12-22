import type { CardView, PermanentView } from '../../protocol/generated/views';

/**
 * Whether the card's text reads sideways: a battle's front, a Room, a split card, and a half of one cast on the stack.
 * The server marks split cards and their cast halves `rotate`, except an aftermath card in hand; of an aftermath card
 * cast, only the bottom half (its art box AFTERMATH_BOTTOM) reads sideways.
 */
export function landscape(card: CardView | PermanentView): boolean {
  const types = card.cardTypes ?? [];
  if (types.includes('BATTLE')) return true;
  if ((card.subTypes ?? []).includes('ROOM') || ('roomLeftDoor' in card && !!card.roomLeftDoor)) return true;
  return !!card.rotate && card.artRect !== 'AFTERMATH_TOP';
}

/**
 * How far to turn the card's scan, clockwise in degrees, so its text reads the right way up: a quarter turn for a
 * sideways card, back the other way for an aftermath card's bottom half (printed facing the other side), half a turn
 * for a flipped Kamigawa card.
 */
export function readableTurn(card: CardView | PermanentView): 0 | 90 | -90 | 180 {
  if ('flipped' in card && card.flipped) return 180;
  if (card.artRect === 'AFTERMATH_BOTTOM') return -90;
  return landscape(card) ? 90 : 0;
}
