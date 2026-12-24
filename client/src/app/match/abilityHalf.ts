import { abilityHalf, halvesOf } from '../../core/game/cardHalves';
import { isStackAbility } from '../../core/game/cards';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { useLookedUpPrinting } from '../decks/cardInfo';

export interface AbilityHalf {
  side: 'left' | 'right';
  /** the half's name, such as the door's */
  name: string;
}

/**
 * The half of its source permanent a stack ability belongs to (a Room door's trigger), from the permanent's printing:
 * the ability's source carries both doors' rules merged.
 */
export function useAbilityHalf(item: CardView | null | undefined, view: GameView | null | undefined): AbilityHalf | null {
  const sourceId = item && isStackAbility(item) ? item.sourceCard?.id : undefined;
  const permanent = sourceId ? permanentOf(view, sourceId) : undefined;
  const lookedUp = useLookedUpPrinting(permanent && (permanent.subTypes ?? []).includes('ROOM') ? permanent : null);
  if (!item || !permanent) return null;
  const halves = halvesOf(permanent, permanent.original ?? lookedUp);
  const side = abilityHalf(item, halves);
  return side && halves ? { side, name: halves.halves[side === 'left' ? 0 : 1].name } : null;
}

function permanentOf(view: GameView | null | undefined, id: string): PermanentView | undefined {
  for (const player of view?.players ?? []) {
    const permanent = player.battlefield?.[id];
    if (permanent) return permanent;
  }
  return undefined;
}
