import { describe, expect, it } from 'vitest';
import type { PermanentView } from '../../protocol/generated/views';
import { parseCost, type ManaCostParts } from './autoPay';
import { manaOptions } from './manaOptions';
import { compare, planPayment, rateChoice, type PlanSource } from './manaPlan';
import arena from './__fixtures__/arenaAutoTap.json';

/**
 * Payments MTG Arena's auto-tap chose in real games (its GRE sends the whole payment for every castable action, in
 * Player.log), each with the untapped mana sources the player had. Auto-pay should pay as well as Arena did by its
 * own rules: the same sources, or others as good (Arena breaks ties between plain lands its own way).
 */

/** Payments whose recorded sources can't pay the cost alone: Arena counted mana the log doesn't show. */
const UNEXPLAINED = new Set(['Activate Idol of False Gods {1}{C} with Crystal Grotto, Eldrazi Spawn, Eldrazi Spawn, Eldrazi Spawn']);

const cards = arena.cards as Record<string, Pick<PermanentView, 'rules' | 'cardTypes' | 'subTypes'>>;

/** The best score of tapping exactly the sources at `tapped`, each for whichever of its abilities rates best. */
function bestWith(cost: ManaCostParts, sources: PlanSource[], tapped: number[]): number[] | null {
  let best: number[] | null = null;
  const choice = sources.map(() => -1);
  const visit = (at: number) => {
    if (at === tapped.length) {
      const rated = rateChoice(cost, sources, choice);
      if (rated && (!best || compare(rated.score, best) > 0)) best = rated.score;
      return;
    }
    sources[tapped[at]].options.forEach((option, index) => {
      if (option.blocked) return;
      choice[tapped[at]] = index;
      visit(at + 1);
    });
    choice[tapped[at]] = -1;
  };
  visit(0);
  return best;
}

describe('planPayment against MTG Arena', () => {
  const payments = arena.payments.map((payment) => ({ ...payment, name: `${payment.action} ${payment.cost} with ${payment.board.join(', ')}` }));

  it.each(payments.filter((payment) => !UNEXPLAINED.has(payment.name)).map((payment) => [payment.name, payment] as const))('%s', (_, payment) => {
    const sources = payment.board.map((name, index) => ({
      id: String(index),
      options: manaOptions({ name, ...cards[name] } as PermanentView, { anyColor: true, painful: true, sacrifice: true }, () => null),
    }));
    const cost = parseCost(payment.cost)!;
    const plan = planPayment(cost, sources);
    expect(plan).not.toBeNull();
    // Arena's sources, each name matched to the first unused one on the board
    const used = new Set<number>();
    const tapped = payment.arena.map((name) => {
      const at = payment.board.findIndex((each, index) => each === name && !used.has(index));
      used.add(at);
      return at;
    });
    const theirs = bestWith(cost, sources, tapped);
    const ours = bestWith(cost, sources, plan!.map((tap) => Number(tap.id)));
    expect(theirs).not.toBeNull();
    expect(compare(ours!, theirs!)).toBe(0);
  });

  it('knows why it skips a payment', () => {
    expect([...UNEXPLAINED].every((name) => payments.some((payment) => payment.name === name))).toBe(true);
  });
});
