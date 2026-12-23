import type { GameView, PermanentView, StackAbilityView } from '../../protocol/generated/views';

/** Permanents as they were last seen on the battlefield, by id. */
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
 * The permanents that stack abilities in `next` come from, as last seen on the battlefield, for each source that has
 * left it (sacrificed to pay for its ability, or gone since). The server builds such a source from its new zone, so
 * what the ability counts on it (its counters, the X it was cast with) is lost there. A source stays remembered while
 * an ability of it is on the stack. Returns `known` itself when nothing changed.
 */
export function rememberSources(known: LastKnown, previous: GameView | null | undefined, next: GameView): LastKnown {
  const stack = Object.values(next.stack ?? {}) as StackAbilityView[];
  const now = permanentsById(next);
  const before = permanentsById(previous);
  const remembered: Record<string, PermanentView> = {};
  for (const item of stack) {
    const sourceId = item.sourceCard?.id;
    if (!sourceId || now.has(sourceId)) continue;
    const last = known[sourceId] ?? before.get(sourceId);
    if (last) remembered[sourceId] = last;
  }
  const ids = Object.keys(remembered);
  const same = ids.length === Object.keys(known).length && ids.every((id) => known[id] === remembered[id]);
  return same ? known : ids.length === 0 ? NO_LAST_KNOWN : remembered;
}
