import { describe, expect, it } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { abilitySourceName, effectText, isAbilityView } from './effectKey';

const card = (fields: object) => fields as CardView;

describe('effectText', () => {
  it('names the source and resolves {this}', () => {
    expect(effectText(card({ name: 'Ability', sourceName: 'Soul Warden', rules: ['Whenever another creature enters, {this} gains you 1 life.'] })))
      .toBe('Soul Warden: Whenever another creature enters, Soul Warden gains you 1 life.');
  });
  it('reads the source from sourceCard when sourceName is missing', () => {
    expect(abilitySourceName(card({ name: 'Ability', sourceCard: { name: 'Idol of False Gods' } }))).toBe('Idol of False Gods');
  });
  it('drops markup and object ids', () => {
    expect(effectText(card({ name: 'Ability', sourceName: 'X', rules: ["<i>Target</i> <font object_id='1'>Y [3fa]</font>  dies."] })))
      .toBe('X: Target Y dies.');
  });
  it('gives no source for an ability that names none', () => {
    expect(effectText(card({ name: 'Ability', rules: ['Draw a card.'] }))).toBe('Draw a card.');
  });
});

describe('isAbilityView', () => {
  it('tells abilities from cards', () => {
    expect(isAbilityView(card({ name: 'Ability' }))).toBe(true);
    expect(isAbilityView(card({ name: 'Forest', sourceName: 'Forest' }))).toBe(true);
    expect(isAbilityView(card({ name: 'Forest', expansionSetCode: 'M21' }))).toBe(false);
  });
});
