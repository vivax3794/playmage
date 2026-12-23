import type { CardView, GameEventView, PermanentView, StackAbilityView } from '../../protocol/generated/views';

/** What one batch of game events shows on the board: numbers thrown off cards and players, and bolts. */
export interface EventVisuals {
  /** total damage per card or player */
  damage: Map<string, number>;
  /** noncombat damage per card or player: combat damage is shown per strike, where each hit lands (#413) */
  noncombat: Map<string, number>;
  /** life gained per player */
  healed: Map<string, number>;
  /** life lost without damage (paid life, drain), per player */
  drained: Map<string, number>;
  /** noncombat damage, drawn from its source to what it hit */
  bolts: { from: string; to: string }[];
  /** combat damage, once per source and target: where an earned hit spark bursts (B300) */
  hits: { from: string; to: string }[];
}

function add(map: Map<string, number>, id: string | undefined, amount: number | undefined) {
  if (!id || !amount) return;
  map.set(id, (map.get(id) ?? 0) + amount);
}

export function eventVisuals(events: readonly GameEventView[]): EventVisuals {
  const visuals: EventVisuals = { damage: new Map(), noncombat: new Map(), healed: new Map(), drained: new Map(), bolts: [], hits: [] };
  const lost = new Map<string, number>();
  const bolted = new Set<string>();
  const struck = new Set<string>();
  for (const event of events) {
    switch (event.kind) {
      case 'DAMAGE':
        add(visuals.damage, event.targetId, event.amount);
        if (!event.combat) add(visuals.noncombat, event.targetId, event.amount);
        if (!event.combat && event.sourceId && event.targetId && event.sourceId !== event.targetId) {
          const key = `${event.sourceId}>${event.targetId}`;
          if (!bolted.has(key)) {
            bolted.add(key);
            visuals.bolts.push({ from: event.sourceId, to: event.targetId });
          }
        }
        if (event.combat && event.amount && event.sourceId && event.targetId) {
          const key = `${event.sourceId}>${event.targetId}`;
          if (!struck.has(key)) {
            struck.add(key);
            visuals.hits.push({ from: event.sourceId, to: event.targetId });
          }
        }
        break;
      case 'LIFE_GAIN':
        add(visuals.healed, event.playerId ?? event.targetId, event.amount);
        break;
      case 'LIFE_LOSS':
        add(lost, event.playerId ?? event.targetId, event.amount);
        break;
      default:
        break;
    }
  }
  // damage to a player also makes them lose life: show it once, as damage
  for (const [player, amount] of lost) {
    const rest = amount - (visuals.damage.get(player) ?? 0);
    if (rest > 0) visuals.drained.set(player, rest);
  }
  return visuals;
}

/**
 * The planeswalker a resolving ability came from. The Java server names every ability "Ability" and carries its source
 * in `sourceCard`; the name only matches on servers that give the ability its source's name.
 */
export function walkerOf<T extends PermanentView>(ability: CardView, permanents: Iterable<T>): T | undefined {
  const source = (ability as StackAbilityView).sourceCard;
  const ids = new Set([source?.id, ability.cardId].filter((id): id is string => !!id));
  const name = source?.name ?? ability.name;
  for (const permanent of permanents) {
    if (!(permanent.cardTypes ?? []).includes('PLANESWALKER')) continue;
    if (ids.has(permanent.id!) || (permanent.name === name && permanent.controllerId === ability.controllerId)) return permanent;
  }
  return undefined;
}
