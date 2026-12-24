import type { GameView, PermanentView, StackAbilityView } from '../../protocol/generated/views';

/** Permanents that left the battlefield, as last seen there, by id (a card keeps its id in its new zone). */
export type LastKnown = Readonly<Record<string, PermanentView>>;

export const NO_LAST_KNOWN: LastKnown = {};

function permanentsById(view: GameView | null | undefined): Map<string, PermanentView> {
  const found = new Map<string, PermanentView>();
  for (const player of view?.players ?? []) {
    for (const [id, permanent] of Object.entries(player.battlefield ?? {})) found.set(id, permanent);
  }
  return found;
}

/**
 * The permanents that have left the battlefield this turn, as last seen there. The server shows a card in its new
 * zone as it is there, so what it had on the battlefield (its power, counters, damage, the X it was cast with) is
 * lost, while the rules still look back at it ("damage equal to its power"). A permanent is kept until the turn ends,
 * and after that while an ability of it is on the stack; one back on the battlefield is forgotten. Returns `known`
 * itself when nothing changed.
 */
export function rememberDeparted(known: LastKnown, previous: GameView | null | undefined, next: GameView): LastKnown {
  const now = permanentsById(next);
  const newTurn = !!previous && previous.turn !== next.turn;
  const sources = new Set((Object.values(next.stack ?? {}) as StackAbilityView[]).map((item) => item.sourceCard?.id));
  const kept: Record<string, PermanentView> = {};
  for (const [id, permanent] of Object.entries(known)) {
    if (!now.has(id) && (!newTurn || sources.has(id))) kept[id] = permanent;
  }
  for (const [id, permanent] of permanentsById(previous)) {
    if (!now.has(id)) kept[id] = permanent;
  }
  const ids = Object.keys(kept);
  const same = ids.length === Object.keys(known).length && ids.every((id) => known[id] === kept[id]);
  return same ? known : ids.length === 0 ? NO_LAST_KNOWN : kept;
}
