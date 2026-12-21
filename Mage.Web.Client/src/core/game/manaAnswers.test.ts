import { describe, expect, it } from 'vitest';
import { isRestrictedAbility, manaAbilityText, savedManaChoice, withManaAnswer, withoutManaAnswer, type ManaAnswer } from './manaAnswers';

const plain = { id: 'a1', text: '1. {T}: Add {C}.' };
const eldrazi = { id: 'a2', text: "2. <i>{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.</i>" };

describe('saved mana answers', () => {
  it('reads an ability choice the same in every game', () => {
    expect(manaAbilityText(plain.text)).toBe('{T}: Add {C}.');
    expect(manaAbilityText('{T}: Add {C}. Eldrazi Temple [3a1] stays')).toBe('{T}: Add {C}. Eldrazi Temple stays');
  });

  it('spots restricted mana', () => {
    expect(isRestrictedAbility(eldrazi.text)).toBe(true);
    expect(isRestrictedAbility(plain.text)).toBe(false);
  });

  it('picks the saved ability for that source and spell only', () => {
    const answers: ManaAnswer[] = [{ source: 'Eldrazi Temple', spell: 'Thought-Knot Seer', ability: manaAbilityText(eldrazi.text) }];
    expect(savedManaChoice(answers, 'Eldrazi Temple', 'Thought-Knot Seer', [plain, eldrazi])).toBe('a2');
    expect(savedManaChoice(answers, 'Eldrazi Temple', 'Lightning Bolt', [plain, eldrazi])).toBeNull();
    expect(savedManaChoice(answers, 'Eldrazi Temple', 'Thought-Knot Seer', [plain])).toBeNull();
  });

  it('keeps one answer per source and spell', () => {
    const first = withManaAnswer([], { source: 'Temple', spell: 'Seer', ability: 'x' });
    const second = withManaAnswer(first, { source: 'Temple', spell: 'Seer', ability: 'y' });
    expect(second).toEqual([{ source: 'Temple', spell: 'Seer', ability: 'y' }]);
    expect(withoutManaAnswer(second, 'Temple', 'Seer')).toEqual([]);
  });
});
