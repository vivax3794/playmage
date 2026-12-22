import { describe, expect, it } from 'vitest';
import { formatRule, plainRule } from './rulesText';

/** Lines as the Java server sent them in the board scenarios (src/app/dev/captures). */
describe('formatRule', () => {
  it('sets a Saga chapter apart, with its flavor word', () => {
    const rule = formatRule('I, II - <i>Heavenly Strike</i> &mdash; Tap target creature an opponent controls. Put a stun counter on it.');
    expect(rule.lead).toEqual({ kind: 'chapter', label: 'I, II' });
    expect(rule.flavor).toBe('Heavenly Strike');
    expect(rule.parts).toEqual([{ text: 'Tap target creature an opponent controls. Put a stun counter on it.', reminder: false }]);
  });

  it('sets a loyalty cost apart and keeps reminder text in italics', () => {
    const rule = formatRule('0: Proliferate. <i>(Choose any number of permanents and/or players, then give each another counter of each kind already there.)</i>');
    expect(rule.lead).toEqual({ kind: 'loyalty', label: '0' });
    expect(rule.parts.map((part) => part.reminder)).toEqual([false, true]);
    expect(formatRule('-1: Create a 3/3 green Beast creature token.').lead).toEqual({ kind: 'loyalty', label: '−1' });
  });

  it('lists a modal spell\'s modes as bullets', () => {
    const rule = formatRule('Choose two &mdash;<br>&bull Target player creates X 0/1 colorless Eldrazi Spawn creature tokens.<br>&bull Target player scries X, then draws a card.<br>&bull Exile target creature with mana value X or less.');
    expect(rule.parts).toEqual([{ text: 'Choose two —', reminder: false }]);
    expect(rule.modes.map((mode) => mode[0].text)).toEqual([
      'Target player creates X 0/1 colorless Eldrazi Spawn creature tokens.',
      'Target player scries X, then draws a card.',
      'Exile target creature with mana value X or less.',
    ]);
  });

  it('keeps a line break that lists no modes in the text', () => {
    const rule = formatRule('Tap target permanent. <br>Draw a card.');
    expect(rule.modes).toEqual([]);
    expect(plainRule(rule)).toBe('Tap target permanent. Draw a card.');
  });

  it('marks the server\'s chosen-mode note', () => {
    const rule = formatRule("<span color='green'><i>Chosen mode: target player scries X, then draws a card.</i></span>");
    expect(rule.chosen).toBe(true);
    expect(plainRule(rule)).toBe('target player scries X, then draws a card.');
  });

  it('leaves an ordinary line as it is, ability word and all', () => {
    const rule = formatRule('<i>Dragonfire Dive</i> &mdash; During your turn, Summon: Bahamut and other Knights you control have flying.');
    expect(rule.lead).toBeNull();
    expect(rule.flavor).toBe('Dragonfire Dive');
    expect(formatRule('Flying').parts).toEqual([{ text: 'Flying', reminder: false }]);
  });
});
