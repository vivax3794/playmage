import { describe, expect, it } from 'vitest';
import type { PermanentView } from '../../protocol/generated/views';
import { counterBadges, isImpending, ownNumber, sagaChapter, toRoman } from './counters';

/** History of Benalia's chapters, as the Java server sends them. */
const SAGA = [
  '<i>(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)</i> ',
  'I, II - Create a 2/2 white Knight creature token with vigilance.',
  'III - Knights you control get +2/+1 until end of turn.',
];

describe('counterBadges', () => {
  const permanent = (counters: { name: string; count: number }[], extra: Partial<PermanentView> = {}) => ({ counters, cardTypes: ['CREATURE'], rules: [], ...extra }) as PermanentView;

  it('prints +1/+1 counters as they are and gives the others a symbol', () => {
    const badges = counterBadges(permanent([{ name: '+1/+1', count: 2 }, { name: '-1/-1', count: 1 }, { name: 'stun', count: 1 }, { name: 'finality', count: 1 }, { name: 'empty', count: 0 }]));
    expect(badges.map((badge) => [badge.kind, badge.label, badge.showCount])).toEqual([
      ['pt', '+1/+1', true],
      ['pt', '−1/−1', false],
      ['stun', '', false],
      ['finality', '', false],
    ]);
    expect(badges[2].word).toBe('stun');
  });

  it('always shows how many time counters, and keeps unknown names whole when short', () => {
    expect(counterBadges(permanent([{ name: 'time', count: 1 }]))[0]).toMatchObject({ kind: 'time', label: '', showCount: true });
    expect(counterBadges(permanent([{ name: 'bounty', count: 1 }]))[0]).toMatchObject({ kind: 'other', label: 'bounty' });
    expect(counterBadges(permanent([{ name: 'incarnation', count: 3 }]))[0]).toMatchObject({ label: 'incarnati…', showCount: true });
  });

  it('leaves loyalty, defense and a Saga\'s lore to their own boxes', () => {
    expect(counterBadges(permanent([{ name: 'loyalty', count: 3 }], { cardTypes: ['PLANESWALKER'], loyalty: '3' }))).toEqual([]);
    expect(counterBadges(permanent([{ name: 'defense', count: 5 }], { cardTypes: ['BATTLE'], defense: '5' }))).toEqual([]);
    expect(counterBadges(permanent([{ name: 'loyalty', count: 4 }], { cardTypes: ['PLANESWALKER', 'CREATURE'], loyalty: '4' }))).toEqual([]);
    expect(counterBadges(permanent([{ name: 'lore', count: 1 }], { cardTypes: ['ENCHANTMENT'], subTypes: ['SAGA'], rules: SAGA }))).toEqual([]);
    // lore on something that isn't a Saga keeps its badge
    expect(counterBadges(permanent([{ name: 'lore', count: 1 }]))).toHaveLength(1);
  });

  it("reads a walker's loyalty and a battle's defense by its type, not by which field is set", () => {
    // as the Java server sent Invasion of Zendikar
    expect(ownNumber({ cardTypes: ['BATTLE'], loyalty: '0', defense: '3' } as PermanentView)).toEqual({ kind: 'defense', value: '3' });
    expect(ownNumber({ cardTypes: ['PLANESWALKER', 'CREATURE'], loyalty: '4', defense: '0' } as PermanentView)).toEqual({ kind: 'loyalty', value: '4' });
    expect(ownNumber({ cardTypes: ['CREATURE'], loyalty: '0' } as PermanentView)).toBeNull();
  });

  it("reads a Saga's chapter against its last", () => {
    expect(sagaChapter({ subTypes: ['SAGA'], rules: SAGA, counters: [{ name: 'lore', count: 2 }] } as PermanentView)).toEqual({ current: 2, last: 3 });
    expect(sagaChapter({
      subTypes: ['SAGA'],
      rules: ['V - <i>Ultimate End</i> &mdash; Other creatures you control get +2/+2 until end of turn.', 'I, II, III, IV - Create three 2/2 white Knight creature tokens.'],
      counters: [{ name: 'lore', count: 1 }],
    } as PermanentView)).toEqual({ current: 1, last: 5 });
    expect(sagaChapter({ subTypes: ['BEAR'], rules: SAGA } as unknown as PermanentView)).toBeNull();
  });

  it('writes a chapter as the Saga prints it', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 9, 14].map(toRoman)).toEqual(['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'IX', 'XIV']);
  });

  it('says how long an impending Overlord has left before it is a creature', () => {
    const overlord = permanent([{ name: 'time', count: 4 }], {
      cardTypes: ['ENCHANTMENT'],
      rules: ['Impending 4&mdash;{2}{W}{W} <i>(If you cast this spell for its impending cost...)</i>'],
    });
    expect(isImpending(overlord)).toBe(true);
    expect(counterBadges(overlord)[0]).toMatchObject({ kind: 'time', count: 4, impending: true });
    // once it is a creature (the counters gone, or cast for its full cost) it is not impending
    expect(isImpending({ ...overlord, cardTypes: ['ENCHANTMENT', 'CREATURE'] })).toBe(false);
    expect(isImpending({ ...overlord, counters: [] })).toBe(false);
  });
});
