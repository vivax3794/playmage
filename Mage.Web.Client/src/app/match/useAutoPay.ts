import { useEffect, useMemo, useRef } from 'react';
import { commandersByPlayer } from '../../core/game/commander';
import { abilityFor, canAskAbilityChoice, canAskColorChoice, colorChoiceFor, handNeeds, landsPartOf, parseCostOptions, type ManaColor, type ManaCostParts, type ManaReach } from '../../core/game/autoPay';
import { isStackAbility } from '../../core/game/cards';
import { abilityText, isRestrictedAbility, restrictedChoice, savedPays, type ManaAnswer } from '../../core/game/manaAnswers';
import { manaOptions } from '../../core/game/manaOptions';
import { bestPlan, type PlanSource } from '../../core/game/manaPlan';
import { parsePayment } from '../../core/game/payment';
import { useManaQuestion } from './manaQuestion';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import type { PlayerBoard } from './boardModel';

const TAP_DELAY_MS = 220;

/**
 * Pays mana costs for the player: plans the whole payment (see planPayment), taps its first source, waits for the
 * server to ask for the rest, and plans again. When the server asks which of a source's abilities to use, answers
 * with the planned one. Stops (leaving the payment to the player) when nothing pays, a real choice would be needed,
 * or a tap doesn't change what's still owed.
 */
export interface AutoPayOptions extends ManaReach {
  /** hybrid, twobrid and Phyrexian symbols (Phyrexian with mana only) */
  hybrid?: boolean;
  /** the cost of a spell whose X was just announced */
  afterX?: boolean;
  /** what the deck's games learned about sources' restricted mana */
  answers?: readonly ManaAnswer[];
  /** mana already in the pool is spent only when it's of one kind (Settings: Use floating mana automatically, off) */
  poolRestricted?: boolean;
  /** restricted mana nothing is known about is tried, and what the try shows is passed here; without it, the player is asked */
  onLearned?(answer: ManaAnswer): void;
}

const NO_ANSWERS: readonly ManaAnswer[] = [];

export function useAutoPay(session: GameSession, state: GameSessionState, me: PlayerBoard | null, enabled: boolean, options: AutoPayOptions = {}) {
  const lastAsk = useRef<{ text: string; tries: number } | null>(null);
  const lastTap = useRef<({
    id: string;
    /** the color the plan has it make */
    color: ManaColor;
    /** the plan taps it for its restricted ability */
    restricted: boolean;
    /** the source, and what it pays for */
    use: Pick<ManaAnswer, 'source' | 'spell' | 'activating'>;
    /** what the payment asked for when the source was tapped */
    before: string;
    answered?: boolean;
    /** its restricted ability is being tried: whether the payment then asks for less than `before` tells if it pays */
    trying?: { before: string; ability: string };
    expectAbilityChoice: boolean;
    expectColorChoice: boolean;
  }) | null>(null);
  /** the player announced X for the spell being paid */
  const xAnnounced = useRef(false);
  const { interaction, awaitingServer, view } = state;
  const prompt = interaction.prompt;
  const { hybrid = false, afterX = true, anyColor = false, painful = false, sacrifice = false, answers = NO_ANSWERS, poolRestricted = false, onLearned } = options;
  // the server spends the tried mana by itself only into an empty pool while restricted (`ManaPool.autoPaymentRestricted`)
  const pool = me?.player.manaPool;
  const poolEmpty = !pool || Object.values(pool).every((amount) => !amount);
  const canTry = !!onLearned && (!poolRestricted || poolEmpty);
  const commander = useMemo(() => !!state.playerId && commandersByPlayer(view).has(state.playerId), [view, state.playerId]);

  useEffect(() => {
    if (prompt?.kind === 'amount' && /announce the value for/i.test(prompt.text)) xAnnounced.current = true;
    else if (interaction.mode === 'priority') xAnnounced.current = false;
    const asking = useManaQuestion.getState();
    if (!awaitingServer && asking.question && prompt?.kind !== 'chooseAbility') useManaQuestion.setState({ question: null });
    if (!awaitingServer && asking.cancelling && prompt?.kind !== 'chooseAbility') {
      useManaQuestion.setState({ cancelling: false });
      // the player cancelled the spell from the ability question: declining it took the server back to the payment
      if (prompt?.kind === 'playMana') {
        lastTap.current = null;
        void session.respond({ type: 'boolean', value: false }).catch(() => undefined);
        return;
      }
    }
    // the server asks which mana ability of the land we just tapped: the one making the planned color. Restricted
    // mana ("Spend this mana only…") goes by what the deck's games learned, else is tried when the payment would show
    // whether it pays, else is the player's question.
    if (enabled && !awaitingServer && prompt?.kind === 'chooseAbility' && lastTap.current?.expectAbilityChoice && !lastTap.current.answered) {
      const { color, use, before } = lastTap.current;
      const restricted = restrictedChoice(prompt.choices);
      const unrestricted = prompt.choices.filter((choice) => !isRestrictedAbility(choice.text));
      const pays = savedPays(answers, use);
      const tries = lastTap.current.restricted && restricted !== null && pays === null && canTry;
      const ability = !lastTap.current.restricted ? abilityFor(unrestricted, color)
        : restricted && (pays === true || tries) ? restricted.id
          : null;
      const trying = tries && restricted ? { before, ability: abilityText(restricted.text) } : undefined;
      lastTap.current = ability ? { ...lastTap.current, answered: true, trying } : null;
      if (ability) void session.respond({ type: 'uuid', id: ability }).catch(() => undefined);
      else if (restricted) useManaQuestion.setState({ question: { ...use, ability: abilityText(restricted.text) } });
      return;
    }
    // a try of restricted mana: it paid when the payment then asked for less, or ended; else back out of the cast
    // (both servers put the game back as it was, the source untapped) before anything else is tapped
    const tried = lastTap.current;
    if (tried?.trying && !awaitingServer && prompt?.kind !== 'chooseAbility') {
      const pays = !(prompt?.kind === 'playMana' && prompt.text === tried.trying.before);
      lastTap.current = null;
      onLearned?.({ ...tried.use, ability: tried.trying.ability, pays });
      if (!pays) {
        lastAsk.current = null;
        void session.respond({ type: 'boolean', value: false }).catch(() => undefined);
        return;
      }
    }
    // ...or which color an any-color source should make (never hijack another source's color choice like Three Tree City)
    if (enabled && !awaitingServer && prompt?.kind === 'chooseChoice' && prompt.choice.manaColorChoice && lastTap.current?.expectColorChoice) {
      const color = colorChoiceFor(prompt.choice.choices ?? [], lastTap.current.color);
      lastTap.current = null;
      if (color) void session.respond({ type: 'string', value: color }).catch(() => undefined);
      return;
    }
    if (!enabled || !me || awaitingServer || interaction.mode !== 'payMana' || prompt?.kind !== 'playMana' || prompt.isX || (xAnnounced.current && !afterX)) {
      if (interaction.mode !== 'payMana') {
        lastAsk.current = null;
        if (prompt?.kind !== 'chooseAbility' && prompt?.kind !== 'chooseChoice') lastTap.current = null;
      }
      return;
    }
    // a new payment request: the last tap was answered, so a later ability question is the player's own
    lastTap.current = null;
    const text = prompt.text;
    // the same request again after a tap means the tap didn't help: hand the payment back to the player
    if (lastAsk.current?.text === text && lastAsk.current.tries >= 1) return;
    const readings = parseCostOptions(text, hybrid);
    if (!readings) return;

    const permanents = new Map(me.back.concat(me.front).flatMap((group) => group.members).map((permanent) => [permanent.id!, permanent]));
    // delve, convoke, improvise: lands pay what those can't, and the rest waits for the player's own choice of cards
    const untapped = (type: string) => [...permanents.values()].filter((permanent) => !permanent.tapped && (permanent.cardTypes ?? []).includes(type as never)).length;
    const payers = { graveyard: Object.keys(me.player.graveyard ?? {}).length, creatures: untapped('CREATURE'), artifacts: untapped('ARTIFACT') };
    const costs = readings.map((fullCost) => (prompt.specialLabel ? landsPartOf(fullCost, prompt.specialLabel, payers) : fullCost));
    // a manland paying for its own animation must not tap itself: it would come alive tapped
    const payingFor = parsePayment(prompt).sourceId;
    // spells that care about the colors of mana spent (Converge, Sunburst, Adamant) are left to the player (#477)
    const stackCard = payingFor ? view?.stack?.[payingFor] : undefined;
    const spell = stackCard?.name ?? parsePayment(prompt).sourceName;
    // an ability on the stack, or a permanent's (a mana ability with a cost never goes on the stack): not a cast
    const activating = stackCard ? isStackAbility(stackCard) : !!payingFor && permanents.has(payingFor);
    if (stackCard?.rules?.some((rule) => /\bconverge\b|colors? of mana spent|\bsunburst\b|\badamant\b/i.test(rule))) return;
    if (costs.some((cost) => !cost)) return; // lands have nothing to pay: the special payment is the player's
    const reach = { anyColor, painful, sacrifice, commander };
    const sources: PlanSource[] = [];
    for (const id of interaction.clickable.keys()) {
      const permanent = permanents.get(id);
      if (!permanent || permanent.tapped || id === payingFor) continue;
      const source = permanent.name ?? '';
      const options = manaOptions(permanent, reach, () => savedPays(answers, { source, spell, activating }));
      if (options.length > 0) sources.push({ id, options });
    }
    // the colors the rest of the hand still needs this turn stay untapped when they can
    const handCosts = Object.values(view?.myHand ?? {}).map((card) => (card.manaCostLeftStr ?? []).join(''));
    const fewest = Math.min(...(costs as ManaCostParts[]).map((cost) => cost.generic + Object.values(cost.colored).reduce((sum, value) => sum + (value ?? 0), 0)));
    const best = bestPlan(costs as ManaCostParts[], sources, handNeeds(handCosts, sources.length - fewest));
    if (!best || best.plan.length === 0) return;
    // the plan is made again after each tap, from what the server then still asks for
    const next = best.plan[0];
    const tappedPermanent = permanents.get(next.id);
    const expectAbilityChoice = !!tappedPermanent && (canAskAbilityChoice(tappedPermanent) || (sources.find((each) => each.id === next.id)?.options.length ?? 0) > 1);
    const expectColorChoice = !!tappedPermanent && canAskColorChoice(tappedPermanent);
    const tap = { id: next.id, color: next.colors[0], restricted: next.option.restricted, trial: next.option.trial };
    const source = tappedPermanent?.name ?? '';

    const timer = setTimeout(() => {
      lastAsk.current = { text, tries: lastAsk.current?.text === text ? lastAsk.current.tries + 1 : 1 };
      lastTap.current = { ...tap, use: { source, spell, activating }, before: text, expectAbilityChoice, expectColorChoice };
      session.click(tap.id);
    }, TAP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled, me, awaitingServer, interaction, prompt, session, view, hybrid, afterX, anyColor, painful, sacrifice, commander, answers, onLearned, canTry]);
}
