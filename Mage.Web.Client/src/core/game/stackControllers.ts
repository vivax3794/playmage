import type { CardView, GameView, PlayerView, StackAbilityView } from '../../protocol/generated/views';

/**
 * Stock XMage servers send no controller for stack objects, only for permanents. This works one out for each new
 * stack object, in order:
 * - an ability: the player whose zone holds its source, in this view or the one before;
 * - a copy: the controller of the original still on the stack, else of the object that just resolved and made it;
 * - a card that was in a player's zone in the view before (a spell cast from hand, graveyard or exile): that player;
 * - otherwise the player who held priority in the view before, since only they could have cast or activated it.
 * A controller once worked out stays with the object (`known`, kept per game), as its source may move on.
 */
export function withStackControllers(view: GameView, previous: GameView | null | undefined, known: Map<string, string>): GameView {
  const stack = view.stack;
  if (!stack) return view;
  const filled: Record<string, CardView> = { ...stack };
  let changed = false;
  // copies last: their originals' controllers are worked out first
  const entries = Object.entries(stack).sort(([, a], [, b]) => Number(isCopy(a)) - Number(isCopy(b)));
  for (const [id, card] of entries) {
    if (card.controllerId) continue;
    const controller = known.get(id) ?? inferController(id, card, filled, view, previous, known);
    if (!controller) continue;
    known.set(id, controller);
    filled[id] = { ...card, controllerId: controller };
    changed = true;
  }
  return changed ? { ...view, stack: filled } : view;
}

function isCopy(card: CardView): boolean {
  return !!card.originalIsCopy;
}

function inferController(
  id: string,
  card: CardView,
  stack: Record<string, CardView>,
  view: GameView,
  previous: GameView | null | undefined,
  known: Map<string, string>,
): string | undefined {
  const source = (card as StackAbilityView).sourceCard;
  if (source) {
    const owner = source.controllerId ?? holderOf(source.id, view) ?? holderOf(source.id, previous);
    if (owner) return owner;
  }
  if (isCopy(card)) {
    const original = Object.entries(stack).find(([otherId, other]) => otherId !== id && other.name === card.name && !isCopy(other));
    if (original?.[1].controllerId) return original[1].controllerId;
    const resolved = Object.keys(previous?.stack ?? {}).find((otherId) => !stack[otherId]);
    const maker = resolved ? known.get(resolved) ?? previous?.stack?.[resolved]?.controllerId : undefined;
    if (maker) return maker;
  }
  if (previous) {
    const holder = holderOf(id, previous);
    if (holder) return holder;
    const acting = (previous.players ?? []).find((player) => player.name === previous.priorityPlayerName);
    if (acting?.playerId) return acting.playerId;
  }
  return undefined;
}

/** The player whose battlefield, graveyard, exile or (for the viewer) hand holds the object. */
function holderOf(id: string | undefined, view: GameView | null | undefined): string | undefined {
  if (!id || !view) return undefined;
  if (view.myHand?.[id] && view.myPlayerId) return view.myPlayerId;
  const zones = (player: PlayerView) => [player.battlefield, player.graveyard, player.exile];
  return (view.players ?? []).find((player) => zones(player).some((zone) => zone?.[id]))?.playerId;
}
