import { describe, expect, it } from 'vitest';
import type { GameView, PermanentView, PlayerView } from '../../protocol/generated/views';
import { buildBoard, buildPlayerBoard, cardKey, fanSteps, fitRow, ROW_FLOOR, stackBadge, stackOffsetRatio, zoneKeys, type PermanentGroup, type RowFit } from './boardModel';

function permanent(id: string, overrides: Partial<PermanentView> = {}): PermanentView {
  return { id, name: 'Forest', expansionSetCode: 'M21', cardTypes: ['LAND'], ...overrides };
}

function player(id: string, permanents: PermanentView[]): PlayerView {
  return { playerId: id, name: id, battlefield: Object.fromEntries(permanents.map((p) => [p.id!, p])) };
}

describe('buildPlayerBoard', () => {
  it('puts creatures in front and lands first in the back row', () => {
    const board = buildPlayerBoard(player('me', [
      permanent('relic', { name: 'Relic', cardTypes: ['ARTIFACT'] }),
      permanent('bear', { name: 'Bear', cardTypes: ['CREATURE'], power: '2', toughness: '2' }),
      permanent('land'),
    ]), true);
    expect(board.front.map((group) => group.key)).toEqual(['bear']);
    expect(board.back.map((group) => group.key)).toEqual(['land', 'relic']);
  });

  it('stacks identical permanents, creatures too, but never damaged ones', () => {
    const lands = Array.from({ length: 5 }, (_, i) => permanent(`f${i}`));
    const bears = [1, 2].map((i) => permanent(`b${i}`, { name: 'Bear', cardTypes: ['CREATURE'] }));
    const hurt = permanent('b3', { name: 'Bear', cardTypes: ['CREATURE'], damage: 1 });
    const board = buildPlayerBoard(player('me', [...lands, ...bears, hurt]), true);
    expect(board.back.map((group) => group.members.length)).toEqual([5]);
    expect(board.front.map((group) => group.members.length)).toEqual([2, 1]);
  });

  it('tucks attachments behind their host', () => {
    const board = buildPlayerBoard(player('me', [
      permanent('bear', { name: 'Bear', cardTypes: ['CREATURE'] }),
      permanent('aura', { name: 'Aura', cardTypes: ['ENCHANTMENT'], attachedTo: 'bear', attachedToPermanent: true }),
    ]), true);
    expect(board.front[0].attachments.map((p) => p.id)).toEqual(['aura']);
    expect(board.back).toHaveLength(0);
  });
});

describe('buildBoard', () => {
  it('seats opponents clockwise: left to right in turn order after me', () => {
    // the server lists players in table order and plays turns the other way round: a, me, c, d plays me -> a -> d -> c
    const view: GameView = { players: [player('a', []), player('me', []), player('c', []), player('d', [])] };
    const board = buildBoard(view, 'me');
    expect(board.me?.player.playerId).toBe('me');
    expect(board.opponents.map((o) => o.player.playerId)).toEqual(['a', 'd', 'c']);
  });

  it('keeps everyone in their seat when the same table is listed from another start', () => {
    const seats = (order: string[]) => buildBoard({ players: order.map((id) => player(id, [])) }, 'me').opponents.map((o) => o.player.playerId);
    expect(seats(['me', 'b', 'c', 'd'])).toEqual(seats(['c', 'd', 'me', 'b']));
  });

  it('shows the first player at the bottom when watching', () => {
    const board = buildBoard({ players: [player('a', []), player('b', [])] }, null);
    expect(board.me?.isMe).toBe(false);
    expect(board.me?.player.playerId).toBe('a');
    expect(board.opponents.map((o) => o.player.playerId)).toEqual(['b']);
  });
});

function creatures(count: number, overrides: Partial<PermanentView> = {}): PermanentGroup[] {
  return buildPlayerBoard(player('me', Array.from({ length: count }, (_, i) => permanent(`c${i}`, { name: `C${i}`, cardTypes: ['CREATURE'], ...overrides }))), true).front;
}

/** The drawn extent of each line (stage px) and the stacked height, as the row renders a fit. */
function extent(groups: PermanentGroup[], fit: RowFit): { widths: number[]; height: number } {
  const starts = [0, ...fit.breaks, groups.length];
  const widths: number[] = [];
  let height = 0;
  for (let line = 0; line + 1 < starts.length; line++) {
    const members = groups.slice(starts[line], starts[line + 1]);
    const slots = members.reduce((sum, group) => {
      const tapped = group.members.some((member) => member.tapped);
      const offset = group.members.some((member) => member.tapped) ? 0.3 : 0.12;
      return sum + fit.cardWidth * ((tapped ? 88 / 63 : 1) + (group.members.length - 1) * offset + group.attachments.length * 0.18);
    }, 0);
    widths.push(slots + (members.length - 1) * fit.gap);
    height += fit.cardWidth * (88 / 63 + (members.some((group) => group.attachments.length > 0) ? 0.18 : 0)) + (line > 0 ? fit.lineGap : 0);
  }
  return { widths, height };
}

describe('fitRow', () => {
  it.each([1, 6, 12])('keeps a host with %i auras inside the row height', (count) => {
    const groups = creatures(3);
    groups[1].attachments = Array.from({ length: count }, (_, i) => permanent(`aura${i}`, { cardTypes: ['ENCHANTMENT'] }));
    for (const width of [335, 1126]) {
      const fit = fitRow(groups, width, 202, 150, 58);
      const drawn = extent(groups, fit);
      expect(drawn.height).toBeLessThanOrEqual(202.5);
      for (const line of drawn.widths) expect(line).toBeLessThanOrEqual(width + 0.5);
    }
  });

  it('uses the ideal width when there is room and shrinks a single line when crowded', () => {
    const groups = creatures(3);
    expect(fitRow(groups, 1000, 200, 120, 50)).toMatchObject({ cardWidth: 120, breaks: [] });
    const crowded = fitRow(groups, 300, 200, 120, 50);
    expect(crowded.cardWidth).toBeLessThan(120);
    expect(crowded.breaks).toEqual([]);
  });

  it('wraps a crowded row into lines rather than shrinking past the minimum', () => {
    // a multiplayer seat: about 335 px wide, a creature row 210 px tall
    const groups = creatures(13);
    const fit = fitRow(groups, 335, 202, 150, 58);
    expect(fit.breaks.length).toBeGreaterThan(0);
    expect(fit.gap).toBeGreaterThan(0);
    expect(fit.cardWidth).toBeGreaterThanOrEqual(ROW_FLOOR);
  });

  it('overlaps cards once even the smallest ones do not fit', () => {
    const groups = creatures(60);
    const fit = fitRow(groups, 335, 202, 150, 58);
    expect(fit.cardWidth).toBe(ROW_FLOOR);
    expect(fit.gap).toBeLessThan(0);
  });

  it('never draws a row outside its box', () => {
    for (const count of [1, 4, 9, 13, 20, 33, 60, 120]) {
      for (const tapped of [false, true]) {
        for (const [width, height] of [[335, 202], [520, 202], [1126, 202], [335, 149]]) {
          const groups = creatures(count, { tapped });
          const fit = fitRow(groups, width, height, 150, 58);
          const drawn = extent(groups, fit);
          for (const line of drawn.widths) expect(line).toBeLessThanOrEqual(width + 0.5);
          expect(drawn.height).toBeLessThanOrEqual(height + 0.5);
        }
      }
    }
  });
});

describe('card identity across zones', () => {
  it('keys a card by its physical card, so it stays the same element when its object id changes', () => {
    expect(cardKey({ id: 'spell-1', cardId: 'card-1' })).toBe('card-1');
    expect(cardKey({ id: 'ability-1' })).toBe('ability-1');
    const board = buildPlayerBoard(player('me', [permanent('perm-1', { cardId: 'card-1', cardTypes: ['CREATURE'] })]), true);
    expect(board.front[0].key).toBe('card-1');
  });

  it('keeps keys unique when copies share a card', () => {
    expect(zoneKeys([{ id: 's1', cardId: 'c1' }, { id: 's2', cardId: 'c1' }, { id: 's3' }])).toEqual(['c1', 'c1:s2', 's3']);
  });
});

describe('stack badges', () => {
  it('counts a stack, tapped or not', () => {
    const open = buildPlayerBoard(player('me', [permanent('a'), permanent('b'), permanent('c')]), true);
    expect(stackBadge(open.back[0])).toEqual({ count: 3 });
    const closed = buildPlayerBoard(player('me', [permanent('a', { tapped: true }), permanent('b', { tapped: true })]), true);
    expect(stackBadge(closed.back[0])).toEqual({ count: 2 });
  });

  it('has no badge for a single card, and leaves token stacks in arrival order with a plain count', () => {
    expect(stackBadge(buildPlayerBoard(player('me', [permanent('a', { tapped: true })]), true).back[0])).toBeNull();
    const token: Partial<PermanentView> = { name: 'Clue', cardTypes: ['ARTIFACT'], isToken: true };
    const board = buildPlayerBoard(player('me', [permanent('t1', token), permanent('t2', token)]), true);
    expect(board.back[0].members.map((p) => p.id)).toEqual(['t1', 't2']);
    expect(stackBadge(board.back[0])).toEqual({ count: 2 });
  });
});

describe('what stacks: only permanents a player could not tell apart', () => {
  const soldier: Partial<PermanentView> = { name: 'Soldier', cardTypes: ['CREATURE'], isToken: true, power: '1', toughness: '1' };
  const sizes = (permanents: PermanentView[]) => buildPlayerBoard(player('me', permanents), true).front.map((group) => group.members.length);

  it('keeps tokens apart that differ in tapped state, summoning sickness or being a copy', () => {
    expect(sizes([permanent('a', soldier), permanent('b', { ...soldier, tapped: true })])).toEqual([1, 1]);
    expect(sizes([permanent('a', soldier), permanent('b', { ...soldier, summoningSickness: true })])).toEqual([1, 1]);
    expect(sizes([permanent('a', soldier), permanent('b', { ...soldier, copy: true })])).toEqual([1, 1]);
    expect(sizes([permanent('a', { ...soldier, summoningSickness: true }), permanent('b', { ...soldier, summoningSickness: true })])).toEqual([2]);
  });

  it('stacks different printings of a card, and tokens made by cards of different sets', () => {
    const spawn: Partial<PermanentView> = { name: 'Eldrazi Spawn', cardTypes: ['CREATURE'], isToken: true, power: '0', toughness: '1' };
    expect(sizes([permanent('a', { ...spawn, expansionSetCode: 'ROE' }), permanent('b', { ...spawn, expansionSetCode: 'BFZ' })])).toEqual([2]);
    const bears: Partial<PermanentView> = { name: 'Grizzly Bears', cardTypes: ['CREATURE'], power: '2', toughness: '2' };
    expect(sizes([permanent('a', { ...bears, expansionSetCode: 'M10' }), permanent('b', { ...bears, expansionSetCode: 'LEA' })])).toEqual([2]);
  });

  it('stacks tokens with the same counters in the same amounts, and only those', () => {
    const plus = (count: number) => ({ ...soldier, counters: [{ name: 'p1p1', count }] });
    expect(sizes([permanent('a', plus(1)), permanent('b', plus(1)), permanent('c', plus(2)), permanent('d', soldier)])).toEqual([2, 1, 1]);
  });

  it('stacks any number of identical permanents, fanning out at most four', () => {
    const board = buildPlayerBoard(player('me', Array.from({ length: 9 }, (_, i) => permanent(`f${i}`))), true);
    expect(board.back.map((group) => group.members.length)).toEqual([9]);
    expect(stackBadge(board.back[0])).toEqual({ count: 9 });
    expect(fanSteps(board.back[0])).toBe(3);
  });

  it('puts the stacks of one card side by side, copies too, in the order the card first arrived', () => {
    const order = buildPlayerBoard(player('me', [
      permanent('a', soldier),
      permanent('bear', { name: 'Bear', cardTypes: ['CREATURE'] }),
      permanent('b', { ...soldier, tapped: true }),
      permanent('c', { ...soldier, copy: true }),
    ]), true).front.map((group) => group.key);
    expect(order).toEqual(['a', 'b', 'c', 'bear']);
  });

  it('splits lands by tapped state and by counters', () => {
    const lands = (permanents: PermanentView[]) => buildPlayerBoard(player('me', permanents), true).back.map((group) => group.members.length);
    expect(lands([permanent('a'), permanent('b', { tapped: true }), permanent('c')])).toEqual([2, 1]);
    const charged = { counters: [{ name: 'charge', count: 1 }] };
    expect(lands([permanent('a', charged), permanent('b', charged), permanent('c')])).toEqual([2, 1]);
  });
});

describe('combat blocker unstacking (#599)', () => {
  it('unstacks creature token stacks into individual cards while mapping blockers, leaving lands stacked', () => {
    const soldier: Partial<PermanentView> = { name: 'Soldier', cardTypes: ['CREATURE'], isToken: true, power: '1', toughness: '1' };
    const p = player('me', [
      permanent('s1', soldier), permanent('s2', soldier), permanent('s3', soldier),
      permanent('l1', { name: 'Plains' }), permanent('l2', { name: 'Plains' }),
    ]);

    const normal = buildPlayerBoard(p, true);
    expect(normal.front).toHaveLength(1);
    expect(normal.front[0].members).toHaveLength(3);
    expect(normal.back).toHaveLength(1);

    const blocking = buildPlayerBoard(p, true, { unstackCombat: true });
    expect(blocking.front).toHaveLength(3);
    expect(blocking.front.every((group) => group.members.length === 1)).toBe(true);
    expect(blocking.back).toHaveLength(1);
  });

  it('lays a targeted token or land out on its own, the rest of its stack staying together', () => {
    const scion: Partial<PermanentView> = { name: 'Eldrazi Scion', cardTypes: ['CREATURE'], isToken: true, power: '1', toughness: '1' };
    const p = player('me', [
      permanent('s1', scion), permanent('s2', scion), permanent('s3', scion),
      permanent('l1', { name: 'Plains' }), permanent('l2', { name: 'Plains' }),
    ]);
    const targeted = buildPlayerBoard(p, true, { apart: new Set(['s2', 'l1']) });
    expect(targeted.front.map((group) => group.members.map((member) => member.id))).toEqual([['s1', 's3'], ['s2']]);
    expect(targeted.back.map((group) => group.members.map((member) => member.id))).toEqual([['l1'], ['l2']]);
  });

  it('fans large (>20) token stacks wider while mapping blockers', () => {
    const soldier: Partial<PermanentView> = { name: 'Soldier', cardTypes: ['CREATURE'], isToken: true, power: '1', toughness: '1' };
    const many = Array.from({ length: 24 }, (_, i) => permanent(`s${i}`, soldier));
    const blocking = buildPlayerBoard(player('me', many), true, { unstackCombat: true });
    expect(blocking.front.length).toBe(1);
    expect(stackOffsetRatio(blocking.front[0], false)).toBe(0.12);
    expect(stackOffsetRatio(blocking.front[0], true)).toBe(0.42);
  });
});
