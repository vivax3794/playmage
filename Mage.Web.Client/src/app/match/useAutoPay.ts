import { useEffect, useMemo, useRef } from 'react';
import { commandersByPlayer } from '../../core/game/commander';
import { abilityFor, canAskAbilityChoice, canAskColorChoice, colorChoiceFor, handNeeds, landsPartOf, manaAmount, manaOf, manaTier, nextTap, orderReadings, parseCostOptions, type ManaCostParts, type ManaReach, type ManaSource, type ManaTap } from '../../core/game/autoPay';
import { isStackAbility } from '../../core/game/cards';
import { abilityText, isRestrictedAbility, restrictedChoice, restrictedPlan, savedPays, type ManaAnswer } from '../../core/game/manaAnswers';
import { parsePayment } from '../../core/game/payment';
import { useManaQuestion } from './manaQuestion';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import type { PlayerBoard } from './boardModel';

const TAP_DELAY_MS = 220;

/**
 * Pays mana costs for the player when the payment is unambiguous: taps one source, waits for the server to ask
 * for the rest, and repeats. When the server asks which of a dual land's abilities to use, answers with the color
 * the plan tapped it for. Stops (leaving the payment to the player) as soon as a real choice would be needed or a
 * tap doesn't change what's still owed.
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
  const lastTap = useRef<(ManaTap & {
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
  const { hybrid = false, afterX = true, anyColor = false, painful = false, answers = NO_ANSWERS, poolRestricted = false, onLearned } = options;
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
      const tries = restricted !== null && pays === null && canTry;
      const ability = unrestricted.length === prompt.choices.length
        ? abilityFor(prompt.choices, color)
        : restricted && (pays === true || tries) ? restricted.id
          : restricted && pays === false ? abilityFor(unrestricted, color)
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
    const sources: ManaSource[] = [];
    for (const id of interaction.clickable.keys()) {
      const permanent = permanents.get(id);
      if (!permanent || permanent.tapped || id === payingFor) continue;
      const reach = { anyColor, painful, commander };
      const colors = manaOf(permanent, reach);
      if (colors === undefined) continue;
      const restricted = restrictedPlan(permanent.rules ?? [], savedPays(answers, { source: permanent.name ?? '', spell, activating }));
      const tier = manaTier(permanent, reach);
      sources.push({
        id,
        colors,
        isLand: (permanent.cardTypes ?? []).includes('LAND'),
        tier: restricted?.early ? Math.floor(tier) : tier,
        amount: restricted?.amount ?? manaAmount(permanent),
      });
    }
    // generic mana leaves untapped the colors the rest of the hand still needs this turn
    const handCosts = Object.values(view?.myHand ?? {}).map((card) => (card.manaCostLeftStr ?? []).join(''));
    if (costs.some((cost) => !cost)) return; // lands have nothing to pay: the special payment is the player's
    let next: ManaTap | null = null;
    // a hybrid cost: the reading the plainest sources can pay, and of those the one plain sources cover best
    const tiers = [...new Set(sources.map((source) => source.tier ?? 0))].sort((a, b) => a - b);
    search: for (const tier of tiers) {
      const pool = sources.filter((source) => (source.tier ?? 0) <= tier);
      for (const cost of orderReadings(costs as ManaCostParts[], pool)) {
        const owed = cost.generic + Object.values(cost.colored).reduce((sum, value) => sum + (value ?? 0), 0);
        next = nextTap(cost, pool, handNeeds(handCosts, pool.length - owed));
        if (next) break search;
      }
    }
    if (!next) return;
    const tap = next;
    const tappedPermanent = permanents.get(tap.id);
    const expectAbilityChoice = tappedPermanent ? canAskAbilityChoice(tappedPermanent) : false;
    const expectColorChoice = tappedPermanent ? canAskColorChoice(tappedPermanent) : false;

    const source = tappedPermanent?.name ?? '';

    const timer = setTimeout(() => {
      lastAsk.current = { text, tries: lastAsk.current?.text === text ? lastAsk.current.tries + 1 : 1 };
      lastTap.current = { ...tap, use: { source, spell, activating }, before: text, expectAbilityChoice, expectColorChoice };
      session.click(tap.id);
    }, TAP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled, me, awaitingServer, interaction, prompt, session, view, hybrid, afterX, anyColor, painful, commander, answers, onLearned, canTry]);
}
