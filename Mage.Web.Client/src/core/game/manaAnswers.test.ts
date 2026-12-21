import { describe, expect, it } from 'vitest';
import { abilityText, isRestrictedAbility, restrictedChoice, savedPays, withManaAnswer, withoutManaAnswer } from './manaAnswers';

const plain = { id: 'a1', text: '1. {T}: Add {C}.' };
const eldrazi = { id: 'a2', text: '2. <i>{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.</i>' };

describe('restricted mana', () => {
  it('spots restricted mana and the one ability that makes it', () => {
    expect(isRestrictedAbility(eldrazi.text)).toBe(true);
    expect(isRestrictedAbility(plain.text)).toBe(false);
    expect(restrictedChoice([plain, eldrazi])).toBe(eldrazi);
    expect(restrictedChoice([plain])).toBeNull();
  });

  it('keeps one answer per source, spell and use', () => {
    const casting = { source: 'Eldrazi Temple', ability: abilityText(eldrazi.text), spell: 'Idol of False Gods', activating: false };
    const activating = { ...casting, activating: true };
    const first = withManaAnswer([], { ...casting, pays: false });
    const second = withManaAnswer(withManaAnswer(first, { ...casting, pays: true }), { ...activating, pays: false });
    expect(second).toEqual([{ ...casting, pays: true }, { ...activating, pays: false }]);
    expect(savedPays(second, casting)).toBe(true);
    expect(savedPays(second, activating)).toBe(false);
    expect(savedPays(second, { ...casting, spell: 'Lightning Bolt' })).toBeNull();
    expect(withoutManaAnswer(second, casting)).toEqual([{ ...activating, pays: false }]);
  });

  it('shows an ability as its rules text reads', () => {
    expect(abilityText(eldrazi.text)).toBe('{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.');
  });
});
