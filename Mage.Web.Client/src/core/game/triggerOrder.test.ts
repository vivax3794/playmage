import { describe, expect, it } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { parsePrompt, type Prompt } from './prompt';
import { effectText } from './effectKey';
import { myTriggers, nextTriggerAnswer, planTriggers, savedTriggerOrder, triggerAsk, triggerSnapshot, withTriggerOrder, type TriggerPlan } from './triggerOrder';

/** A trigger as both servers show it: an ability named by its source, with its rules text. */
interface Trigger {
  source: string;
  rule: string;
}

const SPAWN: Trigger = { source: 'Glaring Fleshraker', rule: 'Whenever you cast a colorless spell, create a 0/1 Eldrazi Spawn token.' };
const DRAIN: Trigger = { source: 'Glaring Fleshraker', rule: 'Whenever another colorless creature you control enters, it deals 1 damage to any target.' };
const ECHOES: Trigger = { source: 'Echoes of Eternity', rule: 'Whenever you cast a colorless spell, copy it.' };

/** The question, with each trigger under `ids[i]`. */
function pick(triggers: Trigger[], ids: string[]): Prompt {
  const cards = Object.fromEntries(triggers.map((trigger, i) => [ids[i], { id: ids[i], name: 'Ability', sourceName: trigger.source, rules: [trigger.rule] } as CardView]));
  return parsePrompt('GAME_TARGET', {
    message: 'Pick triggered ability (goes to the stack first)',
    cardsView1: cards,
    targets: ids,
    flag: true,
    options: { queryType: 'PICK_ABILITY' },
  } as never);
}

/**
 * Plays a server's loop against the plan: asks while two or more triggers wait, each pick going on the stack, and
 * returns the stack order. `renumber` names the triggers left by position each time, as the Rust host does.
 */
function stackOrder(triggers: Trigger[], plan: TriggerPlan, renumber: boolean): Trigger[] {
  const waiting = triggers.map((trigger, i) => ({ trigger, id: `id-${i}` }));
  const stack: Trigger[] = [];
  let current: TriggerPlan | null = plan;
  while (waiting.length > 1) {
    const ids = waiting.map((each, i) => (renumber ? `T0.${i}` : each.id));
    const answer = nextTriggerAnswer(current ?? { picks: [] }, pick(waiting.map((each) => each.trigger), ids));
    if (answer === 'wait' || answer === 'mismatch' || answer.command.type !== 'uuid') throw new Error(String(answer));
    const at = ids.indexOf(answer.command.id!);
    stack.push(waiting.splice(at, 1)[0].trigger);
    current = answer.plan;
  }
  return [...stack, ...waiting.map((each) => each.trigger)];
}

describe('trigger order', () => {
  const triggers = [SPAWN, DRAIN, ECHOES];
  const first = pick(triggers, ['id-0', 'id-1', 'id-2']);

  it('asks about a trigger-order question of two or more triggers', () => {
    expect(triggerAsk(first)).toEqual(['id-0', 'id-1', 'id-2']);
    expect(triggerAsk(pick([SPAWN], ['id-0']))).toBeNull();
  });

  it.each([false, true])('puts the triggers on the stack in the planned order (renumbered: %s)', (renumber) => {
    const plan = planTriggers(first, ['id-2', 'id-0', 'id-1']);
    expect(stackOrder(triggers, plan, renumber)).toEqual([ECHOES, SPAWN, DRAIN]);
  });

  it('waits through the targets of a trigger just put on the stack', () => {
    const plan = planTriggers(first, ['id-1', 'id-0', 'id-2']);
    const targets = parsePrompt('GAME_TARGET', { message: 'Select any target', targets: ['bear'], flag: true } as never);
    expect(nextTriggerAnswer(plan, targets)).toBe('wait');
  });

  it('gives back a question about other triggers than planned', () => {
    const plan = planTriggers(first, ['id-0', 'id-1', 'id-2']);
    const other = { ...SPAWN, source: 'Another Source' };
    expect(nextTriggerAnswer(plan, pick([other, DRAIN, ECHOES], ['id-0', 'id-1', 'id-2']))).toBe('mismatch');
    expect(nextTriggerAnswer(plan, pick([SPAWN, DRAIN, ECHOES, ECHOES], ['id-0', 'id-1', 'id-2', 'id-3']))).toBe('mismatch');
  });

  it('takes a batch into the saved order: its effects together, where the first of them was', () => {
    expect(withTriggerOrder([], ['b', 'a', 'b'])).toEqual(['b', 'a']);
    expect(withTriggerOrder(['x', 'a', 'y', 'b', 'z'], ['b', 'a'])).toEqual(['x', 'b', 'a', 'y', 'z']);
    expect(withTriggerOrder(['x', 'y'], ['c', 'x'])).toEqual(['c', 'x', 'y']);
    expect(withTriggerOrder(['x', 'y'], ['c'])).toEqual(['x', 'y', 'c']);
  });

  it('arranges a batch by the saved order, the triggers it doesn\'t know after', () => {
    const cards = (first as Extract<Prompt, { kind: 'target' }>).cards!;
    const effect = (id: string) => effectText(cards[id]);
    expect(savedTriggerOrder(['id-0', 'id-1', 'id-2'], cards, [effect('id-2'), effect('id-0'), effect('id-1')])).toEqual({ order: ['id-2', 'id-0', 'id-1'], known: true });
    expect(savedTriggerOrder(['id-0', 'id-1', 'id-2'], cards, [effect('id-1')])).toEqual({ order: ['id-1', 'id-0', 'id-2'], known: false });
  });

  it('keeps what draws a trigger, known by what it does, without the line about one time it triggered', () => {
    const echoes = {
      id: 'stack-1',
      name: 'Ability',
      abilityType: 'TRIGGERED_NONMANA',
      rules: [ECHOES.rule, '<i>Related objects: [Ornithopter]</i>'],
      sourceCard: { id: 'p1', name: 'Echoes of Eternity', expansionSetCode: 'MH3', cardNumber: '4', controllerId: 'me', counters: [{ name: 'x' }] },
    } as unknown as CardView;
    const snapshot = triggerSnapshot(echoes);
    expect(snapshot.id).toBe(`Echoes of Eternity: ${ECHOES.rule}`);
    expect(snapshot.rules).toEqual([ECHOES.rule]);
    expect(snapshot).toMatchObject({ sourceCard: { name: 'Echoes of Eternity', expansionSetCode: 'MH3', cardNumber: '4' } });
    expect((snapshot as { sourceCard: object }).sourceCard).not.toHaveProperty('counters');
    expect(myTriggers([echoes], 'me')).toEqual([echoes]);
    expect(myTriggers([echoes], 'them')).toEqual([]);
    expect(myTriggers([{ ...echoes, abilityType: 'ACTIVATED_NONMANA' } as CardView], 'me')).toEqual([]);
  });

  it('ends at priority', () => {
    const plan = planTriggers(first, ['id-0', 'id-1', 'id-2']);
    expect(nextTriggerAnswer(plan, parsePrompt('GAME_SELECT', { message: 'Play spells' } as never))).toBe('mismatch');
  });
});
