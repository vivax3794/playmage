import { describe, expect, it } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { castHalf, storyRules } from './castHalf';

const spell = (overrides: Partial<CardView>): CardView => ({ name: 'Spell', rules: [], ...overrides });

describe('castHalf', () => {
  it('cuts the half the server names from the scan, and leaves an aftermath card upright for its first half', () => {
    expect(castHalf(spell({ name: 'Bottomless Pool', artRect: 'SPLIT_LEFT', rotate: true }))).toEqual({ kind: 'scan', turn: 90, from: 0, to: 0.5 });
    expect(castHalf(spell({ name: 'Ribbons', artRect: 'AFTERMATH_BOTTOM', rotate: true }))).toMatchObject({ kind: 'scan', turn: -90, to: 1 });
    expect(castHalf(spell({ name: 'Cut', artRect: 'AFTERMATH_TOP', rotate: true }))).toBeNull();
  });

  it('leaves a battle its upright card', () => {
    expect(castHalf(spell({ name: 'Invasion of Zendikar', cardTypes: ['BATTLE'] }))).toBeNull();
  });

  it("finds a retro printing's half among the printing's face names", () => {
    const ice = spell({ name: 'Ice', artRect: 'RETRO', rotate: true });
    expect(castHalf(ice, ['Fire', 'Ice'])).toEqual({ kind: 'scan', turn: 90, from: 0.5, to: 1 });
    expect(castHalf(ice)).toBeNull();
  });

  it('tells an Adventure apart, and leaves other spells alone', () => {
    const stomp = spell({ name: 'Stomp', artRect: 'NORMAL', rules: ["Adventure Instant &mdash; Stomp {1}{R} &mdash; Damage can't be prevented this turn."] });
    expect(castHalf(stomp)).toEqual({ kind: 'story' });
    expect(castHalf(spell({ name: 'Lightning Bolt', artRect: 'RETRO' }), [])).toBeNull();
    expect(castHalf(spell({ name: 'Delver of Secrets', rotate: false }), ['Delver of Secrets', 'Insectile Aberration'])).toBeNull();
  });
});

describe('storyRules', () => {
  it("unpacks an Adventure's packed line", () => {
    expect(storyRules(["Adventure Instant &mdash; Stomp {1}{R} &mdash; Damage can't be prevented this turn. Stomp deals 2 damage to any target."]))
      .toEqual(["Damage can't be prevented this turn. Stomp deals 2 damage to any target."]);
  });
});
