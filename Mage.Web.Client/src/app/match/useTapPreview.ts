import { useEffect, useMemo } from 'react';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { parseCostOptions, type ManaReach } from '../../core/game/autoPay';
import { planAutoPay } from '../../core/game/autoPayPlan';
import { commandersByPlayer } from '../../core/game/commander';
import type { GameSessionState } from '../../core/game/gameSession';
import type { ManaAnswer } from '../../core/game/manaAnswers';
import type { PlayerBoard } from './boardModel';
import { useMatchUi, type TapPreview } from './matchUi';

export interface TapPreviewOptions extends ManaReach {
  hybrid?: boolean;
  answers?: readonly ManaAnswer[];
}

const NO_ANSWERS: readonly ManaAnswer[] = [];

/**
 * The permanents auto-pay would tap to cast `card` from hand: 'try' for restricted mana it would try, 'tap' for the
 * rest. Null when auto-pay wouldn't pay for it (no cost it reads, X, colors of mana spent that matter, nothing pays).
 * The cost is the printed one: reductions and additional costs show once the payment starts.
 */
export function tapPreviewFor(card: CardView, permanents: readonly PermanentView[], view: GameView | null | undefined, options: TapPreviewOptions): TapPreview | null {
  const readings = parseCostOptions((card.manaCostLeftStr ?? []).join(''), options.hybrid ?? false);
  if (!readings) return null;
  if ((card.rules ?? []).some((rule) => /\bconverge\b|colors? of mana spent|\bsunburst\b|\badamant\b/i.test(rule))) return null;
  const best = planAutoPay({
    readings,
    permanents: permanents.filter((permanent) => !permanent.tapped),
    reach: options,
    answers: options.answers ?? NO_ANSWERS,
    spell: card.name ?? '',
    activating: false,
    handCosts: Object.values(view?.myHand ?? {}).filter((other) => other.id !== card.id).map((other) => (other.manaCostLeftStr ?? []).join('')),
  });
  return best && Object.fromEntries(best.plan.map((tap) => [tap.id, tap.option.trial ? 'try' : 'tap']));
}

/** Marks on the table what auto-pay would tap for the hand card the player hovers or drags, while they could cast it. */
export function useTapPreview(state: GameSessionState, me: PlayerBoard | null, enabled: boolean, options: TapPreviewOptions = {}) {
  const { view, interaction, awaitingServer, playerId } = state;
  const hoveredId = useMatchUi((ui) => ui.dragging ?? ui.zoom?.card.id ?? null);
  const { hybrid, anyColor, painful, sacrifice, answers } = options;
  const commander = useMemo(() => !!playerId && commandersByPlayer(view).has(playerId), [view, playerId]);
  const preview = useMemo(() => {
    const card = hoveredId ? view?.myHand?.[hoveredId] : undefined;
    if (!enabled || !me || !card || awaitingServer || interaction.mode !== 'priority' || !interaction.clickable.has(card.id!)) return null;
    const permanents = me.back.concat(me.front).flatMap((group) => group.members);
    return tapPreviewFor(card, permanents, view, { hybrid, anyColor, painful, sacrifice, commander, answers });
  }, [enabled, me, hoveredId, view, awaitingServer, interaction, hybrid, anyColor, painful, sacrifice, commander, answers]);
  useEffect(() => useMatchUi.setState({ tapPreview: preview }), [preview]);
  useEffect(() => () => useMatchUi.setState({ tapPreview: null }), []);
}
