import { describe, expect, it } from 'vitest';
import adventure from '../../app/dev/captures/adventure.json';
import aftermath from '../../app/dev/captures/aftermath.json';
import flip from '../../app/dev/captures/flip.json';
import room from '../../app/dev/captures/room.json';
import splitAndBattle from '../../app/dev/captures/split-and-battle.json';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { halvesOf } from './cardHalves';
import { landscape, readableTurn } from './cardShape';

type Captures = { captures: { view: unknown }[] };
const view = (captures: Captures, step: number) => captures.captures[step].view as GameView;
const inHand = (captures: Captures, step: number, name: string) =>
  Object.values(view(captures, step).myHand ?? {}).find((card) => card.name === name) as CardView;
const permanent = (captures: Captures, step: number, name: RegExp) =>
  (view(captures, step).players ?? []).flatMap((player) => Object.values(player.battlefield ?? {})).find((card) => name.test(card.name ?? '')) as PermanentView;
const onStack = (captures: Captures, step: number) => Object.values(view(captures, step).stack ?? {})[0];

describe('halvesOf', () => {
  it('splits a split card into its halves, each naming itself', () => {
    const { shared, halves: [fire, ice] } = halvesOf(inHand(splitAndBattle, 0, 'Fire // Ice'))!;
    expect(shared).toEqual([]);
    expect(fire).toMatchObject({ name: 'Fire', cost: '{1}{R}', typeLine: 'Instant', kind: 'half' });
    expect(fire.rules[0]).toMatch(/^Fire deals 2 damage/);
    expect(ice).toMatchObject({ name: 'Ice', cost: '{1}{U}', kind: 'half' });
  });

  it('keeps the aftermath reminder with the half it belongs to', () => {
    const { halves: [cut, ribbons] } = halvesOf(inHand(aftermath, 0, 'Cut // Ribbons'))!;
    expect(cut.rules).toEqual(['Cut deals 4 damage to target creature.']);
    expect(ribbons.rules[0]).toMatch(/^Aftermath/);
  });

  it('gives a Room in hand both doors', () => {
    const { shared, halves } = halvesOf(inHand(room, 0, 'Bottomless Pool // Locker Room'))!;
    expect(shared).toEqual([]);
    expect(halves.map((half) => [half.name, half.kind, half.locked])).toEqual([['Bottomless Pool', 'door', undefined], ['Locker Room', 'door', undefined]]);
  });

  it('shows a Room on the battlefield with its locked door, the unlock ability under it', () => {
    const pool = permanent(room, 2, /Bottomless Pool/);
    const { halves: [left, right] } = halvesOf(pool, pool.original)!;
    expect(left).toMatchObject({ name: 'Bottomless Pool', locked: false });
    expect(right).toMatchObject({ name: 'Locker Room', locked: true });
    expect(right.rules[0]).toMatch(/^Whenever a creature you control deals combat damage/);
    expect(right.rules[1]).toMatch(/Unlock the right half/);
    const both = permanent(room, 3, /Bottomless Pool/);
    expect(halvesOf(both, both.original)!.halves.map((half) => half.locked)).toEqual([false, false]);
  });

  it('gives an Adventure card its creature and its Adventure', () => {
    const { halves: [giant, stomp] } = halvesOf(inHand(adventure, 0, 'Bonecrusher Giant'))!;
    expect(giant).toMatchObject({ name: 'Bonecrusher Giant', kind: 'half', typeLine: 'Creature — Giant' });
    expect(stomp).toMatchObject({ name: 'Stomp', kind: 'adventure', cost: '{1}{R}' });
    expect(stomp.rules[0]).toMatch(/Stomp deals 2 damage/);
  });

  it('leaves one-face cards and cast halves alone', () => {
    expect(halvesOf(permanent(flip, 1, /Tobita/))).toBeNull();
    expect(halvesOf(onStack(splitAndBattle, 1))).toBeNull();
  });
});

describe('card shape', () => {
  it('turns battles, Rooms and whole split cards to read sideways, a flipped card upside down', () => {
    expect(readableTurn(permanent(splitAndBattle, 0, /Invasion/))).toBe(90);
    expect(readableTurn(inHand(splitAndBattle, 0, 'Fire // Ice'))).toBe(90);
    expect(readableTurn(inHand(room, 0, 'Bottomless Pool // Locker Room'))).toBe(90);
    expect(landscape(permanent(room, 2, /Bottomless Pool/))).toBe(true);
    expect(readableTurn(permanent(flip, 1, /Tobita/))).toBe(180);
  });

  it('turns a cast half the way its own text reads', () => {
    expect(readableTurn(onStack(splitAndBattle, 1))).toBe(90);
    expect(readableTurn(onStack(room, 1))).toBe(90);
    expect(readableTurn(onStack(aftermath, 1))).toBe(0);
    expect(readableTurn(onStack(aftermath, 3))).toBe(-90);
  });

  it('leaves aftermath cards in hand, Adventures and upright cards upright', () => {
    expect(readableTurn(inHand(aftermath, 0, 'Cut // Ribbons'))).toBe(0);
    expect(readableTurn(inHand(adventure, 0, 'Bonecrusher Giant'))).toBe(0);
    expect(readableTurn(onStack(adventure, 1))).toBe(0);
    expect(readableTurn(permanent(flip, 0, /Student/))).toBe(0);
  });
});
