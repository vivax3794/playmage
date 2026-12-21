import { describe, expect, it } from 'vitest';
import { isRestrictedAbility, manaAdded, restrictedChoice, restrictedPlan, savedPays, withManaAnswer, withoutManaAnswer } from './manaAnswers';

const plain = { id: 'a1', text: '1. {T}: Add {C}.' };
const eldrazi = { id: 'a2', text: '2. <i>{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.</i>' };

describe('restricted mana', () => {
  it('spots restricted mana and the one ability that makes it', () => {
    expect(isRestrictedAbility(eldrazi.text)).toBe(true);
    expect(isRestrictedAbility(plain.text)).toBe(false);
    expect(restrictedChoice([plain, eldrazi])).toBe(eldrazi);
    expect(restrictedChoice([plain])).toBeNull();
  });

  it('counts the mana an ability makes', () => {
    expect([manaAdded(eldrazi.text), manaAdded('{T}: Add {W} or {U}.'), manaAdded('{T}: Add one mana of any color.')]).toEqual([2, 1, 1]);
  });

  it('plans a source by whether its restricted mana pays', () => {
    const rules = [plain.text, eldrazi.text];
    expect(restrictedPlan(rules, null)).toEqual({ amount: 2, early: true });
    expect(restrictedPlan(rules, true)).toEqual({ amount: 2, early: true });
    expect(restrictedPlan(rules, false)).toEqual({ amount: 1, early: false });
    expect(restrictedPlan(['{T}: Add {C}.'], null)).toBeNull();
  });

  it('keeps one answer per source and spell', () => {
    const first = withManaAnswer([], { source: 'Eldrazi Temple', spell: 'Thought-Knot Seer', pays: false });
    const second = withManaAnswer(first, { source: 'Eldrazi Temple', spell: 'Thought-Knot Seer', pays: true });
    expect(second).toEqual([{ source: 'Eldrazi Temple', spell: 'Thought-Knot Seer', pays: true }]);
    expect(savedPays(second, 'Eldrazi Temple', 'Thought-Knot Seer')).toBe(true);
    expect(savedPays(second, 'Eldrazi Temple', 'Lightning Bolt')).toBeNull();
    expect(withoutManaAnswer(second, 'Eldrazi Temple', 'Thought-Knot Seer')).toEqual([]);
  });
});
